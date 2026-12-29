import pytest
from typing import Any, Dict, List, Optional
from app.providers.base import LLMProvider
from app.agents.orchestrator import build_generation_graph
from app.validators.workflow_validator import validate_workflow_json


class MockLLMProvider(LLMProvider):
    async def generate(self, prompt: str, system_prompt: Optional[str] = None, temperature: float = 0.2, max_tokens: int = 1500) -> str:
        return "Mocked summary"

    async def generate_structured(self, prompt: str, schema: Dict[str, Any], system_prompt: Optional[str] = None, temperature: float = 0.1) -> Dict[str, Any]:
        if "Intent" in (system_prompt or ""):
            return {
                "desired_outcome": "Summarize GitHub issues and email them",
                "trigger_type": "trigger.schedule",
                "applications": ["github", "google"],
                "required_actions": ["github.list_issues", "ai.summarize", "gmail.send_email"],
                "timezone": "UTC",
                "missing_information": ["Which repository?"],
            }
        if "Planning Agent" in (system_prompt or ""):
            return {"steps": ["Trigger on schedule", "List GitHub issues", "Summarize with AI", "Send email"]}
        return {
            "schemaVersion": "1.0",
            "name": "Daily GitHub Summary",
            "description": "Summarizes issues",
            "trigger": {"nodeId": "t1"},
            "nodes": [
                {"id": "t1", "type": "trigger.schedule", "version": 1, "config": {"cron": "0 9 * * *", "timezone": "UTC"}},
                {"id": "g1", "type": "github.list_issues", "version": 1, "config": {"repository": "owner/repo", "state": "open"}},
            ],
            "edges": [
                {"id": "e1", "source": "t1", "sourcePort": "output", "target": "g1", "targetPort": "input"}
            ],
            "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
        }

    async def classify(self, text: str, categories: List[str], guidance: str = "") -> str:
        return categories[0]

    def get_usage(self) -> Dict[str, int]:
        return {"prompt_tokens": 10, "completion_tokens": 20, "calls": 3}


@pytest.mark.asyncio
async def test_langgraph_generation_produces_valid_workflow():
    graph = build_generation_graph(MockLLMProvider())
    result = await graph.ainvoke(
        {
            "workspace_id": "ws-1",
            "user_id": "u-1",
            "prompt": "Every morning summarize my GitHub issues",
            "clarifications": {},
            "connected_integrations": [{"provider": "github"}],
        }
    )
    assert result["validation"]["valid"] is True
    assert result["missing_questions"] == ["Which repository?"]
    assert result["selected_integrations"] == ["github"]


def test_deterministic_validator_rejects_cycles():
    cyclic = {
        "schemaVersion": "1.0",
        "name": "Bad",
        "trigger": {"nodeId": "a"},
        "nodes": [
            {"id": "a", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "b", "type": "ai.summarize", "version": 1, "config": {"instruction": "x"}},
        ],
        "edges": [
            {"id": "e1", "source": "a", "sourcePort": "output", "target": "b", "targetPort": "input"},
            {"id": "e2", "source": "b", "sourcePort": "output", "target": "a", "targetPort": "input"},
        ],
        "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
    }
    res = validate_workflow_json(cyclic)
    assert res["valid"] is False
    assert any(e["code"] == "CYCLE_DETECTED" for e in res["errors"])


@pytest.mark.asyncio
async def test_groq_429_falls_back_to_alternate_model(monkeypatch):
    import httpx
    from app.providers.openai_compat import ConfigurableLLMProvider

    called_models = []

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, **kwargs):
            req = httpx.Request("GET", url)
            return httpx.Response(
                200,
                request=req,
                json={"data": [{"id": "whisper-large-v3"}, {"id": "qwen/qwen3.8-27b"}, {"id": "openai/gpt-oss-120b"}]},
            )

        async def post(self, url, **kwargs):
            model = kwargs["json"]["model"]
            called_models.append(model)
            req = httpx.Request("POST", url)
            if model == "openai/gpt-oss-120b":
                return httpx.Response(
                    429,
                    request=req,
                    headers={"Retry-After": "12"},
                    json={"error": {"message": "Rate limit reached for model openai/gpt-oss-120b"}},
                )
            return httpx.Response(
                200,
                request=req,
                json={
                    "choices": [{"message": {"content": "Fallback succeeded"}}],
                    "usage": {"prompt_tokens": 5, "completion_tokens": 3},
                },
            )

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    ConfigurableLLMProvider._discovered_models_cache.clear()
    provider = ConfigurableLLMProvider(
        provider="openai",
        model="openai/gpt-oss-120b",
        api_key="test-key",
        base_url="https://api.groq.com/openai/v1",
    )
    out = await provider.generate("hello")
    assert out == "Fallback succeeded"
    assert called_models == ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]


