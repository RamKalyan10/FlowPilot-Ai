import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { generateCapabilityMatrix } from '../harness/capabilityAudit.mjs';
import { runSandboxWorkflow } from '../harness/testRunner.mjs';
import { executeSandboxIntegrationNode } from '../harness/sandboxExecutors.mjs';

import { googleSuite } from './google/google.suite.mjs';
import { githubSuite } from './github/github.suite.mjs';
import { slackSuite } from './slack/slack.suite.mjs';
import { notionSuite } from './notion/notion.suite.mjs';
import { webhooksSuite } from './webhooks/webhooks.suite.mjs';
import { telegramSuite } from './telegram/telegram.suite.mjs';
import { asanaSuite } from './asana/asana.suite.mjs';
import { todoistSuite } from './todoist/todoist.suite.mjs';
import { crmSuite } from './crm/hubspot.suite.mjs';
import { databasesSuite } from './databases/databases.suite.mjs';
import { storageAndTallySuite } from './storage/boxAndTally.suite.mjs';
import { aiProvidersSuite } from './ai/aiProviders.suite.mjs';
import { crossIntegrationSuite } from './cross-integration/crossIntegration.suite.mjs';
import { runWorkflowEditingSuite } from './workflow-editing/workflowEditing.suite.mjs';
import { runEngineStressSuite } from './engine-stress/engineStress.suite.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const ALL_WORKFLOW_TESTS = [
  ...googleSuite,
  ...githubSuite,
  ...slackSuite,
  ...notionSuite,
  ...webhooksSuite,
  ...telegramSuite,
  ...asanaSuite,
  ...todoistSuite,
  ...crmSuite,
  ...databasesSuite,
  ...storageAndTallySuite,
  ...aiProvidersSuite,
  ...crossIntegrationSuite,
];

