import hmac
import json
import logging
import os
import re
import time
from contextvars import ContextVar
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import FastAPI, HTTPException, Request, Response
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    GCCollector,
    PlatformCollector,
    ProcessCollector,
    generate_latest,
)

from app.config import settings

# --- Request correlation contextvar ---
request_id_ctx: ContextVar[str] = ContextVar("request_id", default="")

_SECRET_PATTERNS = [
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(key=|token=|api_key=|secret=|password=)[^\s&\"']+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"\b(?:sk-[A-Za-z0-9]{16,}|gsk_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,})\b"), "[REDACTED_API_KEY]"),
]


def redact_sensitive(value: str) -> str:
    cleaned = str(value)
    for pattern, repl in _SECRET_PATTERNS:
        cleaned = pattern.sub(repl, cleaned)
    return cleaned


class StructuredJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        span = trace.get_current_span()
        sc = span.get_span_context() if span else None
        trace_id = format(sc.trace_id, "032x") if sc and sc.trace_id else None
        span_id = format(sc.span_id, "016x") if sc and sc.span_id else None

        payload: Dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "service": "flowpilot-ai",
            "environment": settings.environment,
            "log_level": record.levelname,
            "message": redact_sensitive(record.getMessage()),
        }
        req_id = request_id_ctx.get("")
        if req_id:
            payload["request_id"] = req_id
        if trace_id:
            payload["trace_id"] = trace_id
        if span_id:
            payload["span_id"] = span_id
        error_type = getattr(record, "error_type", None)
        if error_type:
            payload["error_type"] = error_type
        if record.exc_info and record.exc_info[0]:
            payload["error_type"] = record.exc_info[0].__name__
            payload["stack"] = redact_sensitive(self.formatException(record.exc_info))
        return json.dumps(payload)


def setup_structured_logging() -> logging.Logger:
    ai_logger = logging.getLogger("flowpilot.ai")
    level_name = (settings.log_level or "INFO").upper()
    ai_logger.setLevel(getattr(logging, level_name, logging.INFO))
    ai_logger.propagate = False

    if not ai_logger.handlers:
        formatter = StructuredJsonFormatter()
        stream_handler = logging.StreamHandler()
        stream_handler.setFormatter(formatter)
        ai_logger.addHandler(stream_handler)

        if os.getenv("LOG_FILE_ENABLED", "false").lower() == "true":
            log_dir = Path(__file__).resolve().parents[3] / "logs"
            log_dir.mkdir(parents=True, exist_ok=True)
            file_handler = RotatingFileHandler(log_dir / "ai.log", maxBytes=10 * 1024 * 1024, backupCount=3)
            file_handler.setFormatter(formatter)
            ai_logger.addHandler(file_handler)
    return ai_logger


logger = setup_structured_logging()

# --- Dedicated Prometheus Registry & Metrics ---
AI_REGISTRY = CollectorRegistry()
ProcessCollector(registry=AI_REGISTRY, namespace="flowpilot_ai")
PlatformCollector(registry=AI_REGISTRY)
GCCollector(registry=AI_REGISTRY)

_START_TIME = time.monotonic()

AI_UPTIME_SECONDS = Gauge(
    "flowpilot_ai_uptime_seconds",
    "Uptime of FlowPilot AI service in seconds",
    registry=AI_REGISTRY,
)

AI_REQUESTS_TOTAL = Counter(
    "flowpilot_ai_requests_total",
    "Total AI service HTTP requests",
    ["endpoint", "method", "status_class"],
    registry=AI_REGISTRY,
)

AI_REQUEST_DURATION_SECONDS = Histogram(
    "flowpilot_ai_request_duration_seconds",
    "AI HTTP endpoint duration in seconds",
    ["endpoint", "method"],
    buckets=(0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0),
    registry=AI_REGISTRY,
)

AI_REQUEST_FAILURES_TOTAL = Counter(
    "flowpilot_ai_request_failures_total",
    "Total failed AI HTTP requests",
    ["endpoint", "error_type"],
    registry=AI_REGISTRY,
)

AI_MODEL_INVOCATIONS_TOTAL = Counter(
    "flowpilot_ai_model_invocations_total",
    "Total LLM model invocations",
    ["provider", "model", "result"],
    registry=AI_REGISTRY,
)

AI_MODEL_LATENCY_SECONDS = Histogram(
    "flowpilot_ai_model_latency_seconds",
    "Upstream LLM provider latency in seconds",
    ["provider", "model"],
    buckets=(0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 40.0),
    registry=AI_REGISTRY,
)

AI_TOKENS_TOTAL = Counter(
    "flowpilot_ai_tokens_total",
    "LLM token usage reported by upstream provider (input, output, total)",
    ["provider", "model", "token_type"],
    registry=AI_REGISTRY,
)

AI_WORKFLOW_GENERATION_DURATION = Histogram(
    "flowpilot_ai_workflow_generation_duration_seconds",
    "Workflow generation LangGraph duration in seconds",
    ["outcome"],
    buckets=(0.1, 0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 40.0),
    registry=AI_REGISTRY,
)

AI_WORKFLOW_VALIDATION_DURATION = Histogram(
    "flowpilot_ai_workflow_validation_duration_seconds",
    "Workflow deterministic validation duration in seconds",
    ["valid"],
    buckets=(0.001, 0.005, 0.01, 0.05, 0.1, 0.5),
    registry=AI_REGISTRY,
)

AI_AGENT_DURATION_SECONDS = Histogram(
    "flowpilot_ai_agent_duration_seconds",
    "Individual agent execution duration in seconds",
    ["agent"],
    buckets=(0.05, 0.25, 0.5, 1.0, 2.5, 5.0, 15.0, 30.0),
    registry=AI_REGISTRY,
)