def test_upstream_429_returns_429_json_not_500(monkeypatch):
    import httpx
    from fastapi.testclient import TestClient
    import app.main as main_mod

    class Always429LLM(MockLLMProvider):
        async def generate_structured(self, *args, **kwargs):
            req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
            resp = httpx.Response(
                429,
                request=req,
                json={"error": {"message": "Rate limit reached"}},
            )
            raise httpx.HTTPStatusError("HTTP 429 from openai: Rate limit reached", request=req, response=resp)

    monkeypatch.setattr(main_mod, "get_llm_provider", lambda *a, **k: Always429LLM())
    monkeypatch.setattr(main_mod.settings, "internal_service_token", "test-token")
    client = TestClient(main_mod.app)
    resp = client.post(
        "/internal/v1/copilot/respond",
        headers={"X-Internal-Service-Token": "test-token"},
        json={"workspaceId": "ws-1", "userId": "u-1", "sessionId": "s-1", "message": "create workflow"},
    )
    assert resp.status_code == 429
    assert "Rate limit reached" in resp.json()["detail"]


def test_validator_catches_missing_required_node_config_fields():
    invalid_wf = {
        "schemaVersion": "1.0",
        "name": "Missing messageId",
        "trigger": {"nodeId": "t1"},
        "nodes": [
            {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "read_email", "type": "gmail.read_message", "version": 1, "config": {}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "sourcePort": "output", "target": "read_email", "targetPort": "input"}
        ],
        "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
    }
    res = validate_workflow_json(invalid_wf)
    assert res["valid"] is False
    assert any(
        e["code"] == "INVALID_NODE_CONFIG" and "messageId" in e["message"]
        for e in res["errors"]
    )


def test_normalize_workflow_infers_gmail_message_id_and_docs_title():
    from app.agents.orchestrator import _normalize_workflow

    wf = {
        "schemaVersion": "1.0",
        "name": "Daily Email Summary Report",
        "trigger": {"nodeId": "sched"},
        "nodes": [
            {"id": "sched", "type": "trigger.schedule", "version": 1, "config": {"cron": "45 14 * * *", "timezone": "Asia/Kolkata"}},
            {"id": "list_emails", "type": "gmail.list_messages", "version": 1, "config": {"query": "newer_than:1d"}},
            {"id": "read_email", "type": "gmail.read_message", "version": 1, "config": {}},
            {"id": "make_doc", "type": "docs.create_document", "version": 1, "config": {"body": "{{nodes.read_email.output}}"}},
        ],
        "edges": [
            {"id": "e1", "source": "sched", "sourcePort": "output", "target": "list_emails", "targetPort": "input"},
            {"id": "e2", "source": "list_emails", "sourcePort": "output", "target": "read_email", "targetPort": "input"},
            {"id": "e3", "source": "read_email", "sourcePort": "output", "target": "make_doc", "targetPort": "input"},
        ],
    }
    normalized = _normalize_workflow(wf)
    read_node = next(n for n in normalized["nodes"] if n["id"] == "read_email")
    doc_node = next(n for n in normalized["nodes"] if n["id"] == "make_doc")
    assert read_node["config"]["messageId"] == "{{nodes.list_emails.output.messages[0].id}}"
    assert doc_node["config"]["title"] == "Daily Email Summary Report"
    assert doc_node["config"]["content"] == "{{nodes.read_email.output}}"
    assert validate_workflow_json(normalized)["valid"] is True


