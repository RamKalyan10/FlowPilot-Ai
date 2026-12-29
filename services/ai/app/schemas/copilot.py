from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class CopilotRespondRequest(BaseModel):
    workspaceId: str
    userId: str
    sessionId: str
    message: str
    inputMode: str = "text"
    mode: str = "auto"
    history: List[Dict[str, Any]] = Field(default_factory=list)
    taskState: Dict[str, Any] = Field(default_factory=dict)
    context: Dict[str, Any] = Field(default_factory=dict)
    workspaceSnapshot: Dict[str, Any] = Field(default_factory=dict)
    toolResults: List[Dict[str, Any]] = Field(default_factory=list)
    preferences: Dict[str, Any] = Field(default_factory=dict)


class ClassifyIntentRequest(BaseModel):
    workspaceId: str
    userId: str
    message: str
    mode: str = "auto"
    history: List[Dict[str, Any]] = Field(default_factory=list)
    context: Dict[str, Any] = Field(default_factory=dict)


class ClarifyRequest(BaseModel):
    workspaceId: str
    userId: str
    message: str
    taskState: Dict[str, Any] = Field(default_factory=dict)
    connectedIntegrations: List[Dict[str, Any]] = Field(default_factory=list)


class PlanActionsRequest(BaseModel):
    workspaceId: str
    userId: str
    message: str
    intent: str
    context: Dict[str, Any] = Field(default_factory=dict)
    workspaceSnapshot: Dict[str, Any] = Field(default_factory=dict)


class ExplainRequest(BaseModel):
    workspaceId: str
    userId: str
    topic: str
    context: Dict[str, Any] = Field(default_factory=dict)
    workspaceSnapshot: Dict[str, Any] = Field(default_factory=dict)


class AudioTranscribeRequest(BaseModel):
    audioBase64: str = Field(..., min_length=1, max_length=2_000_000)
    mimeType: str = "audio/webm"
    language: str = "en"
