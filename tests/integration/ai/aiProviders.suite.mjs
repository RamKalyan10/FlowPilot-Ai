import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const aiProvidersSuite = [
  {
    id: 'AI-01',
    category: 'Gemini & Groq',
    name: 'Multi-document research synthesis',
    prompt: 'Fetch multiple docs, analyze with Gemini, synthesize referenced research report.',
    expectedOperations: ['drive.list_files', 'google_gemini.generate_structured', 'docs.create_document'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ai-01',
        name: 'Gemini Research Pipeline',
        nodes: [
          { id: 'dr1', type: 'drive.list_files', label: 'List Research Docs', config: {} },
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Structured Comparison', config: { prompt: 'Compare findings and cite contradictions', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } } },
          { id: 'd1', type: 'docs.create_document', label: 'Research Report Doc', config: { title: 'Gemini Research Report', content: '{{nodes.gm1.output.data.summary}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'dr1', targetPort: 'input' },
          { id: 'e2', source: 'dr1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e3', source: 'gm1', sourcePort: 'output', target: 'd1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.gm1.output.usage.totalTokenCount, 165);
    },
  },
  {
    id: 'AI-02',
    category: 'Gemini & Groq',
    name: 'Schema classification & confidence-gated human review',
    prompt: 'Classify record with confidence threshold; route low-confidence items to approval review.',
    expectedOperations: ['ai.classify', 'logic.if_else', 'control.approval', 'postgresql.insert_row'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ai-02',
        name: 'Confidence-Gated Classification',
        nodes: [
          { id: 'cl1', type: 'ai.classify', label: 'Classify Ticket', config: { categories: ['billing', 'security', 'feature'] } },
          { id: 'if1', type: 'logic.if_else', label: 'High Confidence?', config: { condition: { '>=': [{ var: 'nodes.cl1.output.confidence' }, 0.85] } } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Auto-Route Ticket', config: { table: 'tickets', data: { category: '{{nodes.cl1.output.category}}' } } },
          { id: 'ap1', type: 'control.approval', label: 'Human Triage Review', config: { title: 'Low-confidence classification review' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e2', source: 'cl1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'pg1', targetPort: 'input' },
          { id: 'e4', source: 'if1', sourcePort: 'false', target: 'ap1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'AI-03',
    category: 'Gemini & Groq',
    name: 'LLM provider fallback (Gemini -> Groq)',
    prompt: 'Attempt primary Gemini structured extraction with retry + continueOnError, fall back to Groq on error.',
    expectedOperations: ['google_gemini.generate_structured', 'logic.if_else', 'groq.generate_structured'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ai-03',
        name: 'Gemini to Groq Fallback',
        nodes: [
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Primary Gemini', config: { prompt: 'Extract invoice JSON', responseSchema: { type: 'object', properties: { total: { type: 'number' } } } }, retry: { enabled: true, maxAttempts: 2, delayMs: 100 }, continueOnError: true },
          { id: 'if1', type: 'logic.if_else', label: 'Primary Failed?', config: { condition: { '==': [{ var: 'nodes.gm1.output.skippedOnError' }, true] } } },
          { id: 'gq1', type: 'groq.generate_structured', label: 'Fallback Groq', config: { prompt: 'Extract invoice JSON', responseSchema: { type: 'object', properties: { total: { type: 'number' } } } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e2', source: 'gm1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e3', source: 'if1', sourcePort: 'true', target: 'gq1', targetPort: 'input' },
        ],
      }),
    simulatePrimaryAiFailure: true,
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.gm1.output.skippedOnError, true);
      assert.equal(res.context.nodes.gq1.output.data.summary, 'Groq fallback analysis complete');
    },
  },
  {
    id: 'AI-04',
    category: 'Gemini & Groq',
    name: 'Automated workflow failure diagnosis proposal',
    prompt: 'Analyze failed workflow execution record, classify root cause, request approval before applying fix.',
    expectedOperations: ['google_gemini.generate_structured', 'control.approval', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ai-04',
        name: 'AI Failure Diagnosis',
        nodes: [
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Diagnose Failure', config: { prompt: 'Analyze run error: {{input.errorSummary}}', responseSchema: { type: 'object', properties: { summary: { type: 'string' } } } } },
          { id: 'ap1', type: 'control.approval', label: 'Approve Repair Patch', config: { title: 'Apply proposed AI workflow repair' } },
          { id: 'sl1', type: 'slack.send_message', label: 'Post Diagnosis', config: { channel: '#sre', text: 'Diagnosis applied: {{nodes.gm1.output.data.summary}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e2', source: 'gm1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e3', source: 'ap1', sourcePort: 'approved', target: 'sl1', targetPort: 'input' },
        ],
      }),
    initialInput: { errorSummary: 'Node gmail_1 failed: 429 rate limit' },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'AI-05',
    category: 'Gemini & Groq',
    name: 'Bounded batch AI processing with recovery checkpoint',
    prompt: 'Process item batches through AI with error isolation and Redis checkpointing.',
    expectedOperations: ['logic.loop', 'groq.generate_text', 'redis.set_key'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-ai-05',
        name: 'Batch AI Processor',
        nodes: [
          { id: 'lp1', type: 'logic.loop', label: 'Process Record Batch', config: { itemsPath: 'input.records', maxIterations: 25, onItemError: 'continue' } },
          { id: 'gq1', type: 'groq.generate_text', label: 'Analyze Item', config: { prompt: 'Summarize {{loop.item.id}}' } },
          { id: 'rk1', type: 'redis.set_key', label: 'Save Batch Progress', config: { key: 'ai:batch:last', value: '{{nodes.lp1.output.count}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'lp1', targetPort: 'input' },
          { id: 'e2', source: 'lp1', sourcePort: 'item', target: 'gq1', targetPort: 'input' },
          { id: 'e3', source: 'lp1', sourcePort: 'done', target: 'rk1', targetPort: 'input' },
        ],
      }),
    initialInput: { records: [{ id: 'R1' }, { id: 'R2' }, { id: 'R3' }] },
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.lp1.output.count, 3);
    },
  },
];
