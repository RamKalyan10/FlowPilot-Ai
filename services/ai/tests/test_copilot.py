import pytest
from typing import Any, Dict, List, Optional
from fastapi.testclient import TestClient
from app.main import app
from app.providers.base import LLMProvider
from app.copilot.orchestrator import build_copilot_graph, ALLOWED_ROUTES


class CopilotMockLLM(LLMProvider):
    def __init__(self, scenario: str = "create_ready"):
        self.scenario = scenario

    async def generate(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        temperature: float = 0.2,
        max_tokens: int = 1500,
    ) -> str:
        return "Verified tool synthesis: The last run failed at node drive_upload due to expired credentials."

    async def generate_structured(
        self,
        prompt: str,
        schema: Dict[str, Any],
        system_prompt: Optional[str] = None,
        temperature: float = 0.1,
    ) -> Dict[str, Any]:
        sys = system_prompt or ""
        if "Intent Detection Agent" in sys:
            if self.scenario == "clarify":
                return {"intent": "workflow.create", "mode": "build", "confidence": 0.95}
            if self.scenario == "create_ready":
                return {"intent": "workflow.create", "mode": "build", "confidence": 0.96}
            if self.scenario == "modify":
                return {"intent": "workflow.modify", "mode": "build", "confidence": 0.93}
            if self.scenario == "navigate":
                return {"intent": "navigation.go_to_page", "mode": "navigate", "confidence": 0.97}
            if self.scenario == "troubleshoot":
                return {"intent": "execution.explain", "mode": "help", "confidence": 0.94}
            return {"intent": "help.feature", "mode": "help", "confidence": 0.9}

        if "workflow requirements" in sys:
            if self.scenario == "clarify":
                return {
                    "refined_prompt": "Check GitHub issues and email summary",
                    "desired_outcome": "Summarize GitHub issues via email",
                    "required_providers": ["github", "google"],
                    "collected_details": {},
                    "missing_questions": ["Which GitHub repository should I monitor?"],
                    "ready_for_generation": False,
                }
            return {
                "refined_prompt": "Every day at 9 AM IST fetch open issues from RamKalyan10/FlowPilot-Ai and email summary",
                "desired_outcome": "Daily GitHub issue summary via email",
                "required_providers": ["github", "google"],
                "collected_details": {"repository": "RamKalyan10/FlowPilot-Ai", "issueState": "open"},
                "missing_questions": [],
                "ready_for_generation": True,
            }

        if "Workflow Modification Agent" in sys:
            return {
                "needs_clarification": False,
                "before_summary": "Manual trigger -> List GitHub issues",
                "after_summary": "Manual trigger -> List GitHub issues -> Send Slack message",
                "change_summary": "Added Slack notification step",
                "risk_level": "medium",
                "requires_confirmation": True,
                "modified_workflow": {
                    "schemaVersion": "1.0",
                    "name": "GitHub Monitor",
                    "trigger": {"nodeId": "t1"},
                    "nodes": [
                        {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
                        {"id": "g1", "type": "github.list_issues", "version": 1, "config": {"repository": "RamKalyan10/FlowPilot-Ai", "state": "open"}},
                        {"id": "s1", "type": "slack.send_message", "version": 1, "config": {"channel": "#alerts", "text": "{{nodes.g1.output}}"}},
                    ],
                    "edges": [
                        {"id": "e1", "source": "t1", "sourcePort": "output", "target": "g1", "targetPort": "input"},
                        {"id": "e2", "source": "g1", "sourcePort": "output", "target": "s1", "targetPort": "input"},
                    ],
                    "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
                },
            }

        if "safely navigate and operate" in sys:
            return {
                "reply": "Opening your failed executions.",
                "navigation_action": {
                    "type": "navigate",
                    "routeKey": "executions",
                    "params": {},
                    "query": {"status": "failed"},
                    "reason": "Showing failed runs.",
                },
                "tool_requests": [{"name": "search_runs", "arguments": {"status": "failed"}}],
                "needs_clarification": False,
            }

        if "diagnose real FlowPilot" in sys:
            return {
                "reply": "Inspecting your latest failed run.",
                "run_id_to_inspect": "run-fail-1",
                "tool_requests": [{"name": "diagnose_failed_run", "arguments": {"runId": "run-fail-1"}}],
            }

        if "Intent & Planning Agent" in sys:
            return {
                "desired_outcome": "Daily GitHub issue summary",
                "trigger_type": "trigger.schedule",
                "applications": ["github", "google"],
                "required_actions": ["github.list_issues", "gmail.send_email"],
                "timezone": "Asia/Kolkata",
                "missing_information": [],
                "plan_steps": ["Schedule daily 9am", "Fetch issues", "Send email"],
            }

        if "Planning Agent" in sys:
            return {"steps": ["Schedule daily 9am", "Fetch issues", "Send email"]}

        if "Security Review" in sys:
            return {"security_notes": ["Email send requires workspace approval policy."]}

        # Generation graph final workflow JSON
        return {
            "schemaVersion": "1.0",
            "name": "Daily GitHub Issue Summary",
            "description": "Monitors RamKalyan10/FlowPilot-Ai open issues daily.",
            "trigger": {"nodeId": "t1"},
            "nodes": [
                {"id": "t1", "type": "trigger.schedule", "version": 1, "config": {"cron": "0 9 * * *", "timezone": "Asia/Kolkata"}},
                {"id": "g1", "type": "github.list_issues", "version": 1, "config": {"repository": "RamKalyan10/FlowPilot-Ai", "state": "open"}},
            ],
            "edges": [{"id": "e1", "source": "t1", "sourcePort": "output", "target": "g1", "targetPort": "input"}],
            "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
        }

    async def classify(self, text: str, categories: List[str], guidance: str = "") -> str:
        return categories[0]

    def get_usage(self) -> Dict[str, int]:
        return {"prompt_tokens": 12, "completion_tokens": 24, "calls": 2}


@pytest.mark.asyncio
async def test_copilot_clarification_flow():
    graph = build_copilot_graph(CopilotMockLLM("clarify"))
    res = await graph.ainvoke(
        {
            "workspace_id": "ws-1",
            "user_id": "u-1",
            "session_id": "s-1",
            "message": "Monitor GitHub issues and email me",
            "requested_mode": "auto",
            "workspace_snapshot": {"integrations": [{"provider": "github", "connection_status": "connected"}]},
        }
    )
    assert res["message_type"] == "clarification"
    assert res["clarification_questions"] == ["Which GitHub repository should I monitor?"]
    assert res["task_state"]["generationStatus"] == "collecting_information"


@pytest.mark.asyncio
async def test_copilot_generates_validated_workflow_reusing_generation_graph():
    graph = build_copilot_graph(CopilotMockLLM("create_ready"))
    res = await graph.ainvoke(
        {
            "workspace_id": "ws-1",
            "user_id": "u-1",
            "session_id": "s-1",
            "message": "RamKalyan10/FlowPilot-Ai",
            "requested_mode": "build",
            "task_state": {"taskType": "workflow_creation", "generationStatus": "collecting_information"},
            "workspace_snapshot": {
                "integrations": [
                    {"provider": "github", "connection_status": "connected"},
                    {"provider": "google", "connection_status": "connected"},
                ]
            },
        }
    )
    assert res["message_type"] == "workflow_preview"
    assert res["validation"]["valid"] is True
    assert res["workflow"]["name"] == "Daily GitHub Issue Summary"


@pytest.mark.asyncio
async def test_copilot_workflow_modification_proposal():
    graph = build_copilot_graph(CopilotMockLLM("modify"))
    existing = {
        "schemaVersion": "1.0",
        "name": "GitHub Monitor",
        "trigger": {"nodeId": "t1"},
        "nodes": [
            {"id": "t1", "type": "trigger.manual", "version": 1, "config": {}},
            {"id": "g1", "type": "github.list_issues", "version": 1, "config": {"repository": "RamKalyan10/FlowPilot-Ai"}},
        ],
        "edges": [{"id": "e1", "source": "t1", "sourcePort": "output", "target": "g1", "targetPort": "input"}],
        "settings": {"executionTimeoutSeconds": 300, "errorPolicy": "stop", "maxRetries": 1, "approvalPolicy": "workspace_default"},
    }
    res = await graph.ainvoke(
        {
            "workspace_id": "ws-1",
            "user_id": "u-1",
            "session_id": "s-1",
            "message": "Add a Slack alert after fetching issues",
            "requested_mode": "auto",
            "context": {"currentPage": "editor", "workflowId": "wf-1", "currentWorkflow": existing},
            "workspace_snapshot": {"integrations": []},
        }
    )
    assert res["message_type"] == "workflow_change_proposal"
    assert res["workflow_change_proposal"]["validation"]["valid"] is True
    assert res["workflow_change_proposal"]["requiresConfirmation"] is True


@pytest.mark.asyncio
async def test_copilot_navigation_and_troubleshooting():
    nav_graph = build_copilot_graph(CopilotMockLLM("navigate"))
    nav_res = await nav_graph.ainvoke(
        {
            "workspace_id": "ws-1",
            "user_id": "u-1",
            "session_id": "s-1",
            "message": "Show my failed workflows",
            "requested_mode": "auto",
            "workspace_snapshot": {"recentRuns": [{"id": "run-fail-1", "status": "failed"}]},
        }
    )
    assert nav_res["navigation_action"]["routeKey"] in ALLOWED_ROUTES
    assert nav_res["navigation_action"]["query"] == {"status": "failed"}

    ts_graph = build_copilot_graph(CopilotMockLLM("troubleshoot"))
    ts_res = await ts_graph.ainvoke(
        {
            "workspace_id": "ws-1",
            "user_id": "u-1",
            "session_id": "s-1",
            "message": "Why did my last workflow fail?",
            "requested_mode": "auto",
            "workspace_snapshot": {"recentRuns": [{"id": "run-fail-1", "status": "failed"}]},
        }
    )
    assert ts_res["message_type"] == "troubleshooting"
    assert ts_res["tool_requests"][0]["name"] == "diagnose_failed_run"


def test_internal_copilot_endpoint_requires_service_token():
    client = TestClient(app)
    resp = client.post(
        "/internal/v1/copilot/respond",
        json={"workspaceId": "ws-1", "userId": "u-1", "sessionId": "s-1", "message": "hi"},
    )
    assert resp.status_code == 401


def test_internal_audio_transcribe_enforces_token_and_validates_payload():
    import base64
    from app.config import settings

    client = TestClient(app)
    unauth = client.post(
        "/internal/v1/audio/transcribe",
        json={"audioBase64": base64.b64encode(b"x" * 128).decode("ascii"), "mimeType": "audio/webm"},
    )
    assert unauth.status_code == 401

    if settings.internal_service_token:
        bad_b64 = client.post(
            "/internal/v1/audio/transcribe",
            headers={"X-Internal-Service-Token": settings.internal_service_token},
            json={"audioBase64": "!!!not-base64!!!", "mimeType": "audio/webm"},
        )
        assert bad_b64.status_code == 400
