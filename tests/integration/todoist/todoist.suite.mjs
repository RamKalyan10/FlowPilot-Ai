import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const todoistSuite = [
  {
    id: 'TDO-01',
    category: 'Todoist',
    name: 'Dynamic productivity planner',
    prompt: 'Convert quarterly goals into Todoist tasks with priority and due dates.',
    expectedOperations: ['ai.structured_output', 'todoist.list_projects', 'todoist.create_task'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tdo-01',
        name: 'Goal to Todoist Tasks',
        nodes: [
          { id: 'ai1', type: 'ai.structured_output', label: 'Plan Tasks', config: { prompt: 'Generate weekly milestones', outputSchema: { type: 'object' } } },
          { id: 'tp1', type: 'todoist.list_projects', label: 'List Projects', config: {} },
          { id: 'tc1', type: 'todoist.create_task', label: 'Create Milestone Task', config: { content: 'Launch API Observability', dueString: 'tomorrow 9am', priority: 4 } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e2', source: 'ai1', sourcePort: 'output', target: 'tp1', targetPort: 'input' },
          { id: 'e3', source: 'tp1', sourcePort: 'output', target: 'tc1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.tc1.output.id, 'td-created-1');
    },
  },
  {
    id: 'TDO-02',
    category: 'Todoist',
    name: 'Cross-platform task sync (Todoist -> Asana)',
    prompt: 'Sync Todoist tasks into Asana and map priorities cleanly.',
    expectedOperations: ['todoist.list_tasks', 'asana.create_task', 'todoist.update_task'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tdo-02',
        name: 'Todoist to Asana Sync',
        nodes: [
          { id: 'tl1', type: 'todoist.list_tasks', label: 'List Todoist Tasks', config: {} },
          { id: 'ac1', type: 'asana.create_task', label: 'Create Asana Mirror', config: { projectGid: 'pr-a1', name: 'Review Q4 metrics' } },
          { id: 'tu1', type: 'todoist.update_task', label: 'Tag Linked', config: { taskId: 'td-1', description: 'Asana GID: {{nodes.ac1.output.gid}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tl1', targetPort: 'input' },
          { id: 'e2', source: 'tl1', sourcePort: 'output', target: 'ac1', targetPort: 'input' },
          { id: 'e3', source: 'ac1', sourcePort: 'output', target: 'tu1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'TDO-03',
    category: 'Todoist',
    name: 'Overdue task recovery with approval',
    prompt: 'Identify overdue Todoist tasks, propose new deadlines, require approval before updating.',
    expectedOperations: ['todoist.list_tasks', 'ai.summarize', 'control.approval', 'todoist.update_task'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tdo-03',
        name: 'Overdue Task Rescheduler',
        nodes: [
          { id: 'tl1', type: 'todoist.list_tasks', label: 'Query Overdue Tasks', config: { filter: 'overdue' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Propose Schedule', config: { instruction: 'Propose realistic due dates' } },
          { id: 'ap1', type: 'control.approval', label: 'Confirm Reschedule', config: { title: 'Approve deadline updates' } },
          { id: 'tu1', type: 'todoist.update_task', label: 'Reschedule Task', config: { taskId: 'td-1', dueString: 'next monday 10am' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tl1', targetPort: 'input' },
          { id: 'e2', source: 'tl1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e4', source: 'ap1', sourcePort: 'approved', target: 'tu1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'TDO-04',
    category: 'Todoist',
    name: 'Recurring project review tasks',
    prompt: 'Create recurring review tasks in Todoist on schedule and notify owner.',
    expectedOperations: ['todoist.create_task', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tdo-04',
        name: 'Recurring Review Creator',
        triggerType: 'trigger.schedule',
        triggerConfig: { cron: '0 9 * * 1', timezone: 'Asia/Kolkata' },
        nodes: [
          { id: 'tc1', type: 'todoist.create_task', label: 'Create Weekly Review', config: { content: 'Weekly Architecture Review', dueString: 'every monday 9am' } },
          { id: 's1', type: 'slack.send_message', label: 'Notify Team', config: { channel: '#engineering', text: 'Weekly review task scheduled.' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tc1', targetPort: 'input' },
          { id: 'e2', source: 'tc1', sourcePort: 'output', target: 's1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