def test_validator_rejects_invalid_output_port_on_logic_loop():
    bad_loop = {
        "schemaVersion": "1.0",
        "name": "Bad Loop Port",
        "trigger": {"nodeId": "t1"},
        "nodes": [
            {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "loop-emails", "type": "logic.loop", "version": 1, "config": {"itemsPath": "nodes.t1.output", "maxIterations": 10}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "sourcePort": "output", "target": "loop-emails", "targetPort": "input"},
            {"id": "e2", "source": "loop-emails", "sourcePort": "output", "target": "t1", "targetPort": "input"},
        ],
        "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
    }
    res = validate_workflow_json(bad_loop)
    assert res["valid"] is False
    assert any(e["code"] == "INVALID_SOURCE_PORT" and "logic.loop" in e["message"] for e in res["errors"])


def test_validator_rejects_out_of_range_max_results_and_normalizer_clamps():
    from app.agents.orchestrator import _normalize_workflow

    over_limit = {
        "schemaVersion": "1.0",
        "name": "Gmail Over Limit",
        "trigger": {"nodeId": "t1"},
        "nodes": [
            {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "list_emails", "type": "gmail.list_messages", "version": 1, "config": {"query": "newer_than:1d", "maxResults": 500}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "sourcePort": "output", "target": "list_emails", "targetPort": "input"},
        ],
        "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
    }
    res = validate_workflow_json(over_limit)
    assert res["valid"] is False
    assert any(e["code"] == "INVALID_NODE_CONFIG" and "maxResults" in e["path"] for e in res["errors"])

    clamped = _normalize_workflow(over_limit)
    list_node = next(n for n in clamped["nodes"] if n["id"] == "list_emails")
    assert list_node["config"]["maxResults"] == 100
    assert validate_workflow_json(clamped)["valid"] is True


def test_validator_accepts_google_doc_group_mailing_and_valid_loop_ports():
    wf = {
        "schemaVersion": "1.0",
        "name": "Email Team from Google Doc",
        "trigger": {"nodeId": "t1"},
        "nodes": [
            {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "read_doc", "type": "docs.get_document", "version": 1, "config": {"documentId": "Team Mailing List"}},
            {"id": "loop_emails", "type": "logic.loop", "version": 1, "config": {"itemsPath": "nodes.read_doc.output.emails", "maxIterations": 50}},
            {"id": "mail_member", "type": "gmail.send_email", "version": 1, "config": {"to": "{{loop.item}}", "subject": "Update", "body": "Hi"}},
            {"id": "batch_mail", "type": "gmail.send_email", "version": 1, "config": {"to": ["a@b.com", "c@d.com"], "sendMode": "individual", "subject": "Batch", "body": "Hi"}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "sourcePort": "output", "target": "read_doc", "targetPort": "input"},
            {"id": "e2", "source": "read_doc", "sourcePort": "output", "target": "loop_emails", "targetPort": "input"},
            {"id": "e3", "source": "loop_emails", "sourcePort": "item", "target": "mail_member", "targetPort": "input"},
            {"id": "e4", "source": "loop_emails", "sourcePort": "done", "target": "batch_mail", "targetPort": "input"},
        ],
        "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
    }
    res = validate_workflow_json(wf)
    assert res["valid"] is True


def test_normalize_workflow_repairs_loop_items_path_and_ports():
    from app.agents.orchestrator import _normalize_workflow

    wf = {
        "schemaVersion": "1.0",
        "name": "Loop Auto Repair",
        "trigger": {"nodeId": "t1"},
        "nodes": [
            {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "list_emails", "type": "gmail.list_messages", "version": 1, "config": {"query": "newer_than:1d"}},
            {"id": "loop_emails", "type": "logic.loop", "version": 1, "config": {}},
            {"id": "mail1", "type": "gmail.send_email", "version": 1, "config": {"to": "a@b.com", "subject": "S", "body": "B"}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "sourcePort": "output", "target": "list_emails", "targetPort": "input"},
            {"id": "e2", "source": "list_emails", "sourcePort": "output", "target": "loop_emails", "targetPort": "input"},
            {"id": "e3", "source": "loop_emails", "sourcePort": "output", "target": "mail1", "targetPort": "input"},
        ],
    }
    normalized = _normalize_workflow(wf)
    loop_node = next(n for n in normalized["nodes"] if n["id"] == "loop_emails")
    assert loop_node["config"]["itemsPath"] == "nodes.list_emails.output.messages"
    loop_edge = next(e for e in normalized["edges"] if e["id"] == "e3")
    assert loop_edge["sourcePort"] == "item"
    assert validate_workflow_json(normalized)["valid"] is True
