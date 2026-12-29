import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const asanaSuite = [
  {
    id: 'ASN-01',
    category: 'Asana',
    name: 'Complete project creation from brief',
    prompt: 'Extract deliverables from brief, list Asana workspace/project, create structured tasks.',
    expectedOperations: ['ai.structured_output', 'asana.list_workspaces', 'asana.list_projects', 'asana.create_task'],
    missingOps: ['asana.create_project', 'asana.create_section', 'asana.create_subtask', 'asana.add_dependency'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-asn-01',
        name: 'Asana Brief to Tasks',
        nodes: [
          { id: 'ai1', type: 'ai.structured_output', label: 'Extract Deliverables', config: { prompt: 'Break brief into tasks', outputSchema: { type: 'object' } } },
          { id: 'aw1', type: 'asana.list_workspaces', label: 'List Workspaces', config: {} },
          { id: 'ap1', type: 'asana.list_projects', label: 'List Projects', config: { workspaceGid: 'ws-a1' } },
          { id: 'at1', type: 'asana.create_task', label: 'Create Deliverable Task', config: { workspaceGid: 'ws-a1', projectGid: 'pr-a1', name: 'Kickoff Architecture Deliverable' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e2', source: 'ai1', sourcePort: 'output', target: 'aw1', targetPort: 'input' },
          { id: 'e3', source: 'aw1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e4', source: 'ap1', sourcePort: 'output', target: 'at1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.at1.output.gid, 'tk-new-1');
    },
  },
  {
    id: 'ASN-02',
    category: 'Asana',
    name: 'Team resource allocation with approval',
    prompt: 'Analyze Asana tasks, detect unassigned/overloaded work, request approval, update assignee.',
    expectedOperations: ['asana.list_tasks', 'ai.summarize', 'control.approval', 'asana.update_task'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-asn-02',
        name: 'Asana Resource Balancing',
        nodes: [
          { id: 'at1', type: 'asana.list_tasks', label: 'Fetch Project Tasks', config: { projectGid: 'pr-a1' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Propose Reallocation', config: { instruction: 'Identify unassigned tasks' } },
          { id: 'ap1', type: 'control.approval', label: 'Manager Signoff', config: { title: 'Approve Reassignment' } },
          { id: 'au1', type: 'asana.update_task', label: 'Assign Task', config: { taskGid: 'tk-1', assignee: 'me' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'at1', targetPort: 'input' },
          { id: 'e2', source: 'at1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e4', source: 'ap1', sourcePort: 'approved', target: 'au1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'ASN-03',
    category: 'Asana',
    name: 'Cross-project dependency monitoring',
    prompt: 'Monitor tasks across projects, detect delays, notify owners.',
    expectedOperations: ['asana.list_tasks', 'ai.extract', 'slack.send_message'],
    missingOps: ['asana.get_dependencies'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-asn-03',
        name: 'Asana Delay Monitor',
        nodes: [
          { id: 'at1', type: 'asana.list_tasks', label: 'List Project Tasks', config: { projectGid: 'pr-a1' } },
          { id: 'ai1', type: 'ai.extract', label: 'Find Delayed Tasks', config: { fields: ['delayedTasks', 'impactedMilestones'] } },
          { id: 's1', type: 'slack.send_message', label: 'Notify Owners', config: { channel: '#pmo', text: '{{nodes.ai1.output.summary}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'at1', targetPort: 'input' },
          { id: 'e2', source: 'at1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 's1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'ASN-04',
    category: 'Asana',
    name: 'Weekly project status reporting',
    prompt: 'Collect Asana progress data and compile weekly status email.',
    expectedOperations: ['asana.list_tasks', 'ai.summarize', 'gmail.send_email'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-asn-04',
        name: 'Asana Weekly Status Report',
        triggerType: 'trigger.schedule',
        triggerConfig: { cron: '0 17 * * 5', timezone: 'Asia/Kolkata' },
        nodes: [
          { id: 'at1', type: 'asana.list_tasks', label: 'Fetch Tasks', config: { projectGid: 'pr-a1' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Status Summary', config: { instruction: 'Summarize progress, blockers, delivery outlook' } },
          { id: 'gm1', type: 'gmail.send_email', label: 'Email Stakeholders', config: { to: 'pmo@sandbox.test', subject: 'Weekly Project Status', body: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'at1', targetPort: 'input' },
          { id: 'e2', source: 'at1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'ASN-05',
    category: 'Asana',
    name: 'Cross-project task synchronization (Asana <-> Todoist)',
    prompt: 'Sync tasks between Asana and Todoist preventing update loops using Redis sync locks.',
    expectedOperations: ['asana.list_tasks', 'todoist.list_tasks', 'data.merge', 'todoist.create_task', 'redis.set_key'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-asn-05',
        name: 'Asana to Todoist Sync',
        nodes: [
          { id: 'as1', type: 'asana.list_tasks', label: 'Asana Tasks', config: { projectGid: 'pr-a1' } },
          { id: 'td1', type: 'todoist.list_tasks', label: 'Todoist Tasks', config: {} },
          { id: 'mg1', type: 'data.merge', label: 'Compare Task Sets', config: { mode: 'combine_by_field', matchField: 'name', inputAPath: 'nodes.as1.output.tasks', inputBPath: 'nodes.td1.output.tasks' } },
          { id: 'td2', type: 'todoist.create_task', label: 'Mirror Task', config: { content: 'Sync: Provision workspace', priority: 3 } },
          { id: 'rk1', type: 'redis.set_key', label: 'Set Sync Marker', config: { key: 'sync:asana:tk-1', value: 'synced', ttlSeconds: 3600 } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'as1', targetPort: 'input' },
          { id: 'e2', source: 'as1', sourcePort: 'output', target: 'td1', targetPort: 'input' },
          { id: 'e3', source: 'td1', sourcePort: 'output', target: 'mg1', targetPort: 'input' },
          { id: 'e4', source: 'mg1', sourcePort: 'output', target: 'td2', targetPort: 'input' },
          { id: 'e5', source: 'td2', sourcePort: 'output', target: 'rk1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
