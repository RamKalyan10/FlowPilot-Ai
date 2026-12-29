import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const crossIntegrationSuite = [
  {
    id: 'CROSS-01',
    category: 'Cross-Integration',
    name: 'End-to-end SaaS onboarding (Tally -> HubSpot -> Notion -> Asana -> Google -> Slack)',
    prompt: 'Register customer, create HubSpot contact/deal, Notion onboarding doc, Asana task, Google Calendar kickoff, Slack alert.',
    expectedOperations: ['tally.get_submission', 'hubspot.create_contact', 'notion.create_page', 'asana.create_task', 'calendar.create_event', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-01',
        name: 'End-to-End SaaS Onboarding',
        nodes: [
          { id: 'tl1', type: 'tally.get_submission', label: 'Get Registration', config: { formId: 'frm-1', submissionId: 'sub-1' } },
          { id: 'hs1', type: 'hubspot.create_contact', label: 'Create CRM Contact', config: { email: 'customer@sandbox.test', firstname: 'Asha' } },
          { id: 'nt1', type: 'notion.create_page', label: 'Onboarding Wiki', config: { parentId: 'db-kb-1', title: 'Acme Onboarding' } },
          { id: 'as1', type: 'asana.create_task', label: 'Assign Onboarding Task', config: { projectGid: 'pr-a1', name: 'Kickoff Acme' } },
          { id: 'cl1', type: 'calendar.create_event', label: 'Schedule Kickoff Call', config: { summary: 'Acme Kickoff', startTime: '2026-12-30T10:00:00Z', endTime: '2026-12-30T10:30:00Z' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Notify Onboarding Team', config: { channel: '#customer-success', text: 'Onboarding provisioned cleanly' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tl1', targetPort: 'input' },
          { id: 'e2', source: 'tl1', sourcePort: 'output', target: 'hs1', targetPort: 'input' },
          { id: 'e3', source: 'hs1', sourcePort: 'output', target: 'nt1', targetPort: 'input' },
          { id: 'e4', source: 'nt1', sourcePort: 'output', target: 'as1', targetPort: 'input' },
          { id: 'e5', source: 'as1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e6', source: 'cl1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.nodeRuns.length, 7);
      assert.equal(state.slackMessages.length, 1);
    },
  },
  {
    id: 'CROSS-02',
    category: 'Cross-Integration',
    name: 'Complete software release (GitHub + GitLab + Vercel + Notion + Approval + Slack)',
    prompt: 'Collect issues/PRs/CI, prepare notes, get production approval, deploy & publish Notion release report + Slack alert.',
    expectedOperations: ['github.list_pull_requests', 'gitlab.get_pipeline_status', 'ai.summarize', 'control.approval', 'vercel.trigger_deployment', 'notion.create_page', 'slack.send_message'],
    missingOps: ['github.create_release'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-02',
        name: 'Software Release Pipeline',
        nodes: [
          { id: 'gh1', type: 'github.list_pull_requests', label: 'GitHub Merged PRs', config: { repository: 'sandbox-org/flowpilot-core', state: 'closed' } },
          { id: 'gl1', type: 'gitlab.get_pipeline_status', label: 'GitLab CI Status', config: { projectId: '10' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Draft Release Notes', config: { instruction: 'Compile release changelog' } },
          { id: 'ap1', type: 'control.approval', label: 'Production Release Signoff', config: { title: 'Approve Vercel Prod Deploy' } },
          { id: 'vc1', type: 'vercel.trigger_deployment', label: 'Deploy to Vercel', config: { name: 'flowpilot-web', deploymentId: 'dpl_1', target: 'production' } },
          { id: 'nt1', type: 'notion.create_page', label: 'Publish Release Report', config: { parentId: 'db-releases', title: 'Release v2.2', content: '{{nodes.ai1.output.text}}' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Announce Release', config: { channel: '#releases', text: 'Deployed v2.2' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'gh1', targetPort: 'input' },
          { id: 'e2', source: 'gh1', sourcePort: 'output', target: 'gl1', targetPort: 'input' },
          { id: 'e3', source: 'gl1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e4', source: 'ai1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e5', source: 'ap1', sourcePort: 'approved', target: 'vc1', targetPort: 'input' },
          { id: 'e6', source: 'vc1', sourcePort: 'output', target: 'nt1', targetPort: 'input' },
          { id: 'e7', source: 'nt1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-03',
    category: 'Cross-Integration',
    name: 'Financial operations automation (Box + Gemini + MongoDB + PG + Zoho Books + Slack)',
    prompt: 'Download Box invoice, extract fields via Gemini, check PG, store Mongo audit, create Zoho Books invoice after approval.',
    expectedOperations: ['box.download_file', 'google_gemini.generate_structured', 'postgresql.execute_query', 'mongodb_atlas.insert_document', 'control.approval', 'zoho_books.create_invoice', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-03',
        name: 'Finance Invoice Reconciliation',
        nodes: [
          { id: 'bx1', type: 'box.download_file', label: 'Download Invoice', config: { fileId: 'bf-1' } },
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Extract Invoice Fields', config: { prompt: 'Parse invoice total & vendor', responseSchema: { type: 'object', properties: { total: { type: 'number' } } } } },
          { id: 'pg1', type: 'postgresql.execute_query', label: 'Check Ledger Duplicates', config: { sql: 'SELECT id FROM ledger_invoices' } },
          { id: 'mn1', type: 'mongodb_atlas.insert_document', label: 'Log Audit Doc', config: { collection: 'invoice_audits', document: { fileId: 'bf-1' } } },
          { id: 'ap1', type: 'control.approval', label: 'Finance Approval', config: { title: 'Approve Zoho Books entry' } },
          { id: 'zb1', type: 'zoho_books.create_invoice', label: 'Create Zoho Books Invoice', config: { customerId: 'cust-1', lineItems: [{ name: 'Services', rate: 12500, quantity: 1 }] } },
          { id: 'sl1', type: 'slack.send_message', label: 'Finance Summary', config: { channel: '#finance', text: 'Invoice booked in Zoho Books' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'bx1', targetPort: 'input' },
          { id: 'e2', source: 'bx1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e3', source: 'gm1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e4', source: 'pg1', sourcePort: 'output', target: 'mn1', targetPort: 'input' },
          { id: 'e5', source: 'mn1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e6', source: 'ap1', sourcePort: 'approved', target: 'zb1', targetPort: 'input' },
          { id: 'e7', source: 'zb1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-04',
    category: 'Cross-Integration',
    name: 'Enterprise KPI reporting pipeline (HubSpot + PG + Sheets + Gemini + Box + Slack)',
    prompt: 'Pull parallel CRM, DB, and Sheet sources, merge, generate KPI report via Gemini, save to Box, notify Slack.',
    expectedOperations: ['logic.parallel', 'hubspot.list_objects', 'postgresql.execute_query', 'sheets.read_values', 'data.merge', 'google_gemini.generate_structured', 'box.upload_file', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-04',
        name: 'Enterprise KPI Pipeline',
        nodes: [
          { id: 'par1', type: 'logic.parallel', label: 'Fetch Sources in Parallel', config: {} },
          { id: 'hs1', type: 'hubspot.list_objects', label: 'CRM Deals', config: { objectType: 'deals' } },
          { id: 'pg1', type: 'postgresql.execute_query', label: 'SQL Revenue', config: { sql: 'SELECT region, amount FROM revenue' } },
          { id: 'sh1', type: 'sheets.read_values', label: 'Targets Sheet', config: { spreadsheetId: 'sales-sheet-1', range: 'A1:E20' } },
          { id: 'mg1', type: 'data.merge', label: 'Consolidate Datasets', config: { mode: 'snapshot' } },
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Compute Executive KPIs', config: { prompt: 'Summarize KPIs', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } } },
          { id: 'bx1', type: 'box.upload_file', label: 'Archive Report in Box', config: { folderId: '0', fileName: 'kpi-report.json', content: '{{nodes.gm1.output.data}}' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Share KPI Link', config: { channel: '#exec-kpis', text: 'Monthly KPI Report Archived' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'par1', targetPort: 'input' },
          { id: 'e2', source: 'par1', sourcePort: 'branch_1', target: 'hs1', targetPort: 'input' },
          { id: 'e3', source: 'par1', sourcePort: 'branch_2', target: 'pg1', targetPort: 'input' },
          { id: 'e4', source: 'par1', sourcePort: 'joined', target: 'sh1', targetPort: 'input' },
          { id: 'e5', source: 'sh1', sourcePort: 'output', target: 'mg1', targetPort: 'input' },
          { id: 'e6', source: 'mg1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e7', source: 'gm1', sourcePort: 'output', target: 'bx1', targetPort: 'input' },
          { id: 'e8', source: 'bx1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-05',
    category: 'Cross-Integration',
    name: 'College placement management (Tally + PG + Calendar + Telegram + Notion)',
    prompt: 'Collect Tally student applications, insert into PG, schedule interview, notify via Telegram, log Notion stats.',
    expectedOperations: ['tally.list_submissions', 'postgresql.insert_row', 'calendar.create_event', 'telegram.send_message', 'notion.create_page'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-05',
        name: 'Campus Placement Coordinator',
        nodes: [
          { id: 'tl1', type: 'tally.list_submissions', label: 'Read Registrations', config: { formId: 'frm-1' } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Store Applicant', config: { table: 'applicants', data: { email: 'applicant1@sandbox.test' } } },
          { id: 'cl1', type: 'calendar.create_event', label: 'Schedule Interview', config: { summary: 'Placement Interview', startTime: '2026-12-30T14:00:00Z', endTime: '2026-12-30T14:30:00Z' } },
          { id: 'tg1', type: 'telegram.send_message', label: 'Notify Candidate', config: { chatId: '9001', text: 'Interview scheduled!' } },
          { id: 'nt1', type: 'notion.create_page', label: 'Log Placement Stats', config: { parentId: 'db-placement', title: 'Interview Scheduled' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tl1', targetPort: 'input' },
          { id: 'e2', source: 'tl1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e3', source: 'pg1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e4', source: 'cl1', sourcePort: 'output', target: 'tg1', targetPort: 'input' },
          { id: 'e5', source: 'tg1', sourcePort: 'output', target: 'nt1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-06',
    category: 'Cross-Integration',
    name: 'Customer support intelligence (Webhook + HubSpot + Notion + Gemini + Slack)',
    prompt: 'On complaint webhook, pull HubSpot customer & Notion KB, generate draft via Gemini, approve & post Slack.',
    expectedOperations: ['hubspot.search_objects', 'notion.search_pages', 'google_gemini.generate_text', 'control.approval', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-06',
        name: 'Support Intelligence Router',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'hs1', type: 'hubspot.search_objects', label: 'Lookup Customer', config: { objectType: 'contacts', query: '{{input.email}}' } },
          { id: 'nt1', type: 'notion.search_pages', label: 'Search Help KB', config: { query: '{{input.topic}}' } },
          { id: 'gm1', type: 'google_gemini.generate_text', label: 'Draft Response', config: { prompt: 'Draft empathetic support reply' } },
          { id: 'ap1', type: 'control.approval', label: 'Agent Review', config: { title: 'Review support draft before send' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Log Resolution', config: { channel: '#support', text: 'Resolved ticket cleanly' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'hs1', targetPort: 'input' },
          { id: 'e2', source: 'hs1', sourcePort: 'output', target: 'nt1', targetPort: 'input' },
          { id: 'e3', source: 'nt1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e4', source: 'gm1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e5', source: 'ap1', sourcePort: 'approved', target: 'sl1', targetPort: 'input' },
        ],
      }),
    initialInput: { email: 'lead1@sandbox.test', topic: 'SSO setup' },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-07',
    category: 'Cross-Integration',
    name: 'Multi-stage purchase approval (Tally + PG + Telegram + Slack + Zoho Books)',
    prompt: 'Validate amount, route high spend through approval, update PG & Zoho Books, log audit.',
    expectedOperations: ['tally.get_submission', 'logic.if_else', 'telegram.send_message', 'control.approval', 'zoho_books.create_invoice', 'postgresql.insert_row'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-07',
        name: 'Purchase Order Multi-Approval',
        nodes: [
          { id: 'tl1', type: 'tally.get_submission', label: 'Read Purchase Form', config: { formId: 'frm-1', submissionId: 'sub-1' } },
          { id: 'if1', type: 'logic.if_else', label: 'Exceeds 25000?', config: { condition: { '>': [{ var: 'input.amount' }, 25000] } } },
          { id: 'tg1', type: 'telegram.send_message', label: 'Ping CFO on Telegram', config: { chatId: '9001', text: 'Purchase order awaiting approval' } },
          { id: 'ap1', type: 'control.approval', label: 'CFO Approval Gate', config: { title: 'Approve Purchase Order' } },
          { id: 'zb1', type: 'zoho_books.create_invoice', label: 'Record in Zoho Books', config: { customerId: 'vendor-1', lineItems: [] } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Audit Trail Entry', config: { table: 'purchase_audits', data: { amount: '{{input.amount}}' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tl1', targetPort: 'input' },
          { id: 'e2', source: 'tl1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'tg1', targetPort: 'input' },
          { id: 'e4', source: 'tg1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e5', source: 'ap1', sourcePort: 'approved', target: 'zb1', targetPort: 'input' },
          { id: 'e6', source: 'zb1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
        ],
      }),
    initialInput: { amount: 42000 },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-08',
    category: 'Cross-Integration',
    name: 'Intelligent infrastructure monitoring (Vercel + Netlify + Redis + GitHub + Slack + Gemini)',
    prompt: 'Correlate failed deploys/queue depth, create GitHub incident issue, analyze via Gemini, alert Slack.',
    expectedOperations: ['vercel.list_deployments', 'netlify.list_deploys', 'redis.key_metadata', 'google_gemini.generate_structured', 'github.create_issue', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-08',
        name: 'Infra Incident Correlator',
        nodes: [
          { id: 'vc1', type: 'vercel.list_deployments', label: 'Check Vercel Deploys', config: { limit: 10 } },
          { id: 'nf1', type: 'netlify.list_deploys', label: 'Check Netlify Deploys', config: { siteId: 'ns_1' } },
          { id: 'rd1', type: 'redis.key_metadata', label: 'Inspect Queue Key', config: { key: 'bull:workflow-runs:wait' } },
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Correlate Root Cause', config: { prompt: 'Diagnose infra degradation', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } } },
          { id: 'gh1', type: 'github.create_issue', label: 'Create Incident Issue', config: { repository: 'sandbox-org/flowpilot-core', title: 'Infra Incident Alert' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Page SRE Channel', config: { channel: '#sre', text: 'Incident #{{nodes.gh1.output.number}} opened' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'vc1', targetPort: 'input' },
          { id: 'e2', source: 'vc1', sourcePort: 'output', target: 'nf1', targetPort: 'input' },
          { id: 'e3', source: 'nf1', sourcePort: 'output', target: 'rd1', targetPort: 'input' },
          { id: 'e4', source: 'rd1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e5', source: 'gm1', sourcePort: 'output', target: 'gh1', targetPort: 'input' },
          { id: 'e6', source: 'gh1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-09',
    category: 'Cross-Integration',
    name: 'Multi-source data migration (MySQL + PG + MongoDB + Supabase + Redis)',
    prompt: 'Extract MySQL rows, normalize, write to PG/Mongo/Supabase, store reconciliation checkpoint in Redis.',
    expectedOperations: ['mysql.execute_query', 'data.map', 'postgresql.insert_row', 'mongodb_atlas.insert_document', 'supabase.insert_rows', 'redis.set_key'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-09',
        name: 'Multi-Source Data Migration',
        nodes: [
          { id: 'my1', type: 'mysql.execute_query', label: 'Extract MySQL', config: { sql: 'SELECT id, amount FROM orders LIMIT 100' } },
          { id: 'mp1', type: 'data.map', label: 'Normalize Schema', config: { itemsPath: 'nodes.my1.output.rows', itemMapping: { id: '{{item.id}}', total: '{{item.amount}}' } } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Load PostgreSQL', config: { table: 'migrated_orders', data: { batch: 'b1' } } },
          { id: 'mn1', type: 'mongodb_atlas.insert_document', label: 'Load MongoDB', config: { collection: 'migrated_orders', document: { batch: 'b1' } } },
          { id: 'sb1', type: 'supabase.insert_rows', label: 'Load Supabase', config: { table: 'migrated_orders', rows: { batch: 'b1' } } },
          { id: 'rk1', type: 'redis.set_key', label: 'Migration Watermark', config: { key: 'migration:last', value: 'b1' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'my1', targetPort: 'input' },
          { id: 'e2', source: 'my1', sourcePort: 'output', target: 'mp1', targetPort: 'input' },
          { id: 'e3', source: 'mp1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e4', source: 'pg1', sourcePort: 'output', target: 'mn1', targetPort: 'input' },
          { id: 'e5', source: 'mn1', sourcePort: 'output', target: 'sb1', targetPort: 'input' },
          { id: 'e6', source: 'sb1', sourcePort: 'output', target: 'rk1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-10',
    category: 'Cross-Integration',
    name: 'Automated marketing campaign (HubSpot + Sheets + Gemini + Asana + Approval + Slack)',
    prompt: 'Pull segments from HubSpot & performance Sheet, generate campaign copy via Gemini, create Asana task, approve, notify Slack.',
    expectedOperations: ['hubspot.list_objects', 'sheets.read_values', 'google_gemini.generate_text', 'asana.create_task', 'control.approval', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-10',
        name: 'Marketing Campaign Orchestrator',
        nodes: [
          { id: 'hs1', type: 'hubspot.list_objects', label: 'Customer Segments', config: { objectType: 'contacts' } },
          { id: 'sh1', type: 'sheets.read_values', label: 'Past Campaign Metrics', config: { spreadsheetId: 'sales-sheet-1', range: 'A1:E20' } },
          { id: 'gm1', type: 'google_gemini.generate_text', label: 'Generate Campaign Copy', config: { prompt: 'Draft Q1 enterprise launch campaign' } },
          { id: 'as1', type: 'asana.create_task', label: 'Assign Campaign Tasks', config: { projectGid: 'pr-a1', name: 'Launch Q1 Campaign' } },
          { id: 'ap1', type: 'control.approval', label: 'Marketing Lead Approval', config: { title: 'Approve Q1 Campaign Launch' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Announce Launch', config: { channel: '#marketing', text: 'Campaign approved & launched' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'hs1', targetPort: 'input' },
          { id: 'e2', source: 'hs1', sourcePort: 'output', target: 'sh1', targetPort: 'input' },
          { id: 'e3', source: 'sh1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e4', source: 'gm1', sourcePort: 'output', target: 'as1', targetPort: 'input' },
          { id: 'e5', source: 'as1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e6', source: 'ap1', sourcePort: 'approved', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'CROSS-11',
    category: 'Cross-Integration',
    name: 'Multi-provider AI research (Box + GCS + Parallel(Gemini, Groq) + MongoDB)',
    prompt: 'Collect Box & GCS files, analyze with Gemini and Groq in parallel, store consolidated report in MongoDB.',
    expectedOperations: ['box.download_file', 'google_cloud_storage.get_object', 'logic.parallel', 'google_gemini.generate_structured', 'groq.generate_structured', 'mongodb_atlas.insert_document'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-11',
        name: 'Parallel Multi-LLM Research',
        nodes: [
          { id: 'bx1', type: 'box.download_file', label: 'Box Source', config: { fileId: 'bf-1' } },
          { id: 'gc1', type: 'google_cloud_storage.get_object', label: 'GCS Source', config: { bucket: 'research', objectName: 'research-1.txt' } },
          { id: 'par1', type: 'logic.parallel', label: 'Analyze via Gemini & Groq', config: {} },
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Gemini Critique', config: { prompt: 'Analyze research', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } } },
          { id: 'gq1', type: 'groq.generate_structured', label: 'Groq Critique', config: { prompt: 'Analyze research', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } } },
          { id: 'mn1', type: 'mongodb_atlas.insert_document', label: 'Save Consolidated Report', config: { collection: 'research_reports', document: { status: 'synthesized' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'bx1', targetPort: 'input' },
          { id: 'e2', source: 'bx1', sourcePort: 'output', target: 'gc1', targetPort: 'input' },
          { id: 'e3', source: 'gc1', sourcePort: 'output', target: 'par1', targetPort: 'input' },
          { id: 'e4', source: 'par1', sourcePort: 'branch_1', target: 'gm1', targetPort: 'input' },
          { id: 'e5', source: 'par1', sourcePort: 'branch_2', target: 'gq1', targetPort: 'input' },
          { id: 'e6', source: 'par1', sourcePort: 'joined', target: 'mn1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.mn1.output.insertedId, '6590abcd1234');
    },
  },
  {
    id: 'CROSS-12',
    category: 'Cross-Integration',
    name: 'Self-healing automation (Retry -> ContinueOnError -> Groq Fallback -> Approval -> Slack)',
    prompt: 'Retry primary provider, fail over to secondary provider while preserving state, escalate critical errors for human review.',
    expectedOperations: ['google_gemini.generate_structured', 'logic.if_else', 'groq.generate_structured', 'control.approval', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-cross-12',
        name: 'Self-Healing Workflow',
        nodes: [
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Primary Step', config: { prompt: 'Run health analysis', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } }, retry: { enabled: true, maxAttempts: 2, delayMs: 100 }, continueOnError: true },
          { id: 'if1', type: 'logic.if_else', label: 'Failed Primary?', config: { condition: { '==': [{ var: 'nodes.gm1.output.skippedOnError' }, true] } } },
          { id: 'gq1', type: 'groq.generate_structured', label: 'Self-Heal via Groq', config: { prompt: 'Fallback analysis', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } } },
          { id: 'sl1', type: 'slack.send_message', label: 'Notify Recovery', config: { channel: '#ops', text: 'Recovered via Groq fallback' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e2', source: 'gm1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'gq1', targetPort: 'input' },
          { id: 'e4', source: 'gq1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    simulatePrimaryAiFailure: true,
    assertResult: (res, state) => {
      assert.equal(res.status, 'completed');
      assert.equal(state.slackMessages[0].text, 'Recovered via Groq fallback');
    },
  },
];