AI_LANGGRAPH_FAILURES_TOTAL = Counter(
    "flowpilot_ai_langgraph_failures_total",
    "LangGraph execution failures by graph and error type",
    ["graph", "error_type"],
    registry=AI_REGISTRY,
)

AI_LANGGRAPH_EXECUTIONS_TOTAL = Counter(
    "flowpilot_ai_langgraph_executions_total",
    "Total LangGraph workflow and copilot graph executions",
    ["graph", "outcome"],
    registry=AI_REGISTRY,
)

AI_PROVIDER_ERRORS_TOTAL = Counter(
    "flowpilot_ai_provider_errors_total",
    "External LLM provider errors categorized by provider, model, and error_type",
    ["provider", "model", "error_type"],
    registry=AI_REGISTRY,
)

AI_REPAIR_DIAGNOSIS_TOTAL = Counter(
    "flowpilot_ai_repair_diagnosis_total",
    "Workflow failure diagnosis and repair proposal counts",
    ["operation", "result"],
    registry=AI_REGISTRY,
)


def record_token_usage(provider: str, model: str, prompt_tokens: int, completion_tokens: int) -> None:
    """Record actual provider-reported token counts (skip when provider returns 0/missing)."""
    if prompt_tokens and prompt_tokens > 0:
        AI_TOKENS_TOTAL.labels(provider=provider, model=model, token_type="input").inc(prompt_tokens)
    if completion_tokens and completion_tokens > 0:
        AI_TOKENS_TOTAL.labels(provider=provider, model=model, token_type="output").inc(completion_tokens)
    total = (prompt_tokens or 0) + (completion_tokens or 0)
    if total > 0:
        AI_TOKENS_TOTAL.labels(provider=provider, model=model, token_type="total").inc(total)


def _normalize_ai_endpoint(request: Request) -> str:
    route = request.scope.get("route")
    if route and getattr(route, "path", None):
        return str(route.path)
    return str(request.url.path)


def verify_metrics_access(request: Request) -> None:
    expected = os.getenv("METRICS_AUTH_TOKEN", "")
    is_prod = settings.environment.lower() == "production"
    if not expected:
        if is_prod:
            raise HTTPException(status_code=503, detail="METRICS_AUTH_TOKEN is required in production")
        client_host = request.client.host if request.client else ""
        if client_host in ("127.0.0.1", "::1", "testclient"):
            return
        raise HTTPException(status_code=401, detail="Metrics authentication required")

    auth = request.headers.get("authorization", "")
    bearer = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    provided = bearer or request.headers.get("x-metrics-token", "")
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid metrics token")


_TRACING_INITIALIZED = False


def setup_ai_observability(app: FastAPI) -> None:
    global _TRACING_INITIALIZED
    if not _TRACING_INITIALIZED and os.getenv("OTEL_ENABLED", "true").lower() != "false":
        _TRACING_INITIALIZED = True
        resource = Resource.create(
            {
                "service.name": os.getenv("OTEL_SERVICE_NAME", "flowpilot-ai"),
                "service.version": os.getenv("APP_VERSION", "1.0.0"),
                "deployment.environment": settings.environment,
            }
        )
        provider = TracerProvider(resource=resource)
        otlp_base = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip().rstrip("/")
        if otlp_base and not os.getenv("PYTEST_CURRENT_TEST"):
            endpoint = otlp_base if otlp_base.endswith("/v1/traces") else f"{otlp_base}/v1/traces"
            exporter = OTLPSpanExporter(endpoint=endpoint)
            provider.add_span_processor(BatchSpanProcessor(exporter))
        trace.set_tracer_provider(provider)
        FastAPIInstrumentor.instrument_app(app, excluded_urls="metrics,health")
        HTTPXClientInstrumentor().instrument()

    @app.middleware("http")
    async def observability_http_middleware(request: Request, call_next):
        path = request.url.path
        req_id = request.headers.get("x-correlation-id", "")
        token = request_id_ctx.set(req_id)
        start = time.perf_counter()
        try:
            response = await call_next(request)
            elapsed = time.perf_counter() - start
            if path != "/metrics":
                endpoint = _normalize_ai_endpoint(request)
                cls = f"{response.status_code // 100}xx"
                AI_REQUESTS_TOTAL.labels(endpoint=endpoint, method=request.method, status_class=cls).inc()
                AI_REQUEST_DURATION_SECONDS.labels(endpoint=endpoint, method=request.method).observe(elapsed)
                if response.status_code >= 400:
                    AI_REQUEST_FAILURES_TOTAL.labels(endpoint=endpoint, error_type=f"http_{response.status_code}").inc()
            return response
        except Exception as exc:
            elapsed = time.perf_counter() - start
            if path != "/metrics":
                endpoint = _normalize_ai_endpoint(request)
                AI_REQUESTS_TOTAL.labels(endpoint=endpoint, method=request.method, status_class="5xx").inc()
                AI_REQUEST_DURATION_SECONDS.labels(endpoint=endpoint, method=request.method).observe(elapsed)
                AI_REQUEST_FAILURES_TOTAL.labels(endpoint=endpoint, error_type=type(exc).__name__).inc()
            logger.exception("Unhandled exception in AI request", extra={"error_type": type(exc).__name__})
            raise
        finally:
            request_id_ctx.reset(token)

    @app.get("/metrics")
    async def prometheus_metrics(request: Request):
        verify_metrics_access(request)
        AI_UPTIME_SECONDS.set(time.monotonic() - _START_TIME)
        return Response(content=generate_latest(AI_REGISTRY), media_type=CONTENT_TYPE_LATEST)
