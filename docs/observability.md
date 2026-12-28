# FlowPilot AI — Production Observability & Monitoring Guide

FlowPilot AI implements a complete five-pillar observability stack designed for multi-service distributed workflows across React (Vercel), Express API, BullMQ Worker, Playwright Browser Worker, and Python FastAPI / LangGraph AI Service (Railway or local development).

---

## 1. Monitoring Components Overview

| Tool | Port (Local) | Purpose |
|---|---|---|
| **Prometheus** | `http://127.0.0.1:9090` | Time-series metrics scraping (`/metrics`) + alert rule evaluation (`alert-rules.yml`). |
| **Grafana** | `http://127.0.0.1:3001` | Unified dashboards, PromQL/LogQL/TraceQL visualization, and alert routing. |
| **Loki** | `http://127.0.0.1:3100` | Centralized structured JSON log aggregation correlated with `trace_id` and `request_id`. |
| **Grafana Alloy** | `12345` (internal) | Modern OpenTelemetry-compatible log collector tailing `logs/*.log` and Docker container logs into Loki. |
| **Grafana Tempo** | `3200` (UI/API), `4317` (gRPC), `4318` (OTLP HTTP) | Distributed tracing backend correlating frontend requests through API, AI, BullMQ, Worker, and Playwright. |
| **Node Exporter** | `9100` (internal) | Host CPU, memory, filesystem disk, and network interface metrics. |
| **Redis Exporter** | `9121` (internal) | Redis memory, connected clients, and command throughput metrics. |

---

## 2. Architecture & Distributed Correlation

```text
React Web (web-vitals + ErrorBoundary -> POST /api/v1/telemetry/web)
   │
   ▼  HTTP + W3C traceparent + X-Correlation-Id
Express API (:4000)  ─── /metrics (prom-client) ──▶ Prometheus
   │  ├── OTLP HTTP ──────────────────────────────▶ Tempo (:4318)
   │  ├── Pino JSON logs (trace_id, request_id) ──▶ Alloy ──▶ Loki (:3100)
   │  ├── POST + traceparent ──▶ FastAPI AI (:8000)
   │  │                            ├── /metrics ──▶ Prometheus
   │  │                            ├── OTLP HTTP ─▶ Tempo
   │  │                            └── JSON logs ─▶ Loki
   │  └── outbox_events (payload_json.traceContext)
   ▼
BullMQ Queue (Redis :6379) ──▶ Node.js Worker (:9102/metrics)
                                 ├── workflowEngine + integration executors
                                 ├── POST + traceparent ─▶ Browser Worker (:4100/metrics)
                                 └── OTLP HTTP ─────────▶ Tempo
```

**Trace propagation across async queues:** When a workflow run is triggered in [runRepo.js](../services/api/src/repositories/runRepo.js), the Express API injects the active W3C `traceContext` (`traceparent` / `tracestate`) into `outbox_events`. The worker scheduler ([outboxAndScheduler.js](../services/worker/src/scheduler/outboxAndScheduler.js)) passes `traceContext` into BullMQ, and [services/worker/src/index.js](../services/worker/src/index.js) extracts that context via `withExtractedSpan` so the entire workflow execution, every node, integration call, AI step, and Playwright action shares one `trace_id`.

---

## 3. Running Monitoring Locally

### Step 1: Configure `.env`

Ensure your root `.env` sets a metrics scrape token (and optionally `LOG_FILE_ENABLED=true` so Grafana Alloy tails native Windows/macOS host processes in `logs/`):

```env
METRICS_AUTH_TOKEN=change-me-to-a-metrics-scrape-token
LOG_FILE_ENABLED=true
OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD=change-me-grafana-admin
```

### Step 2: Start Core App Infrastructure & Monitoring Stack

```bash
# Start Redis, MongoDB, TiDB
docker compose up -d

# Start Prometheus, Grafana, Loki, Tempo, Alloy, Node Exporter, Redis Exporter
docker compose -f docker-compose.monitoring.yml up -d
```

### Step 3: Start FlowPilot Services

