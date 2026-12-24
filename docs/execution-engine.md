# FlowPilot AI — Deterministic Execution Engine

## State Machine
`queued -> validating -> running -> (waiting_approval | waiting | retrying) -> (completed | failed | cancelled | expired)`

## Key Guarantees
- **Separation from AI**: LangGraph plans workflows; the Node.js BullMQ worker executes validated JSON workflows deterministically.
- **Transactional Outbox**: Run creation and approval resolution insert an `outbox_events` row in the same TiDB transaction as the state change, preventing lost BullMQ dispatches.
- **Idempotency**: BullMQ jobs use deterministic `jobId` keys (`run:<runId>`, `resume:<runId>:<approvalId>`, `runId:delay:nodeId`), and `workflow_runs` enforces unique `(workspace_id, idempotency_key)`.
- **Safe Expressions**: Logic and data nodes use `json-logic-js` and dot-path `{{...}}` interpolation — never `eval()`.
- **SSRF Guard**: Outbound `http.request` nodes resolve DNS and block loopback, private RFC1918 ranges, and cloud metadata endpoints (`169.254.169.254`).
- **Durable Pause/Resume**: `control.delay` schedules a BullMQ delayed job and releases the worker; `control.approval` persists a `pending` approval in TiDB and checkpoints context in MongoDB.
