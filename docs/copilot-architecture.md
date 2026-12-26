# FlowPilot Copilot Architecture

## Overview

FlowPilot Copilot is the multimodal (text + voice) conversational AI assistant, workflow architect, navigation operator, and troubleshooting companion built natively into FlowPilot AI.

Instead of duplicating workflow generation, execution, or integration logic, Copilot layers a stateful conversational orchestrator and a server-verified tool/action-policy system on top of FlowPilot's existing infrastructure:

- **Frontend (`apps/web`)**:
  - `CopilotContextProvider` tracks current route, active workspace, open workflow, selected node, and selected run.
  - `CopilotLauncher` (`Ctrl+K` / `Cmd+K` or floating bottom-right button) and `CopilotPanel` mount globally inside `AppLayout.jsx` across all authenticated pages.
  - `useSpeechRecognition` & `useSpeechSynthesis` provide browser-native SpeechRecognition/SpeechSynthesis behind a clean provider abstraction with explicit voice states (`idle`, `requesting_permission`, `listening`, `transcribing`, `processing`, `speaking`, `interrupted`, `error`).
  - `copilotRoutes.js` maps allowlisted `routeKey` navigation instructions cleanly to React Router paths.
- **Express API (`services/api`)**:
  - `/api/v1/copilot` routes enforce Firebase Auth (`requireAuth`) and workspace RBAC (`requireWorkspaceRole`).
  - `contextBuilder.js` validates client context against real TiDB/MongoDB records without exposing decrypted secrets or trusting client permission claims.
  - `toolRegistry.js` & `toolExecutor.js` expose strictly allowlisted tools reusing existing repositories (`workflowRepo`, `runRepo`, `integrationRepo`, `approvalRepo`, `dashboardRepo`, `scheduleRepo`), `simulateWorkflow`, `validateWorkflowDefinition`, and `oauthService`.
  - `actionPolicy.js` classifies risk (`immediate` vs `confirmation_required`) and persists pending high-risk proposals in `copilot_action_proposals` + `copilot_action_payloads` with expiration and audit logging (`audit_logs`).
  - `copilotService.js` coordinates conversation history, task state, LangGraph AI calls, SSE streaming (`text/event-stream`), automatic workflow draft saving, and versioned workflow modification proposals.
- **Python FastAPI + LangGraph AI Service (`services/ai`)**:
  - `/internal/v1/copilot/*` internal authenticated endpoints (`respond`, `classify-intent`, `clarify`, `plan-actions`, `explain`).
  - `build_copilot_graph(llm)` LangGraph pipeline: Intent Classifier → Mode/Domain Router (`Workflow Architect`, `Navigation Agent`, `Troubleshooting Agent`, `Application Expert Agent`) → Tool Planner & Policy Reviewer → Structured Response Synthesizer.
  - Reuses the existing `build_generation_graph(llm)` and `validate_workflow_json()` so Copilot and `AIGeneratorPage` share one canonical workflow schema and generation engine.
- **Databases**:
  - **TiDB**: `copilot_sessions`, `copilot_action_proposals`, `copilot_user_preferences`, plus existing `audit_logs`, `workflows`, `workflow_runs`, `integrations`, and `approvals`.
  - **MongoDB**: `copilot_messages` (with 90-day TTL), `copilot_task_states`, `copilot_context_snapshots` (with 30-day TTL), `copilot_action_payloads`, and `workflow_memory` (workspace + user scoped).
