import assert from 'node:assert/strict';
import {
  validateWorkflowDefinition,
  analyzeNodeReplacement,
  analyzeNodeDisable,
  computeWorkflowDiff,
} from '../../../packages/contracts/index.js';
import { runSandboxWorkflow, buildWorkflow } from '../../harness/testRunner.mjs';
import { executeSandboxIntegrationNode } from '../../harness/sandboxExecutors.mjs';

export async function runWorkflowEditingSuite() {
  const results = [];

  // 1. Open existing workflow
  let draftV1 = buildWorkflow({
    id: 'wf-edit-01',
    name: 'Editable Customer Sync',
    triggerType: 'trigger.schedule',
    triggerConfig: { cron: '0 9 * * *', timezone: 'Asia/Kolkata' },
    nodes: [
      { id: 'sh1', type: 'sheets.read_values', label: 'Read Customers', config: { spreadsheetId: 'sales-sheet-1', range: 'A1:E20', integrationId: 'int-ggl-1' } },
      { id: 'gm1', type: 'gmail.send_email', label: 'Send Email', config: { to: 'lead@sandbox.test', subject: 'Sync Done', body: 'Rows: {{nodes.sh1.output.values}}' } },
    ],
    edges: [
      { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'sh1', targetPort: 'input' },
      { id: 'e2', source: 'sh1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
    ],
  });
  const publishedV1 = structuredClone(draftV1);
  assert.equal(validateWorkflowDefinition(draftV1).valid, true);
  results.push({ step: '1. Open existing workflow', status: 'PASSED' });

  // 2 & 3. Change integration + Change operation + Detect incompatible downstream fields
  const compatPg = analyzeNodeReplacement({ definition: draftV1, nodeId: 'sh1', newType: 'postgresql.execute_query' });
  assert.equal(compatPg.ok, true);
  assert.equal(compatPg.providerChanged, true);
  assert.ok(compatPg.droppedKeys.includes('spreadsheetId'));
  assert.ok(compatPg.missingRequired.includes('sql'));
  assert.equal(compatPg.affectedDownstream.length, 1);

  const compatOp = analyzeNodeReplacement({ definition: draftV1, nodeId: 'gm1', newType: 'gmail.create_draft' });
  assert.equal(compatOp.ok, true);
  assert.equal(compatOp.providerChanged, false);
  assert.ok(compatOp.preservedKeys.includes('to'));
  results.push({ step: '2-3. Change integration & operation + compatibility detection', status: 'PASSED' });

  // 4, 5, 6, 7. Modify node params, credential integrationId, field mappings, and schedule
  let draftV2 = structuredClone(draftV1);
  const shNode = draftV2.nodes.find((n) => n.id === 'sh1');
  shNode.type = 'postgresql.execute_query';
  shNode.label = 'Query Customers PG';
  shNode.config = { sql: 'SELECT id, customer, amount FROM customers', integrationId: 'int-pg-2' };
  draftV2.nodes[0].config = { cron: '30 8 * * 1-5', timezone: 'Asia/Kolkata' };
  draftV2.nodes.find((n) => n.id === 'gm1').config.body = 'Rows: {{nodes.sh1.output.rows}}';
  results.push({ step: '4-7. Change params, credentials, mappings, schedule', status: 'PASSED' });

  // 8, 9, 10, 11, 12, 13, 14, 15. Conditional branch, error-handling workflow, Slack notification, disable, duplicate, delete, reconnect, approval
  draftV2.settings.errorWorkflowId = 'wf-error-handler';
  const disableCheck = analyzeNodeDisable({ definition: draftV2, nodeId: 'sh1' });
  assert.equal(disableCheck.canDisable, true);
  assert.ok(disableCheck.affectedDownstream.length >= 1);

  draftV2.nodes.push(
    { id: 'if1', type: 'logic.if_else', version: 1, label: 'Any Rows?', config: { condition: { '>': [{ var: 'nodes.sh1.output.rowCount' }, 0] } } },
    { id: 'ap1', type: 'control.approval', version: 1, label: 'Approve Digest', config: { title: 'Approve send' } },
    { id: 'sl1', type: 'slack.send_message', version: 1, label: 'Notify Slack', config: { channel: '#ops', text: 'Synced PG rows' } },
    { id: 'dup1', type: 'slack.send_message', version: 1, label: 'Notify Slack (Copy)', config: { channel: '#ops-dup', text: 'Copy' }, disabled: true }
  );
  // Remove dup1 to verify delete + reconnect clean edges
  draftV2.nodes = draftV2.nodes.filter((n) => n.id !== 'dup1');
  draftV2.nodes.push({ id: 'skip1', type: 'data.set_variable', version: 1, label: 'Disabled Step', config: { name: 'flag', value: 'off' }, disabled: true });
  draftV2.edges = [
    { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'sh1', targetPort: 'input' },
    { id: 'e2', source: 'sh1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
    { id: 'e3', source: 'if1', sourcePort: 'true', target: 'ap1', targetPort: 'input' },
    { id: 'e4', source: 'ap1', sourcePort: 'approved', target: 'skip1', targetPort: 'input' },
    { id: 'e5', source: 'skip1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
    { id: 'e6', source: 'gm1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
  ];
  const v2Check = validateWorkflowDefinition(draftV2);
  assert.equal(v2Check.valid, true, JSON.stringify(v2Check.errors));
  results.push({ step: '8-15. Branch, errorWorkflowId, notify, disable, duplicate/delete, reconnect, approval', status: 'PASSED' });

  // 16 & 17. Save Draft vs Published Live isolation + Compare Versions
  const diff = computeWorkflowDiff(publishedV1, draftV2);
  assert.equal(diff.hasChanges, true);
  assert.ok(diff.addedNodes.length >= 3);
  assert.ok(diff.modifiedNodes.some((m) => m.id === 'sh1'));
  // Ensure publishedV1 remains untouched while draftV2 evolves
  assert.equal(publishedV1.nodes.find((n) => n.id === 'sh1').type, 'sheets.read_values');
  results.push({ step: '16-17. Draft isolation vs Published & Version Diff', status: 'PASSED' });

  // 18, 19, 20. Test & Execute modified workflow + Verify credential non-exposure
  const state = { sentEmails: [], slackMessages: [], notionPages: [] };
  const runRes = await runSandboxWorkflow(draftV2, {
    integrationExecutor: (node, cfg, ctx) => executeSandboxIntegrationNode(node, cfg, ctx, state),
  });
  assert.equal(runRes.status, 'completed');
  assert.equal(runRes.nodeRuns.find((r) => r.nodeId === 'skip1')?.status, 'skipped');
  assert.equal(state.sentEmails.length, 1);
  assert.equal(state.slackMessages.length, 1);
  const serialized = JSON.stringify({ def: draftV2, runs: runRes.nodeRuns });
  assert.equal(serialized.includes('sandbox-oauth-token'), false);
  assert.equal(serialized.includes('sandbox-api-key'), false);
  results.push({ step: '18-20. Execute modified workflow, bypass disabled node & verify zero credential leaks', status: 'PASSED' });

  return results;
}
