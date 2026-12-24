# FlowPilot AI — Security Architecture

## 1. Authentication & Authorization
- **Firebase Authentication**: Users authenticate on the frontend via Firebase Auth.
- **Backend Verification**: `services/api` verifies the `Authorization: Bearer <idToken>` header using `firebase-admin` (`auth().verifyIdToken(token)`).
- **Workspace RBAC**: Every workspace-scoped route checks `workspace_members` in TiDB for `(workspace_id, user_id)` and enforces minimum role (`viewer` < `editor` < `admin` < `owner`).
- **Tenant Isolation**: All TiDB queries and MongoDB queries include `workspace_id` / `workspaceId` filters derived from the verified membership, never trusting client-supplied workspace IDs without authorization.

## 2. Credential Vault & Encryption
- OAuth access tokens, refresh tokens, and API secrets are stored exclusively in MongoDB `credential_vault`.
- Encrypted using **AES-256-GCM** with a 32-byte key from `CREDENTIAL_ENCRYPTION_KEY` and unique 12-byte random IV per record.
- `keyVersion` is stored alongside the ciphertext to support key rotation.
- Decrypted credentials are never returned to the frontend, never placed in workflow JSON, never logged, and never sent to an LLM.

## 3. Execution & Expression Safety
- **No `eval` / arbitrary code**: Logic nodes (`IF/ELSE`, `Switch`, `Filter`) use `json-logic-js` or safe path interpolation (`{{nodes.nodeId.output.field}}`). LLMs cannot generate executable JS/Python.
- **SSRF Protection**: `http.request` nodes and `services/browser-worker` validate URLs before connecting, resolving DNS and blocking loopback (`127.0.0.0/8`, `::1`), private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local (`169.254.0.0/16`), and cloud metadata endpoints (`169.254.169.254`).

## 4. Webhook & Internal Service Security
- **Webhooks**: Incoming provider webhooks verify cryptographic signatures (HMAC-SHA256 for GitHub/Slack/custom webhooks, Ed25519 for Discord) and enforce idempotency keys.
- **Internal Service Auth**: `services/ai` and `services/browser-worker` require `X-Internal-Service-Token` matching `INTERNAL_SERVICE_TOKEN` using constant-time comparison (`crypto.timingSafeEqual`).

## 5. AI Security
- Third-party content (emails, web pages, issues) is wrapped as untrusted data in prompts.
- All AI-generated workflows pass deterministic JSON Schema and graph validation before being saved or presented as valid.
- AI repair proposals are saved as candidate changes requiring user review/approval before creating a new workflow version.