```bash
npm run dev:api
npm run dev:worker
npm run dev:web
npm run dev:browser
cd services/ai && .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Accessing Local Monitoring UIs

- **Grafana:** [http://127.0.0.1:3001](http://127.0.0.1:3001) (Sign in with `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD`; dashboards load automatically inside the **FlowPilot AI** folder).
- **Prometheus:** [http://127.0.0.1:9090](http://127.0.0.1:9090) (Check **Status → Targets** to confirm all scrape targets are `UP`).
- **Loki / Tempo:** Accessed directly via **Grafana → Explore** (selecting **Loki** or **Tempo** datasources). All ports bind to `127.0.0.1` only.

### Stopping Monitoring Without Stopping FlowPilot

```bash
docker compose -f docker-compose.monitoring.yml down
```

*(Named volumes `prometheus_data`, `grafana_data`, `loki_data`, `tempo_data`, `alloy_data` preserve history. Pass `-v` only if you want to wipe monitoring history.)*

---

## 4. Provisioned Dashboards

All 6 dashboards are version-controlled under [monitoring/grafana/dashboards](../monitoring/grafana/dashboards):

1. **01 - FlowPilot Application Overview** (`01-flowpilot-overview.json`): API/AI/Worker availability, RPS, 4xx/5xx error rates, p95/p99 latency, CPU/memory, Web Vitals p75 (`LCP`, `INP`, `TTFB`), and live error log stream.
2. **02 - Workflow Execution Analytics** (`02-workflow-execution-analytics.json`): 24h runs, active runs, success/failure %, average/p95 workflow duration, top failure error codes, node p95 latency, and retry frequencies.
3. **03 - AI Service Monitoring** (`03-ai-service-monitoring.json`): AI RPS, success rate, model invocation counts, average/p95 LLM latency, actual input/output token consumption (only when reported by upstream providers), LangGraph failures, and diagnosis/repair counts.
4. **04 - Queue and Worker Monitoring** (`04-queue-worker-monitoring.json`): BullMQ waiting/active/delayed job counts, completed/failed/stalled rates, job duration, Playwright p95 latency, and worker uptime/resources.
5. **05 - Integrations Monitoring** (`05-integrations-monitoring.json`): Calls by provider, success/failure rate, p95 API latency, auth errors, and rate-limit (`429`) counts.
6. **06 - Infrastructure Monitoring** (`06-infrastructure-monitoring.json`): Host CPU/RAM/disk/network (Node Exporter), Redis memory/clients/commands (Redis Exporter), and application-level dependency probes (`TiDB / PostgreSQL`, `MongoDB Atlas`) clearly distinguished from direct OS exporters.

---

## 5. Useful PromQL & LogQL Queries

### PromQL Examples

```promql
# API p95 request latency
histogram_quantile(0.95, sum(rate(flowpilot_http_request_duration_seconds_bucket[5m])) by (le))

# Workflow failure rate percentage
100 * sum(rate(flowpilot_workflow_runs_total{status="failed"}[15m])) / clamp_min(sum(rate(flowpilot_workflow_runs_total[15m])), 0.001)

# Top slow workflow nodes (p95 seconds)
topk(5, histogram_quantile(0.95, sum(rate(flowpilot_node_duration_seconds_bucket[15m])) by (le, node_type)))

# Integration rate-limit errors by provider
sum by (provider) (increase(flowpilot_integration_errors_total{error_type="rate_limit"}[1h]))

# AI input vs output tokens per minute
sum by (token_type) (rate(flowpilot_ai_tokens_total{token_type=~"input|output"}[5m])) * 60
```

### LogQL Examples (Grafana Explore → Loki)

```logql
# All errors across every FlowPilot service
{service=~"flowpilot-.*", log_level="ERROR"}

# Trace every log entry for a single distributed workflow execution
{service=~"flowpilot-.*"} | json | trace_id="<32-char-trace-id>"

# Filter API logs by request correlation ID
{service="flowpilot-api"} | json | request_id="<uuid-correlation-id>"

# Search failed BullMQ jobs cleanly
{service="flowpilot-worker", log_level="ERROR"} | json | error_type!=""
```

---

## 6. Debugging a Failed Workflow (Traces + Logs)

1. Open **Dashboard 02 - Workflow Execution Analytics** to see which `error_code` or `node_type` spiked.
2. In **Grafana → Explore → Loki**, query `{service="flowpilot-worker", log_level="ERROR"}` to locate the failed run log line.
3. Click the **TraceID** derived link next to `trace_id` inside the log line — Grafana automatically jumps to **Tempo** showing the end-to-end waterfall (`API → BullMQ Worker → workflow.node.execute → Provider API / AI / Playwright`).
4. Conversely, from any slow or errored trace inside **Tempo**, click **Logs for this span** (`tracesToLogsV2`) to pull matching logs across all services filtered by `trace_id`.

---

## 7. Security Controls & Label Cardinality

- **Protected `/metrics` endpoints:** API (`4000`), AI (`8000`), Worker (`9102`), and Browser Worker (`4100`) require `Authorization: Bearer <METRICS_AUTH_TOKEN>` (or `X-Metrics-Token`). When `NODE_ENV=production` or `ENVIRONMENT=production` and `METRICS_AUTH_TOKEN` is unset, `/metrics` fails closed (`503`).
- **Low-cardinality labels only:** Metric labels never contain `userId`, `workspaceId`, `workflowId`, `runId`, raw emails, or prompts. Route parameters are sanitized (`:id`).
- **Secret redaction:** Both Pino loggers (API/Worker) and Python's `StructuredJsonFormatter` redact Bearer tokens, API keys, passwords, cookies, and OAuth secrets before writing logs.
- **Frontend privacy:** [apps/web/src/observability/telemetry.js](../apps/web/src/observability/telemetry.js) tracks Web Vitals and sanitized errors only — form inputs, workflow prompts, and credentials are never collected or sent.

---

## 8. Alerting Setup

Prometheus alert rules live in [monitoring/prometheus/alert-rules.yml](../monitoring/prometheus/alert-rules.yml). Grafana contact point provisioning lives in [monitoring/grafana/provisioning/alerting/alerting.yml](../monitoring/grafana/provisioning/alerting/alerting.yml).

To route alerts to Slack, PagerDuty, or Email in production:
1. Set `GF_ALERT_WEBHOOK_URL` (or configure an SMTP relay in Grafana `GF_SMTP_*` environment variables) — never commit webhook URLs or SMTP passwords into git.
2. Or configure Alertmanager / Grafana Cloud IRM notification policies directly in Grafana UI.

---

## 9. Production Deployment (Vercel + Railway)

Because FlowPilot's frontend is hosted on **Vercel** and backend services run on **Railway**, a local laptop Prometheus container cannot scrape Railway internal hosts. Choose one of the two supported architectures below:

### Option A: Grafana Cloud (Recommended Managed LGTM Stack)

**Verified Grafana Cloud Free Tier Allowances:**
- **Metrics (Mimir / Prometheus):** Up to **10,000 active series**, **14-day retention** (hard cap; unused/dropped past limit).
- **Logs (Loki):** **50 GB/month ingestion**, **14-day retention**.
- **Traces (Tempo):** **50 GB/month ingestion**, **14-day retention**.
- **Users:** Up to **3 active users** (Pro plan starts at \$19/month base + usage if you exceed free caps).

**Setup Steps:**
1. Create a free stack at [grafana.com](https://grafana.com/) and open **Connections → Add new connection → OpenTelemetry (OTLP)** to copy:
   - OTLP Gateway URL (e.g., `https://otlp-gateway-prod-us-east-0.grafana.net/otlp`)
   - Basic Auth header (`Authorization=Basic <base64(instanceId:apiToken)>`)
