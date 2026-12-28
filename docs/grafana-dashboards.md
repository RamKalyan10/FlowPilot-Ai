# FlowPilot AI — Grafana Dashboards Reference

FlowPilot AI ships five primary dark-theme Grafana dashboards (plus the supporting [06-infrastructure-monitoring.json](../monitoring/grafana/dashboards/06-infrastructure-monitoring.json) view) provisioned automatically under the **FlowPilot AI** folder in Grafana (`http://127.0.0.1:3001`).

Every panel is backed by implemented Prometheus metrics in the Express API, Python FastAPI/LangGraph AI service, BullMQ Worker, Browser Worker, Node Exporter, and Redis Exporter—or Loki structured JSON logs—without high-cardinality labels or private user/workspace data.

---

## 1. Provisioned Dashboards

| # | Dashboard Title | File | UID | Refresh | Purpose |
|---|---|---|---|---|---|
| 01 | **01 - FlowPilot Command Center** | [00-flowpilot-command-center.json](../monitoring/grafana/dashboards/00-flowpilot-command-center.json) | `flowpilot-command-center` | `10s` | Primary platform health: target `UP`/`DOWN`, HTTP RPS, latency p95/p99, active/24h runs, active/registered users, AI RPS, BullMQ depth, error rates, firing alerts, and Loki errors. |
| 02 | **02 - Workflow Execution Intelligence** | [01-workflow-execution-intelligence.json](../monitoring/grafana/dashboards/01-workflow-execution-intelligence.json) | `flowpilot-workflow-intelligence` | `15s` | Execution overview (completed/failed/cancelled/running), duration percentiles (`p50`/`p90`/`p95`/`p99`), long-running runs, normalized node categories (`trigger`, `ai`, `http`, `condition`, `transform`, `merge`, `split`, `delay`, `approval`, `loop`, `parallel`, `playwright`, `integration`), failure root causes, and retry recovery rates. |
| 03 | **03 - AI Agent & LLM Intelligence** | [02-ai-agent-llm-intelligence.json](../monitoring/grafana/dashboards/02-ai-agent-llm-intelligence.json) | `flowpilot-ai-intelligence` | `15s` | AI endpoint health & throughput, LLM provider/model invocation latency (`avg`/`p95`), actual provider-reported input/output/total tokens, rate-limit/auth/timeout isolation, and LangGraph agent/diagnosis/repair telemetry. |
| 04 | **04 - BullMQ Queue Control Center** | [03-bullmq-queue-control-center.json](../monitoring/grafana/dashboards/03-bullmq-queue-control-center.json) | `flowpilot-bullmq-control` | `10s` | Live queue waiting/active/delayed/paused counts, paused queue state, backlog growth rate, queue wait time vs processing duration, worker CPU/RSS/restarts, stalled jobs, exhausted retries, and timeouts. |
| 05 | **05 - Integration Health** | [04-integration-health.json](../monitoring/grafana/dashboards/04-integration-health.json) | `flowpilot-integration-health` | `15s` | Connector volume, success/failure rates, p95 upstream latency, retry frequency, auth/rate-limit/timeout breakdown, and comparable-volume provider rankings (`>=5` calls) across native and executor integrations. |

---

## 2. Data Sources & UIDs

Configured automatically via [datasources.yml](../monitoring/grafana/provisioning/datasources/datasources.yml):

| Name | Type | UID | URL (Docker Network) | Features |
|---|---|---|---|---|
| **Prometheus** | `prometheus` | `prometheus` (default) | `http://prometheus:9090` | `15s` scrape interval, POST queries |
| **Loki** | `loki` | `loki` | `http://loki:3100` | Derived `TraceID` fields linking logs to Tempo |
| **Tempo** | `tempo` | `tempo` | `http://tempo:3200` | `tracesToLogsV2` querying Loki by `trace_id`, service map & node graph |

---

## 3. Global Dashboard Variables

All variables are backed by bounded low-cardinality Prometheus label queries (`multi: true`, `includeAll: true`, default `All`):

