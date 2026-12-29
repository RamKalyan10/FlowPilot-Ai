import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { normalizeCronExpression } from '../src/repositories/scheduleRepo.js';
import { analyzeNodeReplacement, analyzeNodeDisable, computeWorkflowDiff } from '@flowpilot/contracts';
import { triggerWorkerWake, resetWorkerWakeStateForTest } from '../src/services/workerWake.js';

test('Workflow Studio API endpoints enforce authentication before workspace access', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1/workflows/wf-test`;

  try {
    const endpoints = [
      ['POST', '/publish'],
      ['PATCH', '/settings'],
      ['PATCH', '/favorite'],
      ['POST', '/duplicate'],
      ['POST', '/nodes/compatibility'],
      ['POST', '/nodes/n1/test'],
      ['GET', '/versions/1/diff'],
      ['POST', '/versions/1/restore'],
    ];
    for (const [method, suffix] of endpoints) {
      const res = await fetch(`${baseUrl}${suffix}`, {
        method,
        headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify({}),
      });
      assert.equal(res.status, 401, `${method} ${suffix} should require auth`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('normalizeCronExpression normalizes 5-field and 6-field cron expressions cleanly', () => {
  assert.equal(normalizeCronExpression('0 9 * * 1-5'), '0 9 * * 1-5');
  assert.equal(normalizeCronExpression('0 0 9 * * 1-5'), '0 0 9 * *');
  assert.equal(normalizeCronExpression(''), '0 9 * * *');
});

test('Studio compatibility and workflow diff helpers detect breaking node changes accurately', () => {
  const def = {
    schemaVersion: '1.0',
    name: 'Sync Flow',
    trigger: { nodeId: 't1' },
    nodes: [
      { id: 't1', type: 'trigger.manual', label: 'Start', config: {} },
      { id: 's1', type: 'sheets.read_values', label: 'Sheet Rows', config: { spreadsheetId: 'abc', range: 'A1:B10' } },
      { id: 'm1', type: 'gmail.send_email', label: 'Mail', config: { to: '{{nodes.s1.output.values}}', subject: 'Hi', body: 'Done' } },
    ],
    edges: [
      { id: 'e1', source: 't1', sourcePort: 'output', target: 's1', targetPort: 'input' },
      { id: 'e2', source: 's1', sourcePort: 'output', target: 'm1', targetPort: 'input' },
    ],
  };

  const replaceImpact = analyzeNodeReplacement({ definition: def, nodeId: 's1', newType: 'notion.query_database' });
  assert.equal(replaceImpact.ok, true);
  assert.equal(replaceImpact.providerChanged, true);
  assert.ok(replaceImpact.droppedKeys.includes('spreadsheetId'));
  assert.ok(replaceImpact.missingRequired.includes('databaseId'));

  const disableImpact = analyzeNodeDisable({ definition: def, nodeId: 's1' });
  assert.equal(disableImpact.canDisable, true);
  assert.equal(disableImpact.affectedDownstream.length, 1);

  const updatedDef = {
    ...def,
    nodes: [...def.nodes, { id: 'sl1', type: 'slack.send_message', label: 'Notify', config: { channel: '#ops', text: 'Done' } }],
  };
  const diff = computeWorkflowDiff(def, updatedDef);
  assert.equal(diff.addedNodes.length, 1);
  assert.equal(diff.addedNodes[0].id, 'sl1');
});

test('triggerWorkerWake pings worker /health and debounces rapid subsequent wake calls', async () => {
  resetWorkerWakeStateForTest();
  const called = [];
  let fakeNow = 100000;
  const mockFetch = async (url) => {
    called.push(url);
    return { ok: true, status: 200 };
  };

  const first = await triggerWorkerWake({
    workerUrl: 'https://flowpilot-worker.onrender.com/',
    fetchImpl: mockFetch,
    nowFn: () => fakeNow,
    debounceMs: 30000,
  });
  assert.equal(first.skipped, false);
  assert.equal(first.ok, true);
  assert.deepEqual(called, ['https://flowpilot-worker.onrender.com/health']);

  fakeNow += 5000;
  const second = await triggerWorkerWake({
    workerUrl: 'https://flowpilot-worker.onrender.com',
    fetchImpl: mockFetch,
    nowFn: () => fakeNow,
    debounceMs: 30000,
  });
  assert.equal(second.skipped, true);
  assert.equal(second.reason, 'debounced');
  assert.equal(called.length, 1);

  fakeNow += 31000;
  const third = await triggerWorkerWake({
    workerUrl: 'https://flowpilot-worker.onrender.com',
    fetchImpl: mockFetch,
    nowFn: () => fakeNow,
    debounceMs: 30000,
  });
  assert.equal(third.skipped, false);
  assert.equal(called.length, 2);
});
