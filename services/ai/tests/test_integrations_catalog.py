from app.validators.workflow_validator import load_catalog_snapshot, validate_workflow_json
from app.providers.openai_compat import ConfigurableLLMProvider


def test_catalog_snapshot_contains_34_providers():
    snap = load_catalog_snapshot()
    providers = {p["provider"] for p in snap.get("providers", [])}
    assert len(providers) == 34
    assert {"telegram", "hubspot", "postgresql", "google_cloud_storage", "tally", "zoho_books", "google_gemini", "groq"}.issubset(providers)


def test_validator_accepts_new_integration_nodes_and_rejects_unknown():
    wf = {
        "schemaVersion": "1.0",
        "name": "Tally to HubSpot and Telegram",
        "trigger": {"nodeId": "t1"},
        "nodes": [
            {"id": "t1", "type": "trigger.app_event", "version": 1, "config": {"provider": "tally", "eventType": "tally.form_submitted"}},
            {"id": "h1", "type": "hubspot.search_objects", "version": 1, "config": {"objectType": "contacts", "query": "a@b.com"}},
            {"id": "m1", "type": "telegram.send_message", "version": 1, "config": {"chatId": "101", "text": "Synced contact"}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "sourcePort": "output", "target": "h1", "targetPort": "input"},
            {"id": "e2", "source": "h1", "sourcePort": "output", "target": "m1", "targetPort": "input"},
        ],
        "settings": {"executionTimeoutSeconds": 900, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
    }
    assert validate_workflow_json(wf)["valid"] is True

    bad_wf = {
        **wf,
        "nodes": [
            {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "x1", "type": "nonexistent.fake_action", "version": 1, "config": {}},
        ],
        "edges": [{"id": "e1", "source": "t1", "sourcePort": "output", "target": "x1", "targetPort": "input"}],
    }
    res = validate_workflow_json(bad_wf)
    assert res["valid"] is False
    assert any(e["code"] == "UNKNOWN_NODE_TYPE" for e in res["errors"])


def test_llm_provider_supports_groq_and_gemini_overrides():
    groq = ConfigurableLLMProvider(provider="groq", api_key="gsk_test")
    assert groq.provider == "groq"
    assert groq.base_url_override == "https://api.groq.com/openai/v1"

    gemini = ConfigurableLLMProvider(provider="google_gemini", api_key="AIza_test")
    assert gemini.provider == "gemini"
