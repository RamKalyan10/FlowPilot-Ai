import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const storageAndTallySuite = [
  // CATEGORY M — BOX
  {
    id: 'BOX-01',
    category: 'Box',
    name: 'Intelligent document processing & folder routing',
    prompt: 'List Box folder items, download file, classify doc type via AI, create destination folder & upload copy.',
    expectedOperations: ['box.list_folder', 'box.download_file', 'ai.classify', 'box.create_folder', 'box.upload_file'],
    missingOps: ['box.move_file'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-box-01',
        name: 'Box Document Ingestion',
        nodes: [
          { id: 'bl1', type: 'box.list_folder', label: 'List Inbox Folder', config: { folderId: '0' } },
          { id: 'bd1', type: 'box.download_file', label: 'Download Document', config: { fileId: 'bf-1' } },
          { id: 'cl1', type: 'ai.classify', label: 'Classify Type', config: { categories: ['Invoice', 'Contract', 'Policy'] } },
          { id: 'bf1', type: 'box.create_folder', label: 'Create Destination Folder', config: { name: 'Processed Invoices', parentFolderId: '0' } },
          { id: 'bu1', type: 'box.upload_file', label: 'Upload Classified Copy', config: { folderId: '{{nodes.bf1.output.id}}', fileName: 'classified-inv.txt', content: '{{nodes.bd1.output.content}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'bl1', targetPort: 'input' },
          { id: 'e2', source: 'bl1', sourcePort: 'output', target: 'bd1', targetPort: 'input' },
          { id: 'e3', source: 'bd1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e4', source: 'cl1', sourcePort: 'output', target: 'bf1', targetPort: 'input' },
          { id: 'e5', source: 'bf1', sourcePort: 'output', target: 'bu1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'BOX-02',
    category: 'Box',
    name: 'Document approval & publishing link',
    prompt: 'Download uploaded doc, request approval, create shared link, notify stakeholders.',
    expectedOperations: ['box.download_file', 'control.approval', 'box.create_shared_link', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-box-02',
        name: 'Box Document Publish',
        nodes: [
          { id: 'bd1', type: 'box.download_file', label: 'Review Doc Content', config: { fileId: 'bf-1' } },
          { id: 'ap1', type: 'control.approval', label: 'Reviewer Signoff', config: { title: 'Approve Box Document Publish' } },
          { id: 'bs1', type: 'box.create_shared_link', label: 'Create Public Link', config: { fileId: 'bf-1', access: 'company' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Notify Team', config: { channel: '#docs', text: 'Approved doc: {{nodes.bs1.output.shared_link.url}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'bd1', targetPort: 'input' },
          { id: 'e2', source: 'bd1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e3', source: 'ap1', sourcePort: 'approved', target: 'bs1', targetPort: 'input' },
          { id: 'e4', source: 'bs1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'BOX-03',
    category: 'Box',
    name: 'Document expiry monitoring',
    prompt: 'Search Box docs, summarize approaching expirations, email compliance team.',
    expectedOperations: ['box.search_files', 'ai.summarize', 'gmail.send_email'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-box-03',
        name: 'Box Expiry Audit',
        nodes: [
          { id: 'bs1', type: 'box.search_files', label: 'Search Contracts', config: { query: 'contract' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Expiry Summary', config: { instruction: 'Highlight docs expiring within 30 days' } },
          { id: 'gm1', type: 'gmail.send_email', label: 'Send Expiry Alert', config: { to: 'legal@sandbox.test', subject: 'Contract Expiry Report', body: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'bs1', targetPort: 'input' },
          { id: 'e2', source: 'bs1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },

  // CATEGORY N — TALLY
  {
    id: 'TAL-01',
    category: 'Tally',
    name: 'Application processing system',
    prompt: 'Fetch Tally form submissions, score eligibility via AI, store valid entries.',
    expectedOperations: ['tally.list_submissions', 'ai.classify', 'postgresql.insert_row'],
    missingOps: ['tally.list_questions'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tal-01',
        name: 'Tally Application Intake',
        nodes: [
          { id: 'tl1', type: 'tally.list_submissions', label: 'Fetch Submissions', config: { formId: 'frm-1', page: 1 } },
          { id: 'cl1', type: 'ai.classify', label: 'Evaluate Eligibility', config: { categories: ['eligible', 'waitlist', 'ineligible'] } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Save Applicant Review', config: { table: 'applications', data: { status: '{{nodes.cl1.output.category}}' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tl1', targetPort: 'input' },
          { id: 'e2', source: 'tl1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e3', source: 'cl1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.tl1.output.submissions.length, 2);
    },
  },
  {
    id: 'TAL-02',
    category: 'Tally',
    name: 'Customer feedback sentiment analytics',
    prompt: 'Collect Tally feedback, analyze sentiment/complaints, generate Google Doc report.',
    expectedOperations: ['tally.list_submissions', 'ai.summarize', 'docs.create_document'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tal-02',
        name: 'Tally Feedback Analytics',
        nodes: [
          { id: 'tl1', type: 'tally.list_submissions', label: 'Collect Feedback', config: { formId: 'frm-1', page: 1 } },
          { id: 'ai1', type: 'ai.summarize', label: 'Sentiment Breakdown', config: { instruction: 'Extract top complaints & satisfaction score' } },
          { id: 'd1', type: 'docs.create_document', label: 'Feedback Report', config: { title: 'Customer Feedback Report', content: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'tl1', targetPort: 'input' },
          { id: 'e2', source: 'tl1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'd1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'TAL-03',
    category: 'Tally',
    name: 'Dynamic conditional approval routing',
    prompt: 'Route high-score submissions directly to DB vs medium scores to human approval.',
    expectedOperations: ['tally.get_submission', 'logic.if_else', 'control.approval', 'postgresql.insert_row', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-tal-03',
        name: 'Tally Conditional Approval',
        nodes: [
          { id: 'ts1', type: 'tally.get_submission', label: 'Get Submission', config: { formId: 'frm-1', submissionId: 'sub-1' } },
          { id: 'if1', type: 'logic.if_else', label: 'Amount >= 10000?', config: { condition: { '>=': [{ var: 'input.amount' }, 10000] } } },
          { id: 'ap1', type: 'control.approval', label: 'VP Approval', config: { title: 'High value request approval' } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Record Approved', config: { table: 'requests', data: { id: 'sub-1', approved: true } } },
          { id: 'sl1', type: 'slack.send_message', label: 'Auto-Approve Notify', config: { channel: '#ops', text: 'Auto-approved sub-1' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ts1', targetPort: 'input' },
          { id: 'e2', source: 'ts1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'ap1', targetPort: 'input' },
          { id: 'e4', source: 'ap1', sourcePort: 'approved', target: 'pg1', targetPort: 'input' },
          { id: 'e5', source: 'if1', sourcePort: 'false', target: 'sl1', targetPort: 'input' },
        ],
      }),
    initialInput: { amount: 25000 },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
