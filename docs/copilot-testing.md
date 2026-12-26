# FlowPilot Copilot Testing Guide

## Automated Test Suites

1. **Contracts (`packages/contracts`)**:
   ```bash
   npm run test:contracts
   ```
2. **Express API & Security (`services/api/tests/copilot.test.js`)**:
   ```bash
   npm run test:api
   ```
   Covers `actionPolicy`, `toolRegistry` allowlists & Zod checks, `toolExecutor` RBAC role checks, and `401` rejection on unauthenticated `/api/v1/copilot/*` requests.
3. **Python AI Service & LangGraph (`services/ai/tests/test_copilot.py`)**:
   ```bash
   cd services/ai && pytest
   ```
   Covers intent classification, multi-turn clarification, workflow generation graph reuse, workflow modification proposals, allowlisted navigation, troubleshooting tool planning, and `401` internal service auth.
4. **Frontend React UI (`apps/web/src/tests/Copilot.test.jsx`)**:
   ```bash
   npm run test:web
   ```
   Covers route allowlist safety, Markdown link sanitization, `Ctrl+K` / launcher toggling, mode tabs, starter prompts, and speech-recognition unsupported fallback.
5. **Playwright E2E (`tests/e2e/copilot.spec.js`)**:
   Run with `npx playwright test tests/e2e/copilot.spec.js` (set `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD` for authenticated journeys).
