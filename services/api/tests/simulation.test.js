import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateWorkflow } from '../src/services/simulationService.js';

const sampleDef = {
  schemaVersion: '1.0',
  name: 'Sim Test',
  trigger: { nodeId: 't1' },
  nodes: [
    { id: 't1', type: 'trigger.manual', version: 1, config: {} },
    { id: 'a1', type: 'ai.summarize', version: 1, config: { instruction: 'Summarize' } },
  ],
  edges: [{ id: 'e1', source: 't1', sourcePort: 'output', target: 'a1', targetPort: 'input' }],
  settings: { executionTimeoutSeconds: 300, errorPolicy: 'stop', maxRetries: 1, approvalPolicy: 'workspace_default' },
};

test('simulateWorkflow returns deterministic simulated steps', () => {
  const res = simulateWorkflow(sampleDef, { a1: { summary: 'Fixture summary' } });
  assert.equal(res.simulated, true);
  assert.equal(res.valid, true);
  assert.equal(res.steps.length, 2);
  assert.deepEqual(res.outputs.a1, { summary: 'Fixture summary' });
});
