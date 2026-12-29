import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const webhooksSuite = [
  {
    id: 'WH-01',
    category: 'Webhooks',
    name: 'Universal event ingestion & invalid dead-letter storage',
    prompt: 'Accept HMAC-verified webhook payloads, validate event schema, classify event types, route valid vs store invalid events.',
    expectedOperations: ['logic.if_else', 'logic.switch', 'mongodb_atlas.insert_document', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-wh-01',
        name: 'Universal Webhook Router',
        triggerType: 'trigger.webhook',
        triggerConfig: { verifySignature: true },
        nodes: [
          { id: 'v1', type: 'logic.if_else', label: 'Valid Schema?', config: { condition: { '!=': [{ var: 'input.eventType' }, null] } } },
          { id: 'sw1', type: 'logic.switch', label: 'Route Event', config: { expression: 'input.eventType', cases: [{ value: 'order.paid', port: 'case_1' }] } },
          { id: 'dlq', type: 'mongodb_atlas.insert_document', label: 'Store Invalid Event', config: { collection: 'invalid_webhooks', document: { payload: '{{input}}' } } },
          { id: 'ok1', type: 'slack.send_message', label: 'Process Valid Order', config: { channel: '#orders', text: 'Order paid' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'v1', targetPort: 'input' },
          { id: 'e2', source: 'v1', sourcePort: 'true', target: 'sw1', targetPort: 'input' },
          { id: 'e3', source: 'v1', sourcePort: 'false', target: 'dlq', targetPort: 'input' },
          { id: 'e4', source: 'sw1', sourcePort: 'case_1', target: 'ok1', targetPort: 'input' },
        ],
      }),
    initialInput: { eventType: null, badPayload: true },
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.dlq.output.insertedId, '6590abcd1234');
    },
  },
  {
    id: 'WH-02',
    category: 'Webhooks',
    name: 'Multi-system transaction coordination with idempotency guard',
    prompt: 'Verify transaction not processed yet via Redis, update DB safely, trigger downstream workflow.',
    expectedOperations: ['redis.get_key', 'logic.if_else', 'postgresql.insert_row', 'redis.set_key'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-wh-02',
        name: 'Transaction Idempotency Coordinator',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'r1', type: 'redis.get_key', label: 'Check Processed Key', config: { key: 'txn:dedup:{{input.txnId}}' } },
          { id: 'if1', type: 'logic.if_else', label: 'New Transaction?', config: { condition: { '!=': [{ var: 'nodes.r1.output.value' }, 'processed'] } } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Record Transaction', config: { table: 'transactions', data: { txn_id: '{{input.txnId}}', amount: '{{input.amount}}' } }, retry: { enabled: true, maxAttempts: 3, delayMs: 100 } },
          { id: 'r2', type: 'redis.set_key', label: 'Mark Processed', config: { key: 'txn:dedup:{{input.txnId}}', value: 'processed', ttlSeconds: 86400 } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'r1', targetPort: 'input' },
          { id: 'e2', source: 'r1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'pg1', targetPort: 'input' },
          { id: 'e4', source: 'pg1', sourcePort: 'output', target: 'r2', targetPort: 'input' },
        ],
      }),
    initialInput: { txnId: 'TXN-9001', amount: 4200 },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'WH-03',
    category: 'Webhooks',
    name: 'Dynamic webhook router dispatching sub-workflows',
    prompt: 'Select workflow based on priority/customer, invoke sub-workflow, return structured acknowledgement.',
    expectedOperations: ['logic.switch', 'control.sub_workflow'],
    missingOps: ['webhooks.respond_sync'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-wh-03',
        name: 'Dynamic Sub-Workflow Router',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'sw1', type: 'logic.switch', label: 'Priority Switch', config: { expression: 'input.priority', cases: [{ value: 'high', port: 'case_1' }] } },
          { id: 'http1', type: 'http.request', label: 'Ack Target', config: { method: 'POST', url: 'https://hooks.sandbox.test/ack', body: { routed: 'high' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'sw1', targetPort: 'input' },
          { id: 'e2', source: 'sw1', sourcePort: 'case_1', target: 'http1', targetPort: 'input' },
        ],
      }),
    initialInput: { priority: 'high' },
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.http1.output.status, 200);
    },
  },
  {
    id: 'WH-04',
    category: 'Webhooks',
    name: 'Webhook aggregation barrier',
    prompt: 'Group incoming events by entity, check completion set, execute downstream flow once satisfied.',
    expectedOperations: ['mongodb_atlas.insert_document', 'mongodb_atlas.find_documents', 'logic.if_else'],
    missingOps: ['webhooks.aggregator_barrier'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-wh-04',
        name: 'Event Aggregation Check',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'm1', type: 'mongodb_atlas.insert_document', label: 'Store Event Slice', config: { collection: 'event_batches', document: { entityId: '{{input.entityId}}' } } },
          { id: 'm2', type: 'mongodb_atlas.find_documents', label: 'Count Entity Events', config: { collection: 'event_batches', filter: { entityId: '{{input.entityId}}' } } },
          { id: 'if1', type: 'logic.if_else', label: 'Ready Set?', config: { condition: { '>=': [{ var: 'nodes.m2.output.count' }, 2] } } },
          { id: 's1', type: 'slack.send_message', label: 'Emit Aggregated Event', config: { channel: '#ops', text: 'Batch ready for {{input.entityId}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'm1', targetPort: 'input' },
          { id: 'e2', source: 'm1', sourcePort: 'output', target: 'm2', targetPort: 'input' },
          { id: 'e3', source: 'm2', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e4', source: 'if1', sourcePort: 'true', target: 's1', targetPort: 'input' },
        ],
      }),
    initialInput: { entityId: 'ENT-55' },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'WH-05',
    category: 'Webhooks',
    name: 'Delayed out-of-order event reconciliation',
    prompt: 'Hold window, compare arriving events against expected sequence, flag missing events in report.',
    expectedOperations: ['control.delay', 'mongodb_atlas.find_documents', 'ai.summarize', 'gmail.send_email'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-wh-05',
        name: 'Delayed Event Reconciliation',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'd1', type: 'control.delay', label: 'Grace Window', config: { delaySeconds: 60 } },
          { id: 'm1', type: 'mongodb_atlas.find_documents', label: 'Fetch Entity Events', config: { collection: 'order_events', filter: {} } },
          { id: 'a1', type: 'ai.summarize', label: 'Reconcile Exceptions', config: { instruction: 'Identify missing expected events' } },
          { id: 'g1', type: 'gmail.send_email', label: 'Exception Report', config: { to: 'ops@sandbox.test', subject: 'Event Exceptions', body: '{{nodes.a1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'd1', targetPort: 'input' },
          { id: 'e2', source: 'd1', sourcePort: 'output', target: 'm1', targetPort: 'input' },
          { id: 'e3', source: 'm1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
          { id: 'e4', source: 'a1', sourcePort: 'output', target: 'g1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
