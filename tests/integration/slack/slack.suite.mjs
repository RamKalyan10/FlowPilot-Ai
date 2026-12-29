import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const slackSuite = [
  {
    id: 'SLK-01',
    category: 'Slack',
    name: 'Intelligent incident management',
    prompt: 'Monitor incident channel, classify severity, detect duplicates, create incident record, notify team, post-incident summary.',
    expectedOperations: ['ai.classify', 'postgresql.insert_row', 'slack.send_message'],
    missingOps: ['slack.read_channel_history', 'slack.thread_reply'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-slk-01',
        name: 'Slack Incident Triage',
        triggerType: 'trigger.app_event',
        triggerConfig: { provider: 'slack', eventType: 'message.channels' },
        nodes: [
          { id: 'cl1', type: 'ai.classify', label: 'Classify Incident', config: { categories: ['SEV1', 'SEV2', 'SEV3'] } },
          { id: 'db1', type: 'postgresql.insert_row', label: 'Create Incident Record', config: { table: 'incidents', data: { severity: '{{nodes.cl1.output.category}}' } } },
          { id: 'sl1', type: 'slack.send_message', label: 'Notify On-Call', config: { channel: '#incidents', text: 'Logged incident: {{nodes.cl1.output.category}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e2', source: 'cl1', sourcePort: 'output', target: 'db1', targetPort: 'input' },
          { id: 'e3', source: 'db1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.slackMessages.length, 1);
    },
  },
  {
    id: 'SLK-02',
    category: 'Slack',
    name: 'Weekly team intelligence report',
    prompt: 'List Slack channels, extract weekly updates/blockers, assign follow-up tasks, publish summary.',
    expectedOperations: ['slack.list_channels', 'ai.summarize', 'slack.send_message'],
    missingOps: ['slack.read_channel_history'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-slk-02',
        name: 'Weekly Slack Intelligence',
        nodes: [
          { id: 'ch1', type: 'slack.list_channels', label: 'List Channels', config: {} },
          { id: 'ai1', type: 'ai.summarize', label: 'Weekly Digest', config: { instruction: 'Extract completed work and blockers' } },
          { id: 's1', type: 'slack.send_message', label: 'Post Digest', config: { channel: '#engineering', text: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ch1', targetPort: 'input' },
          { id: 'e2', source: 'ch1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 's1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'SLK-03',
    category: 'Slack',
    name: 'Multi-stage approval management',
    prompt: 'Notify approvers on Slack, pause for decision, execute approved action or escalate rejection.',
    expectedOperations: ['slack.send_message', 'control.approval', 'http.request'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-slk-03',
        name: 'Slack Multi-Stage Approval',
        nodes: [
          { id: 's1', type: 'slack.send_message', label: 'Request Approval', config: { channel: '#approvals', text: 'Approval requested' } },
          { id: 'ap1', type: 'control.approval', label: 'Wait Approval', config: { title: 'Operational Request Approval' } },
          { id: 'h1', type: 'http.request', label: 'Execute Approved Action', config: { method: 'POST', url: 'https://ops.sandbox.test/execute', body: { ok: true } } },
          { id: 's2', type: 'slack.send_message', label: 'Notify Rejection', config: { channel: '#approvals', text: 'Request rejected' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 's1', targetPort: 'input' },
          { id: 'e2', source: 's1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e3', source: 'ap1', sourcePort: 'approved', target: 'h1', targetPort: 'input' },
          { id: 'e4', source: 'ap1', sourcePort: 'rejected', target: 's2', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.h1.output.status, 200);
    },
  },
  {
    id: 'SLK-04',
    category: 'Slack',
    name: 'Cross-application notification router',
    prompt: 'Route webhook events from GitHub/Jenkins/Vercel to different Slack channels based on event classification.',
    expectedOperations: ['logic.switch', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-slk-04',
        name: 'Slack Cross-App Router',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'sw1', type: 'logic.switch', label: 'Route Source', config: { expression: 'input.source', cases: [{ value: 'github', port: 'case_1' }, { value: 'vercel', port: 'case_2' }] } },
          { id: 's1', type: 'slack.send_message', label: 'GitHub Channel', config: { channel: '#github-events', text: 'GitHub event: {{input.event}}' } },
          { id: 's2', type: 'slack.send_message', label: 'Deploy Channel', config: { channel: '#deployments', text: 'Deploy event: {{input.event}}' } },
          { id: 's3', type: 'slack.send_message', label: 'CI Fallback Channel', config: { channel: '#ci-alerts', text: 'Other event: {{input.event}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'sw1', targetPort: 'input' },
          { id: 'e2', source: 'sw1', sourcePort: 'case_1', target: 's1', targetPort: 'input' },
          { id: 'e3', source: 'sw1', sourcePort: 'case_2', target: 's2', targetPort: 'input' },
          { id: 'e4', source: 'sw1', sourcePort: 'default', target: 's3', targetPort: 'input' },
        ],
      }),
    initialInput: { source: 'vercel', event: 'deployment.ready' },
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.slackMessages[0].channel, '#deployments');
    },
  },
  {
    id: 'SLK-05',
    category: 'Slack',
    name: 'Automated daily project standup',
    prompt: 'Collect recent GitHub/Jira/Asana activity and publish daily standup summary to Slack.',
    expectedOperations: ['github.list_pull_requests', 'asana.list_tasks', 'ai.summarize', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-slk-05',
        name: 'Daily Standup Summary',
        triggerType: 'trigger.schedule',
        triggerConfig: { cron: '30 9 * * 1-5', timezone: 'Asia/Kolkata' },
        nodes: [
          { id: 'p1', type: 'github.list_pull_requests', label: 'Recent PRs', config: { repository: 'sandbox-org/flowpilot-core' } },
          { id: 'a1', type: 'asana.list_tasks', label: 'Open Tasks', config: { projectGid: 'pr-a1' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Standup Digest', config: { instruction: 'Summarize standup progress and blockers' } },
          { id: 's1', type: 'slack.send_message', label: 'Post Standup', config: { channel: '#standup', text: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'p1', targetPort: 'input' },
          { id: 'e2', source: 'p1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
          { id: 'e3', source: 'a1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e4', source: 'ai1', sourcePort: 'output', target: 's1', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.slackMessages[0].channel, '#standup');
    },
  },
  {
    id: 'SLK-06',
    category: 'Slack',
    name: 'Incident escalation timer',
    prompt: 'Start configurable response timer; if unacknowledged, escalate to secondary Slack channel.',
    expectedOperations: ['slack.send_message', 'control.delay', 'redis.get_key', 'logic.if_else'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-slk-06',
        name: 'Incident Escalation Timer',
        nodes: [
          { id: 's1', type: 'slack.send_message', label: 'Initial Alert', config: { channel: '#incidents', text: 'Ack within 5m' } },
          { id: 'dl1', type: 'control.delay', label: 'Wait Response Window', config: { delaySeconds: 300 } },
          { id: 'rk1', type: 'redis.get_key', label: 'Check Ack Status', config: { key: 'incident:ack' } },
          { id: 'if1', type: 'logic.if_else', label: 'Acknowledged?', config: { condition: { '==': [{ var: 'nodes.rk1.output.value' }, 'acknowledged'] } } },
          { id: 's2', type: 'slack.send_message', label: 'Escalate Tier 2', config: { channel: '#sre-escalation', text: 'Incident unacknowledged — escalating!' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 's1', targetPort: 'input' },
          { id: 'e2', source: 's1', sourcePort: 'output', target: 'dl1', targetPort: 'input' },
          { id: 'e3', source: 'dl1', sourcePort: 'output', target: 'rk1', targetPort: 'input' },
          { id: 'e4', source: 'rk1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e5', source: 'if1', sourcePort: 'false', target: 's2', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.slackMessages.some((m) => m.channel === '#sre-escalation'), true);
    },
  },
];
