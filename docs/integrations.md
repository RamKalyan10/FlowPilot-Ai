# FlowPilot AI — Integrations

Every provider in `services/api/src/integrations/catalog.js` reports `configured: true/false` based on real environment credentials. Unconfigured providers display `not_configured` with setup instructions.

## Supported Providers
- **Google Workspace (`google`)**: Gmail (`list_messages`, `read_message`, `send_email`, `create_draft`), Google Sheets (`read_values`, `append_rows`, `update_cells`), Google Calendar (`list_events`, `create_event`), Google Drive (`list_files`, `upload_file`). Uses OAuth 2.0 with PKCE.
- **GitHub (`github`)**: `list_repositories`, `list_issues`, `create_issue`, `update_issue`, `list_pull_requests`, `create_comment`, plus HMAC-SHA256 webhook verification.
- **Slack (`slack`)**: `send_message`, `list_channels`, plus Slack v0 signature verification.
- **Notion (`notion`)**: `search_pages`, `create_page`, `query_database`.
- **Discord (`discord`)**: `send_message` via Bot Token.
- **Webhooks (`webhooks`)**: Per-workflow signed incoming webhook endpoints (`/api/v1/webhooks/incoming/:publicId`).

All OAuth tokens are encrypted at rest in MongoDB `credential_vault` using AES-256-GCM.
