import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const googleSuite = [
  {
    id: 'GGL-01',
    category: 'Google Workspace',
    name: 'Automated business intelligence report',
    prompt: 'Collect sales records from Google Sheets, retrieve Drive docs, analyze metrics, create Google Docs report, notify management.',
    expectedOperations: ['sheets.read_values', 'drive.list_files', 'data.merge', 'ai.summarize', 'docs.create_document', 'gmail.send_email'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ggl-01',
        name: 'Weekly BI Report',
        triggerType: 'trigger.schedule',
        triggerConfig: { cron: '0 9 * * 1', timezone: 'Asia/Kolkata' },
        nodes: [
          { id: 'n1', type: 'sheets.read_values', label: 'Read Sales Sheet', config: { spreadsheetId: 'sales-sheet-1', range: 'A1:F50' } },
          { id: 'n2', type: 'drive.list_files', label: 'List Project Docs', config: { query: "trashed=false", pageSize: 20 } },
          { id: 'n3', type: 'data.merge', label: 'Merge Sources', config: { mode: 'snapshot' } },
          { id: 'n4', type: 'ai.summarize', label: 'Executive Summary', config: { instruction: 'Calculate revenue, growth, and data quality notes' } },
          { id: 'n5', type: 'docs.create_document', label: 'Create BI Report Doc', config: { title: 'Weekly BI Executive Report', content: '{{nodes.n4.output.text}}' } },
          { id: 'n6', type: 'gmail.send_email', label: 'Notify Management', config: { to: 'mgmt@sandbox.test', subject: 'Weekly BI Report Ready', body: 'Report URL: {{nodes.n5.output.url}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'n1', targetPort: 'input' },
          { id: 'e2', source: 'n1', sourcePort: 'output', target: 'n2', targetPort: 'input' },
          { id: 'e3', source: 'n2', sourcePort: 'output', target: 'n3', targetPort: 'input' },
          { id: 'e4', source: 'n3', sourcePort: 'output', target: 'n4', targetPort: 'input' },
          { id: 'e5', source: 'n4', sourcePort: 'output', target: 'n5', targetPort: 'input' },
          { id: 'e6', source: 'n5', sourcePort: 'output', target: 'n6', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.n5.output.documentId, 'doc-created-1');
      assert.equal(state.sentEmails.length, 1);
    },
  },
  {
    id: 'GGL-02',
    category: 'Google Workspace',
    name: 'Spreadsheet reconciliation with approval',
    prompt: 'Compare two Google Sheets, identify duplicates/mismatches, write reconciliation tabs, request approval before updating.',
    expectedOperations: ['sheets.read_values', 'data.merge', 'ai.structured_output', 'control.approval', 'sheets.append_rows'],
    missingOps: ['sheets.create_spreadsheet', 'sheets.add_tab'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ggl-02',
        name: 'Sheet Reconciliation',
        nodes: [
          { id: 's1', type: 'sheets.read_values', label: 'Sheet A', config: { spreadsheetId: 'sheet-a', range: 'A1:E50' } },
          { id: 's2', type: 'sheets.read_values', label: 'Sheet B', config: { spreadsheetId: 'sheet-b', range: 'A1:E50' } },
          { id: 'm1', type: 'data.merge', label: 'Combine by Transaction ID', config: { mode: 'combine_by_field', matchField: 'id', inputAPath: 'nodes.s1.output.values', inputBPath: 'nodes.s2.output.values' } },
          { id: 'a1', type: 'ai.structured_output', label: 'Identify Anomalies', config: { prompt: 'Classify matched, unmatched, duplicated', outputSchema: { type: 'object' } } },
          { id: 'ap1', type: 'control.approval', label: 'Approve Reconciliation Write', config: { title: 'Approve sheet update' } },
          { id: 'w1', type: 'sheets.append_rows', label: 'Append Reconciliation Rows', config: { spreadsheetId: 'sheet-a', range: 'Reconciled!A1', values: [['TXN-1002', 'MISMATCH']] } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 's1', targetPort: 'input' },
          { id: 'e2', source: 's1', sourcePort: 'output', target: 's2', targetPort: 'input' },
          { id: 'e3', source: 's2', sourcePort: 'output', target: 'm1', targetPort: 'input' },
          { id: 'e4', source: 'm1', sourcePort: 'output', target: 'a1', targetPort: 'input' },
          { id: 'e5', source: 'a1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e6', source: 'ap1', sourcePort: 'approved', target: 'w1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.m1.output.count, 4);
      assert.equal(res.context.nodes.w1.output.updatedRows, 1);
    },
  },
  {
    id: 'GGL-03',
    category: 'Google Workspace',
    name: 'Automated calendar coordination',
    prompt: 'Check calendar availability, create meeting, invite participants, prepare agenda doc, notify team, fallback to confirmation if busy.',
    expectedOperations: ['calendar.list_events', 'logic.if_else', 'calendar.create_event', 'docs.create_document', 'gmail.send_email', 'control.approval'],
    missingOps: ['calendar.freebusy', 'calendar.add_attendees'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ggl-03',
        name: 'Calendar Coordination',
        nodes: [
          { id: 'c1', type: 'calendar.list_events', label: 'List Events', config: { calendarId: 'primary', maxResults: 10 } },
          { id: 'if1', type: 'logic.if_else', label: 'Slot Free?', config: { condition: { '<': [{ var: 'nodes.c1.output.items.length' }, 5] } } },
          { id: 'c2', type: 'calendar.create_event', label: 'Book Meeting', config: { summary: 'Architecture Sync', startTime: '2026-12-30T11:00:00Z', endTime: '2026-12-30T11:45:00Z' } },
          { id: 'd1', type: 'docs.create_document', label: 'Agenda Doc', config: { title: 'Sync Agenda', content: '1. Metrics\n2. Action Items' } },
          { id: 'ap1', type: 'control.approval', label: 'Suggest Alt Dates', config: { title: 'Confirm alternative slot' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'c1', targetPort: 'input' },
          { id: 'e2', source: 'c1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'c2', targetPort: 'input' },
          { id: 'e4', source: 'c2', sourcePort: 'output', target: 'd1', targetPort: 'input' },
          { id: 'e5', source: 'if1', sourcePort: 'false', target: 'ap1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.c2.output.id, 'evt-new-1');
    },
  },
  {
    id: 'GGL-04',
    category: 'Google Workspace',
    name: 'Multi-document reporting from Drive folder',
    prompt: 'Retrieve all documents from Drive folder, classify by topic, compare figures, generate consolidated Google Doc.',
    expectedOperations: ['drive.list_files', 'logic.loop', 'docs.get_document', 'ai.classify', 'ai.summarize', 'docs.create_document'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ggl-04',
        name: 'Multi-Doc Research',
        nodes: [
          { id: 'dr1', type: 'drive.list_files', label: 'List Folder Files', config: { query: "'folder123' in parents", fetchAll: true, maxPages: 3 } },
          { id: 'lp1', type: 'logic.loop', label: 'Each File', config: { itemsPath: 'nodes.dr1.output.files', maxIterations: 20 } },
          { id: 'gd1', type: 'docs.get_document', label: 'Read Doc', config: { documentId: '{{loop.item.id}}' } },
          { id: 'cl1', type: 'ai.classify', label: 'Classify Topic', config: { categories: ['Finance', 'Engineering', 'Operations'] } },
          { id: 'sum1', type: 'ai.summarize', label: 'Consolidate Findings', config: { instruction: 'Compare figures across docs' } },
          { id: 'doc1', type: 'docs.create_document', label: 'Final Research Doc', config: { title: 'Consolidated Research Report', content: '{{nodes.sum1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'dr1', targetPort: 'input' },
          { id: 'e2', source: 'dr1', sourcePort: 'output', target: 'lp1', targetPort: 'input' },
          { id: 'e3', source: 'lp1', sourcePort: 'item', target: 'gd1', targetPort: 'input' },
          { id: 'e4', source: 'gd1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e5', source: 'lp1', sourcePort: 'done', target: 'sum1', targetPort: 'input' },
          { id: 'e6', source: 'sum1', sourcePort: 'output', target: 'doc1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.lp1.output.count, 2);
      assert.equal(res.context.nodes.doc1.output.documentId, 'doc-created-1');
    },
  },
  {
    id: 'GGL-05',
    category: 'Google Workspace',
    name: 'Scheduled spreadsheet monitoring & diff notification',
    prompt: 'Monitor Google Sheet on schedule, detect new/modified rows compared to last run, notify on unusual changes.',
    expectedOperations: ['sheets.read_values', 'redis.get_key', 'ai.extract', 'gmail.send_email', 'redis.set_key'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ggl-05',
        name: 'Sheet Anomaly Monitor',
        triggerType: 'trigger.schedule',
        triggerConfig: { cron: '*/30 * * * *', timezone: 'Asia/Kolkata' },
        nodes: [
          { id: 'r1', type: 'redis.get_key', label: 'Previous Row Hash', config: { key: 'sheet:last_snapshot' } },
          { id: 's1', type: 'sheets.read_values', label: 'Read Live Sheet', config: { spreadsheetId: 'sales-sheet-1', range: 'A1:F50' } },
          { id: 'ai1', type: 'ai.extract', label: 'Detect Changes', config: { fields: ['added', 'modified', 'anomalies'] } },
          { id: 'm1', type: 'gmail.send_email', label: 'Send Diff Alert', config: { to: 'ops@sandbox.test', subject: 'Sheet Changes Detected', body: '{{nodes.ai1.output.summary}}' } },
          { id: 'r2', type: 'redis.set_key', label: 'Save Snapshot', config: { key: 'sheet:last_snapshot', value: 'v2' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'r1', targetPort: 'input' },
          { id: 'e2', source: 'r1', sourcePort: 'output', target: 's1', targetPort: 'input' },
          { id: 'e3', source: 's1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e4', source: 'ai1', sourcePort: 'output', target: 'm1', targetPort: 'input' },
          { id: 'e5', source: 'm1', sourcePort: 'output', target: 'r2', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.sentEmails.length, 1);
    },
  },
  {
    id: 'GGL-06',
    category: 'Google Workspace',
    name: 'Automated department report distribution',
    prompt: 'Filter spreadsheet by department, create Docs reports, and distribute strictly to authorized department recipients from Google Doc.',
    expectedOperations: ['sheets.read_values', 'data.filter', 'docs.create_document', 'docs.get_document', 'gmail.send_email'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ggl-06',
        name: 'Department Report Distribution',
        nodes: [
          { id: 's1', type: 'sheets.read_values', label: 'Read Metrics', config: { spreadsheetId: 'sales-sheet-1', range: 'A1:F50' } },
          { id: 'f1', type: 'data.filter', label: 'Filter IN Region', config: { itemsPath: 'nodes.s1.output.values', condition: { '==': [{ var: 'item.region' }, 'IN'] } } },
          { id: 'd1', type: 'docs.create_document', label: 'Dept Doc', config: { title: 'India Dept Report', content: 'Rows: {{nodes.f1.output.items.length}}' } },
          { id: 'g1', type: 'docs.get_document', label: 'Authorized Recipients', config: { documentId: 'Authorized Distribution List' } },
          { id: 'm1', type: 'gmail.send_email', label: 'Send Individual Reports', config: { to: '{{nodes.g1.output.emails}}', sendMode: 'individual', subject: 'Monthly Dept Report', body: 'View: {{nodes.d1.output.url}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 's1', targetPort: 'input' },
          { id: 'e2', source: 's1', sourcePort: 'output', target: 'f1', targetPort: 'input' },
          { id: 'e3', source: 'f1', sourcePort: 'output', target: 'd1', targetPort: 'input' },
          { id: 'e4', source: 'd1', sourcePort: 'output', target: 'g1', targetPort: 'input' },
          { id: 'e5', source: 'g1', sourcePort: 'output', target: 'm1', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.f1.output.items.length, 2);
      assert.deepEqual(state.sentEmails[0].recipients, ['alice@sandbox.test', 'bob@sandbox.test', 'carol@sandbox.test']);
    },
  },
  {
    id: 'GGL-07',
    category: 'Google Workspace',
    name: 'Google Forms creation and response processing',
    prompt: 'Create registration Google Form with sections & questions, connect response sheet, generate analysis report.',
    expectedOperations: ['forms.create_form', 'forms.get_form', 'forms.list_responses', 'ai.summarize'],
    missingOps: ['forms.add_questions_batch'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ggl-07',
        name: 'Google Form & Response Analysis',
        nodes: [
          { id: 'fm1', type: 'forms.create_form', label: 'Create Form', config: { title: 'Tech Registration Form' } },
          { id: 'fm2', type: 'forms.get_form', label: 'Inspect Form', config: { formId: '{{nodes.fm1.output.formId}}' } },
          { id: 'fm3', type: 'forms.list_responses', label: 'Collect Responses', config: { formId: '{{nodes.fm1.output.formId}}' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Analyze Submissions', config: { instruction: 'Generate submission breakdown' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'fm1', targetPort: 'input' },
          { id: 'e2', source: 'fm1', sourcePort: 'output', target: 'fm2', targetPort: 'input' },
          { id: 'e3', source: 'fm2', sourcePort: 'output', target: 'fm3', targetPort: 'input' },
          { id: 'e4', source: 'fm3', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.fm3.output.count, 1);
    },
  },
];