| Variable | Dashboards | PromQL Label Query |
|---|---|---|
| `$environment` | 01, 02, 03, 04, 05 | `label_values(<primary_metric>, environment)` |
| `$service` | 01 | `label_values(up{job=~"flowpilot-.*"}, job)` |
| `$method` | 01 | `label_values(flowpilot_http_requests_total, method)` |
| `$status_class` | 01 | `label_values(flowpilot_http_requests_total, status_class)` |
| `$node_category` | 02 | `label_values(flowpilot_node_executions_total, node_category)` |
| `$provider` | 03, 05 | `label_values(flowpilot_ai_model_invocations_total, provider)` (03) / `label_values(flowpilot_integration_requests_total, provider)` (05) |
| `$model` | 03 | `label_values(flowpilot_ai_model_invocations_total, model)` |
| `$queue` | 04 | `label_values(flowpilot_queue_jobs_waiting, queue)` |

User IDs, workspace IDs, workflow IDs, and execution IDs are intentionally excluded from metric labels and template variables.

---

## 4. Metric Dependencies by Service

### Express API (`services/api/src/observability/metrics.js`)
- **HTTP:** `flowpilot_http_requests_total`, `flowpilot_http_requests_in_flight`, `flowpilot_http_errors_total`, `flowpilot_http_slow_requests_total`, `flowpilot_http_request_duration_seconds`
- **Process & Health:** `flowpilot_api_uptime_seconds`, `flowpilot_dependency_health` (`dependency="tidb|mongodb|redis"`), `flowpilot_process_*`
- **Users & Workspaces:** `flowpilot_users_total`, `flowpilot_active_users_24h`, `flowpilot_present_active_users`, `flowpilot_active_session_users`, `flowpilot_workspaces_total`
- **Workflow & Integration API:** `flowpilot_workflow_creations_total`, `flowpilot_workflow_execution_requests_total`, `flowpilot_integration_operations_total`, `flowpilot_web_vitals`

### BullMQ Worker (`services/worker/src/observability/metrics.js`)
- **Queues:** `flowpilot_queue_jobs_waiting`, `flowpilot_queue_jobs_active`, `flowpilot_queue_jobs_delayed`, `flowpilot_queue_jobs_paused`, `flowpilot_queue_paused`, `flowpilot_queue_job_wait_seconds`, `flowpilot_queue_jobs_completed_total`, `flowpilot_queue_jobs_failed_total`, `flowpilot_queue_jobs_retried_total`, `flowpilot_queue_jobs_exhausted_total`, `flowpilot_queue_jobs_timed_out_total`, `flowpilot_queue_jobs_stalled_total`, `flowpilot_queue_job_duration_seconds`
- **Workflows & Nodes:** `flowpilot_workflow_runs_total`, `flowpilot_workflow_runs_active`, `flowpilot_workflow_duration_seconds`, `flowpilot_workflow_failure_categories_total`, `flowpilot_workflow_long_running_total`, `flowpilot_workflow_retries_total`, `flowpilot_node_executions_total` (`node_category`, `node_type`, `provider`, `status`), `flowpilot_node_duration_seconds`, `flowpilot_node_failures_total` (`node_category`, `node_type`, `error_category`), `flowpilot_node_retries_total`, `flowpilot_node_timeouts_total`, `flowpilot_http_node_failures_total`
- **Integrations & Browser:** `flowpilot_integration_requests_total` (`provider`, `operation`, `result`), `flowpilot_integration_duration_seconds`, `flowpilot_integration_errors_total` (`provider`, `error_type`), `flowpilot_playwright_duration_seconds`, `flowpilot_playwright_failures_total`, `flowpilot_worker_uptime_seconds`, `flowpilot_process_*`

### FastAPI + LangGraph AI Service (`services/ai/app/observability.py`)
- **Service:** `flowpilot_ai_uptime_seconds`, `flowpilot_ai_requests_total`, `flowpilot_ai_request_duration_seconds`, `flowpilot_ai_request_failures_total`
- **LLMs & Tokens:** `flowpilot_ai_model_invocations_total`, `flowpilot_ai_model_latency_seconds`, `flowpilot_ai_tokens_total` (`input`, `output`, `total` — emitted only when upstream returns usage), `flowpilot_ai_provider_errors_total` (`provider`, `model`, `error_type`)
- **LangGraph Agents:** `flowpilot_ai_workflow_generation_duration_seconds`, `flowpilot_ai_workflow_validation_duration_seconds`, `flowpilot_ai_agent_duration_seconds`, `flowpilot_ai_langgraph_executions_total`, `flowpilot_ai_langgraph_failures_total`, `flowpilot_ai_repair_diagnosis_total`

---

## 5. Key PromQL Queries Used

