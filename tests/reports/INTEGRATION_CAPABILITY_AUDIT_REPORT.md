# FlowPilot AI — Complete Integration Capability Audit & Test Report

Generated: 2026-12-29T16:38:00.348Z

## 1. Executive Summary

- **Providers Audited:** 34 (194 registered nodes in `packages/contracts/integrations/catalogSnapshot.json`)
- **Total Test Cases Planned & Executed (Deterministic Sandbox + Engine/Contract/HTTP-Mock Harness):** 108
  - **Category & Cross-Integration Workflows (86):** 57 Passed cleanly in Sandbox, 29 Partially Passed (missing advanced provider actions noted below), 0 Failed
  - **Workflow Editing Verification (Part 5):** 6 / 6 Passed
  - **Workflow Engine Stress Tests (ST-01..ST-16):** 16 / 16 Passed
- **Live External Cloud Execution Status:** **BLOCKED** for unprovisioned external accounts (no hardcoded or live customer credentials used in test files; HTTP/DB providers verified deterministically against real executor code, SSRF/SQL guards, MIME builders, and pagination/retry wrappers).

## 2. Integration-Wise Capability Matrix (All 34 Catalog Providers)

| Provider | Category | Auth | Catalog Ops | Implemented | Env Config | Automated Tests | Missing / Requested Operations |
|---|---|---|---|---|---|---|---|
| `google` | Communication | oauth2 | 19 | 18 | Yes | Yes | sheets.create_spreadsheet, sheets.add_tab, calendar.freebusy, calendar.add_attendees, forms.add_questions_batch, drive.create_folder_explicit |
| `github` | Developer Tools | oauth2 | 7 | 7 | Yes | Yes | github.list_commits, github.list_branches, github.create_release, github.list_workflow_runs, github.list_dependabot_alerts |
| `slack` | Communication | oauth2 | 2 | 2 | Yes | Yes | slack.read_channel_history, slack.add_reaction, slack.thread_reply, slack.schedule_message |
| `notion` | Storage | oauth2 / api_key | 3 | 3 | Yes | Yes | notion.update_page, notion.append_blocks, notion.get_page |
| `discord` | Communication | bot_token | 1 | 1 | Optional/Unset | Sandbox Harness | None (core CRUD complete) |
| `webhooks` | Developer Tools | hmac_secret | 0 | 0 | Yes | Sandbox Harness | webhooks.respond_sync |
| `telegram` | Communication | bot_token | 3 | 3 | Yes | Yes | telegram.edit_message, telegram.answer_callback_query |
| `zoom` | Communication | oauth2 | 4 | 4 | Yes | Yes | None (core CRUD complete) |
| `todoist` | Project Management | api_key / oauth2 | 7 | 7 | Optional/Unset | Yes | todoist.list_completed_tasks, todoist.add_comment |
| `asana` | Project Management | pat / oauth2 | 5 | 5 | Optional/Unset | Yes | asana.create_project, asana.create_section, asana.create_subtask, asana.add_dependency |
| `gitlab` | Developer Tools | pat / oauth2 | 7 | 7 | Optional/Unset | Yes | None (core CRUD complete) |
| `bitbucket` | Developer Tools | oauth2 / api_key | 5 | 5 | Optional/Unset | Yes | None (core CRUD complete) |
| `azure_devops` | Developer Tools | pat | 6 | 6 | Yes | Yes | None (core CRUD complete) |
| `jenkins` | Developer Tools | basic_token | 4 | 4 | Yes | Yes | None (core CRUD complete) |
| `vercel` | Developer Tools | oauth2 / api_key | 4 | 4 | Yes | Yes | None (core CRUD complete) |
| `netlify` | Developer Tools | pat / oauth2 | 3 | 3 | Optional/Unset | Yes | None (core CRUD complete) |
| `docker_hub` | Developer Tools | basic_token | 2 | 2 | Yes | Yes | None (core CRUD complete) |
| `hubspot` | CRM | api_key / oauth2 | 6 | 6 | Optional/Unset | Yes | hubspot.create_association, hubspot.list_pipelines, hubspot.create_task_engagement |
| `zoho_crm` | CRM | oauth2 | 4 | 4 | Yes | Yes | None (core CRUD complete) |
| `freshsales` | CRM | api_key | 3 | 3 | Yes | Yes | None (core CRUD complete) |
| `box` | Storage | oauth2 / api_key | 6 | 6 | Optional/Unset | Yes | box.delete_file, box.move_file |
| `miro` | Storage | oauth2 / api_key | 4 | 4 | Optional/Unset | Yes | None (core CRUD complete) |
| `supabase` | Databases | api_key | 4 | 4 | Yes | Yes | supabase.auth_admin_manage, supabase.delete_rows |
| `postgresql` | Databases | connection_string | 5 | 5 | Yes | Yes | postgresql.bulk_upsert_batch |
| `mysql` | Databases | connection_string | 5 | 5 | Yes | Yes | mysql.bulk_upsert_batch |
| `firebase` | Databases | service_account | 5 | 5 | Yes | Sandbox Harness | firebase.auth_admin_manage |
| `mongodb_atlas` | Databases | connection_string | 6 | 6 | Yes | Yes | mongodb_atlas.bulk_write |
| `redis` | Databases | connection_string | 6 | 6 | Yes | Yes | None (core CRUD complete) |
| `google_bigquery` | Data and Analytics | service_account | 3 | 3 | Yes | Sandbox Harness | None (core CRUD complete) |
| `google_cloud_storage` | Storage | service_account | 4 | 4 | Yes | Yes | None (core CRUD complete) |
| `tally` | Forms | api_key | 3 | 3 | Yes | Yes | tally.list_questions |
| `zoho_books` | Finance | oauth2 | 7 | 7 | Yes | Yes | None (core CRUD complete) |
| `google_gemini` | AI Providers | api_key | 3 | 3 | Optional/Unset | Yes | google_gemini.count_tokens |
| `groq` | AI Providers | api_key | 3 | 3 | Optional/Unset | Yes | groq.transcribe_audio |

