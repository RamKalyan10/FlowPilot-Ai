export const SYNTHETIC_WORKSPACE_ID = 'ws-audit-sandbox-001';

export const SYNTHETIC_SALES_RECORDS = [
  { id: 'TXN-1001', customer: 'Acme Corp', product: 'FlowPilot Pro', region: 'IN', amount: 12500, date: '2026-12-20' },
  { id: 'TXN-1002', customer: 'Northstar Labs', product: 'FlowPilot Team', region: 'US', amount: 28000, date: '2026-12-21' },
  { id: 'TXN-1003', customer: 'Acme Corp', product: 'Addon AI', region: 'IN', amount: 4500, date: '2026-12-22' },
  { id: 'TXN-1004', customer: 'Beacon Tech', product: 'FlowPilot Pro', region: 'EU', amount: 19200, date: '2026-12-23' },
];

export const SYNTHETIC_TRANSACTION_RECORDS_B = [
  { id: 'TXN-1001', customer: 'Acme Corp', amount: 12500, date: '2026-12-20' },
  { id: 'TXN-1002', customer: 'Northstar Labs', amount: 27500, date: '2026-12-21' }, // Mismatch
  { id: 'TXN-1002', customer: 'Northstar Labs', amount: 27500, date: '2026-12-21' }, // Duplicate
  { id: 'TXN-1099', customer: 'Orphan Account', amount: 999999, date: '2099-01-01' }, // Suspicious date & unmatched
];

export const SYNTHETIC_EMAILS_LIST = [
  { id: 'msg-001', threadId: 'thr-001', subject: 'Weekly Revenue Summary', from: 'finance@sandbox.test', snippet: 'Total Q4 revenue increased 18%' },
  { id: 'msg-002', threadId: 'thr-002', subject: 'Deploy Alert: API Latency', from: 'ops@sandbox.test', snippet: 'p95 latency rose above 450ms' },
  { id: 'msg-003', threadId: 'thr-003', subject: 'Customer Onboarding Completed', from: 'cs@sandbox.test', snippet: 'Acme Corp activated workspace' },
];

export const SYNTHETIC_DOC_RECIPIENTS = {
  documentId: '1SandboxDocIdABCDEFGHIJKLMN123456',
  title: 'Authorized Distribution List',
  text: 'Management Distribution\nalice@sandbox.test\nbob@sandbox.test\ncarol@sandbox.test',
  emails: ['alice@sandbox.test', 'bob@sandbox.test', 'carol@sandbox.test'],
  lines: ['Management Distribution', 'alice@sandbox.test', 'bob@sandbox.test', 'carol@sandbox.test'],
};

export function generateBatchRecords(count = 1000) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `REC-${String(idx + 1).padStart(4, '0')}`,
    email: `user${idx + 1}@sandbox.test`,
    score: (idx % 100) + 1,
    amount: ((idx % 15) + 1) * 1000,
    valid: idx % 50 !== 49, // 2% deliberately invalid for ST-10 partial failure testing
  }));
}

export const SYNTHETIC_GITHUB_REPOS = [
  { id: 101, name: 'flowpilot-core', full_name: 'sandbox-org/flowpilot-core', open_issues_count: 14, stargazers_count: 42 },
  { id: 102, name: 'flowpilot-docs', full_name: 'sandbox-org/flowpilot-docs', open_issues_count: 3, stargazers_count: 9 },
];

export const SYNTHETIC_GITHUB_ISSUES = [
  { id: 1, number: 41, title: 'Bug: OAuth token refresh jitter under burst', state: 'open', labels: [{ name: 'bug' }], updated_at: '2026-10-01T10:00:00Z' },
  { id: 2, number: 42, title: 'Feat: Support batch Gmail recipients', state: 'open', labels: [{ name: 'enhancement' }], updated_at: '2026-12-27T12:00:00Z' },
];

export const SYNTHETIC_GITHUB_PRS = [
  { id: 201, number: 88, title: 'fix: tighten SSRF DNS check', state: 'open', user: { login: 'dev1' }, requested_reviewers: [], created_at: '2026-12-15T08:00:00Z' },
];

export const SYNTHETIC_TALLY_SUBMISSIONS = [
  { id: 'sub-1', submittedAt: '2026-12-28T09:00:00Z', email: 'applicant1@sandbox.test', role: 'Backend Engineer', cgpa: 8.9, feedback: 'Great automation speed' },
  { id: 'sub-2', submittedAt: '2026-12-28T09:15:00Z', email: 'applicant2@sandbox.test', role: 'SRE', cgpa: 7.4, feedback: 'Need better error hints' },
];
