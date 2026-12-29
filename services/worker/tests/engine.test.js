import test from 'node:test';
import assert from 'node:assert/strict';
import { interpolateTemplates, evaluateCondition } from '../src/engine/expression.js';
import { assertSafeOutboundUrl } from '../src/engine/ssrfGuard.js';

test('interpolateTemplates safely resolves nested paths', () => {
  const ctx = {
    nodes: { 'github-1': { output: { count: 3, title: 'Bug' } } },
    variables: { env: 'prod' },
  };
  const out = interpolateTemplates(
    { msg: 'Found {{nodes.github-1.output.count}} issues in {{variables.env}}', raw: '{{nodes.github-1.output.count}}' },
    ctx
  );
  assert.equal(out.msg, 'Found 3 issues in prod');
  assert.equal(out.raw, 3);
});

test('evaluateCondition evaluates JSON Logic safely', () => {
  const ctx = { nodes: { a: { output: { score: 85 } } } };
  assert.equal(evaluateCondition({ '>': [{ var: 'nodes.a.output.score' }, 80] }, ctx), true);
  assert.equal(evaluateCondition({ '<': [{ var: 'nodes.a.output.score' }, 50] }, ctx), false);
});

test('ssrfGuard blocks localhost and metadata IPs', async () => {
  await assert.rejects(() => assertSafeOutboundUrl('http://localhost:4000/health'));
  await assert.rejects(() => assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/'));
  await assert.rejects(() => assertSafeOutboundUrl('http://127.0.0.1:6379'));
});

test('data.merge supports append, combine_by_position, and combine_by_field deterministically', async () => {
  const { executeNodeAction } = await import('../src/nodes/executors.js');
  const baseCtx = {
    input: {},
    variables: {},
    nodes: {
      a: { output: { rows: [{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }] } },
      b: { output: { rows: [{ id: 2, role: 'Admin' }, { id: 1, role: 'Editor' }] } },
    },
  };

  const appended = await executeNodeAction({
    node: { id: 'm1', type: 'data.merge', config: { mode: 'append', inputAPath: 'nodes.a.output.rows', inputBPath: 'nodes.b.output.rows' } },
    context: baseCtx,
  });
  assert.equal(appended.output.count, 4);

  const byPos = await executeNodeAction({
    node: { id: 'm2', type: 'data.merge', config: { mode: 'combine_by_position', inputAPath: 'nodes.a.output.rows', inputBPath: 'nodes.b.output.rows' } },
    context: baseCtx,
  });
  assert.equal(byPos.output.items[0].name, 'Alice');
  assert.equal(byPos.output.items[0].role, 'Admin');

  const byField = await executeNodeAction({
    node: { id: 'm3', type: 'data.merge', config: { mode: 'combine_by_field', matchField: 'id', inputAPath: 'nodes.a.output.rows', inputBPath: 'nodes.b.output.rows' } },
    context: baseCtx,
  });
  assert.equal(byField.output.items[0].role, 'Editor');
  assert.equal(byField.output.items[1].role, 'Admin');

  const swCoerced = await executeNodeAction({
    node: {
      id: 'sw1',
      type: 'logic.switch',
      config: { expression: 'input.tier', cases: [{ value: '2', port: 'case_1' }, { condition: { '>': [{ var: 'input.amount' }, 5000] }, port: 'case_2' }] },
    },
    context: { input: { tier: 2, amount: 100 }, variables: {}, nodes: {} },
  });
  assert.equal(swCoerced.selectedPort, 'case_1');

  const swJsonLogic = await executeNodeAction({
    node: {
      id: 'sw2',
      type: 'logic.switch',
      config: { expression: 'input.tier', cases: [{ value: 'vip', port: 'case_1' }, { condition: { '>': [{ var: 'input.amount' }, 5000] }, port: 'case_2' }] },
    },
    context: { input: { tier: 'std', amount: 8500 }, variables: {}, nodes: {} },
  });
  assert.equal(swJsonLogic.selectedPort, 'case_2');
});