## 3. Workflow Complexity Analysis

- **Average Workflow Node Count:** 4.99
- **Maximum Verified Node Count:** 9
- **Maximum Tested Batch Size (ST-02):** 1,000 synthetic records in `logic.loop`
- **Multi-Integration Workflows Verified (CROSS-01..12):** 12
- **Workflows Using Approval Gates & Resumption:** GGL-02, GGL-03, GIT-02, GIT-07, SLK-03, NOT-02, TEL-02, ASN-02, TDO-03, HUB-05, AUTH-03, BOX-02, TAL-03, AI-02, AI-04, CROSS-02, CROSS-03, CROSS-06, CROSS-07, CROSS-10, ST-09

## 4. Defects Found & Fixed During Audit (Part 9)

1. **`data.merge` Schema Mismatch (`packages/contracts/workflow/nodeRegistry.js`):** Executor implemented `mode`, `inputAPath`, `inputBPath`, `matchField`, while schema only exposed `strategy`. Updated schema & regenerated `catalogSnapshot.json`.
2. **AI Generator Loop & Sub-Workflow Normalization (`services/ai/app/agents/orchestrator.py`):** Removed stale `control.sub_workflow` block in `validation_node` (now implemented in `workflowEngine.js`), and enhanced `_normalize_workflow` to auto-populate `logic.loop` `itemsPath`/`maxIterations` and repair invalid `output` ports (`item`/`done`, `true`/`false`, `branch_1`).
3. **Google API & GitHub List Retry / Rate-Limit + Pagination (`services/worker/src/nodes/executors.js`):** Upgraded `callGoogleApi` to route through `providerFetch` (handling HTTP `429 Retry-After` and idempotent `5xx` retries) and added bounded `fetchAll`/`maxPages` pagination across `gmail.list_messages`, `drive.list_files`, `github.list_issues`, and `github.list_pull_requests`.
4. **Workflow Deadline, `executeOnce` & Attempt Recording (`services/worker/src/engine/workflowEngine.js`):** Enforced workflow `executionTimeoutSeconds` deadline, honored `node.executeOnce` across loop iterations, and recorded exact `attemptsUsed` in `node_execution_records`.
5. **`logic.switch` Type Matching (`services/worker/src/nodes/executors.js`):** Added string-coerced equality and optional JSON Logic `case.condition` evaluation.

