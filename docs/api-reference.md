# FlowPilot AI — API Reference (`/api/v1`)

All `/api/v1/*` routes (except OAuth callbacks and incoming webhooks) require `Authorization: Bearer <Firebase ID Token>` and `X-Workspace-Id: <workspaceId>` for workspace-scoped resources.

- **Me & Workspaces**: `GET/PATCH /me`, `GET /me/workspaces`, `POST /workspaces`, `GET/PATCH /workspaces/:id`, `GET/POST/PATCH/DELETE /workspaces/:id/members`
- **Workflows**: `POST /workflows/generate`, `GET/POST /workflows`, `GET/PATCH/DELETE /workflows/:id`, `GET /workflows/:id/versions`, `POST /workflows/:id/validate|simulate|test|execute|activate|pause|resume`
- **Runs**: `GET /runs`, `GET /runs/:id`, `GET /runs/:id/nodes`, `GET /runs/:id/events` (JSON & SSE), `POST /runs/:id/cancel|retry|diagnose`
- **Integrations**: `GET /integrations/catalog`, `GET /integrations`, `POST /integrations/:provider/connect`, `GET /integrations/:provider/callback`, `POST /integrations/:id/test`, `DELETE /integrations/:id`
- **Approvals**: `GET /approvals`, `GET /approvals/:id`, `POST /approvals/:id/approve|reject`
- **Schedules**: `GET/POST /schedules`, `PATCH/DELETE /schedules/:id`
- **Webhooks**: `POST /webhooks/endpoints`, `POST /webhooks/incoming/:publicId`, `POST /webhooks/providers/:provider`
- **Dashboard**: `GET /dashboard/metrics`, `GET /dashboard/notifications`, `POST /dashboard/notifications/:id/read`