2. In **Railway → Shared Variables** (shared by API, Worker, Browser Worker, and AI services), configure:
   ```env
   OTEL_ENABLED=true
   OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-<region>.grafana.net/otlp
   OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <your-base64-token>
   METRICS_AUTH_TOKEN=<strong-random-32byte-hex>
   APP_VERSION=1.0.0
   ```
3. Run a lightweight **Grafana Alloy** (or Prometheus agent) sidecar container on Railway private networking (`railway.internal`) to:
   - Scrape `http://api.railway.internal:4000/metrics`, `http://worker.railway.internal:9102/metrics`, `http://ai.railway.internal:8000/metrics` using `Bearer ${METRICS_AUTH_TOKEN}` (without ever exposing `/metrics` publicly!).
   - Remote-write metrics to Grafana Cloud Prometheus endpoint (`PROMETHEUS_REMOTE_WRITE_URL`) and forward logs to `LOKI_PUSH_URL`.
4. Import the 6 JSON files from `monitoring/grafana/dashboards/` into your Grafana Cloud folder.
5. Frontend telemetry (`apps/web`) automatically sends Web Vitals & sanitized JS errors through Vercel → Railway Express `POST /api/v1/telemetry/web` using zero frontend secrets.

### Option B: Self-Hosted Monitoring on a Dedicated VPS

For full control or beyond Grafana Cloud free caps, deploy `docker-compose.monitoring.yml` on an isolated private VPS (e.g., 2 vCPU / 4 GB RAM minimum):
1. Put Grafana (`:3001`) behind **Caddy** or **Nginx** with TLS (`https://monitoring.yourdomain.com`) and restrict `/prometheus`, `/loki`, `/tempo` with firewall rules + VPN/WireGuard or Tailscale (never bind Prometheus/Loki/Tempo ports to public `0.0.0.0`!).
2. Connect the VPS to your Railway services via private proxy / Tailscale mesh OR push metrics/logs/traces over TLS from a Railway **Grafana Alloy** forwarder to an HTTPS+BasicAuth reverse-proxied endpoint on the VPS.
3. Back up Docker named volumes (`prometheus_data`, `grafana_data`, `loki_data`, `tempo_data`) nightly and enforce Prometheus `--storage.tsdb.retention.time=15d` and Loki `retention_period: 168h`.

---

## 10. Troubleshooting Common Errors

| Symptom | Cause | Fix |
|---|---|---|
| Prometheus target shows `401 Unauthorized` | `METRICS_AUTH_TOKEN` mismatch between `.env` and container | Ensure `.env` defines `METRICS_AUTH_TOKEN` and restart both `docker compose -f docker-compose.monitoring.yml up -d` and Node/Python services. |
| Prometheus target `connection refused` on `host.docker.internal` | Service not running or Windows Firewall blocking WSL2/Docker bridge | Confirm service is listening (`4000`, `8000`, `9102`, `4100`) and check firewall rule for Docker NAT subnet. |
| Loki shows empty logs when running outside Docker | `LOG_FILE_ENABLED` is `false` | Set `LOG_FILE_ENABLED=true` in `.env` so API/Worker/AI write JSON files to `./logs/*.log` tailed by Alloy. |
| Tempo shows traces from API only, missing Worker spans | Outbox job missing `traceContext` or `OTEL_EXPORTER_OTLP_ENDPOINT` unset on Worker | Verify `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` is in `.env` loaded by Worker too. |
| Worker metrics port `9102` already in use | Duplicate worker instance or port conflict | Change `WORKER_METRICS_PORT` in `.env` and update `monitoring/prometheus/prometheus.yml`. |