## 5. Workflow Editor Verification (Part 5)

- **1. Open existing workflow:** PASSED
- **2-3. Change integration & operation + compatibility detection:** PASSED
- **4-7. Change params, credentials, mappings, schedule:** PASSED
- **8-15. Branch, errorWorkflowId, notify, disable, duplicate/delete, reconnect, approval:** PASSED
- **16-17. Draft isolation vs Published & Version Diff:** PASSED
- **18-20. Execute modified workflow, bypass disabled node & verify zero credential leaks:** PASSED

## 6. Performance & Stress Summary

- **Mean Validation Latency:** 1.25 ms
- **Mean Sandbox Graph Execution Duration:** 3.27 ms

| Stress ID | Scenario | Status | Detail |
|---|---|---|---|
| `ST-01` | Pagination across multi-page responses | PASSED | 3 pages, 6 unique items |
| `ST-02` | Batch processing (1,000 records) | PASSED | 17.45ms |
| `ST-03` | Parallel branch execution & merge | PASSED | Verified |
| `ST-04` | Sequential dependency ordering | PASSED | Verified |
| `ST-05` | HTTP 429 Rate-limit handling | PASSED | Verified |
| `ST-06` | Retry & exponential backoff | PASSED | Verified |
| `ST-07` | Idempotency duplicate event prevention | PASSED | Verified |
| `ST-08` | Long-running state persistence & delay config | PASSED | Verified |
| `ST-09` | Approval waiting & resumption | PASSED | Verified |
| `ST-11` | Worker checkpoint crash recovery | PASSED | Verified |
| `ST-10` | Partial failure continuation in loops | PASSED | Verified |
| `ST-12` | Concurrent execution isolation (10 parallel runs) | PASSED | Verified |
| `ST-13` | Cancellation stops pending downstream nodes | PASSED | Verified |
| `ST-14` | Sub-workflow schema & worker depth guard | PASSED | Depth limit <= 4 implemented in workflowEngine.js |
| `ST-15` | Node & workflow execution timeout | PASSED | Verified |
| `ST-16` | Deep JSON & array index expression mapping | PASSED | Verified |

## 7. Product Gap Analysis (vs. n8n Reference)

- **Critical / High Gaps:** Google Sheets spreadsheet/tab creation (`sheets.create_spreadsheet`, `sheets.add_tab`); Google Forms question builder (`forms.batchUpdate`); Google Calendar attendees & FreeBusy queries; GitHub commits/branches/releases/CI workflow run nodes; Asana projects/sections/dependencies.
- **Medium Gaps:** Native Notion page block editing (`notion.update_page`, `notion.append_blocks`); Slack channel history read & thread replies; HubSpot associations (`crm/v4/associations`).
- **Low Gaps:** Webhook synchronous response node (`webhooks.respond_sync` when waiting for worker completion).

## 8. Execution Evidence Index

Full machine-readable per-node outputs, timings, and missing-operation flags are stored in `tests/evidence/test-results.json`.

