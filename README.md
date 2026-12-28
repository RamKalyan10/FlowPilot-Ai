# FlowPilot AI

FlowPilot AI is a production-oriented natural-language AI workflow automation SaaS platform for individuals, developers, and small teams.

**Describe → Generate → Validate → Customize → Simulate → Test → Execute → Monitor → Improve**

## Key Features

- **Natural-Language Workflow Generation**: Multi-agent LangGraph AI service (Orchestrator + Intent, Requirements, Planning, Integration Selection, Generation, Validation, Simulation, Diagnosis, Repair, and Security Review agents).
- **Kernel (Text + Voice Assistant)**: Global context-aware assistant (`Ctrl+K` / `Cmd+K` or floating launcher) supporting Build, Navigate, and Help modes, SpeechRecognition voice input + SpeechSynthesis playback, conversational workflow drafting & editing, execution troubleshooting, allowlisted navigation, and server-verified action confirmation.
- **Visual Workflow Editor**: Interactive node-and-edge canvas powered by `@xyflow/react` with dynamic node configuration, port compatibility, and version history.
- **Deterministic Execution Engine**: BullMQ-backed Node.js worker with formal state machine, idempotency, retries, bounded loops, parallel execution, human approvals, delays, and sub-workflows.
- **Dual-Database Persistence**: TiDB (relational source of truth for users, workspaces, workflows, versions, runs, approvals, outbox) + MongoDB (versioned definitions, execution payloads, traces, encrypted credential vault, LangGraph checkpoints).
- **Real Integrations**: Gmail, GitHub, Google Sheets, Google Calendar, Notion, Webhooks, Discord, Google Drive, and Slack — with OAuth 2.0, AES-256-GCM encrypted credential vault, and honest `not_configured` / connection status reporting.
- **Controlled Autonomy & Security**: Workspace-level RBAC, configurable approval policies, SSRF protection, safe JSON Logic expressions (no `eval`), and isolated Playwright browser automation.

## Technology Stack

- **Frontend**: React 19 + Vite + JavaScript (`.jsx`), Tailwind CSS, shadcn/ui, `@xyflow/react`, Zustand, TanStack Query, React Hook Form, Zod
- **Backend API & Worker**: Node.js + Express, BullMQ + Redis, Firebase Admin SDK
- **AI Service**: Python + FastAPI + LangGraph (provider-independent LLM abstraction)
- **Browser Worker**: Node.js + Playwright (isolated contexts)
- **Databases**: TiDB Cloud (MySQL-compatible) + MongoDB Atlas

## Monorepo Structure

```text
flowpilot-ai/
├── apps/
│   └── web/                  # React + Vite + JavaScript frontend
├── services/
│   ├── api/                  # Express REST API & SSE event stream
│   ├── worker/               # BullMQ execution worker & scheduler
│   ├── browser-worker/       # Isolated Playwright automation worker
│   └── ai/                   # FastAPI + LangGraph multi-agent service
├── packages/
│   └── contracts/            # Shared JSON Schemas, node registry metadata, errors
├── database/
│   ├── tidb/                 # SQL migrations and seeds
│   └── mongodb/              # Collection validators and indexes
├── docs/                     # Architecture, DB, schema, security, deployment docs
├── tests/                    # Integration, e2e, and security tests
└── docker-compose.yml        # Local development infrastructure (Redis, MongoDB, MySQL/TiDB-compat)
```

## Prerequisites

- Node.js >= 22
- Python >= 3.11
- Docker (for local Redis, MongoDB, and MySQL/TiDB-compatible DB) or cloud instances (TiDB Cloud, MongoDB Atlas, Redis)

## Local Setup

1. Copy `.env.example` to `.env` and fill in your credentials (Firebase, TiDB, MongoDB, Redis, LLM provider, OAuth apps).
2. Install JS dependencies:
   ```bash
   npm install
   ```
3. Install Python AI service dependencies:
   ```bash
   cd services/ai
   pip install -e ".[dev]"
   ```
4. Run database migrations:
   ```bash
   npm run db:migrate
   ```
5. Start services in development:
   - API: `npm run dev:api`
   - Worker: `npm run dev:worker`
   - Web: `npm run dev:web`
   - AI Service: `cd services/ai && uvicorn app.main:app --reload --port 8000`
   - Browser Worker: `npm run dev:browser`

## Testing

- Shared contracts: `npm test --workspace=@flowpilot/contracts`
- Backend API & Worker: `npm test --workspace=@flowpilot/api` and `npm test --workspace=@flowpilot/worker`
- Frontend: `npm test --workspace=@flowpilot/web`
- Python AI Service: `cd services/ai && pytest`

## Documentation

- [Architecture](docs/architecture.md)
- [Database Design](docs/database-design.md)
- [Workflow Schema](docs/workflow-schema.md)
- [Execution Engine](docs/execution-engine.md)
- [AI Agents](docs/ai-agents.md)
- [Integrations (All 36 Connectors, OAuth, Databases & Free-Tier Limits)](docs/integrations.md)
- [Integrations Setup Guide (Step-by-Step OAuth & User Connection Walkthrough)](docs/integrations-setup-guide.md)
- [API Reference](docs/api-reference.md)
- [Observability & Monitoring (Prometheus, Grafana, Loki, Tempo, OpenTelemetry)](docs/observability.md)
- [Grafana Dashboards Reference (Command Center, Workflows, AI, BullMQ, Integrations)](docs/grafana-dashboards.md)
- [Security](docs/security.md)
- [Deployment](docs/deployment.md)
- [Copilot Architecture](docs/copilot-architecture.md)
- [Copilot Agents](docs/copilot-agents.md)
- [Copilot API](docs/copilot-api.md)
- [Copilot Tools & Policy](docs/copilot-tools.md)
- [Copilot Voice](docs/copilot-voice.md)
- [Copilot Security](docs/copilot-security.md)
- [Copilot Database](docs/copilot-database.md)
- [Copilot Testing](docs/copilot-testing.md)
