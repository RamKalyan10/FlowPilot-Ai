# FlowPilot AI — System Architecture

## 1. Architectural Overview

FlowPilot AI is a modular monorepo composed of five primary runtime components backed by TiDB (relational source of truth), MongoDB (document & checkpoint store), Redis (BullMQ job coordination), and Firebase Authentication.

```text
+-------------------+       HTTPS / SSE       +-----------------------+
|   apps/web        | <---------------------> |   services/api        |
| (React + Vite JS) |   Firebase ID Token     | (Express REST + SSE)  |
+-------------------+                         +-----------+-----------+
                                                          |
                          +-------------------------------+-------------------------------+
                          |                               |                               |
                          v                               v                               v
              +-----------------------+       +-----------------------+       +-----------------------+
              |      TiDB Cloud       |       |     MongoDB Atlas     |       |     Redis (BullMQ)    |
              | (Relational Metadata, |       | (Definitions, Runs,   |       |  (Job Queues, Delays, |
              |  Outbox, Approvals)   |       |  Vault, Checkpoints)  |       |   Retries, Pub/Sub)   |
              +-----------------------+       +-----------------------+       +-----------+-----------+
                          ^                               ^                               |
                          |                               |                               v
                          |                               |                   +-----------------------+
                          +-------------------------------+-------------------|   services/worker     |
                          |                               |                   | (Execution Engine +   |
                          |                               |                   |  Scheduler)           |
                          |                               |                   +-----------+-----------+
                          |                               |                               |
              +-----------+-----------+                   |                   +-----------+-----------+
              |     services/ai       | <-----------------+                   | services/browser-     |
              | (FastAPI + LangGraph) |   Internal Auth Token                 | worker (Playwright)   |
              +-----------------------+                                       +-----------------------+
```

## 2. Service Boundaries

### A. `apps/web` (Frontend Application)
- **Technology**: React, Vite, JavaScript (`.jsx`), Tailwind CSS, shadcn/ui, `@xyflow/react`, Zustand, TanStack Query.
- **Responsibilities**: Authentication UI, workspace onboarding, dashboard, natural-language workflow generator, visual workflow editor, integration hub, execution monitor (SSE), approval center, analytics, and settings.
- **Boundary Rule**: Never executes workflow nodes directly, never accesses databases directly, and never stores OAuth tokens or secrets in `localStorage`.

### B. `services/api` (Express API Service)
- **Responsibilities**:
  - Verifies Firebase ID tokens via Firebase Admin SDK.
  - Enforces workspace-level RBAC (`owner`, `admin`, `editor`, `viewer`) on every workspace-scoped endpoint.
  - Manages workflow CRUD, immutable versioning, validation, simulation, test/live execution requests, approvals, schedules, notifications, and webhook ingestion.
  - Streams live execution events to the frontend via Server-Sent Events (SSE).
  - Acts as the sole gateway to `services/ai` via authenticated internal HTTP calls (`X-Internal-Service-Token`).

### C. `services/worker` (Execution Engine & Scheduler)
- **Responsibilities**:
  - Consumes jobs from BullMQ (`workflow-runs`, `node-executions`, `scheduler-ticks`, `outbox-relay`).
  - Executes validated workflow graphs deterministically using the Node Registry.
  - Manages sequential execution, branching (`IF/ELSE`, `Switch`), bounded loops, controlled parallelism, delays/waits, sub-workflows, and durable human approvals.
  - Resolves encrypted integration credentials from MongoDB `credential_vault` at execution time only.
  - Runs the Scheduler loop: loads due schedules from TiDB, dispatches runs idempotently, updates `next_fire_at`, and recovers overdue schedules.

### D. `services/ai` (Python AI Service)
- **Technology**: Python, FastAPI, LangGraph, provider-independent `LLMProvider` abstraction.
- **Responsibilities**:
  - Multi-agent LangGraph topology: Orchestrator, Intent Analysis, Requirements/Clarification, Planning, Integration Selection, Workflow Generation, Validation, Simulation, Failure Diagnosis, Repair Proposal, and Security Review.
  - Persists thread-scoped checkpoints and workspace-scoped workflow memory in MongoDB.
- **Boundary Rule**: Never executes production side effects directly and never receives raw OAuth tokens or decrypted credentials.

### E. `services/browser-worker` (Playwright Automation Worker)
- **Responsibilities**:
  - Executes browser automation nodes (`open_page`, `click`, `fill`, `select`, `extract_text`, `screenshot`, `wait_for_selector`, `navigate`) inside isolated Playwright browser contexts.
  - Enforces SSRF protection (blocks localhost, private CIDRs, cloud metadata IPs), domain allowlists, download restrictions, and execution timeouts.

### F. `packages/contracts` (Shared Contracts)
- Single source of truth for:
  - Workflow JSON Schema (`workflow.schema.json`)
  - Node Registry metadata & port definitions
  - API error codes and event schemas
  - Deterministic graph & schema validator used by API, Worker, and tested against Python AI service.

## 3. Core Request & Execution Flows

1. **Workflow Save & Versioning**:
   - Client submits workflow JSON -> API validates against `packages/contracts` -> writes immutable `workflow_definitions` doc to MongoDB -> verifies SHA-256 hash -> commits `workflows` + `workflow_versions` in TiDB.
2. **Execution Lifecycle**:
   - Trigger (Manual, Schedule, Webhook, App Event) -> API/Scheduler creates `workflow_runs` row (`queued`) + `outbox_events` row in a single TiDB transaction -> Outbox relay enqueues job ID to BullMQ -> Worker transitions run `queued -> validating -> running` -> executes nodes -> persists `node_runs` (TiDB) + `node_execution_records` & `execution_events` (MongoDB) -> publishes Redis Pub/Sub event -> API SSE streams to UI.
3. **Human Approval Pause/Resume**:
   - Worker encounters risky action requiring approval -> creates `approvals` record in TiDB (`pending`) -> transitions `workflow_runs` to `waiting_approval` -> worker releases job cleanly -> User approves via API -> TiDB updates `approvals` (`approved`) + inserts `outbox_events` (`run.resume`) -> Worker resumes execution from checkpoint.
