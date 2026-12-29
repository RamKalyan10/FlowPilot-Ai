import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const telegramSuite = [
  {
    id: 'TEL-01',
    category: 'Telegram',
    name: 'Conversational operations assistant',
    prompt: 'Receive Telegram request, classify intent, check permissions, run action, reply via Telegram.',
    expectedOperations: ['telegram.get_updates', 'ai.classify', 'logic.if_else', 'telegram.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tel-01',
        name: 'Telegram Ops Assistant',
        triggerType: 'trigger.app_event',
        triggerConfig: { provider: 'telegram', eventType: 'telegram.message' },
        nodes: [
          { id: 'tg0', type: 'telegram.get_updates', label: 'Read Updates', config: { limit: 10 } },
          { id: 'cl1', type: 'ai.classify', label: 'Classify Command', config: { categories: ['status', 'retry', 'help'] } },
          { id: 'if1', type: 'logic.if_else', label: 'Authorized Chat?', config: { condition: { '==': [{ var: 'input.chatId' }, '9001'] } } },
          { id: 'tg1', type: 'telegram.send_message', label: 'Reply Result', config: { chatId: '9001', text: 'Action routed: {{nodes.cl1.output.category}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tg0', targetPort: 'input' },
          { id: 'e2', source: 'tg0', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e3', source: 'cl1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e4', source: 'if1', sourcePort: 'true', target: 'tg1', targetPort: 'input' },
        ],
      }),
    initialInput: { chatId: '9001', text: '/status' },
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.tg1.output.messageId, 777);
    },
  },
  {
    id: 'TEL-02',
    category: 'Telegram',
    name: 'Telegram approval gate workflow',
    prompt: 'Send approval prompt to Telegram, pause workflow via approval gate, resume on authorized approval.',
    expectedOperations: ['telegram.send_message', 'control.approval', 'postgresql.update_rows'],
    missingOps: ['telegram.answer_callback_query'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tel-02',
        name: 'Telegram Approval Gate',
        nodes: [
          { id: 'tg1', type: 'telegram.send_message', label: 'Send Approval Prompt', config: { chatId: '9001', text: 'Approve production batch?' } },
          { id: 'ap1', type: 'control.approval', label: 'Wait Decision', config: { title: 'Telegram Ops Approval' } },
          { id: 'db1', type: 'postgresql.update_rows', label: 'Record Approved Status', config: { table: 'requests', whereColumn: 'id', whereValue: '1', data: { status: 'approved' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tg1', targetPort: 'input' },
          { id: 'e2', source: 'tg1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e3', source: 'ap1', sourcePort: 'approved', target: 'db1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'TEL-03',
    category: 'Telegram',
    name: 'Daily business digest via Telegram',
    prompt: 'Aggregate DB metrics, tasks, and failures into daily Telegram digest.',
    expectedOperations: ['postgresql.execute_query', 'todoist.list_tasks', 'ai.summarize', 'telegram.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tel-03',
        name: 'Telegram Daily Business Digest',
        triggerType: 'trigger.schedule',
        triggerConfig: { cron: '0 8 * * *', timezone: 'Asia/Kolkata' },
        nodes: [
          { id: 'pg1', type: 'postgresql.execute_query', label: 'Fetch Daily KPIs', config: { sql: 'SELECT count, amount FROM daily_metrics' } },
          { id: 'td1', type: 'todoist.list_tasks', label: 'Pending Tasks', config: {} },
          { id: 'ai1', type: 'ai.summarize', label: 'Compose Digest', config: { instruction: 'Create concise executive digest' } },
          { id: 'tg1', type: 'telegram.send_message', label: 'Send Telegram Digest', config: { chatId: '9001', text: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e2', source: 'pg1', sourcePort: 'output', target: 'td1', targetPort: 'input' },
          { id: 'e3', source: 'td1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e4', source: 'ai1', sourcePort: 'output', target: 'tg1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'TEL-04',
    category: 'Telegram',
    name: 'Interactive workflow controls',
    prompt: 'Allow authorized user via Telegram to inspect execution summary or trigger FlowPilot API safely.',
    expectedOperations: ['logic.if_else', 'http.request', 'telegram.send_message'],
    missingOps: ['telegram.edit_message'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tel-04',
        name: 'Telegram Run Inspector',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'if1', type: 'logic.if_else', label: 'Valid Operator?', config: { condition: { '==': [{ var: 'input.role' }, 'admin'] } } },
          { id: 'h1', type: 'http.request', label: 'Query Status Endpoint', config: { method: 'GET', url: 'https://api.sandbox.test/runs/status' } },
          { id: 'tg1', type: 'telegram.send_message', label: 'Send Status', config: { chatId: '9001', text: 'Runs OK' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e2', source: 'if1', sourcePort: 'true', target: 'h1', targetPort: 'input' },
          { id: 'e3', source: 'h1', sourcePort: 'output', target: 'tg1', targetPort: 'input' },
        ],
      }),
    initialInput: { role: 'admin' },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'TEL-05',
    category: 'Telegram',
    name: 'Scheduled reminder and escalation system',
    prompt: 'Check overdue items on schedule, send Telegram reminder, stop when completed.',
    expectedOperations: ['todoist.list_tasks', 'logic.if_else', 'telegram.send_message', 'control.delay'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tel-05',
        name: 'Telegram Overdue Reminder',
        triggerType: 'trigger.schedule',
        triggerConfig: { cron: '0 */2 * * *', timezone: 'Asia/Kolkata' },
        nodes: [
          { id: 'td1', type: 'todoist.list_tasks', label: 'Fetch Tasks', config: {} },
          { id: 'if1', type: 'logic.if_else', label: 'Any Overdue?', config: { condition: { '>': [{ var: 'nodes.td1.output.tasks.length' }, 0] } } },
          { id: 'tg1', type: 'telegram.send_message', label: 'Send Reminder', config: { chatId: '9001', text: 'You have pending tasks.' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'td1', targetPort: 'input' },
          { id: 'e2', source: 'td1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'tg1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
