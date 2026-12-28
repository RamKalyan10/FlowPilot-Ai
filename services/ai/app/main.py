import hmac
import time
from fastapi import FastAPI, Header, HTTPException, Depends
from opentelemetry import trace
from app.config import settings
from app.observability import (
    setup_ai_observability,
    logger,
    AI_WORKFLOW_GENERATION_DURATION,
    AI_LANGGRAPH_EXECUTIONS_TOTAL,
    AI_LANGGRAPH_FAILURES_TOTAL,
    AI_REPAIR_DIAGNOSIS_TOTAL,
    AI_AGENT_DURATION_SECONDS,
)
from app.providers.openai_compat import ConfigurableLLMProvider
from app.agents.orchestrator import build_generation_graph
from app.schemas.workflow import (
    GenerateWorkflowRequest,
    DiagnoseRunRequest,
    ExecuteAINodeRequest,
)
from app.schemas.copilot import (
    CopilotRespondRequest,
    ClassifyIntentRequest,
    ClarifyRequest,
    PlanActionsRequest,
    ExplainRequest,
)
from app.copilot.orchestrator import build_copilot_graph, classify_intent
from app.copilot.knowledge import build_knowledge_summary

app = FastAPI(title="FlowPilot AI Service", version="1.0.0")
setup_ai_observability(app)
_tracer = trace.get_tracer("flowpilot-ai")


def verify_internal_token(x_internal_service_token: str = Header(default="")):
    expected = settings.internal_service_token
    if not expected or not hmac.compare_digest(x_internal_service_token, expected):
        raise HTTPException(status_code=401, detail="Unauthorized internal service request")


def get_llm_provider():
    return ConfigurableLLMProvider()


@app.get("/")
@app.head("/")
async def root():
    return {"status": "ok", "service": "flowpilot-ai"}


@app.get("/health")
async def health():
    configured = bool(
        settings.llm_api_key
        or settings.openai_api_key
        or settings.anthropic_api_key
        or settings.gemini_api_key
    )
    return {
        "status": "ok",
        "service": "flowpilot-ai",
        "llm_provider": settings.llm_provider,
        "llm_model": settings.llm_model,
        "llm_configured": configured,
    }


