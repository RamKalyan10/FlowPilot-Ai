import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const crmSuite = [
  {
    id: 'HUB-01',
    category: 'HubSpot & CRM',
    name: 'Complete lead qualification & dedup',
    prompt: 'Check HubSpot for duplicate lead, score intent via AI, create contact and deal if new.',
    expectedOperations: ['hubspot.search_objects', 'ai.classify', 'logic.if_else', 'hubspot.create_contact', 'hubspot.create_deal'],
    missingOps: ['hubspot.create_association'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-hub-01',
        name: 'HubSpot Lead Qualification',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'hs1', type: 'hubspot.search_objects', label: 'Check Duplicate Email', config: { objectType: 'contacts', query: '{{input.email}}' } },
          { id: 'cl1', type: 'ai.classify', label: 'Score Business Intent', config: { categories: ['enterprise', 'growth', 'starter'] } },
          { id: 'if1', type: 'logic.if_else', label: 'Enterprise Fit?', config: { condition: { '==': [{ var: 'nodes.cl1.output.category' }, 'enterprise'] } } },
          { id: 'hc1', type: 'hubspot.create_contact', label: 'Create Contact', config: { email: '{{input.email}}', firstname: '{{input.firstname}}' } },
          { id: 'hd1', type: 'hubspot.create_deal', label: 'Create Pipeline Deal', config: { dealname: 'Enterprise Pilot', amount: '25000' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'hs1', targetPort: 'input' },
          { id: 'e2', source: 'hs1', sourcePort: 'output', target: 'cl1', targetPort: 'input' },
          { id: 'e3', source: 'cl1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e4', source: 'if1', sourcePort: 'true', target: 'hc1', targetPort: 'input' },
          { id: 'e5', source: 'hc1', sourcePort: 'output', target: 'hd1', targetPort: 'input' },
        ],
      }),
    initialInput: { email: 'cto@sandbox.test', firstname: 'Priya' },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'HUB-02',
    category: 'HubSpot & CRM',
    name: 'Customer churn risk detection',
    prompt: 'Analyze CRM deals/engagement and create Asana retention follow-up task.',
    expectedOperations: ['hubspot.list_objects', 'ai.structured_output', 'asana.create_task'],
    missingOps: ['hubspot.list_engagements'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-hub-02',
        name: 'CRM Churn Detection',
        nodes: [
          { id: 'hl1', type: 'hubspot.list_objects', label: 'List Contacts & Deals', config: { objectType: 'deals', limit: 50 } },
          { id: 'ai1', type: 'ai.structured_output', label: 'Calculate Churn Risk', config: { prompt: 'Identify at-risk accounts', outputSchema: { type: 'object' } } },
          { id: 'as1', type: 'asana.create_task', label: 'Retention Task', config: { projectGid: 'pr-a1', name: 'Follow up at-risk account' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'hl1', targetPort: 'input' },
          { id: 'e2', source: 'hl1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'as1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'HUB-03',
    category: 'HubSpot & CRM',
    name: 'Sales pipeline forecast intelligence',
    prompt: 'Analyze deals by stage/value, calculate revenue forecast, email leadership.',
    expectedOperations: ['hubspot.list_objects', 'ai.summarize', 'gmail.send_email'],
    missingOps: ['hubspot.list_pipelines'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-hub-03',
        name: 'Sales Pipeline Forecast',
        nodes: [
          { id: 'hl1', type: 'hubspot.list_objects', label: 'Fetch Pipeline Deals', config: { objectType: 'deals', limit: 100 } },
          { id: 'ai1', type: 'ai.summarize', label: 'Revenue Forecast', config: { instruction: 'Forecast weighted revenue & flag stalled deals' } },
          { id: 'gm1', type: 'gmail.send_email', label: 'Send Forecast', config: { to: 'cro@sandbox.test', subject: 'Weekly Sales Forecast', body: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'hl1', targetPort: 'input' },
          { id: 'e2', source: 'hl1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'HUB-04',
    category: 'HubSpot & CRM',
    name: 'Customer lifecycle automation',
    prompt: 'Track contact through conversion, update CRM stage, generate lifecycle report.',
    expectedOperations: ['hubspot.search_objects', 'hubspot.update_contact', 'docs.create_document'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-hub-04',
        name: 'Customer Lifecycle Tracker',
        nodes: [
          { id: 'hs1', type: 'hubspot.search_objects', label: 'Lookup Customer', config: { objectType: 'contacts', query: 'lead1@sandbox.test' } },
          { id: 'hu1', type: 'hubspot.update_contact', label: 'Mark Converted', config: { contactId: 'hs-1', properties: { lifecyclestage: 'customer' } } },
          { id: 'd1', type: 'docs.create_document', label: 'Lifecycle Summary Doc', config: { title: 'Lifecycle Report', content: 'Updated hs-1 to customer' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'hs1', targetPort: 'input' },
          { id: 'e2', source: 'hs1', sourcePort: 'output', target: 'hu1', targetPort: 'input' },
          { id: 'e3', source: 'hu1', sourcePort: 'output', target: 'd1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'HUB-05',
    category: 'HubSpot & CRM',
    name: 'CRM data quality audit with approval',
    prompt: 'Detect duplicates/incomplete contacts, propose cleanup, require approval before updating CRM.',
    expectedOperations: ['hubspot.list_objects', 'ai.structured_output', 'control.approval', 'hubspot.update_contact'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-hub-05',
        name: 'CRM Hygiene Audit',
        nodes: [
          { id: 'hl1', type: 'hubspot.list_objects', label: 'List All Contacts', config: { objectType: 'contacts', limit: 100 } },
          { id: 'ai1', type: 'ai.structured_output', label: 'Detect Duplicates', config: { prompt: 'List duplicate contacts', outputSchema: { type: 'object' } } },
          { id: 'ap1', type: 'control.approval', label: 'Approve CRM Cleanup', config: { title: 'Approve contact cleanup' } },
          { id: 'hu1', type: 'hubspot.update_contact', label: 'Normalize Contact', config: { contactId: 'hs-1', properties: { company: 'Normalized Corp' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'hl1', targetPort: 'input' },
          { id: 'e2', source: 'hl1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e4', source: 'ap1', sourcePort: 'approved', target: 'hu1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
