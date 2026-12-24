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
