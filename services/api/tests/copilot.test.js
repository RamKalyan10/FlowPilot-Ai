import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { evaluateActionPolicy } from '../src/services/copilot/actionPolicy.js';
import { getCopilotTool } from '../src/services/copilot/toolRegistry.js';
import { executeOrProposeTool } from '../src/services/copilot/toolExecutor.js';

test('Copilot actionPolicy enforces safe vs confirmation-required actions', () => {
  assert.equal(evaluateActionPolicy('navigate_to_page').requiresConfirmation, false);
  assert.equal(evaluateActionPolicy('search_workflows').requiresConfirmation, false);
  assert.equal(evaluateActionPolicy('create_workflow_draft').requiresConfirmation, false);

  assert.equal(evaluateActionPolicy('activate_workflow').requiresConfirmation, true);
  assert.equal(evaluateActionPolicy('delete_workflow').requiresConfirmation, true);
  assert.equal(evaluateActionPolicy('disconnect_integration').requiresConfirmation, true);
  assert.equal(evaluateActionPolicy('approve_workflow_action').requiresConfirmation, true);
  assert.equal(evaluateActionPolicy('apply_workflow_change').requiresConfirmation, true);
  assert.equal(evaluateActionPolicy('unclassified_unknown_tool').requiresConfirmation, true);
});

test('Copilot toolRegistry rejects non-allowlisted tools and invalid routes', async () => {
  assert.equal(getCopilotTool('arbitrary_shell_exec'), null);

  const navTool = getCopilotTool('navigate_to_page');
  assert.ok(navTool);
  await assert.rejects(
    () =>
      navTool.handler(
        { routeKey: 'https://evil.example.com/phish' },
        { workspaceId: 'ws-1', userId: 'u-1' }
      ),
    /not in navigation allowlist/
  );

  const okNav = await navTool.handler(
    { routeKey: 'integrations', query: { provider: 'google' } },
    { workspaceId: 'ws-1', userId: 'u-1' }
  );
  assert.equal(okNav.navigationAction.routeKey, 'integrations');
  assert.equal(okNav.navigationAction.type, 'navigate');
});

test('Copilot toolExecutor enforces RBAC role checks before tool execution', async () => {
  await assert.rejects(
    () =>
      executeOrProposeTool({
        toolName: 'activate_workflow',
        argumentsObj: { workflowId: 'wf-1' },
        workspaceId: 'ws-1',
        workspaceRole: 'viewer',
        userId: 'u-1',
        sessionId: 'sess-1',
      }),
    (err) => err.statusCode === 403 && /requires workspace role/.test(err.message)
  );

  await assert.rejects(
    () =>
      executeOrProposeTool({
        toolName: 'nonexistent_tool',
        argumentsObj: {},
        workspaceId: 'ws-1',
        workspaceRole: 'owner',
        userId: 'u-1',
        sessionId: 'sess-1',
      }),
    (err) => err.statusCode === 400 && /not allowlisted/.test(err.message)
  );
});

test('Copilot HTTP routes require Firebase authentication (401 when unauthenticated)', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1/copilot`;

  try {
    const r1 = await fetch(`${baseUrl}/sessions`, { method: 'GET' });
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${baseUrl}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauth test' }),
    });
    assert.equal(r2.status, 401);

    const r3 = await fetch(`${baseUrl}/sessions/s1/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hello' }),
    });
    assert.equal(r3.status, 401);

    const r4 = await fetch(`${baseUrl}/sessions/s1/actions/a1/confirm`, { method: 'POST' });
    assert.equal(r4.status, 401);

    const r5 = await fetch(`${baseUrl}/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: 'AAAA', mimeType: 'audio/webm' }),
    });
    assert.equal(r5.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
