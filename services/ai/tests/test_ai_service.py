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