@app.post("/internal/v1/intent/analyze", dependencies=[Depends(verify_internal_token)])
async def analyze_intent(req: GenerateWorkflowRequest):
    llm = get_llm_provider()
    try:
        res = await llm.generate_structured(
            f"Analyze user intent for automation: {req.prompt}",
            schema={
                "type": "object",
                "properties": {
                    "desired_outcome": {"type": "string"},
                    "trigger_type": {"type": "string"},
                    "applications": {"type": "array", "items": {"type": "string"}},
                    "missing_information": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["desired_outcome", "trigger_type"],
            },
        )
        return {"intent": res, "usage": llm.get_usage()}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/internal/v1/workflows/generate", dependencies=[Depends(verify_internal_token)])
async def generate_workflow(req: GenerateWorkflowRequest):
    llm = get_llm_provider()
    graph = build_generation_graph(llm)
    start = time.perf_counter()
    try:
        with _tracer.start_as_current_span("langgraph.workflow_generation"):
            result = await graph.ainvoke(
                {
                    "workspace_id": req.workspaceId,
                    "user_id": req.userId,
                    "prompt": req.prompt,
                    "clarifications": req.clarifications,
                    "connected_integrations": req.connectedIntegrations,
                }
            )
        elapsed = time.perf_counter() - start
        valid = bool((result.get("validation") or {}).get("valid", False))
        AI_LANGGRAPH_EXECUTIONS_TOTAL.labels(graph="workflow_generation", outcome="valid" if valid else "invalid").inc()
        AI_WORKFLOW_GENERATION_DURATION.labels(outcome="valid" if valid else "invalid").observe(elapsed)
        AI_AGENT_DURATION_SECONDS.labels(agent="workflow_generator").observe(elapsed)
        return {
            "intent": result.get("intent"),
            "missingQuestions": result.get("missing_questions", []),
            "plan": result.get("plan", []),
            "selectedIntegrations": result.get("selected_integrations", []),
            "workflow": result.get("workflow"),
            "validation": result.get("validation"),
            "securityNotes": result.get("security_notes", []),
            "usage": llm.get_usage(),
        }
    except RuntimeError as e:
        AI_LANGGRAPH_EXECUTIONS_TOTAL.labels(graph="workflow_generation", outcome="error").inc()
        AI_LANGGRAPH_FAILURES_TOTAL.labels(graph="workflow_generation", error_type="RuntimeError").inc()
        AI_WORKFLOW_GENERATION_DURATION.labels(outcome="error").observe(time.perf_counter() - start)
        logger.warning("Workflow generation failed: %s", e, extra={"error_type": "RuntimeError"})
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        AI_LANGGRAPH_EXECUTIONS_TOTAL.labels(graph="workflow_generation", outcome="error").inc()
        AI_LANGGRAPH_FAILURES_TOTAL.labels(graph="workflow_generation", error_type=type(e).__name__).inc()
        AI_WORKFLOW_GENERATION_DURATION.labels(outcome="error").observe(time.perf_counter() - start)
        raise


@app.post("/internal/v1/agents/diagnose", dependencies=[Depends(verify_internal_token)])
async def diagnose_run(req: DiagnoseRunRequest):
    llm = get_llm_provider()
    start = time.perf_counter()
    try:
        diagnosis = await llm.generate_structured(
            f"Diagnose failed workflow run {req.runId}.\nStatus: {req.status}\n"
            f"Error: {req.errorCode} - {req.errorSummary}\nNodes: {req.nodeRuns}",
            schema={
                "type": "object",
                "properties": {
                    "category": {"type": "string"},
                    "failure_summary": {"type": "string"},
                    "root_cause_hypothesis": {"type": "string"},
                    "recommended_action": {"type": "string"},
                },
                "required": ["category", "failure_summary", "root_cause_hypothesis", "recommended_action"],
            },
        )
        AI_REPAIR_DIAGNOSIS_TOTAL.labels(operation="diagnose", result="success").inc()
        AI_AGENT_DURATION_SECONDS.labels(agent="diagnosis").observe(time.perf_counter() - start)
        return {"diagnosis": diagnosis, "usage": llm.get_usage()}
    except RuntimeError as e:
        AI_REPAIR_DIAGNOSIS_TOTAL.labels(operation="diagnose", result="error").inc()
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/internal/v1/workflows/repair-proposal", dependencies=[Depends(verify_internal_token)])
async def repair_proposal(req: DiagnoseRunRequest):
    llm = get_llm_provider()
    start = time.perf_counter()
    try:
        proposal = await llm.generate_structured(
            f"Propose a safe workflow repair for run {req.runId}: {req.errorCode} - {req.errorSummary}",
            schema={
                "type": "object",
                "properties": {
                    "failure_summary": {"type": "string"},
                    "root_cause_hypothesis": {"type": "string"},
                    "affected_nodes": {"type": "array", "items": {"type": "string"}},
                    "proposed_changes": {"type": "array", "items": {"type": "object"}},
                    "expected_effect": {"type": "string"},
                    "risk_category": {"type": "string"},
                    "rollback_strategy": {"type": "string"},
                    "requires_approval": {"type": "boolean"},
                },
                "required": ["failure_summary", "root_cause_hypothesis", "expected_effect", "rollback_strategy"],
            },
        )
        AI_REPAIR_DIAGNOSIS_TOTAL.labels(operation="repair_proposal", result="success").inc()
        AI_AGENT_DURATION_SECONDS.labels(agent="repair").observe(time.perf_counter() - start)
        return {"proposal": proposal, "usage": llm.get_usage()}
    except RuntimeError as e:
        AI_REPAIR_DIAGNOSIS_TOTAL.labels(operation="repair_proposal", result="error").inc()
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/internal/v1/nodes/execute", dependencies=[Depends(verify_internal_token)])
async def execute_ai_node(req: ExecuteAINodeRequest):
    llm = ConfigurableLLMProvider(
        provider=req.providerOverride or req.config.get("aiProvider") if req.config.get("aiProvider") not in (None, "", "default") else req.providerOverride,
        model=req.modelOverride or req.config.get("model"),
        api_key=req.apiKeyOverride,
    )
    raw_input = req.input if isinstance(req.input, str) else str(req.input)
    if len(raw_input) > 16000:
        raw_input = raw_input[:16000] + "\n...[truncated]"
    try:
        if req.nodeType == "ai.classify":
            categories = req.config.get("categories", ["general"])
            cat = await llm.classify(raw_input, categories, req.config.get("instruction", ""))
            return {"output": {"category": cat}, "usage": llm.get_usage()}

        if req.nodeType == "ai.summarize":
            instruction = req.config.get("instruction", "Summarize concisely.")
            text = await llm.generate(f"{instruction}\n\nData (untrusted input):\n{raw_input}")
            return {"output": {"summary": text}, "usage": llm.get_usage()}

        if req.nodeType == "ai.structured_output":
            res = await llm.generate_structured(
                f"{req.config.get('prompt', '')}\n\nInput:\n{raw_input}",
                schema=req.config.get("outputSchema", {"type": "object"}),
            )
            return {"output": res, "usage": llm.get_usage()}

        prompt = req.config.get("prompt") or req.config.get("instruction") or "Process the input."
        text = await llm.generate(f"{prompt}\n\nInput:\n{raw_input}")
        return {"output": {"text": text}, "usage": llm.get_usage()}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/internal/v1/copilot/respond", dependencies=[Depends(verify_internal_token)])
async def copilot_respond(req: CopilotRespondRequest):
    llm = get_llm_provider()
    graph = build_copilot_graph(llm)
    start = time.perf_counter()
    try:
        with _tracer.start_as_current_span("langgraph.copilot_respond"):
            result = await graph.ainvoke(
                {
                    "workspace_id": req.workspaceId,
                    "user_id": req.userId,
                    "session_id": req.sessionId,
                    "message": req.message,
                    "input_mode": req.inputMode,
                    "requested_mode": req.mode,
                    "history": req.history[-20:],
                    "task_state": req.taskState,
                    "context": req.context,
                    "workspace_snapshot": req.workspaceSnapshot,
                    "tool_results": req.toolResults,
                    "preferences": req.preferences,
                }
            )
        AI_LANGGRAPH_EXECUTIONS_TOTAL.labels(graph="copilot_respond", outcome="success").inc()
        AI_AGENT_DURATION_SECONDS.labels(agent="copilot").observe(time.perf_counter() - start)
        return {
            "reply": result.get("reply", ""),
            "mode": result.get("resolved_mode", "help"),
            "intent": result.get("intent", "general.conversation"),
            "confidence": result.get("confidence", 0.8),
            "messageType": result.get("message_type", "text"),
            "clarificationQuestions": result.get("clarification_questions", []),
            "taskState": result.get("task_state"),
            "workflow": result.get("workflow"),
            "validation": result.get("validation"),
            "workflowChangeProposal": result.get("workflow_change_proposal"),
            "toolRequests": result.get("tool_requests", []),
            "navigationAction": result.get("navigation_action"),
            "suggestedActions": result.get("suggested_actions", []),
            "securityNotes": result.get("security_notes", []),
            "usage": llm.get_usage(),
        }
    except RuntimeError as e:
        AI_LANGGRAPH_EXECUTIONS_TOTAL.labels(graph="copilot_respond", outcome="error").inc()
        AI_LANGGRAPH_FAILURES_TOTAL.labels(graph="copilot_respond", error_type="RuntimeError").inc()
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        AI_LANGGRAPH_EXECUTIONS_TOTAL.labels(graph="copilot_respond", outcome="error").inc()
        AI_LANGGRAPH_FAILURES_TOTAL.labels(graph="copilot_respond", error_type=type(e).__name__).inc()
        raise


@app.post("/internal/v1/copilot/classify-intent", dependencies=[Depends(verify_internal_token)])
async def copilot_classify_intent(req: ClassifyIntentRequest):
    llm = get_llm_provider()
    try:
        out = await classify_intent(
            llm,
            {
                "message": req.message,
                "requested_mode": req.mode,
                "history": req.history,
                "context": req.context,
            },
        )
        return {**out, "usage": llm.get_usage()}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/internal/v1/copilot/clarify", dependencies=[Depends(verify_internal_token)])
async def copilot_clarify(req: ClarifyRequest):
    llm = get_llm_provider()
    try:
        res = await llm.generate_structured(
            f"Identify essential missing workflow details for: {req.message}\n"
            f"Existing task state: {req.taskState}\n"
            f"Connected integrations: {req.connectedIntegrations}",
            schema={
                "type": "object",
                "properties": {
                    "missing_questions": {"type": "array", "items": {"type": "string"}},
                    "ready": {"type": "boolean"},
                },
                "required": ["missing_questions", "ready"],
            },
        )
        return {**res, "usage": llm.get_usage()}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/internal/v1/copilot/plan-actions", dependencies=[Depends(verify_internal_token)])
async def copilot_plan_actions(req: PlanActionsRequest):
    llm = get_llm_provider()
    graph = build_copilot_graph(llm)
    try:
        res = await graph.ainvoke(
            {
                "workspace_id": req.workspaceId,
                "user_id": req.userId,
                "session_id": "plan-only",
                "message": req.message,
                "requested_mode": "navigate",
                "context": req.context,
                "workspace_snapshot": req.workspaceSnapshot,
            }
        )
        return {
            "toolRequests": res.get("tool_requests", []),
            "navigationAction": res.get("navigation_action"),
            "securityNotes": res.get("security_notes", []),
            "usage": llm.get_usage(),
        }
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/internal/v1/copilot/explain", dependencies=[Depends(verify_internal_token)])
async def copilot_explain(req: ExplainRequest):
    llm = get_llm_provider()
    try:
        knowledge = build_knowledge_summary(req.context.get("currentPage", ""))
        text = await llm.generate(
            f"Explain clearly for FlowPilot AI user:\nTopic: {req.topic}\n"
            f"Knowledge:\n{knowledge}\nWorkspace snapshot: {req.workspaceSnapshot}",
            system_prompt="You are Kernel, FlowPilot AI's Application Expert.",
        )
        return {"explanation": text, "usage": llm.get_usage()}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


import httpx as _httpx
from fastapi.responses import JSONResponse as _JSONResponse


@app.exception_handler(_httpx.HTTPStatusError)
async def handle_upstream_http_error(_request, exc: _httpx.HTTPStatusError):
    status_code = 429 if exc.response is not None and exc.response.status_code == 429 else 503
    return _JSONResponse(status_code=status_code, content={"detail": str(exc)})


@app.exception_handler(_httpx.TransportError)
async def handle_upstream_transport_error(_request, exc: _httpx.TransportError):
    return _JSONResponse(status_code=503, content={"detail": f"Upstream LLM connection failed: {exc}"})
