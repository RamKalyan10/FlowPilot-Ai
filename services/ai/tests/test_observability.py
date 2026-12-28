import json
import logging
import os
from fastapi.testclient import TestClient

from app.main import app
from app.observability import (
    AI_REGISTRY,
    AI_TOKENS_TOTAL,
    StructuredJsonFormatter,
    record_token_usage,
    redact_sensitive,
    request_id_ctx,
)


def test_ai_metrics_auth_and_instrumentation():
    client = TestClient(app)
    prev = os.environ.get("METRICS_AUTH_TOKEN")
    os.environ["METRICS_AUTH_TOKEN"] = "ai-secret-token"
    try:
        r_unauth = client.get("/metrics")
        assert r_unauth.status_code == 401

        r_wrong = client.get("/metrics", headers={"Authorization": "Bearer wrong"})
        assert r_wrong.status_code == 401

        # Trigger normal AI service route to populate request metrics
        r_health = client.get("/health", headers={"X-Correlation-Id": "req-corr-123"})
        assert r_health.status_code == 200

        r_ok = client.get("/metrics", headers={"Authorization": "Bearer ai-secret-token"})
        assert r_ok.status_code == 200
        assert "flowpilot_ai_requests_total" in r_ok.text
        assert "flowpilot_ai_request_duration_seconds_bucket" in r_ok.text
        assert 'endpoint="/health"' in r_ok.text
    finally:
        if prev is None:
            os.environ.pop("METRICS_AUTH_TOKEN", None)
        else:
            os.environ["METRICS_AUTH_TOKEN"] = prev


def test_record_token_usage_skips_missing_and_records_real_counts():
    before = AI_TOKENS_TOTAL.labels(provider="groq", model="llama-test", token_type="total")._value.get()
    record_token_usage("groq", "llama-test", 0, 0)
    after_zero = AI_TOKENS_TOTAL.labels(provider="groq", model="llama-test", token_type="total")._value.get()
    assert after_zero == before

    record_token_usage("groq", "llama-test", 120, 45)
    after_real = AI_TOKENS_TOTAL.labels(provider="groq", model="llama-test", token_type="total")._value.get()
    assert after_real == before + 165
    assert AI_REGISTRY is not None


def test_structured_json_formatter_and_redaction():
    cleaned = redact_sensitive("Bearer abc.def.ghi failed with sk-1234567890abcdefghijklmnop and api_key=mysecret")
    assert "abc.def.ghi" not in cleaned
    assert "sk-1234567890" not in cleaned
    assert "mysecret" not in cleaned

    fmt = StructuredJsonFormatter()
    tok = request_id_ctx.set("corr-xyz")
    try:
        rec = logging.LogRecord(
            name="flowpilot.ai",
            level=logging.ERROR,
            pathname=__file__,
            lineno=1,
            msg="Upstream failed token=secret123",
            args=(),
            exc_info=None,
        )
        rec.error_type = "RateLimitError"
        parsed = json.loads(fmt.format(rec))
        assert parsed["service"] == "flowpilot-ai"
        assert parsed["log_level"] == "ERROR"
        assert parsed["request_id"] == "corr-xyz"
        assert parsed["error_type"] == "RateLimitError"
        assert "secret123" not in parsed["message"]
    finally:
        request_id_ctx.reset(tok)
