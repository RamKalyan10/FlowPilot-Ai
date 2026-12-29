/**
 * Central Node Registry for FlowPilot AI.
 * Single source of truth for node metadata, ports, config schemas, risk categories, and timeouts.
 */

import { PROVIDER_NODE_DEFINITIONS } from '../integrations/providerNodes.js';

const DEFAULT_IN = [{ name: 'input', label: 'Input' }];
const DEFAULT_OUT = [{ name: 'output', label: 'Output' }];

function makeNode(def) {
  return {
    version: 1,
    inputPorts: DEFAULT_IN,
    outputPorts: DEFAULT_OUT,
    requiredPermissions: [],
    riskCategory: 'read_only',
    supportsRetry: true,
    supportsIdempotency: true,
    defaultTimeoutMs: 30000,
    maxTimeoutMs: 300000,
    provider: null,
    ...def,
  };
}

export const NODE_DEFINITIONS = [
  // === TRIGGERS ===
  makeNode({
    type: 'trigger.manual',
    displayName: 'Manual Trigger',
    description: 'Start workflow manually with optional input payload.',
    category: 'trigger',
    inputPorts: [],
    configSchema: {
      type: 'object',
      properties: {
        sampleInput: { type: 'object', title: 'Sample Input JSON' },
      },
    },
  }),
  makeNode({
    type: 'trigger.schedule',
    displayName: 'Schedule Trigger',
    description: 'Run workflow on a recurring cron schedule with timezone support.',
    category: 'trigger',
    inputPorts: [],
    configSchema: {
      type: 'object',
      required: ['cron', 'timezone'],
      properties: {
        cron: { type: 'string', title: 'Cron Expression', default: '0 9 * * *' },
        timezone: { type: 'string', title: 'Timezone', default: 'UTC' },
      },
    },
  }),
  makeNode({
    type: 'trigger.webhook',
    displayName: 'Webhook Trigger',
    description: 'Trigger workflow when a signed HTTP webhook is received.',
    category: 'trigger',
    inputPorts: [],
    configSchema: {
      type: 'object',
      properties: {
        verifySignature: { type: 'boolean', title: 'Verify HMAC Signature', default: true },
      },
    },
  }),
  makeNode({
    type: 'trigger.app_event',
    displayName: 'App Event Trigger',
    description: 'Trigger workflow on an external integration event (e.g., GitHub, Slack).',
    category: 'trigger',
    inputPorts: [],
    configSchema: {
      type: 'object',
      required: ['provider', 'eventType'],
      properties: {
        provider: { type: 'string', title: 'Provider' },
        eventType: { type: 'string', title: 'Event Type' },
      },
    },
  }),
  makeNode({
    type: 'trigger.email_event',
    displayName: 'Email Event Trigger',
    description: 'Trigger workflow when a new email arrives in Gmail.',
    category: 'trigger',
    provider: 'google',
    inputPorts: [],
    requiredPermissions: ['gmail.readonly'],
    configSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', title: 'Gmail Filter Query', default: 'in:inbox' },
      },
    },
  }),
  makeNode({
    type: 'trigger.database_event',
    displayName: 'Database Polling Trigger',
    description: 'Poll a configured database table/collection for new or updated rows.',
    category: 'trigger',
    inputPorts: [],
    configSchema: {
      type: 'object',
      required: ['sourceType', 'pollIntervalSeconds'],
      properties: {
        sourceType: { type: 'string', enum: ['tidb', 'mongodb'], title: 'Source Type' },
        pollIntervalSeconds: { type: 'integer', minimum: 60, default: 300, title: 'Poll Interval (s)' },
        query: { type: 'string', title: 'Filter / Query' },
      },
    },
  }),

  // === AI NODES ===
  makeNode({
    type: 'ai.generate_text',
    displayName: 'AI Generate Text',
    description: 'Generate text using the configured LLM provider (Default, Google Gemini, or Groq).',
    category: 'ai',
    configSchema: {
      type: 'object',
      required: ['prompt'],
      properties: {
        aiProvider: { type: 'string', title: 'AI Provider', enum: ['default', 'google_gemini', 'groq'], default: 'default' },
        model: { type: 'string', title: 'Model Override (optional)' },
        prompt: { type: 'string', title: 'Prompt' },
        systemPrompt: { type: 'string', title: 'System Prompt' },
        temperature: { type: 'number', minimum: 0, maximum: 1, default: 0.2 },
      },
    },
  }),
  makeNode({
    type: 'ai.summarize',
    displayName: 'AI Summarize',
    description: 'Summarize input text or structured items.',
    category: 'ai',
    configSchema: {
      type: 'object',
      required: ['instruction'],
      properties: {
        aiProvider: { type: 'string', title: 'AI Provider', enum: ['default', 'google_gemini', 'groq'], default: 'default' },
        model: { type: 'string', title: 'Model Override (optional)' },
        instruction: { type: 'string', title: 'Summarization Instruction', default: 'Summarize concisely.' },
        maxLength: { type: 'integer', minimum: 50, maximum: 2000, default: 300 },
      },
    },
  }),
  makeNode({
    type: 'ai.classify',
    displayName: 'AI Classify',
    description: 'Classify input into one of the defined categories.',
    category: 'ai',
    configSchema: {
      type: 'object',
      required: ['categories'],
      properties: {
        aiProvider: { type: 'string', title: 'AI Provider', enum: ['default', 'google_gemini', 'groq'], default: 'default' },
        model: { type: 'string', title: 'Model Override (optional)' },
        categories: { type: 'array', items: { type: 'string' }, minItems: 2, title: 'Categories' },
        instruction: { type: 'string', title: 'Classification Guidance' },
      },
    },
  }),
  makeNode({
    type: 'ai.extract',
    displayName: 'AI Extract Information',
    description: 'Extract structured fields from unstructured text.',
    category: 'ai',
    configSchema: {
      type: 'object',
      required: ['fields'],
      properties: {
        aiProvider: { type: 'string', title: 'AI Provider', enum: ['default', 'google_gemini', 'groq'], default: 'default' },
        model: { type: 'string', title: 'Model Override (optional)' },
        fields: { type: 'array', items: { type: 'string' }, minItems: 1, title: 'Fields to Extract' },
      },
    },
  }),
  makeNode({
    type: 'ai.structured_output',
    displayName: 'AI Structured Output',
    description: 'Generate JSON conforming to a specified schema.',
    category: 'ai',
    configSchema: {
      type: 'object',
      required: ['prompt', 'outputSchema'],
      properties: {
        aiProvider: { type: 'string', title: 'AI Provider', enum: ['default', 'google_gemini', 'groq'], default: 'default' },
        model: { type: 'string', title: 'Model Override (optional)' },
        prompt: { type: 'string', title: 'Prompt' },
        outputSchema: { type: 'object', title: 'JSON Schema' },
      },
    },
  }),
  makeNode({
    type: 'ai.transform',
    displayName: 'AI Transform Text',
    description: 'Rewrite, translate, or reformat text.',
    category: 'ai',
    configSchema: {
      type: 'object',
      required: ['instruction'],
      properties: {
        aiProvider: { type: 'string', title: 'AI Provider', enum: ['default', 'google_gemini', 'groq'], default: 'default' },
        model: { type: 'string', title: 'Model Override (optional)' },
        instruction: { type: 'string', title: 'Transformation Instruction' },
      },
    },
  }),

  // === LOGIC NODES ===
  makeNode({
    type: 'logic.if_else',
    displayName: 'IF / ELSE',
    description: 'Branch execution using a safe JSON Logic condition.',
    category: 'logic',
    outputPorts: [
      { name: 'true', label: 'True' },
      { name: 'false', label: 'False' },
    ],
    configSchema: {
      type: 'object',
      required: ['condition'],
      properties: {
        condition: { type: 'object', title: 'JSON Logic Condition' },
      },
    },
  }),
  makeNode({
    type: 'logic.switch',
    displayName: 'Switch',
    description: 'Route execution to matching case ports.',
    category: 'logic',
    outputPorts: [
      { name: 'case_1', label: 'Case 1' },
      { name: 'case_2', label: 'Case 2' },
      { name: 'default', label: 'Default' },
    ],
    configSchema: {
      type: 'object',
      required: ['expression', 'cases'],
      properties: {
        expression: { type: 'string', title: 'Value Path' },
        cases: { type: 'array', items: { type: 'object' }, title: 'Cases' },
      },
    },
  }),
  makeNode({
    type: 'logic.filter',
    displayName: 'Filter Condition',
    description: 'Continue only if JSON Logic condition passes.',
    category: 'logic',
    configSchema: {
      type: 'object',
      required: ['condition'],
      properties: {
        condition: { type: 'object', title: 'JSON Logic Condition' },
      },
    },
  }),
  makeNode({
    type: 'logic.loop',
    displayName: 'Bounded Loop',
    description: 'Iterate over an array with strict maximum iteration limits.',
    category: 'logic',
    outputPorts: [
      { name: 'item', label: 'Each Item' },
      { name: 'done', label: 'Completed' },
    ],
    configSchema: {
      type: 'object',
      required: ['itemsPath', 'maxIterations'],
      properties: {
        itemsPath: { type: 'string', title: 'Items Path' },
        maxIterations: { type: 'integer', minimum: 1, maximum: 1000, default: 50 },
        onItemError: { type: 'string', enum: ['stop', 'continue'], default: 'stop' },
      },
    },
  }),
  makeNode({
    type: 'logic.parallel',
    displayName: 'Parallel Execution',
    description: 'Fan out branches with bounded concurrency and join.',
    category: 'logic',
    outputPorts: [
      { name: 'branch_1', label: 'Branch 1' },
      { name: 'branch_2', label: 'Branch 2' },
      { name: 'joined', label: 'Joined' },
    ],
    configSchema: {
      type: 'object',
      properties: {
        maxConcurrency: { type: 'integer', minimum: 1, maximum: 10, default: 3 },
      },
    },
  }),

  // === DATA NODES ===
  makeNode({
    type: 'data.transform',
    displayName: 'Data Transform',
    description: 'Map and reshape JSON fields using safe template paths.',
    category: 'data',
    configSchema: {
      type: 'object',
      required: ['mapping'],
      properties: {
        mapping: { type: 'object', title: 'Field Mapping' },
      },
    },
  }),
  makeNode({
    type: 'data.merge',
    displayName: 'Merge Data',
    description: 'Combine outputs from multiple upstream nodes or arrays.',
    category: 'data',
    configSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          title: 'Merge Mode',
          enum: ['snapshot', 'append', 'combine_by_position', 'combine_by_field'],
          default: 'snapshot',
        },
        inputAPath: { type: 'string', title: 'Input A Array Path (e.g. nodes.a.output.items)' },
        inputBPath: { type: 'string', title: 'Input B Array Path (e.g. nodes.b.output.items)' },
        matchField: { type: 'string', title: 'Match Field Name (for combine_by_field)' },
        strategy: { type: 'string', enum: ['shallow', 'deep', 'array'], default: 'shallow' },
      },
    },
  }),
  makeNode({
    type: 'data.split',
    displayName: 'Split Array',
    description: 'Split a string or array into items.',
    category: 'data',
    configSchema: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', title: 'Source Path' },
        delimiter: { type: 'string', title: 'Delimiter (for strings)' },
      },
    },
  }),
  makeNode({
    type: 'data.map',
    displayName: 'Map Items',
    description: 'Project each item in a list to a new shape.',
    category: 'data',
    configSchema: {
      type: 'object',
      required: ['itemsPath', 'itemMapping'],
      properties: {
        itemsPath: { type: 'string', title: 'Items Path' },
        itemMapping: { type: 'object', title: 'Item Mapping' },
      },
    },
  }),
  makeNode({
    type: 'data.filter',
    displayName: 'Filter Items',
    description: 'Filter an array using a JSON Logic predicate.',
    category: 'data',
    configSchema: {
      type: 'object',
      required: ['itemsPath', 'condition'],
      properties: {
        itemsPath: { type: 'string', title: 'Items Path' },
        condition: { type: 'object', title: 'JSON Logic Predicate' },
      },
    },
  }),
  makeNode({
    type: 'data.format',
    displayName: 'Format Text',
    description: 'Render a text template using safe variable interpolation.',
    category: 'data',
    configSchema: {
      type: 'object',
      required: ['template'],
      properties: {
        template: { type: 'string', title: 'Template' },
      },
    },
  }),
  makeNode({
    type: 'data.set_variable',
    displayName: 'Set Variable',
    description: 'Assign a variable in the workflow execution context.',
    category: 'data',
    configSchema: {
      type: 'object',
      required: ['name', 'value'],
      properties: {
        name: { type: 'string', title: 'Variable Name' },
        value: { title: 'Value' },
      },
    },
  }),

  // === HTTP / API ===
  makeNode({
    type: 'http.request',
    displayName: 'HTTP Request',
    description: 'Make an outbound HTTP request with SSRF protection.',
    category: 'http',
    riskCategory: 'high_impact_http',
    supportsIdempotency: false,
    configSchema: {
      type: 'object',
      required: ['method', 'url'],
      properties: {
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], default: 'GET' },
        url: { type: 'string', title: 'URL' },
        headers: { type: 'object', title: 'Headers' },
        body: { title: 'Request Body' },
        timeoutMs: { type: 'integer', minimum: 1000, maximum: 60000, default: 15000 },
      },
    },
  }),

  // === CONTROL / DELAY / APPROVAL / SUB-WORKFLOW ===
  makeNode({
    type: 'control.delay',
    displayName: 'Delay',
    description: 'Pause workflow execution for a configured duration using BullMQ delayed jobs.',
    category: 'control',
    configSchema: {
      type: 'object',
      required: ['delaySeconds'],
      properties: {
        delaySeconds: { type: 'integer', minimum: 1, maximum: 2592000, title: 'Delay (seconds)' },
      },
    },
  }),
  makeNode({
    type: 'control.wait',
    displayName: 'Wait for Event',
    description: 'Pause execution until an external resume signal or timeout.',
    category: 'control',
    configSchema: {
      type: 'object',
      properties: {
        timeoutSeconds: { type: 'integer', minimum: 60, maximum: 2592000, default: 86400 },
      },
    },
  }),
  makeNode({
    type: 'control.approval',
    displayName: 'Human Approval',
    description: 'Pause workflow and request human approval before proceeding.',
    category: 'control',
    riskCategory: 'write',
    outputPorts: [
      { name: 'approved', label: 'Approved' },
      { name: 'rejected', label: 'Rejected' },
    ],
    configSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', title: 'Approval Title' },
        description: { type: 'string', title: 'Instructions for Reviewer' },
        expiresInHours: { type: 'integer', minimum: 1, maximum: 168, default: 24 },
      },
    },
  }),
  makeNode({
    type: 'control.sub_workflow',
    displayName: 'Sub-Workflow',
    description: 'Invoke another workflow in the same workspace with depth limits.',
    category: 'control',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['workflowId'],
      properties: {
        workflowId: { type: 'string', title: 'Target Workflow ID' },
        version: { type: 'integer', title: 'Version (optional)' },
        inputMapping: { type: 'object', title: 'Input Mapping' },
      },
    },
  }),

  // === BROWSER AUTOMATION ===
  makeNode({
    type: 'browser.navigate',
    displayName: 'Browser: Navigate',
    description: 'Open a URL in an isolated Playwright browser context.',
    category: 'browser',
    riskCategory: 'browser_action',
    configSchema: {
      type: 'object',
      required: ['url'],
      properties: { url: { type: 'string', title: 'URL' } },
    },
  }),
  makeNode({
    type: 'browser.click',
    displayName: 'Browser: Click',
    description: 'Click an element matching a CSS selector.',
    category: 'browser',
    riskCategory: 'browser_action',
    configSchema: {
      type: 'object',
      required: ['selector'],
      properties: { selector: { type: 'string', title: 'CSS Selector' } },
    },
  }),
  makeNode({
    type: 'browser.fill',
    displayName: 'Browser: Fill Input',
    description: 'Fill a form field in the isolated browser context.',
    category: 'browser',
    riskCategory: 'browser_action',
    configSchema: {
      type: 'object',
      required: ['selector', 'value'],
      properties: {
        selector: { type: 'string', title: 'CSS Selector' },
        value: { type: 'string', title: 'Value' },
      },
    },
  }),
  makeNode({
    type: 'browser.select',
    displayName: 'Browser: Select Option',
    description: 'Select an option from a dropdown.',
    category: 'browser',
    riskCategory: 'browser_action',
    configSchema: {
      type: 'object',
      required: ['selector', 'value'],
      properties: {
        selector: { type: 'string', title: 'CSS Selector' },
        value: { type: 'string', title: 'Option Value' },
      },
    },
  }),
  makeNode({
    type: 'browser.extract_text',
    displayName: 'Browser: Extract Text',
    description: 'Extract text content from a selector.',
    category: 'browser',
    riskCategory: 'browser_action',
    configSchema: {
      type: 'object',
      required: ['selector'],
      properties: { selector: { type: 'string', title: 'CSS Selector' } },
    },
  }),
  makeNode({
    type: 'browser.screenshot',
    displayName: 'Browser: Screenshot',
    description: 'Capture a screenshot artifact of the current page.',
    category: 'browser',
    riskCategory: 'browser_action',
    configSchema: {
      type: 'object',
      properties: { fullPage: { type: 'boolean', default: false } },
    },
  }),
  makeNode({
    type: 'browser.wait_for_selector',
    displayName: 'Browser: Wait for Selector',
    description: 'Wait until a CSS selector appears on the page.',
    category: 'browser',
    riskCategory: 'browser_action',
    configSchema: {
      type: 'object',
      required: ['selector'],
      properties: {
        selector: { type: 'string', title: 'CSS Selector' },
        timeoutMs: { type: 'integer', minimum: 500, maximum: 30000, default: 10000 },
      },
    },
  }),

  // === INTEGRATIONS: GMAIL ===
  makeNode({
    type: 'gmail.list_messages',
    displayName: 'Gmail: List Messages',
    description: 'Search or list messages in Gmail.',
    category: 'integration',
    provider: 'google',
    requiredPermissions: ['gmail.readonly'],
    configSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', title: 'Search Query', default: 'in:inbox' },
        labelIds: { type: 'array', title: 'Label IDs', items: { type: 'string' } },
        includeSpamTrash: { type: 'boolean', title: 'Include Spam & Trash', default: false },
        maxResults: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
        fetchAll: { type: 'boolean', title: 'Paginate Next Pages', default: false },
        maxPages: { type: 'integer', minimum: 1, maximum: 10, default: 3 },
      },
    },
  }),
  makeNode({
    type: 'gmail.delete_messages',
    displayName: 'Gmail: Delete / Trash Messages',
    description: 'Move Gmail messages (such as spam) to Trash or permanently delete them.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'destructive',
    supportsIdempotency: false,
    requiredPermissions: ['gmail.modify'],
    configSchema: {
      type: 'object',
      properties: {
        messageIdsPath: { type: 'string', title: 'Messages Array Path (e.g. nodes.list1.output.messages)' },
        messageIds: { type: 'array', title: 'Explicit Message IDs', items: { type: 'string' } },
        query: { type: 'string', title: 'Fallback Search Query (e.g. in:spam)' },
        permanent: { type: 'boolean', title: 'Permanent Delete (bypass Trash)', default: false },
        maxResults: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
      },
    },
  }),
  makeNode({
    type: 'gmail.read_message',
    displayName: 'Gmail: Read Message',
    description: 'Fetch a full Gmail message by ID.',
    category: 'integration',
    provider: 'google',
    requiredPermissions: ['gmail.readonly'],
    configSchema: {
      type: 'object',
      required: ['messageId'],
      properties: { messageId: { type: 'string', title: 'Message ID' } },
    },
  }),
  makeNode({
    type: 'gmail.send_email',
    displayName: 'Gmail: Send Email',
    description: 'Send an email to one or multiple recipients via Gmail (supports batch To/Cc/Bcc or individual per-recipient sending).',
    category: 'integration',
    provider: 'google',
    riskCategory: 'external_communication',
    supportsIdempotency: false,
    requiredPermissions: ['gmail.send'],
    configSchema: {
      type: 'object',
      required: ['to', 'subject', 'body'],
      properties: {
        to: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], title: 'To (email, comma/newline list, or array)' },
        cc: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], title: 'CC' },
        bcc: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], title: 'BCC' },
        recipientsPath: { type: 'string', title: 'Optional Context Path to Recipients Array/Text' },
        sendMode: { type: 'string', enum: ['batch', 'individual'], default: 'batch', title: 'Batch vs Individual' },
        subject: { type: 'string', title: 'Subject' },
        body: { type: 'string', title: 'Body' },
        attachments: { type: 'array', title: 'Attachments ([{ name, content, mimeType }])' },
      },
    },
  }),
  makeNode({
    type: 'gmail.create_draft',
    displayName: 'Gmail: Create Draft',
    description: 'Create an email draft for one or multiple recipients in Gmail.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    requiredPermissions: ['gmail.compose'],
    configSchema: {
      type: 'object',
      required: ['to', 'subject', 'body'],
      properties: {
        to: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], title: 'To' },
        cc: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], title: 'CC' },
        bcc: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], title: 'BCC' },
        subject: { type: 'string', title: 'Subject' },
        body: { type: 'string', title: 'Body' },
        attachments: { type: 'array', title: 'Attachments ([{ name, content, mimeType }])' },
      },
    },
  }),

  // === INTEGRATIONS: GITHUB ===
  makeNode({
    type: 'github.list_repositories',
    displayName: 'GitHub: List Repositories',
    description: 'List accessible repositories.',
    category: 'integration',
    provider: 'github',
    configSchema: { type: 'object', properties: {} },
  }),
  makeNode({
    type: 'github.get_file',
    displayName: 'GitHub: Get File / README',
    description: 'Fetch and decode a file (such as README.md) from a GitHub repository.',
    category: 'integration',
    provider: 'github',
    configSchema: {
      type: 'object',
      required: ['repository'],
      properties: {
        repository: { type: 'string', title: 'Repository (owner/repo or repo name)' },
        path: { type: 'string', title: 'File Path', default: 'README.md' },
        ref: { type: 'string', title: 'Branch / Tag / Commit (optional)' },
      },
    },
  }),
  makeNode({
    type: 'github.list_issues',
    displayName: 'GitHub: List Issues',
    description: 'List issues for a GitHub repository.',
    category: 'integration',
    provider: 'github',
    configSchema: {
      type: 'object',
      required: ['repository'],
      properties: {
        repository: { type: 'string', title: 'Repository (owner/repo)' },
        state: { type: 'string', enum: ['open', 'closed', 'all'], default: 'open' },
        perPage: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
        fetchAll: { type: 'boolean', title: 'Paginate Pages', default: false },
        maxPages: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
      },
    },
  }),
  makeNode({
    type: 'github.create_issue',
    displayName: 'GitHub: Create Issue',
    description: 'Create a new issue in a repository.',
    category: 'integration',
    provider: 'github',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['repository', 'title'],
      properties: {
        repository: { type: 'string', title: 'Repository (owner/repo)' },
        title: { type: 'string', title: 'Title' },
        body: { type: 'string', title: 'Body' },
      },
    },
  }),
  makeNode({
    type: 'github.update_issue',
    displayName: 'GitHub: Update Issue',
    description: 'Update an existing GitHub issue.',
    category: 'integration',
    provider: 'github',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['repository', 'issueNumber'],
      properties: {
        repository: { type: 'string', title: 'Repository (owner/repo)' },
        issueNumber: { type: 'integer', title: 'Issue Number' },
        state: { type: 'string', enum: ['open', 'closed'] },
        title: { type: 'string', title: 'Title' },
        body: { type: 'string', title: 'Body' },
      },
    },
  }),
  makeNode({
    type: 'github.list_pull_requests',
    displayName: 'GitHub: List Pull Requests',
    description: 'List pull requests in a repository.',
    category: 'integration',
    provider: 'github',
    configSchema: {
      type: 'object',
      required: ['repository'],
      properties: {
        repository: { type: 'string', title: 'Repository (owner/repo)' },
        state: { type: 'string', enum: ['open', 'closed', 'all'], default: 'open' },
        perPage: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
        fetchAll: { type: 'boolean', title: 'Paginate Pages', default: false },
        maxPages: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
      },
    },
  }),
  makeNode({
    type: 'github.create_comment',
    displayName: 'GitHub: Create Comment',
    description: 'Add a comment to a GitHub issue or pull request.',
    category: 'integration',
    provider: 'github',
    riskCategory: 'external_communication',
    configSchema: {
      type: 'object',
      required: ['repository', 'issueNumber', 'body'],
      properties: {
        repository: { type: 'string', title: 'Repository (owner/repo)' },
        issueNumber: { type: 'integer', title: 'Issue / PR Number' },
        body: { type: 'string', title: 'Comment Body' },
      },
    },
  }),

  // === INTEGRATIONS: GOOGLE SHEETS ===
  makeNode({
    type: 'sheets.read_values',
    displayName: 'Google Sheets: Read Values',
    description: 'Read cell values from a spreadsheet range.',
    category: 'integration',
    provider: 'google',
    configSchema: {
      type: 'object',
      required: ['spreadsheetId', 'range'],
      properties: {
        spreadsheetId: { type: 'string', title: 'Spreadsheet ID' },
        range: { type: 'string', title: 'Range (e.g., Sheet1!A1:D20)' },
      },
    },
  }),
  makeNode({
    type: 'sheets.append_rows',
    displayName: 'Google Sheets: Append Rows',
    description: 'Append rows to a Google Sheet.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['spreadsheetId', 'range', 'values'],
      properties: {
        spreadsheetId: { type: 'string', title: 'Spreadsheet ID' },
        range: { type: 'string', title: 'Range' },
        values: { type: 'array', title: 'Rows (2D array)' },
      },
    },
  }),
  makeNode({
    type: 'sheets.update_cells',
    displayName: 'Google Sheets: Update Cells',
    description: 'Update cell values in a Google Sheet.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['spreadsheetId', 'range', 'values'],
      properties: {
        spreadsheetId: { type: 'string', title: 'Spreadsheet ID' },
        range: { type: 'string', title: 'Range' },
        values: { type: 'array', title: 'Rows (2D array)' },
      },
    },
  }),

  // === INTEGRATIONS: GOOGLE CALENDAR ===
  makeNode({
    type: 'calendar.list_events',
    displayName: 'Google Calendar: List Events',
    description: 'List upcoming events from Google Calendar.',
    category: 'integration',
    provider: 'google',
    configSchema: {
      type: 'object',
      properties: {
        calendarId: { type: 'string', default: 'primary', title: 'Calendar ID' },
        maxResults: { type: 'integer', default: 10, title: 'Max Results' },
      },
    },
  }),
  makeNode({
    type: 'calendar.create_event',
    displayName: 'Google Calendar: Create Event',
    description: 'Create a calendar event.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['summary', 'startTime', 'endTime'],
      properties: {
        calendarId: { type: 'string', default: 'primary' },
        summary: { type: 'string', title: 'Summary' },
        startTime: { type: 'string', title: 'Start ISO Time' },
        endTime: { type: 'string', title: 'End ISO Time' },
      },
    },
  }),

  // === INTEGRATIONS: GOOGLE DRIVE ===
  makeNode({
    type: 'drive.list_files',
    displayName: 'Google Drive: List Files',
    description: 'List or search files in Google Drive.',
    category: 'integration',
    provider: 'google',
    configSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', title: 'Drive Query' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        fetchAll: { type: 'boolean', title: 'Paginate Next Pages', default: false },
        maxPages: { type: 'integer', minimum: 1, maximum: 10, default: 3 },
      },
    },
  }),
  makeNode({
    type: 'drive.upload_file',
    displayName: 'Google Drive: Upload File',
    description: 'Upload text or file content to Google Drive.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['name', 'content'],
      properties: {
        name: { type: 'string', title: 'File Name' },
        content: { type: 'string', title: 'Content' },
        mimeType: { type: 'string', default: 'text/plain' },
      },
    },
  }),

  // === INTEGRATIONS: GOOGLE DOCS ===
  makeNode({
    type: 'docs.create_document',
    displayName: 'Google Docs: Create Document',
    description: 'Create a new Google Doc with an optional initial body.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', title: 'Document Title' },
        content: { type: 'string', title: 'Initial Text Content' },
      },
    },
  }),
  makeNode({
    type: 'docs.get_document',
    displayName: 'Google Docs: Read Document',
    description: 'Read a Google Doc by ID, URL, or title and return extracted text, lines, and email addresses.',
    category: 'integration',
    provider: 'google',
    configSchema: {
      type: 'object',
      required: ['documentId'],
      properties: {
        documentId: { type: 'string', title: 'Document ID, URL, or Title' },
      },
    },
  }),
  makeNode({
    type: 'docs.append_text',
    displayName: 'Google Docs: Append Text',
    description: 'Append text to the end of an existing Google Doc.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['documentId', 'text'],
      properties: {
        documentId: { type: 'string', title: 'Document ID' },
        text: { type: 'string', title: 'Text to Append' },
      },
    },
  }),

  // === INTEGRATIONS: GOOGLE FORMS ===
  makeNode({
    type: 'forms.create_form',
    displayName: 'Google Forms: Create Form',
    description: 'Create a new Google Form in Google Drive.',
    category: 'integration',
    provider: 'google',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', title: 'Form Title' },
        documentTitle: { type: 'string', title: 'Drive Document Title (optional)' },
      },
    },
  }),
  makeNode({
    type: 'forms.get_form',
    displayName: 'Google Forms: Get Form',
    description: 'Retrieve Google Form structure, responder URI, and questions.',
    category: 'integration',
    provider: 'google',
    configSchema: {
      type: 'object',
      required: ['formId'],
      properties: {
        formId: { type: 'string', title: 'Form ID' },
      },
    },
  }),
  makeNode({
    type: 'forms.list_responses',
    displayName: 'Google Forms: List Responses',
    description: 'Retrieve submitted responses for a Google Form.',
    category: 'integration',
    provider: 'google',
    configSchema: {
      type: 'object',
      required: ['formId'],
      properties: {
        formId: { type: 'string', title: 'Form ID' },
        pageSize: { type: 'integer', default: 50, title: 'Max Responses' },
      },
    },
  }),

  // === INTEGRATIONS: NOTION ===
  makeNode({
    type: 'notion.search_pages',
    displayName: 'Notion: Search Pages',
    description: 'Search pages and databases in Notion.',
    category: 'integration',
    provider: 'notion',
    configSchema: {
      type: 'object',
      properties: { query: { type: 'string', title: 'Search Query' } },
    },
  }),
  makeNode({
    type: 'notion.create_page',
    displayName: 'Notion: Create Page',
    description: 'Create a page in a Notion database or parent page.',
    category: 'integration',
    provider: 'notion',
    riskCategory: 'write',
    configSchema: {
      type: 'object',
      required: ['parentId', 'title'],
      properties: {
        parentId: { type: 'string', title: 'Parent Page or Database ID' },
        title: { type: 'string', title: 'Page Title' },
        content: { type: 'string', title: 'Body Content' },
      },
    },
  }),
  makeNode({
    type: 'notion.query_database',
    displayName: 'Notion: Query Database',
    description: 'Query rows from a Notion database.',
    category: 'integration',
    provider: 'notion',
    configSchema: {
      type: 'object',
      required: ['databaseId'],
      properties: { databaseId: { type: 'string', title: 'Database ID' } },
    },
  }),

  // === INTEGRATIONS: SLACK ===
  makeNode({
    type: 'slack.send_message',
    displayName: 'Slack: Send Message',
    description: 'Post a message to a Slack channel.',
    category: 'integration',
    provider: 'slack',
    riskCategory: 'external_communication',
    supportsIdempotency: false,
    configSchema: {
      type: 'object',
      required: ['channel', 'text'],
      properties: {
        channel: { type: 'string', title: 'Channel ID or Name' },
        text: { type: 'string', title: 'Message Text' },
      },
    },
  }),
  makeNode({
    type: 'slack.list_channels',
    displayName: 'Slack: List Channels',
    description: 'List authorized Slack channels.',
    category: 'integration',
    provider: 'slack',
    configSchema: { type: 'object', properties: {} },
  }),

  // === INTEGRATIONS: DISCORD ===
  makeNode({
    type: 'discord.send_message',
    displayName: 'Discord: Send Message',
    description: 'Send a message to a Discord channel.',
    category: 'integration',
    provider: 'discord',
    riskCategory: 'external_communication',
    supportsIdempotency: false,
    configSchema: {
      type: 'object',
      required: ['channelId', 'content'],
      properties: {
        channelId: { type: 'string', title: 'Channel ID' },
        content: { type: 'string', title: 'Message Content' },
      },
    },
  }),
  ...PROVIDER_NODE_DEFINITIONS,
];

export const NODE_REGISTRY = new Map(NODE_DEFINITIONS.map((n) => [n.type, n]));

export function getNodeDefinition(type) {
  return NODE_REGISTRY.get(type) || null;
}

export function listNodeDefinitions() {
  return NODE_DEFINITIONS;
}

export function listProviderNodeTypes(provider) {
  return NODE_DEFINITIONS.filter((n) => n.provider === provider).map((n) => n.type);
}
