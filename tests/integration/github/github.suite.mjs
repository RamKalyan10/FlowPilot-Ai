import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const githubSuite = [
  {
    id: 'GIT-01',
    category: 'GitHub',
    name: 'Repository health intelligence',
    prompt: 'Analyze repository issues, pull requests, branches, commits, CI; calculate health score and publish report issue.',
    expectedOperations: ['github.list_issues', 'github.list_pull_requests', 'ai.structured_output', 'github.create_issue'],
    missingOps: ['github.list_branches', 'github.list_commits', 'github.list_workflow_runs'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-git-01',
        name: 'Repo Health Intelligence',
        nodes: [
          { id: 'i1', type: 'github.list_issues', label: 'List Open Issues', config: { repository: 'sandbox-org/flowpilot-core', state: 'open' } },
          { id: 'p1', type: 'github.list_pull_requests', label: 'List Open PRs', config: { repository: 'sandbox-org/flowpilot-core', state: 'open' } },
          { id: 'a1', type: 'ai.structured_output', label: 'Health Score Analysis', config: { prompt: 'Score repo health', outputSchema: { type: 'object' } } },
          { id: 'c1', type: 'github.create_issue', label: 'Publish Health Report', config: { repository: 'sandbox-org/flowpilot-core', title: 'Monthly Health Report', body: '{{nodes.a1.output.summary}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'i1', targetPort: 'input' },
          { id: 'e2', source: 'i1', sourcePort: 'output', target: 'p1', targetPort: 'input' },
          { id: 'e3', source: 'p1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
          { id: 'e4', source: 'a1', sourcePort: 'output', target: 'c1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.c1.output.number, 99);
    },
  },
  {
    id: 'GIT-02',
    category: 'GitHub',
    name: 'Release automation with approval',
    prompt: 'Collect merged PRs & commits since last release, classify changes, generate release notes, request approval before publish.',
    expectedOperations: ['github.list_pull_requests', 'ai.summarize', 'control.approval', 'github.create_issue'],
    missingOps: ['github.list_commits', 'github.create_release'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-git-02',
        name: 'Release Notes & Approval',
        nodes: [
          { id: 'p1', type: 'github.list_pull_requests', label: 'Merged PRs', config: { repository: 'sandbox-org/flowpilot-core', state: 'closed' } },
          { id: 'a1', type: 'ai.summarize', label: 'Generate Release Notes', config: { instruction: 'Group into features, fixes, breaking changes' } },
          { id: 'ap1', type: 'control.approval', label: 'Release Signoff', config: { title: 'Approve Release Publication' } },
          { id: 'i1', type: 'github.create_issue', label: 'Create Release Tracking Issue', config: { repository: 'sandbox-org/flowpilot-core', title: 'Release v2.1 Notes', body: '{{nodes.a1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'p1', targetPort: 'input' },
          { id: 'e2', source: 'p1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
          { id: 'e3', source: 'a1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e4', source: 'ap1', sourcePort: 'approved', target: 'i1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'GIT-03',
    category: 'GitHub',
    name: 'Automated issue triage & routing',
    prompt: 'On new issue, classify severity, detect duplicates, assign priority, route team, create weekly analysis report.',
    expectedOperations: ['ai.classify', 'github.update_issue', 'github.create_comment'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-git-03',
        name: 'Issue Triage Pipeline',
        triggerType: 'trigger.app_event',
        triggerConfig: { provider: 'github', eventType: 'issues.opened' },
        nodes: [
          { id: 'cl1', type: 'ai.classify', label: 'Classify Severity', config: { categories: ['critical', 'high', 'medium', 'low'] } },
          { id: 'u1', type: 'github.update_issue', label: 'Update Issue State', config: { repository: 'sandbox-org/flowpilot-core', issueNumber: 41, state: 'open' } },
          { id: 'cm1', type: 'github.create_comment', label: 'Post Triage Summary', config: { repository: 'sandbox-org/flowpilot-core', issueNumber: 41, body: 'Severity: {{nodes.cl1.output.category}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e2', source: 'cl1', sourcePort: 'output', target: 'u1', targetPort: 'input' },
          { id: 'e3', source: 'u1', sourcePort: 'output', target: 'cm1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'GIT-04',
    category: 'GitHub',
    name: 'Pull request review coordination',
    prompt: 'Monitor open PRs, identify missing reviewers and notify developers.',
    expectedOperations: ['github.list_pull_requests', 'ai.summarize', 'slack.send_message'],
    missingOps: ['github.list_workflow_runs'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-git-04',
        name: 'PR Review Coordinator',
        nodes: [
          { id: 'p1', type: 'github.list_pull_requests', label: 'Open PRs', config: { repository: 'sandbox-org/flowpilot-core', state: 'open' } },
          { id: 'a1', type: 'ai.summarize', label: 'Missing Reviews Report', config: { instruction: 'Highlight unreviewed PRs' } },
          { id: 's1', type: 'slack.send_message', label: 'Notify Engineering', config: { channel: '#engineering', text: '{{nodes.a1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'p1', targetPort: 'input' },
          { id: 'e2', source: 'p1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
          { id: 'e3', source: 'a1', sourcePort: 'output', target: 's1', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.slackMessages.length, 1);
    },
  },
  {
    id: 'GIT-05',
    category: 'GitHub',
    name: 'Cross-repository dependency management',
    prompt: 'Monitor several repositories for dependency/security alerts, classify severity, create remediation issues.',
    expectedOperations: ['github.list_repositories', 'logic.loop', 'github.get_file', 'ai.classify', 'github.create_issue'],
    missingOps: ['github.list_dependabot_alerts'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-git-05',
        name: 'Cross-Repo Dependency Audit',
        nodes: [
          { id: 'r1', type: 'github.list_repositories', label: 'List Repositories', config: {} },
          { id: 'lp1', type: 'logic.loop', label: 'Scan Repos', config: { itemsPath: 'nodes.r1.output.repositories', maxIterations: 10 } },
          { id: 'f1', type: 'github.get_file', label: 'Read Package Manifest', config: { repository: '{{loop.item.full_name}}', path: 'package.json' } },
          { id: 'a1', type: 'ai.summarize', label: 'Consolidated Dependency Report', config: { instruction: 'Aggregate risks' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'r1', targetPort: 'input' },
          { id: 'e2', source: 'r1', sourcePort: 'output', target: 'lp1', targetPort: 'input' },
          { id: 'e3', source: 'lp1', sourcePort: 'item', target: 'f1', targetPort: 'input' },
          { id: 'e4', source: 'lp1', sourcePort: 'done', target: 'a1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.lp1.output.count, 2);
    },
  },
  {
    id: 'GIT-06',
    category: 'GitHub',
    name: 'Commit-to-release traceability',
    prompt: 'Map commits, issues, PRs, and releases into a traceability report.',
    expectedOperations: ['github.list_issues', 'github.list_pull_requests', 'ai.summarize'],
    missingOps: ['github.list_commits', 'github.list_releases'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-git-06',
        name: 'Traceability Matrix',
        nodes: [
          { id: 'i1', type: 'github.list_issues', label: 'List Issues', config: { repository: 'sandbox-org/flowpilot-core', state: 'all' } },
          { id: 'p1', type: 'github.list_pull_requests', label: 'List PRs', config: { repository: 'sandbox-org/flowpilot-core', state: 'all' } },
          { id: 'a1', type: 'ai.summarize', label: 'Traceability Summary', config: { instruction: 'Link PRs to closed issues' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'i1', targetPort: 'input' },
          { id: 'e2', source: 'i1', sourcePort: 'output', target: 'p1', targetPort: 'input' },
          { id: 'e3', source: 'p1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'GIT-07',
    category: 'GitHub',
    name: 'Automated project documentation audit',
    prompt: 'Read repo README and issues, identify outdated documentation, propose updates, require approval before publishing.',
    expectedOperations: ['github.get_file', 'github.list_issues', 'ai.generate_text', 'control.approval', 'github.create_comment'],
    missingOps: ['github.create_pull_request', 'github.update_file'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-git-07',
        name: 'Docs Sync Proposal',
        nodes: [
          { id: 'g1', type: 'github.get_file', label: 'Read README.md', config: { repository: 'sandbox-org/flowpilot-core', path: 'README.md' } },
          { id: 'i1', type: 'github.list_issues', label: 'List Doc Issues', config: { repository: 'sandbox-org/flowpilot-core', state: 'open' } },
          { id: 'a1', type: 'ai.generate_text', label: 'Draft README Update', config: { prompt: 'Update README based on {{nodes.g1.output.content}}' } },
          { id: 'ap1', type: 'control.approval', label: 'Approve Doc Update', config: { title: 'Approve README patch' } },
          { id: 'cm1', type: 'github.create_comment', label: 'Post Proposed Doc Update', config: { repository: 'sandbox-org/flowpilot-core', issueNumber: 42, body: '{{nodes.a1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'g1', targetPort: 'input' },
          { id: 'e2', source: 'g1', sourcePort: 'output', target: 'i1', targetPort: 'input' },
          { id: 'e3', source: 'i1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
          { id: 'e4', source: 'a1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e5', source: 'ap1', sourcePort: 'approved', target: 'cm1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.match(res.context.nodes.g1.output.content, /FlowPilot Sandbox Repo/);
    },
  },
];
