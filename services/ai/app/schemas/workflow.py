from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class IntentAnalysis(BaseModel):
    desired_outcome: str
    trigger_type: str = "trigger.manual"
    applications: List[str] = Field(default_factory=list)
    required_actions: List[str] = Field(default_factory=list)
    frequency: Optional[str] = None
    timezone: str = "UTC"
    missing_information: List[str] = Field(default_factory=list)


class RepairProposal(BaseModel):
    failure_summary: str
    root_cause_hypothesis: str
    affected_nodes: List[str] = Field(default_factory=list)
    proposed_changes: List[Dict[str, Any]] = Field(default_factory=list)
    expected_effect: str
    risk_category: str = "write"
    rollback_strategy: str
    requires_approval: bool = True


class GenerateWorkflowRequest(BaseModel):
    workspaceId: str
    userId: str
    prompt: str
    sessionId: Optional[str] = None
    clarifications: Dict[str, Any] = Field(default_factory=dict)
    connectedIntegrations: List[Dict[str, Any]] = Field(default_factory=list)


class DiagnoseRunRequest(BaseModel):
    runId: str
    workflowId: str
    workspaceId: str
    status: str
    errorCode: Optional[str] = None
    errorSummary: Optional[str] = None
    nodeRuns: List[Dict[str, Any]] = Field(default_factory=list)


class ExecuteAINodeRequest(BaseModel):
    nodeType: str
    config: Dict[str, Any] = Field(default_factory=dict)
    input: Any = None
    workspaceId: str
    runId: str
    providerOverride: Optional[str] = None
    modelOverride: Optional[str] = None
    apiKeyOverride: Optional[str] = None
