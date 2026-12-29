import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const notionSuite = [
  {
    id: 'NOT-01',
    category: 'Notion',
    name: 'Automated knowledge management',
    prompt: 'Collect info from Drive docs and GitHub repos, classify subject, create organized Notion pages.',
    expectedOperations: ['drive.list_files', 'github.get_file', 'ai.classify', 'notion.search_pages', 'notion.create_page'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-not-01',
        name: 'Knowledge Ingestion to Notion',
        nodes: [
          { id: 'g1', type: 'github.get_file', label: 'Read Repo README', config: { repository: 'sandbox-org/flowpilot-core', path: 'README.md' } },
          { id: 'cl1', type: 'ai.classify', label: 'Classify Subject', config: { categories: ['Architecture', 'Runbook', 'API'] } },
          { id: 'ns1', type: 'notion.search_pages', label: 'Check Existing Page', config: { query: 'FlowPilot Sandbox Repo' } },
          { id: 'nc1', type: 'notion.create_page', label: 'Create Notion Page', config: { parentId: 'db-kb-1', title: 'FlowPilot Repo Guide', content: '{{nodes.g1.output.content}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'g1', targetPort: 'input' },
          { id: 'e2', source: 'g1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e3', source: 'cl1', sourcePort: 'output', target: 'ns1', targetPort: 'input' },
          { id: 'e4', source: 'ns1', sourcePort: 'output', target: 'nc1', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.notionPages.length, 2);
    },
  },
  {
    id: 'NOT-02',
    category: 'Notion',
    name: 'Project documentation synchronisation',
    prompt: 'Compare project requirements in Notion with GitHub status, propose updates, require approval before updating Notion.',
    expectedOperations: ['notion.query_database', 'github.list_issues', 'ai.summarize', 'control.approval', 'notion.create_page'],
    missingOps: ['notion.update_page'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-not-02',
        name: 'Notion-GitHub Doc Sync',
        nodes: [
          { id: 'nq1', type: 'notion.query_database', label: 'Read Requirements DB', config: { databaseId: 'db-reqs-1' } },
          { id: 'gi1', type: 'github.list_issues', label: 'Fetch GitHub Status', config: { repository: 'sandbox-org/flowpilot-core' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Diff Status vs Specs', config: { instruction: 'Identify stale requirements' } },
          { id: 'ap1', type: 'control.approval', label: 'Approve Sync Update', config: { title: 'Approve Notion sync' } },
          { id: 'nc1', type: 'notion.create_page', label: 'Publish Sync Changelog', config: { parentId: 'db-reqs-1', title: 'Sync Update Log', content: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'nq1', targetPort: 'input' },
          { id: 'e2', source: 'nq1', sourcePort: 'output', target: 'gi1', targetPort: 'input' },
          { id: 'e3', source: 'gi1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e4', source: 'ai1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e5', source: 'ap1', sourcePort: 'approved', target: 'nc1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'NOT-03',
    category: 'Notion',
    name: 'Project execution dashboard page',
    prompt: 'Collect milestones, tasks, deadlines, create structured Notion dashboard summary page.',
    expectedOperations: ['notion.query_database', 'asana.list_tasks', 'ai.summarize', 'notion.create_page'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-not-03',
        name: 'Notion Execution Dashboard',
        nodes: [
          { id: 'nq1', type: 'notion.query_database', label: 'Query Milestones', config: { databaseId: 'db-milestones' } },
          { id: 'as1', type: 'asana.list_tasks', label: 'List Tasks', config: { projectGid: 'pr-a1' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Dashboard Summary', config: { instruction: 'Compile delayed activities and action items' } },
          { id: 'nc1', type: 'notion.create_page', label: 'Create Dashboard Page', config: { parentId: 'db-milestones', title: 'Weekly Execution Dashboard', content: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'nq1', targetPort: 'input' },
          { id: 'e2', source: 'nq1', sourcePort: 'output', target: 'as1', targetPort: 'input' },
          { id: 'e3', source: 'as1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e4', source: 'ai1', sourcePort: 'output', target: 'nc1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'NOT-04',
    category: 'Notion',
    name: 'Meeting-to-project automation',
    prompt: 'Extract decisions and action items from meeting transcript, create Notion records and notify owners.',
    expectedOperations: ['ai.extract', 'notion.create_page', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-not-04',
        name: 'Meeting Transcript to Notion',
        nodes: [
          { id: 'ai1', type: 'ai.extract', label: 'Extract Action Items', config: { fields: ['decisions', 'owners', 'deadlines'] } },
          { id: 'nc1', type: 'notion.create_page', label: 'Save Meeting Notes', config: { parentId: 'db-meetings', title: 'Sync Decisions', content: '{{nodes.ai1.output.summary}}' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Notify Owners', config: { channel: '#engineering', text: 'New action items logged in Notion' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e2', source: 'ai1', sourcePort: 'output', target: 'nc1', targetPort: 'input' },
          { id: 'e3', source: 'nc1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    initialInput: { transcript: 'Agreed to release v2.1 by Friday. Owner: Dev1.' },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'NOT-05',
    category: 'Notion',
    name: 'Knowledge base maintenance',
    prompt: 'Inspect knowledge base pages, detect duplicate/outdated pages, generate maintenance report.',
    expectedOperations: ['notion.search_pages', 'ai.summarize', 'notion.create_page'],
    missingOps: ['notion.get_page', 'notion.update_page'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-not-05',
        name: 'Notion KB Audit',
        nodes: [
          { id: 'ns1', type: 'notion.search_pages', label: 'List All Pages', config: { query: '' } },
          { id: 'ai1', type: 'ai.summarize', label: 'KB Maintenance Report', config: { instruction: 'Detect duplicate titles and outdated pages' } },
          { id: 'nc1', type: 'notion.create_page', label: 'Create Maintenance Log', config: { parentId: 'db-kb-1', title: 'KB Maintenance Report', content: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ns1', targetPort: 'input' },
          { id: 'e2', source: 'ns1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'nc1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