```promql
# API HTTP 5xx error percentage
(100 * sum(rate(flowpilot_http_requests_total{environment=~"$environment",status=~"5.."}[5m]))
  / clamp_min(sum(rate(flowpilot_http_requests_total{environment=~"$environment"}[5m])), 1)) or vector(0)

# Workflow retry recovery rate (%)
(100 * sum(increase(flowpilot_workflow_retries_total{environment=~"$environment",outcome="succeeded"}[24h]))
  / clamp_min(sum(increase(flowpilot_workflow_retries_total{environment=~"$environment",outcome=~"succeeded|failed"}[24h])), 1)) or vector(0)

# Slowest node categories by p95 latency
topk(10, histogram_quantile(0.95, sum by (le, node_category) (rate(flowpilot_node_duration_seconds_bucket{environment=~"$environment",node_category=~"$node_category"}[15m]))))

# Queue backlog growth rate (waiting jobs/min)
deriv(sum(flowpilot_queue_jobs_waiting{environment=~"$environment",queue=~"$queue"})[5m:]) * 60

# Provider error percentage for active providers only (excludes idle connectors)
100 * sum by (provider) (increase(flowpilot_integration_requests_total{environment=~"$environment",provider=~"$provider",result="error"}[24h]))
  / (sum by (provider) (increase(flowpilot_integration_requests_total{environment=~"$environment",provider=~"$provider"}[24h])) > 0)
```

---

## 6. How Provisioning & Local Startup Work

1. Dashboard auto-loading is configured by [dashboards.yml](../monitoring/grafana/provisioning/dashboards/dashboards.yml), which watches `/var/lib/grafana/dashboards` (bind-mounted from `monitoring/grafana/dashboards/` inside [docker-compose.monitoring.yml](../docker-compose.monitoring.yml)) every `30` seconds.
2. Start the local monitoring stack and application services:
   ```bash
   docker compose up -d
   docker compose -f docker-compose.monitoring.yml up -d
   npm run dev:api
   npm run dev:worker
   npm run dev:browser
   npm run dev:web
   ```
   And start the Python AI service (`services/ai`):
   ```powershell
   Set-Location services\ai ; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
3. Open Grafana at [http://127.0.0.1:3001](http://127.0.0.1:3001), sign in with `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` from `.env`, and open **Dashboards → FlowPilot AI**.
4. **Manual JSON import (if importing into Grafana Cloud or another instance):** Navigate to **Dashboards → New → Import → Upload dashboard JSON file**, select each JSON file in [monitoring/grafana/dashboards/](../monitoring/grafana/dashboards/), and map the Prometheus (`prometheus`) and Loki (`loki`) data sources.

---

## 7. Troubleshooting

- **Panels show "No Data" on a fresh environment:** Counter/rate panels return `0` via `or vector(0)` until workflow runs, AI calls, or connector steps occur. Verify Prometheus **Status → Targets** shows all targets `UP`.
- **Grafana login fails after changing `.env`:** Grafana persists its admin password inside the `grafana_data` volume after first boot. Sync it manually with:
  ```bash
  docker exec flowpilot-grafana grafana cli admin reset-admin-password <new-password>
  ```
- **Target shows `DOWN` or `401`:** Verify `METRICS_AUTH_TOKEN` matches between `.env` and `docker-compose.monitoring.yml`, then reload Prometheus (`POST http://127.0.0.1:9090/-/reload`).
- **Dashboards missing after file edits:** Restart Grafana (`docker compose -f docker-compose.monitoring.yml restart grafana`) or call `POST /api/admin/provisioning/dashboards/reload`.

---

## 8. Remaining Production Configuration

For deployed environments (**Vercel** frontend + **Railway** backend/AI/worker):
- Configure `OTEL_ENABLED=true`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, and a strong `METRICS_AUTH_TOKEN` in Railway shared variables.
- Deploy a **Grafana Alloy** (or Prometheus agent) service inside Railway's private network (`railway.internal`) to scrape protected `/metrics` endpoints and remote-write to Grafana Cloud or your self-hosted VPS Prometheus/Loki/Tempo endpoints (see [observability.md Section 9](./observability.md)).
- Configure alert notification webhooks/SMTP credentials (`GF_ALERT_WEBHOOK_URL`, `GF_SMTP_*`) in Grafana Cloud or container environment variables without committing secrets to Git.
