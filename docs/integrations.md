# FlowPilot AI — Integrations Reference (All 36 Connectors)

> **Looking for step-by-step instructions?** See the [Integrations Step-by-Step Setup Guide](integrations-setup-guide.md) for complete Admin OAuth/Redirect setup and End-User connection steps across all 36 connectors.

FlowPilot uses a **single canonical integration catalog** in `packages/contracts/integrations/providerCatalog.js` and `packages/contracts/integrations/providerNodes.js` (exported to `packages/contracts/integrations/catalogSnapshot.json` for Python AI services).

Every credential is encrypted at rest using **AES-256-GCM** in MongoDB `credential_vault`, scoped strictly by `workspaceId`, and checked against per-workspace access restrictions (`read_only`, `read_write`, `disabled`) before every execution.

---

## Callback URL Convention (Production & Local)

For every OAuth 2.0 provider, configure the backend's `API_BASE_URL` (never hardcode `localhost` in production):

```text
${API_BASE_URL}/api/v1/integrations/<provider>/callback
```

Examples on Render:
- `microsoft_outlook`: `https://your-api.onrender.com/api/v1/integrations/microsoft_outlook/callback`
- `microsoft_onedrive`: `https://your-api.onrender.com/api/v1/integrations/microsoft_onedrive/callback`
- `zoom`: `https://your-api.onrender.com/api/v1/integrations/zoom/callback`
- `zoho_crm`: `https://your-api.onrender.com/api/v1/integrations/zoho_crm/callback`
- `zoho_books`: `https://your-api.onrender.com/api/v1/integrations/zoho_books/callback`

---

## Database & Network Security Rules

Database integrations (`supabase`, `postgresql`, `mysql`, `firebase`, `mongodb_atlas`, `redis`, `google_bigquery`) enforce strict guardrails in both the API validator and Worker execution engine:

1. **Read-Only Default**: Database connections are created in `read_only` access mode by default. A Workspace Admin must explicitly enable `read_write` in the Integrations page before any write/delete node can execute.
2. **SSRF & Metadata Blocking**: Hostnames resolving to loopback (`localhost`, `127.0.0.1`, `::1`), RFC1918 private subnets (`10.x`, `172.16-31.x`, `192.168.x`), or cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`) are rejected before saving or executing.
3. **Parameterized Queries Only**: PostgreSQL (`$1, $2`), MySQL (`?`), and BigQuery (`queryParameters`) enforce parameter bindings and block DDL/administrative SQL (`DROP`, `TRUNCATE`, `ALTER`, `GRANT`, `CREATE`, `EXEC`, multi-statement `;`).
4. **Redis Allowlist**: Only safe key/hash/list commands (`get`, `set`, `del`, `ttl`, `type`, `hget`, `hgetall`, `hset`, `hdel`, `lrange`, `lpush`, `rpush`, `llen`) are permitted; `FLUSHALL`, `FLUSHDB`, `CONFIG`, `EVAL`, and `KEYS` are blocked.
5. **MongoDB Pipeline Safety**: `$out`, `$merge`, `$function`, and `$accumulator` stages are blocked; updates and deletes require a non-empty filter.
6. **Bounded Results & Timeouts**: SQL/MongoDB queries enforce 10-second timeouts and a hard 500-row result cap.

---

## Complete Provider Setup & Free-Tier Matrix

| Provider | Category | Auth | Credential / Env Vars | Actions & Triggers | Free-Tier Restrictions |
|---|---|---|---|---|---|
| `google` | Communication | OAuth 2.0 (PKCE) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Gmail, Sheets, Calendar, Drive + Email Poll | 100 test users while OAuth app is in Testing |
| `github` | Developer Tools | OAuth 2.0 | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET` | Repos, issues, PRs, comments + Webhook | 5,000 req/hr; org repos may need approval |
| `slack` | Communication | OAuth 2.0 | `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET` | `send_message`, `list_channels` + Events Webhook | Slack Free limits workspace to 10 app integrations |
| `notion` | Storage | OAuth 2.0 / Token | `NOTION_CLIENT_ID`+`SECRET` or direct `ntn_` token in UI | `search_pages`, `create_page`, `query_database` | Pages/DBs must be shared with the integration |
| `discord` | Communication | Bot Token | Bot Token in UI or `DISCORD_BOT_TOKEN` | `discord.send_message` | Bot must be invited with channel permissions |
| `webhooks` | Developer Tools | HMAC Secret | Generated per workflow | `trigger.webhook` | Built-in signed HTTP receiver |
| `telegram` | Communication | Bot Token | `@BotFather` Bot Token (+ optional `TELEGRAM_WEBHOOK_SECRET`) | `send_message`, `send_media`, `get_updates` + Webhook | Bots cannot message users until user chats first |
| `microsoft_outlook` | Communication | OAuth 2.0 (PKCE) | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID=common` | `list_emails`, `get_email`, `send_email`, `create_draft`, `list_calendar_events`, `create_calendar_event` + Email Poll | Personal accounts use `/common`; shared org mailboxes require M365 Business |
| `zoom` | Communication | OAuth 2.0 (PKCE) | `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` | `get_current_user`, `list_meetings`, `get_meeting`, `create_meeting` + Meeting Poll | Free Basic caps group meetings at 40 min; cloud recordings/webinars require paid Zoom plan |
| `todoist` | Project Management | API Token / OAuth | UI API Token (`Settings -> Integrations -> Developer`) or `TODOIST_CLIENT_ID` | `list_projects`, `list_tasks`, `create_task`, `update_task`, `complete_task`, `reopen_task`, `delete_task` + Task Poll | Free plan allows 5 active projects |
| `asana` | Project Management | PAT / OAuth (PKCE) | UI PAT or `ASANA_CLIENT_ID`, `ASANA_CLIENT_SECRET` | `list_workspaces`, `list_projects`, `list_tasks`, `create_task`, `update_task` | Free workspaces capped at 150 API req/min; Portfolios require paid |
| `gitlab` | Developer Tools | PAT / OAuth (PKCE) | UI PAT (`api` scope) or `GITLAB_CLIENT_ID`+`SECRET` | `list_projects`, `list_issues`, `create_issue`, `update_issue`, `list_merge_requests`, `get_pipeline_status`, `trigger_pipeline` + Webhook | Self-hosted HTTPS validated by SSRF guard |
| `bitbucket` | Developer Tools | OAuth 2.0 / Token | `BITBUCKET_CLIENT_ID`+`SECRET` or Workspace Token in UI | `list_repositories`, `list_pull_requests`, `create_issue`, `list_pipelines`, `trigger_pipeline` + Webhook | Issue tracker must be enabled on the repo |
| `azure_devops` | Developer Tools | PAT | UI Organization Slug + Azure DevOps PAT | `list_projects`, `create_work_item`, `update_work_item`, `list_repositories`, `list_builds`, `trigger_pipeline` | Free Basic supports up to 5 users |
| `jenkins` | Developer Tools | Username + API Token | UI HTTPS Base URL + Username + API Token | `list_jobs`, `get_build_status`, `get_build_log`, `trigger_build` | Publicly routable HTTPS required (SSRF blocks private LAN) |
| `vercel` | Developer Tools | API Token | UI Access Token (+ optional Team ID & `VERCEL_WEBHOOK_SECRET`) | `list_projects`, `list_deployments`, `get_deployment`, `trigger_deployment` + Webhook | **Vercel Hobby plan is strictly for personal, non-commercial use only** |
| `netlify` | Developer Tools | PAT / OAuth 2.0 | UI PAT or `NETLIFY_CLIENT_ID`, `NETLIFY_CLIENT_SECRET` | `list_sites`, `list_deploys`, `trigger_deploy` + Webhook | Starter free tier: 300 build min/month |
| `docker_hub` | Developer Tools | Username + PAT | UI Docker Hub Username + PAT | `list_repositories`, `list_tags` | Commercial orgs >250 staff or >$10M revenue need paid plan |
| `hubspot` | CRM | Private App Token / OAuth | UI Private App Token (`pat-...`) or `HUBSPOT_CLIENT_ID` | `list_objects`, `search_objects`, `create_contact`, `update_contact`, `create_company`, `create_deal` + Contact Poll | Search API limited to 5 req/s on Free CRM |
| `zoho_crm` | CRM | OAuth 2.0 | `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_ACCOUNTS_URL` | `list_records`, `search_records`, `create_record`, `update_record` + Lead Poll | Region-locked domains (`.com` vs `.in`); daily API credits apply |
| `freshsales` | CRM | Domain + API Key | UI Freshsales Domain + API Key | `search_records`, `create_record`, `update_record` | Strict hourly API quota on Free plan |
| `microsoft_onedrive` | Storage | OAuth 2.0 (PKCE) | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID=common` | `list_files`, `search_files`, `upload_file`, `download_file`, `create_folder` + File Poll | Simple upload capped at 4 MB; SharePoint sites require Business |
| `dropbox` | Storage | OAuth 2.0 (PKCE) | `DROPBOX_CLIENT_ID`, `DROPBOX_CLIENT_SECRET` | `list_folder`, `search_files`, `upload_file`, `download_file`, `create_folder`, `create_shared_link` + Folder Poll | 2 GB Basic storage; short-lived tokens auto-refreshed |
| `box` | Storage | OAuth 2.0 (PKCE) / Dev Token | `BOX_CLIENT_ID`, `BOX_CLIENT_SECRET` (or 60-min Developer Token in UI) | `list_folder`, `search_files`, `upload_file`, `download_file`, `create_folder`, `create_shared_link` | **Single-user Developer / Individual tier is not for multi-user commercial production; Developer Tokens expire after 60 minutes** |
| `miro` | Storage | OAuth 2.0 / Token | `MIRO_CLIENT_ID`+`SECRET` or Access Token in UI | `list_boards`, `list_items`, `create_sticky_note`, `update_item` | Free plan capped at 3 editable boards |
| `supabase` | Databases | Project URL + Key | UI HTTPS Project URL + `anon` / `service_role` Key | `list_tables`, `select_rows`, `insert_rows`, `update_rows` + DB Webhook | Free projects pause after 7 days inactivity; defaults Read-Only |
| `postgresql` | Databases | Connection URI | UI TLS PostgreSQL URI (`postgresql://...?sslmode=require`) | `list_tables`, `execute_query`, `insert_row`, `update_rows`, `delete_rows` | Software free; managed cloud hosting billed separately; Read-Only default |
| `mysql` | Databases | Connection URI | UI TLS MySQL/TiDB URI (`mysql://...`) | `list_tables`, `execute_query`, `insert_row`, `update_rows`, `delete_rows` | Open-source software; managed cloud hosting limits apply; Read-Only default |
| `firebase` | Databases | Service Account JSON | UI Project ID + GCP Service Account JSON | `query_collection`, `get_document`, `create_document`, `update_document`, `delete_document` | Spark free daily limits (50K reads, 20K writes/day); Read-Only default |
| `mongodb_atlas` | Databases | Connection URI | UI `mongodb+srv://...` URI + Database Name | `list_collections`, `find_documents`, `aggregate`, `insert_document`, `update_document`, `delete_document` | Atlas M0 free tier: 512 MB shared; Read-Only default |
| `redis` | Databases | Connection URI | UI `rediss://...` TLS Redis URI | `get_key`, `set_key`, `delete_key`, `key_metadata`, `hash_operation`, `list_operation` | Redis Cloud Free 30 MB / 30 conns; dangerous commands blocked |
| `google_bigquery` | Data & Analytics | Service Account JSON | UI GCP Project ID + Service Account JSON | `list_datasets`, `list_tables`, `execute_query` | 1 TB query processing/month Free; enforces `maximumBytesBilled` |
| `tally` | Forms | API Key | UI Tally API Key (+ optional `TALLY_WEBHOOK_SECRET`) | `list_forms`, `list_submissions`, `get_submission` + Form Response Webhook | Free tier has unlimited forms/submissions and webhooks |
| `zoho_books` | Finance | OAuth 2.0 | `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_ACCOUNTS_URL` | `list_organizations`, `list_contacts`, `list_invoices`, `get_invoice`, `list_expenses`, `create_invoice`, `update_invoice` | Regional Free plan limits (e.g., India Free annual turnover/call limits); no duplicate invoice auto-retry |
| `google_gemini` | AI Providers | API Key | UI Google AI Studio API Key / `GEMINI_API_KEY` | `list_models`, `generate_text`, `generate_structured` + `ai.*` AI Provider Override | Free tier enforces strict RPM/RPD limits and Google data improvement terms |
| `groq` | AI Providers | API Key | UI Groq API Key / `GROQ_API_KEY` | `list_models`, `generate_text`, `generate_structured` + `ai.*` AI Provider Override | Free plan enforces per-model TPM and RPD caps |

---

## Connecting and Testing Manually

1. Ensure the API (`npm run dev:api`), Worker (`npm run dev:worker`), AI Service (`uvicorn app.main:app --port 8000`), and Web UI (`npm run dev:web`) are running.
2. Open **Integrations** in the web app, filter by category/auth type, and click **Configure & Connect** (or **Connect OAuth**).
3. After saving, click **Test Health** on any card to verify live connectivity and review free-tier restrictions or database read-only settings.
4. For automated mocked tests without external credentials, run:
   ```bash
   npm test --workspace=@flowpilot/contracts
   npm test --workspace=@flowpilot/api
   npm test --workspace=@flowpilot/worker
   npm test --workspace=@flowpilot/web
   cd services/ai && pytest
   ```