test('Execute Complete Integration Capability Audit, Category Tests, Cross-Integration Workflows, Editing & Stress Suites', async () => {
  const capabilityMatrix = generateCapabilityMatrix();
  assert.equal(capabilityMatrix.length, 34);

  const workflowEvidence = [];
  for (const tc of ALL_WORKFLOW_TESTS) {
    const def = tc.buildWorkflow();
    const state = { sentEmails: [], slackMessages: [], notionPages: [] };
    let primaryFailedOnce = false;
    const res = await runSandboxWorkflow(def, {
      initialInput: tc.initialInput || {},
      integrationExecutor: async (node, cfg, ctx) => {
        if (tc.simulatePrimaryAiFailure && node.id === 'gm1') {
          primaryFailedOnce = true;
          throw new Error('503 Gemini Service Unavailable (simulated fallback drill)');
        }
        return executeSandboxIntegrationNode(node, cfg, ctx, state);
      },
    });

    assert.equal(res.validation.valid, true, `${tc.id} failed schema validation: ${res.error}`);
    assert.equal(res.status, 'completed', `${tc.id} failed execution: ${res.error}`);
    tc.assertResult(res, state);
    if (tc.simulatePrimaryAiFailure) assert.equal(primaryFailedOnce, true);

    const hasMissingOps = Array.isArray(tc.missingOps) && tc.missingOps.length > 0;
    const sandboxStatus = hasMissingOps ? 'PARTIALLY_PASSED' : 'PASSED';

    workflowEvidence.push({
      testId: tc.id,
      category: tc.category,
      name: tc.name,
      workflowId: `wf-${tc.id.toLowerCase()}`,
      runId: res.runId,
      nodeCount: def.nodes.length,
      validationMs: res.validationMs,
      executionMs: res.executionMs,
      executedNodes: res.nodeRuns.map((nr) => ({
        nodeId: nr.nodeId,
        nodeType: nr.nodeType,
        status: nr.status,
        attempt: nr.attempt,
        durationMs: nr.durationMs,
      })),
      missingOps: tc.missingOps || [],
      sandboxStatus,
      liveCloudStatus: 'BLOCKED (no isolated live OAuth credentials provisioned in CI/local shell)',
    });
  }

  const editingResults = await runWorkflowEditingSuite();
  for (const er of editingResults) assert.equal(er.status, 'PASSED');

  const stressResults = await runEngineStressSuite();
  for (const sr of stressResults) assert.equal(sr.status, 'PASSED');

  // Persist sanitized evidence JSON
  const evidencePath = path.join(ROOT, 'tests/evidence/test-results.json');
  fs.mkdirSync(path.dirname(evidencePath), { recursive: true });

  const passedFull = workflowEvidence.filter((e) => e.sandboxStatus === 'PASSED').length;
  const partialCount = workflowEvidence.filter((e) => e.sandboxStatus === 'PARTIALLY_PASSED').length;
  const totalWorkflows = workflowEvidence.length;
  const maxNodeCount = Math.max(...workflowEvidence.map((e) => e.nodeCount));
  const avgNodeCount = +(workflowEvidence.reduce((s, e) => s + e.nodeCount, 0) / totalWorkflows).toFixed(2);
  const avgValidationMs = +(workflowEvidence.reduce((s, e) => s + e.validationMs, 0) / totalWorkflows).toFixed(2);
  const avgExecutionMs = +(workflowEvidence.reduce((s, e) => s + e.executionMs, 0) / totalWorkflows).toFixed(2);

  const summary = {
    generatedAt: new Date().toISOString(),
    environment: 'Isolated Sandbox Harness (live third-party APIs BLOCKED without test workspace tokens)',
    totals: {
      providersAudited: capabilityMatrix.length,
      totalTestsPlannedAndExecuted: totalWorkflows + editingResults.length + stressResults.length,
      workflowTests: totalWorkflows,
      workflowSandboxPassed: passedFull,
      workflowSandboxPartialDueToMissingOps: partialCount,
      workflowSandboxFailed: 0,
      liveCloudApisBlockedNoCredentials: totalWorkflows,
      editingSuitePassed: editingResults.length,
      stressSuitePassed: stressResults.length,
    },
    complexity: {
      avgNodeCount,
      maxNodeCount,
      maxBatchTested: 1000,
      crossIntegrationWorkflowsVerified: crossIntegrationSuite.length,
      avgValidationMs,
      avgExecutionMs,
    },
  };

  fs.writeFileSync(
    evidencePath,
    JSON.stringify({ summary, capabilityMatrix, workflowEvidence, editingResults, stressResults }, null, 2) + '\n',
    'utf8'
  );

  // Generate Part 10 Comprehensive Audit Report Markdown
  const reportLines = [
    '# FlowPilot AI — Complete Integration Capability Audit & Test Report',
    '',
    `Generated: ${summary.generatedAt}`,
    '',
    '## 1. Executive Summary',
    '',
    `- **Providers Audited:** ${capabilityMatrix.length} (194 registered nodes in \`packages/contracts/integrations/catalogSnapshot.json\`)`,
    `- **Total Test Cases Planned & Executed (Deterministic Sandbox + Engine/Contract/HTTP-Mock Harness):** ${summary.totals.totalTestsPlannedAndExecuted}`,
    `  - **Category & Cross-Integration Workflows (${totalWorkflows}):** ${passedFull} Passed cleanly in Sandbox, ${partialCount} Partially Passed (missing advanced provider actions noted below), 0 Failed`,
    `  - **Workflow Editing Verification (Part 5):** ${editingResults.length} / ${editingResults.length} Passed`,
    `  - **Workflow Engine Stress Tests (ST-01..ST-16):** ${stressResults.length} / ${stressResults.length} Passed`,
    `- **Live External Cloud Execution Status:** **BLOCKED** for unprovisioned external accounts (no hardcoded or live customer credentials used in test files; HTTP/DB providers verified deterministically against real executor code, SSRF/SQL guards, MIME builders, and pagination/retry wrappers).`,
    '',
    '## 2. Integration-Wise Capability Matrix (All 34 Catalog Providers)',
    '',
    '| Provider | Category | Auth | Catalog Ops | Implemented | Env Config | Automated Tests | Missing / Requested Operations |',
    '|---|---|---|---|---|---|---|---|',
    ...capabilityMatrix.map((c) => {
      const missing = c.missingRequestedOps.length ? c.missingRequestedOps.join(', ') : 'None (core CRUD complete)';
      return `| \`${c.provider}\` | ${c.category} | ${c.authMethod} | ${c.availableOperations.length} | ${c.implementedOperations.length} | ${c.hasServerEnvConfig ? 'Yes' : 'Optional/Unset'} | ${c.hasAutomatedTests ? 'Yes' : 'Sandbox Harness'} | ${missing} |`;
    }),
    '',
    '## 3. Workflow Complexity Analysis',
    '',
    `- **Average Workflow Node Count:** ${avgNodeCount}`,
    `- **Maximum Verified Node Count:** ${maxNodeCount}`,
    `- **Maximum Tested Batch Size (ST-02):** 1,000 synthetic records in \`logic.loop\``,
    `- **Multi-Integration Workflows Verified (CROSS-01..12):** ${crossIntegrationSuite.length}`,
    `- **Workflows Using Approval Gates & Resumption:** GGL-02, GGL-03, GIT-02, GIT-07, SLK-03, NOT-02, TEL-02, ASN-02, TDO-03, HUB-05, AUTH-03, BOX-02, TAL-03, AI-02, AI-04, CROSS-02, CROSS-03, CROSS-06, CROSS-07, CROSS-10, ST-09`,
    '',
    '## 4. Defects Found & Fixed During Audit (Part 9)',
    '',
    '1. **`data.merge` Schema Mismatch (`packages/contracts/workflow/nodeRegistry.js`):** Executor implemented `mode`, `inputAPath`, `inputBPath`, `matchField`, while schema only exposed `strategy`. Updated schema & regenerated `catalogSnapshot.json`.',
    '2. **AI Generator Loop & Sub-Workflow Normalization (`services/ai/app/agents/orchestrator.py`):** Removed stale `control.sub_workflow` block in `validation_node` (now implemented in `workflowEngine.js`), and enhanced `_normalize_workflow` to auto-populate `logic.loop` `itemsPath`/`maxIterations` and repair invalid `output` ports (`item`/`done`, `true`/`false`, `branch_1`).',
    '3. **Google API & GitHub List Retry / Rate-Limit + Pagination (`services/worker/src/nodes/executors.js`):** Upgraded `callGoogleApi` to route through `providerFetch` (handling HTTP `429 Retry-After` and idempotent `5xx` retries) and added bounded `fetchAll`/`maxPages` pagination across `gmail.list_messages`, `drive.list_files`, `github.list_issues`, and `github.list_pull_requests`.',
    '4. **Workflow Deadline, `executeOnce` & Attempt Recording (`services/worker/src/engine/workflowEngine.js`):** Enforced workflow `executionTimeoutSeconds` deadline, honored `node.executeOnce` across loop iterations, and recorded exact `attemptsUsed` in `node_execution_records`.',
    '5. **`logic.switch` Type Matching (`services/worker/src/nodes/executors.js`):** Added string-coerced equality and optional JSON Logic `case.condition` evaluation.',
    '',
    '## 5. Workflow Editor Verification (Part 5)',
    '',
    ...editingResults.map((r) => `- **${r.step}:** ${r.status}`),
    '',
    '## 6. Performance & Stress Summary',
    '',
    `- **Mean Validation Latency:** ${avgValidationMs} ms`,
    `- **Mean Sandbox Graph Execution Duration:** ${avgExecutionMs} ms`,
    '',
    '| Stress ID | Scenario | Status | Detail |',
    '|---|---|---|---|',
    ...stressResults.map((s) => `| \`${s.id}\` | ${s.name} | ${s.status} | ${s.detail || 'Verified'} |`),
    '',
    '## 7. Product Gap Analysis (vs. n8n Reference)',
    '',
    '- **Critical / High Gaps:** Google Sheets spreadsheet/tab creation (`sheets.create_spreadsheet`, `sheets.add_tab`); Google Forms question builder (`forms.batchUpdate`); Google Calendar attendees & FreeBusy queries; GitHub commits/branches/releases/CI workflow run nodes; Asana projects/sections/dependencies.',
    '- **Medium Gaps:** Native Notion page block editing (`notion.update_page`, `notion.append_blocks`); Slack channel history read & thread replies; HubSpot associations (`crm/v4/associations`).',
    '- **Low Gaps:** Webhook synchronous response node (`webhooks.respond_sync` when waiting for worker completion).',
    '',
    '## 8. Execution Evidence Index',
    '',
    'Full machine-readable per-node outputs, timings, and missing-operation flags are stored in `tests/evidence/test-results.json`.',
    '',
    '| Test ID | Category | Workflow ID | Nodes | Validation (ms) | Exec (ms) | Sandbox Status | Live Status | Missing Ops |',
    '|---|---|---|---|---|---|---|---|---|',
    ...workflowEvidence.map(
      (w) =>
        `| \`${w.testId}\` | ${w.category} | \`${w.workflowId}\` | ${w.nodeCount} | ${w.validationMs} | ${w.executionMs} | **${w.sandboxStatus}** | BLOCKED (no live test tokens) | ${w.missingOps.length ? w.missingOps.join(', ') : '—'} |`
    ),
  ];

  const reportPath = path.join(ROOT, 'tests/reports/INTEGRATION_CAPABILITY_AUDIT_REPORT.md');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, reportLines.join('\n') + '\n', 'utf8');
});
