# FlowPilot AI — Complete Step-by-Step Integration Setup Guide (All 36 Connectors)

This guide covers **both**:
1. **[Part 1: App Owner / Admin Setup (`.env` & Render Backend OAuth Apps)](#part-1-app-owner--admin-setup-env--render-oauth-apps)** — For enabling 1-click **OAuth 2.0** login buttons (`Connect`) across FlowPilot (`18` OAuth-capable providers, `16` developer portals).
2. **[Part 2: End-User Step-by-Step Connection Guides (All 36 Integrations)](#part-2-end-user-step-by-step-connection-guides-all-36-integrations)** — Exact click-by-click instructions for connecting any of the **36** integrations inside FlowPilot.

---

## Quick Overview of All 36 Integrations

| Setup Model | Count | Integrations | Who Configures Credentials? |
|---|---:|---|---|
| **OAuth-Only** | **9** | Google Workspace, GitHub, Slack, Microsoft Outlook, Microsoft OneDrive, Zoom, Dropbox, Zoho CRM, Zoho Books | **Admin** creates OAuth App in provider portal + adds env vars → **User** clicks Connect & signs in |
| **Hybrid (OAuth or User Token)** | **9** | Notion, Todoist, Asana, GitLab, Bitbucket, Netlify, HubSpot, Box, Miro | **Already works right now** if User pastes their own Token/PAT; optional Admin OAuth env vars enable 1-click sign-in |
| **User Self-Service Token / URI / JSON** | **17** | Discord, Telegram, Azure DevOps, Jenkins, Vercel, Docker Hub, Freshsales, Supabase, PostgreSQL, MySQL / TiDB, Firebase, MongoDB Atlas, Redis, Google BigQuery, Tally, Google Gemini, Groq | **User** pastes their own API Key, Bot Token, PAT, TLS URI, or Service Account JSON directly in FlowPilot UI *(encrypted with AES-256-GCM)* |
| **Built-in** | **1** | Webhooks | **No connection required** — configure directly on the workflow canvas |

---

## Part 1: App Owner / Admin Setup (`.env` & Render OAuth Apps)

Every OAuth 2.0 provider configured in `services/api/src/integrations/oauthService.js` uses this exact callback URL pattern:

```text
Local Development:   http://localhost:4000/api/v1/integrations/<provider>/callback
Production (Render): https://<YOUR_RENDER_API_DOMAIN>/api/v1/integrations/<provider>/callback
```

Replace `<YOUR_RENDER_API_DOMAIN>` with your deployed Express API host (e.g. `flowpilot-ai-api.onrender.com`). Make sure `API_BASE_URL` in Render matches `https://<YOUR_RENDER_API_DOMAIN>` (no trailing slash).

---

### A. Core & Mandatory OAuth Apps (9 Providers across 7 Developer Portals)

#### 1. Google Workspace (`google` — covers Gmail, Sheets, Calendar, Drive)
- **Portal:** [Google Cloud Console → Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients)
- **Redirect URIs:**
  - `http://localhost:4000/api/v1/integrations/google/callback`
  - `https://<YOUR_RENDER_API_DOMAIN>/api/v1/integrations/google/callback`
- **Steps:**
  1. Go to **Google Auth Platform → Clients → + Create client → Web application**.
  2. Add both Redirect URIs above under **Authorized redirect URIs**.
  3. Under **Google Auth Platform → Audience**, keep **Testing** status and add all allowed Gmail addresses under **Test users** (free up to 100 test users; no verification needed for personal/internal testing).
  4. In **APIs & Services → Library**, enable **Gmail API**, **Google Sheets API**, **Google Calendar API**, and **Google Drive API**.
- **Backend `.env` / Render Variables:**
  ```env
  GOOGLE_CLIENT_ID=...
  GOOGLE_CLIENT_SECRET=...
  GOOGLE_REDIRECT_URI=http://localhost:4000/api/v1/integrations/google/callback   # use Render URL in production
  ```

#### 2. GitHub (`github`)
- **Portal:** [GitHub → Settings → Developer settings → OAuth Apps](https://github.com/settings/developers)
- **Redirect URI:** `<API_BASE_URL>/api/v1/integrations/github/callback`
  *(Note: GitHub only allows one callback URL per OAuth App, so create separate OAuth Apps for Localhost and Production if needed.)*
- **Steps:** Click **New OAuth App** → enter Homepage URL + Callback URL → **Register application** → click **Generate a new client secret**.
- **Backend Variables:**
  ```env
  GITHUB_CLIENT_ID=...
  GITHUB_CLIENT_SECRET=...
  GITHUB_WEBHOOK_SECRET=your-optional-webhook-hmac-secret
  ```

#### 3. Slack (`slack`)
- **Portal:** [Slack API Apps](https://api.slack.com/apps)
- **Redirect URIs:**
  - `http://localhost:4000/api/v1/integrations/slack/callback`
  - `https://<YOUR_RENDER_API_DOMAIN>/api/v1/integrations/slack/callback`
- **Steps:**
  1. Click **Create New App → From scratch**.
  2. Under **Features → OAuth & Permissions → Redirect URLs**, add the callback URLs and click **Save URLs**.
  3. Under **Bot Token Scopes**, add `channels:read`, `chat:write`, `users:read`.
  4. Under **Settings → Basic Information → App Credentials**, copy Client ID, Client Secret, and Signing Secret.
- **Backend Variables:**
  ```env
  SLACK_CLIENT_ID=...
  SLACK_CLIENT_SECRET=...
  SLACK_SIGNING_SECRET=...
  ```

#### 4. Microsoft Outlook & OneDrive (`microsoft_outlook` + `microsoft_onedrive` — 1 Azure App)
- **Portal:** [Azure Portal → App registrations](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade)
- **Redirect URIs (add ALL needed under Web):**
  - `http://localhost:4000/api/v1/integrations/microsoft_outlook/callback`
  - `http://localhost:4000/api/v1/integrations/microsoft_onedrive/callback`
  - `https://<YOUR_RENDER_API_DOMAIN>/api/v1/integrations/microsoft_outlook/callback`
  - `https://<YOUR_RENDER_API_DOMAIN>/api/v1/integrations/microsoft_onedrive/callback`
- **Steps:**
  1. Click **+ New registration**.
  2. For **Supported account types**, choose **"Accounts in any organizational directory and personal Microsoft accounts"** (required so free `@outlook.com` / `@hotmail.com` accounts work!).
  3. Add the **Web** Redirect URIs above under **Authentication**.
  4. Open **Certificates & secrets → + New client secret** and copy the **Value** immediately (not the Secret ID).
  5. Under **API permissions → Add a permission → Microsoft Graph → Delegated**, add `User.Read`, `Mail.ReadWrite`, `Mail.Send`, `Calendars.ReadWrite`, `Files.ReadWrite`, `offline_access`.
- **Backend Variables:**
  ```env
  MICROSOFT_CLIENT_ID=...
  MICROSOFT_CLIENT_SECRET=...
  MICROSOFT_TENANT_ID=common
  ```

#### 5. Zoom (`zoom`)
- **Portal:** [Zoom App Marketplace → Develop → Build App](https://marketplace.zoom.us/develop/create)
- **Redirect URI:** `<API_BASE_URL>/api/v1/integrations/zoom/callback`
- **Steps:**
  1. Create a **General App** (OAuth).
  2. In **Basic Information**, set **OAuth Redirect URL** (and add it to **OAuth Allow Lists**).
  3. Under **Scopes → + Add Scopes**, select `user:read:user`, `meeting:read:meeting`, `meeting:write:meeting` (Free/Basic safe).
- **Backend Variables:**
  ```env
  ZOOM_CLIENT_ID=...
  ZOOM_CLIENT_SECRET=...
  ```

#### 6. Dropbox (`dropbox`)
- **Portal:** [Dropbox App Console](https://www.dropbox.com/developers/apps)
- **Redirect URIs:** `<API_BASE_URL>/api/v1/integrations/dropbox/callback`
- **Steps:**
  1. Click **Create app → Scoped access → Full Dropbox** (or App folder).
  2. Open the **Permissions** tab, check `files.metadata.read`, `files.metadata.write`, `files.content.read`, `files.content.write`, `sharing.write`, and **click Submit at the bottom** *(easy to miss — OAuth fails if skipped!)*.
  3. Open **Settings → OAuth 2 → Redirect URIs** and copy App key & App secret.
- **Backend Variables:**
  ```env
  DROPBOX_CLIENT_ID=...
  DROPBOX_CLIENT_SECRET=...
  ```

#### 7. Zoho CRM & Zoho Books (`zoho_crm` + `zoho_books` — 1 Zoho App)
- **Portal:** [Zoho API Console (India)](https://api-console.zoho.in/) *(or `.com` / `.eu` / `.com.au` matching your Zoho account region)*
- **Redirect URIs (add both):**
  - `<API_BASE_URL>/api/v1/integrations/zoho_crm/callback`
  - `<API_BASE_URL>/api/v1/integrations/zoho_books/callback`
- **Steps:** Click **Add Client → Server-based Applications** → add both Redirect URIs → copy Client ID & Client Secret from the **Client Secret** tab.
- **Backend Variables:**
  ```env
  ZOHO_CLIENT_ID=...
  ZOHO_CLIENT_SECRET=...
  ZOHO_ACCOUNTS_URL=https://accounts.zoho.in
  ZOHO_CRM_API_URL=https://www.zohoapis.in
  ZOHO_BOOKS_API_URL=https://www.zohoapis.in/books/v3
  ```

---

### B. Optional Hybrid OAuth Apps (9 Providers — Already Work via Direct Tokens in UI)

Users can already connect these 9 by pasting a personal token in FlowPilot without any `.env` configuration. Add the env vars below **only if you also want 1-click OAuth login**:

| Provider | Portal | Callback URL Path | Required Backend Env Vars |
|---|---|---|---|
| **Notion** | [notion.so/profile/integrations](https://www.notion.so/profile/integrations) *(Type: Public)* | `/api/v1/integrations/notion/callback` | `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET`, `NOTION_REDIRECT_URI` |
| **Todoist** | [developer.todoist.com/appconsole.html](https://developer.todoist.com/appconsole.html) | `/api/v1/integrations/todoist/callback` | `TODOIST_CLIENT_ID`, `TODOIST_CLIENT_SECRET` |
| **Asana** | [app.asana.com/0/my-apps](https://app.asana.com/0/my-apps) | `/api/v1/integrations/asana/callback` | `ASANA_CLIENT_ID`, `ASANA_CLIENT_SECRET` |
| **GitLab** | `gitlab.com` → User Settings → Applications | `/api/v1/integrations/gitlab/callback` | `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET`, `GITLAB_BASE_URL=https://gitlab.com` |
| **Bitbucket** | Workspace Settings → OAuth consumers | `/api/v1/integrations/bitbucket/callback` | `BITBUCKET_CLIENT_ID`, `BITBUCKET_CLIENT_SECRET` |
| **Netlify** | [app.netlify.com/user/applications](https://app.netlify.com/user/applications) | `/api/v1/integrations/netlify/callback` | `NETLIFY_CLIENT_ID`, `NETLIFY_CLIENT_SECRET` |
| **HubSpot** | HubSpot Developer Account → Public App | `/api/v1/integrations/hubspot/callback` | `HUBSPOT_CLIENT_ID`, `HUBSPOT_CLIENT_SECRET` |
| **Box** | [app.box.com/developers/console](https://app.box.com/developers/console) | `/api/v1/integrations/box/callback` | `BOX_CLIENT_ID`, `BOX_CLIENT_SECRET` |
| **Miro** | [miro.com/app/settings/user-profile/apps](https://miro.com/app/settings/user-profile/apps) | `/api/v1/integrations/miro/callback` | `MIRO_CLIENT_ID`, `MIRO_CLIENT_SECRET` |

---

## Part 2: End-User Step-by-Step Connection Guides (All 36 Integrations)

Inside FlowPilot → **Integrations**, click **ⓘ** on any card to preview steps and actions, or click **Connect** to link your account. Once connected, click **Manage** to control granular Read / Write / Delete permissions and run **Test Health**.

---

### A. Communication (6 Integrations)

#### 1. Google Workspace (Gmail, Sheets, Calendar, Drive)
- **Method:** 1-Click OAuth 2.0
- **Steps:**
  1. Click **Connect** on Google Workspace.
  2. Choose your `@gmail.com` or Google Workspace account.
  3. If shown a Testing notice, click **Continue** and make sure Gmail, Sheets, Calendar, and Drive permission boxes are checked.
  4. Use **Manage** afterward to enable/disable Mail Read, Mail Send/Draft, Mail Delete, Sheets, Calendar, or Drive permissions independently.
- **Unlocks:** 13 actions (`gmail.list_messages`, `gmail.send_email`, `gmail.create_draft`, `gmail.delete_messages`, `sheets.*`, `calendar.*`, `drive.*`) + Gmail trigger.

#### 2. Slack
- **Method:** 1-Click OAuth 2.0
- **Steps:**
  1. Click **Connect** on Slack.
  2. Pick the Slack workspace from the top-right dropdown and click **Allow**.
  3. In Slack, type `/invite @FlowPilot` inside any **private** channel you want workflows to post in or monitor.
- **Unlocks:** `slack.list_channels`, `slack.send_message` + Slack Events webhook trigger.
- **Free-Tier Note:** Slack Free limits workspaces to 10 installed apps.

#### 3. Discord
- **Method:** Bot Token
- **Steps:**
  1. Open [Discord Developer Portal → Applications](https://discord.com/developers/applications) → **New Application** → give it a name.
  2. Left sidebar → **Bot** → click **Reset Token** and copy the Bot Token.
  3. Left sidebar → **OAuth2 → URL Generator** → check **`bot`** → check **Send Messages** & **View Channels** → open the generated URL and invite the bot to your Discord server.
  4. In FlowPilot, click **Connect** on Discord and paste the Bot Token.
- **Unlocks:** `discord.send_message`.

#### 4. Telegram
- **Method:** Bot Token (`@BotFather`)
- **Steps:**
  1. Open Telegram, search for verified **@BotFather**, and tap **Start**.
  2. Send `/newbot`, choose a display name, and choose a username ending in `bot` (e.g., `my_alerts_bot`).
  3. Copy the HTTP API token (`123456:ABC...`), click **Connect** on Telegram in FlowPilot, and paste it.
  4. **Important:** Open your new bot (`t.me/<your_bot>`) and tap **Start** (or add it to your group/channel as Admin) before testing — Telegram blocks bots from messaging users first.
- **Unlocks:** `telegram.send_message`, `telegram.send_media`, `telegram.get_updates` + webhook trigger.

#### 5. Microsoft Outlook
- **Method:** 1-Click OAuth 2.0
- **Steps:**
  1. Click **Connect** on Microsoft Outlook.
  2. Sign in with your `@outlook.com`, `@hotmail.com`, or Microsoft 365 work account and click **Accept**.
- **Unlocks:** `microsoft_outlook.list_emails`, `get_email`, `send_email`, `create_draft`, `list_calendar_events`, `create_calendar_event` + email poll trigger.

#### 6. Zoom
- **Method:** 1-Click OAuth 2.0
- **Steps:**
  1. Click **Connect** on Zoom, log in to your Zoom account (Free Basic or Pro), and click **Allow**.
- **Unlocks:** `zoom.get_current_user`, `list_meetings`, `get_meeting`, `create_meeting` + meeting poll trigger.
- **Free-Tier Note:** Basic accounts cap group meetings at 40 minutes; cloud recording endpoints require a paid Zoom plan.

---

### B. Project Management (2 Integrations)

#### 7. Todoist
- **Method:** API Token *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. Open [Todoist → Settings → Integrations → Developer](https://app.todoist.com/app/settings/integrations/developer).
  2. Scroll to the bottom and click **Copy to clipboard** under **API token**.
  3. In FlowPilot, click **Connect** on Todoist and paste the token.
- **Unlocks:** `todoist.list_projects`, `list_tasks`, `create_task`, `update_task`, `complete_task`, `reopen_task`, `delete_task` + task poll trigger.

#### 8. Asana
- **Method:** Personal Access Token (PAT) *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. Open [Asana Developer Console (`app.asana.com/0/my-apps`)](https://app.asana.com/0/my-apps).
  2. Under **Personal access tokens**, click **+ Create new token**, name it `FlowPilot`, and copy it immediately.
  3. Paste the token into FlowPilot **Connect**.
- **Unlocks:** `asana.list_workspaces`, `list_projects`, `list_tasks`, `create_task`, `update_task`.

---

### C. Developer Tools & DevOps (9 Integrations)

#### 9. GitHub
- **Method:** 1-Click OAuth 2.0
- **Steps:**
  1. Click **Connect** on GitHub and sign in.
  2. Click **Grant** next to any GitHub Organizations whose private repos you want automated, then click **Authorize**.
- **Unlocks:** `github.list_repositories`, `list_issues`, `create_issue`, `create_comment`, `list_pull_requests`, `get_repository` + webhook trigger.

#### 10. Webhooks
- **Method:** Built-in (`hmac_secret`)
- **Steps:** No connection needed — drag **Webhook Trigger (`trigger.webhook`)** or **HTTP Request (`http.request`)** directly onto the workflow canvas in **Create Workflow**.

#### 11. GitLab
- **Method:** Personal Access Token *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. Open [GitLab → Preferences → Access tokens](https://gitlab.com/-/user_settings/personal_access_tokens).
  2. Click **Add new token**, name it `FlowPilot`, check **`api`** scope, and copy the `glpat-...` token.
  3. In FlowPilot **Connect**, keep `https://gitlab.com` (or enter your HTTPS self-hosted URL) and paste the token.
- **Unlocks:** `gitlab.list_projects`, `list_issues`, `create_issue`, `update_issue`, `list_merge_requests`, `get_pipeline_status`, `trigger_pipeline` + webhook trigger.

#### 12. Bitbucket Cloud
- **Method:** Workspace/Repo Access Token *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. In Bitbucket, open your Workspace or Repository → **Settings → Access tokens** → **Create Access Token** with Repositories, Pull Requests, and Pipelines scopes.
  2. Copy the `ATCTT...` token and paste it into FlowPilot **Connect**.
- **Unlocks:** `bitbucket.list_repositories`, `list_pull_requests`, `create_issue`, `list_pipelines`, `trigger_pipeline`.

#### 13. Azure DevOps
- **Method:** Organization Slug + PAT
- **Steps:**
  1. Open [dev.azure.com](https://dev.azure.com/) and note your organization slug from `dev.azure.com/<YOUR_ORG>`.
  2. Click the **User Settings** icon (top-right) → **Personal access tokens → + New Token** with Work Items, Code, and Build scopes.
  3. In FlowPilot **Connect**, enter `<YOUR_ORG>` (slug only, not the URL) and paste the PAT.
- **Unlocks:** `azure_devops.list_projects`, `create_work_item`, `update_work_item`, `list_repositories`, `list_builds`, `trigger_pipeline`.

#### 14. Jenkins
- **Method:** Public HTTPS Base URL + Username + API Token
- **Steps:**
  1. Log into Jenkins → click your **Username (top-right) → Security** (or Configure) → **API Token → Add new Token → Generate**.
  2. In FlowPilot **Connect**, enter your **publicly reachable `https://...`** Jenkins URL, username, and API token *(private/localhost URLs are blocked by SSRF security)*.
- **Unlocks:** `jenkins.list_jobs`, `get_build_status`, `get_build_log`, `trigger_build`.

#### 15. Vercel
- **Method:** Access Token
- **Steps:**
  1. Open [vercel.com/account/tokens](https://vercel.com/account/tokens) → **Create** → choose scope (Personal or Team) → copy the token.
  2. Paste into FlowPilot **Connect** (only enter **Team ID** if scoped to a Team).
- **Unlocks:** `vercel.list_projects`, `list_deployments`, `get_deployment`, `trigger_deployment` + webhook.
- **Tier Note:** Vercel Hobby plans permit personal, non-commercial use only.

#### 16. Netlify
- **Method:** Personal Access Token *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. Open [Netlify → User settings → Applications](https://app.netlify.com/user/applications#personal-access-tokens) → **Personal access tokens → New access token**.
  2. Copy the `nfp_...` token and paste it into FlowPilot **Connect**.
- **Unlocks:** `netlify.list_sites`, `list_deploys`, `trigger_deploy`.

#### 17. Docker Hub
- **Method:** Username + Personal Access Token
- **Steps:**
  1. Open [Docker Hub → Account Settings → Personal access tokens](https://hub.docker.com/settings/security) → **Generate new token**.
  2. In FlowPilot **Connect**, enter your Docker ID **username** (handle, not email) and `dckr_pat_...` token.
- **Unlocks:** `docker_hub.list_repositories`, `list_tags`.

---

### D. CRM (3 Integrations)

#### 18. HubSpot
- **Method:** Private App Token *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. In HubSpot, click **Settings (gear icon)** → **Integrations → Private Apps → Create a private app**.
  2. Open **Scopes**, check `crm.objects.contacts`, `crm.objects.companies`, and `crm.objects.deals` (read & write).
  3. Click **Create app → Show token**, copy `pat-...`, and paste it into FlowPilot **Connect**.
- **Unlocks:** `hubspot.list_objects`, `search_objects`, `create_contact`, `update_contact`, `create_company`, `create_deal` + contact poll trigger.

#### 19. Zoho CRM
- **Method:** 1-Click OAuth 2.0
- **Steps:**
  1. Click **Connect** on Zoho CRM, sign in with your Zoho account (matching the configured region, e.g. `zoho.in`), and click **Accept**.
- **Unlocks:** `zoho_crm.list_records`, `search_records`, `create_record`, `update_record` + lead poll trigger.

#### 20. Freshsales
- **Method:** Domain + API Key
- **Steps:**
  1. Log into Freshsales → click your **Profile Icon (top-right) → Personal Settings → API Settings**.
  2. Copy **Your API Key** and check your domain hostname (e.g., `mycompany.myfreshworks.com`, without `https://`).
  3. Paste Domain and API Key into FlowPilot **Connect**.
- **Unlocks:** `freshsales.search_records`, `create_record`, `update_record`.

---

### E. Storage & Collaboration (5 Integrations)

#### 21. Notion
- **Method:** Internal Integration Secret (`ntn_...`) *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. Open [notion.so/profile/integrations](https://www.notion.so/profile/integrations) (**Developer tools**).
  2. Click the **Developer connections** tab → click **+ New connection** (blue button) → name it `FlowPilot`, select your workspace, choose **Type = Internal**, and Save. *(Alternatively, create a user token under **Personal access tokens**.)*
  3. Open the **Configuration** tab → copy **Internal Integration Secret (`ntn_...`)** and paste it into FlowPilot **Connect**.
  4. **Crucial step in Notion:** Open every Notion page or database you want automated → click **`•••`** (top-right) → **Connections** → select your FlowPilot integration. Without this, Notion returns 0 pages.
- **Unlocks:** `notion.search_pages`, `create_page`, `query_database`.

#### 22. Microsoft OneDrive
- **Method:** 1-Click OAuth 2.0
- **Steps:** Click **Connect** on OneDrive, sign in with your personal Microsoft or M365 account, and click **Accept**.
- **Unlocks:** `microsoft_onedrive.list_files`, `search_files`, `upload_file`, `download_file`, `create_folder` + file poll trigger.

#### 23. Dropbox
- **Method:** 1-Click OAuth 2.0
- **Steps:** Click **Connect** on Dropbox, log in to Dropbox, and click **Allow**.
- **Unlocks:** `dropbox.list_folder`, `search_files`, `upload_file`, `download_file`, `create_folder`, `create_shared_link` + folder poll trigger.

#### 24. Box
- **Method:** 60-min Developer Token *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. Open [Box Developer Console](https://app.box.com/developers/console) → **Create Platform App → Custom App → User Authentication (OAuth 2.0)**.
  2. Under **Configuration → Developer Token**, click **Generate Developer Token**, copy it, and paste into FlowPilot **Connect** *(note: expires after 60 minutes for quick testing)*.
- **Unlocks:** `box.list_folder`, `search_files`, `upload_file`, `download_file`, `create_folder`, `create_shared_link`.

#### 25. Miro
- **Method:** App Access Token *(or OAuth 2.0 if enabled)*
- **Steps:**
  1. Open [Miro → Profile Settings → Your apps](https://miro.com/app/settings/user-profile/apps) → **+ Create new app**.
  2. Check **`boards:read`** and **`boards:write`** under Permissions.
  3. Scroll down → click **Install app and get OAuth token** → choose your team → copy the Access Token into FlowPilot **Connect**.
- **Unlocks:** `miro.list_boards`, `list_items`, `create_sticky_note`, `update_item`.

---

### F. Databases (6 Integrations — Read-Only Default + SSRF Guards)

> **Security Note for All Databases:** New connections start in **Read-Only** mode by default. Only Workspace Admins can enable Insert/Update/Delete via **Manage → Allowed Access Permissions**. Loopback (`localhost`, `127.0.0.1`) and private LAN IPs are blocked — use public cloud endpoints with TLS.

#### 26. Supabase
- **Method:** Project URL + API Key
- **Steps:**
  1. Open [Supabase Dashboard](https://supabase.com/dashboard) → select project → **Project Settings (gear icon)**.
  2. Copy **Project URL** (`https://xxxx.supabase.co`) from **Data API** and copy your **`anon`** (RLS-safe) or **`service_role`** secret key from **API Keys**.
  3. Paste both into FlowPilot **Connect**.
- **Unlocks:** `supabase.list_tables`, `select_rows`, `insert_rows`, `update_rows`.

#### 27. PostgreSQL
- **Method:** TLS Connection URI
- **Steps:**
  1. Open your Postgres host (Neon, Supabase Pooler, Render Postgres, RDS) and copy its public `postgresql://USER:PASS@HOST:PORT/DB?sslmode=require` URI.
  2. Paste into FlowPilot **Connect**.
- **Unlocks:** `postgresql.list_tables`, `execute_query`, `insert_row`, `update_rows`, `delete_rows`.

#### 28. MySQL / TiDB
- **Method:** TLS Connection URI
- **Steps:**
  1. Open your cluster dashboard (e.g., TiDB Cloud → **Clusters → Connect**) and copy the `mysql://USER:PASS@HOST:4000/DB` string.
  2. Paste into FlowPilot **Connect**.
- **Unlocks:** `mysql.list_tables`, `execute_query`, `insert_row`, `update_rows`, `delete_rows`.

#### 29. Firebase (Firestore)
- **Method:** Project ID + Service Account JSON
- **Steps:**
  1. Open [Firebase Console](https://console.firebase.google.com/) → **Gear Icon → Project settings → Service accounts**.
  2. Click **Generate new private key** to download the `.json` key file.
  3. Open the `.json` file in a text editor, copy all contents, and paste your **Project ID** + full **Service Account JSON** into FlowPilot **Connect**.
- **Unlocks:** `firebase.query_collection`, `get_document`, `create_document`, `update_document`, `delete_document`.

#### 30. MongoDB Atlas
- **Method:** `mongodb+srv://` URI + Database Name
- **Steps:**
  1. In [MongoDB Atlas](https://cloud.mongodb.com/), verify you have a DB user under **Security → Database Access**.
  2. Under **Security → Network Access → + Add IP Address**, allow `0.0.0.0/0` so cloud servers can connect.
  3. Click **Database → Connect → Drivers**, copy `mongodb+srv://...`, replace `<db_password>` with your actual password, and paste URI + Database Name in FlowPilot.
- **Unlocks:** `mongodb_atlas.list_collections`, `find_documents`, `aggregate`, `insert_document`, `update_document`, `delete_document`.

#### 31. Redis
- **Method:** TLS Redis URL (`rediss://...`)
- **Steps:**
  1. Open Upstash or Redis Cloud → open your database **Details / Connect** and copy the full `rediss://default:PASSWORD@HOST:PORT` string.
  2. Paste into FlowPilot **Connect**.
- **Unlocks:** `redis.get_key`, `set_key`, `delete_key`, `key_metadata`, `hash_operation`, `list_operation` *(dangerous admin commands like `FLUSHALL`/`CONFIG` are blocked)*.

---

### G. Data & Analytics, Forms, Finance (3 Integrations)

#### 32. Google BigQuery
- **Method:** GCP Project ID + Service Account JSON
- **Steps:**
  1. Open [Google Cloud Console → IAM & Admin → Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts) → **+ Create Service Account**.
  2. Assign roles **BigQuery Data Viewer** and **BigQuery Job User** (plus **BigQuery Data Editor** if inserting).
  3. Open the account → **Keys → Add key → Create new key → JSON** → paste Project ID + JSON contents into FlowPilot **Connect**.
- **Unlocks:** `google_bigquery.list_datasets`, `list_tables`, `execute_query`.

#### 33. Tally
- **Method:** Tally API Key (`tly-...`)
- **Steps:**
  1. Open [tally.so/settings/api-keys](https://tally.so/settings/api-keys) → **Create API key**.
  2. Copy `tly-...` and paste into FlowPilot **Connect** (Webhook Signing Secret is optional).
- **Unlocks:** `tally.list_forms`, `list_submissions`, `get_submission` + form submission webhook trigger.

#### 34. Zoho Books
- **Method:** 1-Click OAuth 2.0
- **Steps:** Click **Connect** on Zoho Books, log in to Zoho, choose your organization, and click **Accept**.
- **Unlocks:** `zoho_books.list_organizations`, `list_contacts`, `list_invoices`, `get_invoice`, `list_expenses`, `create_invoice`, `update_invoice`.

---

### H. AI Providers (2 Integrations)

#### 35. Google Gemini
- **Method:** Google AI Studio API Key (`AIzaSy...`)
- **Steps:**
  1. Open [Google AI Studio (`aistudio.google.com/app/apikey`)](https://aistudio.google.com/app/apikey) → **Create API key**.
  2. Copy `AIzaSy...`, click **Connect** on Google Gemini in FlowPilot, paste it (default model: `gemini-2.5-flash`), and verify.
- **Unlocks:** `google_gemini.list_models`, `generate_text`, `generate_structured` + personal quota override for `ai.*` nodes.

#### 36. Groq
- **Method:** Groq API Key (`gsk_...`)
- **Steps:**
  1. Open [GroqCloud Console (`console.groq.com/keys`)](https://console.groq.com/keys) → **Create API Key**.
  2. Copy `gsk_...` immediately, paste into FlowPilot **Connect** (default model: `llama-3.3-70b-versatile`), and verify.
- **Unlocks:** `groq.list_models`, `generate_text`, `generate_structured` + personal quota override for `ai.*` nodes.

---

## Troubleshooting Common Issues

- **Card says `env_needed` and `Connect` is disabled:** That integration uses OAuth 2.0 and the backend environment variables (Part 1) are not set in `.env` or Render yet.
- **`redirect_uri_mismatch` during OAuth login:** Make sure the exact `<API_BASE_URL>/api/v1/integrations/<provider>/callback` matches `API_BASE_URL` in Render / `.env` and has no trailing slash.
- **Notion connects cleanly, but searches return 0 pages:** Open each Notion page/database → **`•••` (top-right) → Connections** → add your Notion connection.
- **Google login shows "App has not been verified":** In Google Auth Platform → **Audience**, keep **Testing** and make sure the signing-in Gmail is listed under **Test users** (free up to 100 users), or click **Continue** on the warning screen.
- **Database or Jenkins connection rejected immediately:** FlowPilot's SSRF guard blocks `localhost`, `127.0.0.1`, and private LAN IPs (`10.x`, `192.168.x`) — use a public cloud host with TLS/HTTPS.