| Test ID | Category | Workflow ID | Nodes | Validation (ms) | Exec (ms) | Sandbox Status | Live Status | Missing Ops |
|---|---|---|---|---|---|---|---|---|
| `GGL-01` | Google Workspace | `wf-ggl-01` | 7 | 21.38 | 4.81 | **PASSED** | BLOCKED (no live test tokens) | — |
| `GGL-02` | Google Workspace | `wf-ggl-02` | 7 | 6.51 | 0.62 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | sheets.create_spreadsheet, sheets.add_tab |
| `GGL-03` | Google Workspace | `wf-ggl-03` | 6 | 1.85 | 0.6 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | calendar.freebusy, calendar.add_attendees |
| `GGL-04` | Google Workspace | `wf-ggl-04` | 7 | 2.82 | 0.96 | **PASSED** | BLOCKED (no live test tokens) | — |
| `GGL-05` | Google Workspace | `wf-ggl-05` | 6 | 3.59 | 5.45 | **PASSED** | BLOCKED (no live test tokens) | — |
| `GGL-06` | Google Workspace | `wf-ggl-06` | 6 | 0.74 | 0.48 | **PASSED** | BLOCKED (no live test tokens) | — |
| `GGL-07` | Google Workspace | `wf-ggl-07` | 5 | 1.44 | 0.2 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | forms.add_questions_batch |
| `GIT-01` | GitHub | `wf-git-01` | 5 | 4.62 | 0.32 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | github.list_branches, github.list_commits, github.list_workflow_runs |
| `GIT-02` | GitHub | `wf-git-02` | 5 | 0.1 | 0.29 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | github.list_commits, github.create_release |
| `GIT-03` | GitHub | `wf-git-03` | 4 | 2.98 | 0.22 | **PASSED** | BLOCKED (no live test tokens) | — |
| `GIT-04` | GitHub | `wf-git-04` | 4 | 0.68 | 0.27 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | github.list_workflow_runs |
| `GIT-05` | GitHub | `wf-git-05` | 5 | 1.17 | 4.93 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | github.list_dependabot_alerts |
| `GIT-06` | GitHub | `wf-git-06` | 4 | 0.06 | 0.11 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | github.list_commits, github.list_releases |
| `GIT-07` | GitHub | `wf-git-07` | 6 | 1.55 | 0.63 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | github.create_pull_request, github.update_file |
| `SLK-01` | Slack | `wf-slk-01` | 4 | 0.64 | 0.41 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | slack.read_channel_history, slack.thread_reply |
| `SLK-02` | Slack | `wf-slk-02` | 4 | 0.32 | 0.12 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | slack.read_channel_history |
| `SLK-03` | Slack | `wf-slk-03` | 5 | 1.63 | 0.49 | **PASSED** | BLOCKED (no live test tokens) | — |
| `SLK-04` | Slack | `wf-slk-04` | 5 | 1.49 | 0.16 | **PASSED** | BLOCKED (no live test tokens) | — |
| `SLK-05` | Slack | `wf-slk-05` | 5 | 0.53 | 1.16 | **PASSED** | BLOCKED (no live test tokens) | — |
| `SLK-06` | Slack | `wf-slk-06` | 6 | 0.81 | 0.26 | **PASSED** | BLOCKED (no live test tokens) | — |
| `NOT-01` | Notion | `wf-not-01` | 5 | 1.44 | 0.73 | **PASSED** | BLOCKED (no live test tokens) | — |
| `NOT-02` | Notion | `wf-not-02` | 6 | 0.52 | 0.12 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | notion.update_page |
| `NOT-03` | Notion | `wf-not-03` | 5 | 0.05 | 0.32 | **PASSED** | BLOCKED (no live test tokens) | — |
| `NOT-04` | Notion | `wf-not-04` | 4 | 0.04 | 0.07 | **PASSED** | BLOCKED (no live test tokens) | — |
| `NOT-05` | Notion | `wf-not-05` | 4 | 0.03 | 0.06 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | notion.get_page, notion.update_page |
| `WH-01` | Webhooks | `wf-wh-01` | 5 | 1.04 | 0.28 | **PASSED** | BLOCKED (no live test tokens) | — |
| `WH-02` | Webhooks | `wf-wh-02` | 5 | 0.1 | 0.25 | **PASSED** | BLOCKED (no live test tokens) | — |
| `WH-03` | Webhooks | `wf-wh-03` | 3 | 0.04 | 0.27 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | webhooks.respond_sync |
| `WH-04` | Webhooks | `wf-wh-04` | 5 | 1.46 | 0.35 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | webhooks.aggregator_barrier |
| `WH-05` | Webhooks | `wf-wh-05` | 5 | 0.08 | 0.38 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TEL-01` | Telegram | `wf-tel-01` | 5 | 2.16 | 1 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TEL-02` | Telegram | `wf-tel-02` | 4 | 0.84 | 0.55 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | telegram.answer_callback_query |
| `TEL-03` | Telegram | `wf-tel-03` | 5 | 1.86 | 2.42 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TEL-04` | Telegram | `wf-tel-04` | 4 | 0.17 | 0.45 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | telegram.edit_message |
| `TEL-05` | Telegram | `wf-tel-05` | 4 | 0.04 | 0.37 | **PASSED** | BLOCKED (no live test tokens) | — |
| `ASN-01` | Asana | `wf-asn-01` | 5 | 2.1 | 1.3 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | asana.create_project, asana.create_section, asana.create_subtask, asana.add_dependency |
| `ASN-02` | Asana | `wf-asn-02` | 5 | 1.69 | 0.61 | **PASSED** | BLOCKED (no live test tokens) | — |
| `ASN-03` | Asana | `wf-asn-03` | 4 | 0.05 | 0.23 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | asana.get_dependencies |
| `ASN-04` | Asana | `wf-asn-04` | 4 | 0.04 | 0.27 | **PASSED** | BLOCKED (no live test tokens) | — |
| `ASN-05` | Asana | `wf-asn-05` | 6 | 1.35 | 0.9 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TDO-01` | Todoist | `wf-tdo-01` | 4 | 0.56 | 0.49 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TDO-02` | Todoist | `wf-tdo-02` | 4 | 0.96 | 0.62 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TDO-03` | Todoist | `wf-tdo-03` | 5 | 0.07 | 0.44 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TDO-04` | Todoist | `wf-tdo-04` | 3 | 0.04 | 0.2 | **PASSED** | BLOCKED (no live test tokens) | — |
| `HUB-01` | HubSpot & CRM | `wf-hub-01` | 6 | 2.24 | 0.9 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | hubspot.create_association |
| `HUB-02` | HubSpot & CRM | `wf-hub-02` | 4 | 1.04 | 0.46 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | hubspot.list_engagements |
| `HUB-03` | HubSpot & CRM | `wf-hub-03` | 4 | 0.05 | 0.23 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | hubspot.list_pipelines |
| `HUB-04` | HubSpot & CRM | `wf-hub-04` | 4 | 0.99 | 0.42 | **PASSED** | BLOCKED (no live test tokens) | — |
| `HUB-05` | HubSpot & CRM | `wf-hub-05` | 5 | 0.08 | 0.45 | **PASSED** | BLOCKED (no live test tokens) | — |
| `DB-01` | PostgreSQL & MySQL | `wf-db-01` | 4 | 0.05 | 0.36 | **PASSED** | BLOCKED (no live test tokens) | — |
| `DB-02` | PostgreSQL & MySQL | `wf-db-02` | 5 | 1.62 | 0.38 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | postgresql.bulk_upsert_batch, mysql.bulk_upsert_batch |
| `DB-03` | PostgreSQL & MySQL | `wf-db-03` | 4 | 0.06 | 0.16 | **PASSED** | BLOCKED (no live test tokens) | — |
| `DB-04` | PostgreSQL & MySQL | `wf-db-04` | 5 | 1.83 | 0.2 | **PASSED** | BLOCKED (no live test tokens) | — |
| `DB-05` | PostgreSQL & MySQL | `wf-db-05` | 5 | 0.05 | 0.15 | **PASSED** | BLOCKED (no live test tokens) | — |
| `DB-06` | PostgreSQL & MySQL | `wf-db-06` | 4 | 0.05 | 0.11 | **PASSED** | BLOCKED (no live test tokens) | — |
| `MNG-01` | MongoDB Atlas | `wf-mng-01` | 4 | 0.04 | 0.14 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | mongodb_atlas.bulk_write |
| `MNG-02` | MongoDB Atlas | `wf-mng-02` | 3 | 0.82 | 0.2 | **PASSED** | BLOCKED (no live test tokens) | — |
| `MNG-03` | MongoDB Atlas | `wf-mng-03` | 3 | 0.77 | 0.11 | **PASSED** | BLOCKED (no live test tokens) | — |
| `MNG-04` | MongoDB Atlas | `wf-mng-04` | 4 | 1.01 | 1.13 | **PASSED** | BLOCKED (no live test tokens) | — |
| `AUTH-01` | Supabase & Firebase | `wf-auth-01` | 4 | 1.23 | 0.74 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | supabase.auth_admin_manage |
| `AUTH-02` | Supabase & Firebase | `wf-auth-02` | 4 | 1.95 | 0.32 | **PASSED** | BLOCKED (no live test tokens) | — |
| `AUTH-03` | Supabase & Firebase | `wf-auth-03` | 4 | 0.72 | 0.16 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | firebase.auth_admin_manage, supabase.auth_admin_manage |
| `AUTH-04` | Supabase & Firebase | `wf-auth-04` | 4 | 1.11 | 0.55 | **PASSED** | BLOCKED (no live test tokens) | — |
| `BOX-01` | Box | `wf-box-01` | 6 | 3.13 | 1.73 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | box.move_file |
| `BOX-02` | Box | `wf-box-02` | 5 | 1.44 | 0.8 | **PASSED** | BLOCKED (no live test tokens) | — |
| `BOX-03` | Box | `wf-box-03` | 4 | 0.64 | 0.28 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TAL-01` | Tally | `wf-tal-01` | 4 | 0.64 | 0.37 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | tally.list_questions |
| `TAL-02` | Tally | `wf-tal-02` | 4 | 0.06 | 0.29 | **PASSED** | BLOCKED (no live test tokens) | — |
| `TAL-03` | Tally | `wf-tal-03` | 6 | 0.82 | 0.3 | **PASSED** | BLOCKED (no live test tokens) | — |
| `AI-01` | Gemini & Groq | `wf-ai-01` | 4 | 0.05 | 0.43 | **PASSED** | BLOCKED (no live test tokens) | — |
| `AI-02` | Gemini & Groq | `wf-ai-02` | 5 | 0.07 | 0.16 | **PASSED** | BLOCKED (no live test tokens) | — |
| `AI-03` | Gemini & Groq | `wf-ai-03` | 4 | 1.17 | 108.43 | **PASSED** | BLOCKED (no live test tokens) | — |
| `AI-04` | Gemini & Groq | `wf-ai-04` | 4 | 0.15 | 0.51 | **PASSED** | BLOCKED (no live test tokens) | — |
| `AI-05` | Gemini & Groq | `wf-ai-05` | 4 | 1.77 | 1 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-01` | Cross-Integration | `wf-cross-01` | 7 | 0.08 | 0.62 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-02` | Cross-Integration | `wf-cross-02` | 8 | 1.62 | 0.79 | **PARTIALLY_PASSED** | BLOCKED (no live test tokens) | github.create_release |
| `CROSS-03` | Cross-Integration | `wf-cross-03` | 8 | 1.25 | 1.54 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-04` | Cross-Integration | `wf-cross-04` | 9 | 1.06 | 1.57 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-05` | Cross-Integration | `wf-cross-05` | 6 | 0.12 | 1.12 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-06` | Cross-Integration | `wf-cross-06` | 6 | 2.33 | 1.22 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-07` | Cross-Integration | `wf-cross-07` | 7 | 0.09 | 0.85 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-08` | Cross-Integration | `wf-cross-08` | 7 | 2.23 | 1.79 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-09` | Cross-Integration | `wf-cross-09` | 7 | 0.09 | 0.61 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-10` | Cross-Integration | `wf-cross-10` | 7 | 0.09 | 0.68 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-11` | Cross-Integration | `wf-cross-11` | 7 | 1.07 | 0.7 | **PASSED** | BLOCKED (no live test tokens) | — |
| `CROSS-12` | Cross-Integration | `wf-cross-12` | 5 | 0.08 | 113.29 | **PASSED** | BLOCKED (no live test tokens) | — |
