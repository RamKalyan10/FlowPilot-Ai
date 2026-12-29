import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeNodeReplacement,
  analyzeNodeDisable,
  computeWorkflowDiff,
  validateWorkflowDefinition,
} from '../index.js';

const baseWf = {
  schemaVersion: '1.0',
  name: 'Sheet to Mail',
  trigger: { nodeId: 't1' },
  nodes: [
    { id: 't1', type: 'trigger.manual', version: 1, config: {} },
    { id: 'fetch_rows', type: 'sheets.read_values', version: 1, config: { spreadsheetId: 'sheet-123', range: 'A1:D10' } },
    { id: 'send_mail', type: 'gmail.send_email', version: 1, config: { to: 'a@b.com', subject: 'Report', body: '{{nodes.fetch_rows.output.values}}' } },
  ],
  edges: [
    { id: 'e1', source: 't1', sourcePort: 'output', target: 'fetch_rows', targetPort: 'input' },
    { id: 'e2', source: 'fetch_rows', sourcePort: 'output', target: 'send_mail', targetPort: 'input' },
  ],
  settings: { executionTimeoutSeconds: 900, errorPolicy: 'stop', maxRetries: 2, approvalPolicy: 'workspace_default', timezone: 'Asia/Kolkata' },
};

test('analyzeNodeReplacement detects incompatible fields, missing required keys, and downstream references', () => {
  const analysis = analyzeNodeReplacement({
    definition: baseWf,
    nodeId: 'fetch_rows',
    newType: 'postgresql.execute_query',
  });
  assert.equal(analysis.ok, true);
  assert.equal(analysis.providerChanged, true);
  assert.deepEqual(analysis.missingRequired, ['sql']);
  assert.deepEqual(analysis.droppedKeys, ['spreadsheetId', 'range']);
  assert.equal(analysis.affectedDownstream.length, 1);
  assert.equal(analysis.affectedDownstream[0].nodeId, 'send_mail');
});

test('analyzeNodeDisable and validator warn on disabled node referenced downstream and block disabled trigger', () => {
  const disInfo = analyzeNodeDisable({ definition: baseWf, nodeId: 'fetch_rows' });
  assert.equal(disInfo.canDisable, true);
  assert.equal(disInfo.affectedDownstream.length, 1);

  const disabledFetchWf = {
    ...baseWf,
    nodes: baseWf.nodes.map((n) => (n.id === 'fetch_rows' ? { ...n, disabled: true, notes: 'Paused temporarily' } : n)),
  };
  const vWarn = validateWorkflowDefinition(disabledFetchWf);
  assert.equal(vWarn.valid, true);
  assert.ok(vWarn.warnings.some((w) => w.code === 'DISABLED_NODE_REFERENCED'));

  const disabledTrigWf = {
    ...baseWf,
    nodes: baseWf.nodes.map((n) => (n.id === 't1' ? { ...n, disabled: true } : n)),
  };
  const vErr = validateWorkflowDefinition(disabledTrigWf);
  assert.equal(vErr.valid, false);
  assert.ok(vErr.errors.some((e) => e.code === 'DISABLED_TRIGGER_NODE'));
});

test('computeWorkflowDiff identifies added, removed, modified nodes and settings changes', () => {
  const nextWf = {
    ...baseWf,
    nodes: [
      baseWf.nodes[0],
      { ...baseWf.nodes[1], config: { spreadsheetId: 'sheet-999', range: 'A1:Z20' } },
      { id: 'notify', type: 'slack.send_message', version: 1, config: { channel: 'C1', text: 'Done' } },
    ],
    edges: [
      baseWf.edges[0],
      { id: 'e3', source: 'fetch_rows', sourcePort: 'output', target: 'notify', targetPort: 'input' },
    ],
    settings: { ...baseWf.settings, maxRetries: 4 },
  };
  const diff = computeWorkflowDiff(baseWf, nextWf);
  assert.equal(diff.hasChanges, true);
  assert.equal(diff.addedNodes.length, 1);
  assert.equal(diff.removedNodes.length, 1);
  assert.equal(diff.modifiedNodes.length, 1);
  assert.equal(diff.settingsChanged, true);
});
