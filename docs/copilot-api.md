# FlowPilot Copilot API Reference

## Public Authenticated API (`/api/v1/copilot`)

All routes require Firebase ID token verification (`requireAuth`) and workspace RBAC (`requireWorkspaceRole`).

- `POST /api/v1/copilot/sessions` — Create a new conversation session (`{ title?, mode? }`).
- `GET /api/v1/copilot/sessions` — List active sessions scoped to `(workspaceId, userId)`.
- `GET /api/v1/copilot/sessions/:sessionId` — Retrieve session metadata, message history, task state, and proposals.
- `DELETE /api/v1/copilot/sessions/:sessionId` — Soft-delete session and purge associated MongoDB messages, task states, snapshots, and action payloads.
- `POST /api/v1/copilot/sessions/:sessionId/messages` — Send a text or voice-transcribed message (`{ message, inputMode?, mode?, context? }`). Supports `Accept: text/event-stream` (`status`, `result`, `error` SSE events) and JSON fallback.
- `POST /api/v1/copilot/sessions/:sessionId/actions/:actionId/confirm` — Server-verified idempotent confirmation and execution of a pending action proposal.
- `POST /api/v1/copilot/sessions/:sessionId/actions/:actionId/cancel` — Cancel a pending action proposal.
- `GET /api/v1/copilot/preferences` / `PATCH /api/v1/copilot/preferences` — Read and update voice, language, speech rate, mode, verbosity, and retention settings.
- `DELETE /api/v1/copilot/memory` — Clear persistent workflow/task memory for `(workspaceId, userId)`.

## Internal AI Service API (`services/ai/app/main.py`)

Protected by `X-Internal-Service-Token` (`verify_internal_token`):

- `POST /internal/v1/copilot/respond`
- `POST /internal/v1/copilot/classify-intent`
- `POST /internal/v1/copilot/clarify`
- `POST /internal/v1/copilot/plan-actions`
- `POST /internal/v1/copilot/explain`
