import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkflowDefinition, getNodeDefinition, listNodeDefinitions } from '../index.js';

const validWorkflow = {
  schemaVersion: '1.0',
  name: 'Daily GitHub Issue Summary',
  description: 'Summarizes new repository issues and emails a report.',
  trigger: { nodeId: 'schedule-1' },
  nodes: [
    {
      id: 'schedule-1',
      type: 'trigger.schedule',
      version: 1,
      config: { cron: '0 9 * * *', timezone: 'Asia/Kolkata' },
    },
    {
      id: 'github-1',
      type: 'github.list_issues',
      version: 1,
      config: { repository: 'octocat/Hello-World', state: 'open' },
    },
    {
      id: 'ai-1',
      type: 'ai.summarize',
      version: 1,
      config: { instruction: 'Summarize the new issues.' },
    },
    {
      id: 'gmail-1',
      type: 'gmail.send_email',
      version: 1,
      config: { to: 'team@example.com', subject: 'Daily GitHub Summary', body: '{{nodes.ai-1.output.summary}}' },
    },
  ],
  edges: [
    { id: 'e1', source: 'schedule-1', sourcePort: 'output', target: 'github-1', targetPort: 'input' },
    { id: 'e2', source: 'github-1', sourcePort: 'output', target: 'ai-1', targetPort: 'input' },
    { id: 'e3', source: 'ai-1', sourcePort: 'output', target: 'gmail-1', targetPort: 'input' },
  ],
  settings: {
    executionTimeoutSeconds: 900,
    errorPolicy: 'stop',
    maxRetries: 2,
    approvalPolicy: 'workspace_default',
  },
};

test('valid workflow passes validation', () => {
  const res = validateWorkflowDefinition(validWorkflow);
  assert.equal(res.valid, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
});

test('cycle detection rejects cyclic graphs', () => {
  const cyclic = structuredClone(validWorkflow);
  cyclic.edges.push({
    id: 'e4',
    source: 'gmail-1',
    sourcePort: 'output',
    target: 'github-1',
    targetPort: 'input',
  });
  const res = validateWorkflowDefinition(cyclic);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.code === 'CYCLE_DETECTED'));
});

test('unknown node type is rejected', () => {
  const bad = structuredClone(validWorkflow);
  bad.nodes[1].type = 'fake.node';
  const res = validateWorkflowDefinition(bad);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.code === 'UNKNOWN_NODE_TYPE'));
});

test('unreachable node produces warning', () => {
  const withOrphan = structuredClone(validWorkflow);
  withOrphan.nodes.push({
    id: 'orphan-1',
    type: 'ai.summarize',
    version: 1,
    config: { instruction: 'Unused' },
  });
  const res = validateWorkflowDefinition(withOrphan);
  assert.equal(res.valid, true);
  assert.ok(res.warnings.some((w) => w.code === 'UNREACHABLE_NODE'));
});

test('node registry exposes definitions', () => {
  assert.ok(listNodeDefinitions().length >= 30);
  assert.equal(getNodeDefinition('logic.if_else').outputPorts.length, 2);
});
