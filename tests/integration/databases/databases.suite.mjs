import assert from 'node:assert/strict';
import { buildWorkflow } from '../../harness/testRunner.mjs';

export const databasesSuite = [
  // CATEGORY J — POSTGRESQL & MYSQL
  {
    id: 'DB-01',
    category: 'PostgreSQL & MySQL',
    name: 'Complex business intelligence via read-only SQL',
    prompt: 'Join customer/order/payment tables, compute revenue/AOV/LTV, generate management report.',
    expectedOperations: ['postgresql.execute_query', 'ai.summarize', 'docs.create_document'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-db-01',
        name: 'SQL BI Analytics Report',
        nodes: [
          { id: 'pg1', type: 'postgresql.execute_query', label: 'BI Join Query', config: { sql: 'SELECT c.region, COUNT(*) AS orders, SUM(p.amount) AS revenue FROM customers c JOIN orders o ON o.customer_id = c.id JOIN payments p ON p.order_id = o.id GROUP BY c.region' } },
          { id: 'ai1', type: 'ai.summarize', label: 'Executive Summary', config: { instruction: 'Analyze regional performance & repeat buyers' } },
          { id: 'd1', type: 'docs.create_document', label: 'Management Report', config: { title: 'BI Revenue Report', content: '{{nodes.ai1.output.text}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e2', source: 'pg1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'd1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'DB-02',
    category: 'PostgreSQL & MySQL',
    name: 'Large-scale data ingestion with checkpoints',
    prompt: 'Read records in batches, normalize, remove duplicates, insert valid rows, checkpoint cursor.',
    expectedOperations: ['postgresql.execute_query', 'data.map', 'mysql.insert_row', 'redis.set_key'],
    missingOps: ['postgresql.bulk_upsert_batch', 'mysql.bulk_upsert_batch'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-db-02',
        name: 'Batch DB Ingestion',
        nodes: [
          { id: 'pg1', type: 'postgresql.execute_query', label: 'Read Source Batch', config: { sql: 'SELECT id, customer, amount FROM staging_orders LIMIT 100' } },
          { id: 'mp1', type: 'data.map', label: 'Normalize Fields', config: { itemsPath: 'nodes.pg1.output.rows', itemMapping: { id: '{{item.id}}', amount: '{{item.amount}}' } } },
          { id: 'my1', type: 'mysql.insert_row', label: 'Insert Target Row', config: { table: 'clean_orders', data: { id: 'TXN-1001', amount: 12500 } } },
          { id: 'rk1', type: 'redis.set_key', label: 'Save Batch Checkpoint', config: { key: 'etl:cursor', value: 'TXN-1004' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e2', source: 'pg1', sourcePort: 'output', target: 'mp1', targetPort: 'input' },
          { id: 'e3', source: 'mp1', sourcePort: 'output', target: 'my1', targetPort: 'input' },
          { id: 'e4', source: 'my1', sourcePort: 'output', target: 'rk1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => {
      assert.equal(res.status, 'completed');
      assert.equal(res.context.nodes.mp1.output.items.length, 4);
    },
  },
  {
    id: 'DB-03',
    category: 'PostgreSQL & MySQL',
    name: 'Read-only transaction anomaly investigation',
    prompt: 'Analyze transactions for duplicates & unusual values without modifying records.',
    expectedOperations: ['postgresql.execute_query', 'ai.structured_output', 'slack.send_message'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-db-03',
        name: 'SQL Anomaly Audit',
        nodes: [
          { id: 'pg1', type: 'postgresql.execute_query', label: 'Scan Transactions', config: { sql: 'SELECT id, amount, created_at FROM transactions WHERE amount > 10000' } },
          { id: 'ai1', type: 'ai.structured_output', label: 'Flag Suspicious', config: { prompt: 'Flag anomalies', outputSchema: { type: 'object' } } },
          { id: 'sl1', type: 'slack.send_message', label: 'Report Anomalies', config: { channel: '#risk', text: '{{nodes.ai1.output.summary}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e2', source: 'pg1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'DB-04',
    category: 'PostgreSQL & MySQL',
    name: 'PostgreSQL <-> MySQL synchronization & conflict log',
    prompt: 'Compare Postgres and MySQL records by ID, detect conflicts, sync updates, log reconciliation.',
    expectedOperations: ['postgresql.execute_query', 'mysql.execute_query', 'data.merge', 'mysql.update_rows'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-db-04',
        name: 'PG to MySQL Sync',
        nodes: [
          { id: 'pg1', type: 'postgresql.execute_query', label: 'Fetch PG Rows', config: { sql: 'SELECT id, amount FROM orders' } },
          { id: 'my1', type: 'mysql.execute_query', label: 'Fetch MySQL Rows', config: { sql: 'SELECT id, amount FROM orders' } },
          { id: 'mg1', type: 'data.merge', label: 'Join by ID', config: { mode: 'combine_by_field', matchField: 'id', inputAPath: 'nodes.pg1.output.rows', inputBPath: 'nodes.my1.output.rows' } },
          { id: 'my2', type: 'mysql.update_rows', label: 'Sync Target Row', config: { table: 'orders', whereColumn: 'id', whereValue: 'TXN-1001', data: { amount: 12500 } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e2', source: 'pg1', sourcePort: 'output', target: 'my1', targetPort: 'input' },
          { id: 'e3', source: 'my1', sourcePort: 'output', target: 'mg1', targetPort: 'input' },
          { id: 'e4', source: 'mg1', sourcePort: 'output', target: 'my2', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'DB-05',
    category: 'PostgreSQL & MySQL',
    name: 'Incremental checkpointed reporting',
    prompt: 'Fetch records modified since previous watermark stored in Redis, compute metrics, update watermark.',
    expectedOperations: ['redis.get_key', 'postgresql.execute_query', 'postgresql.insert_row', 'redis.set_key'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-db-05',
        name: 'Incremental Watermark Report',
        nodes: [
          { id: 'rk1', type: 'redis.get_key', label: 'Read Watermark', config: { key: 'report:watermark' } },
          { id: 'pg1', type: 'postgresql.execute_query', label: 'Query Delta Rows', config: { sql: 'SELECT id, amount FROM payments WHERE updated_at > $1', params: ['2026-12-20'] } },
          { id: 'pg2', type: 'postgresql.insert_row', label: 'Append Report Rollup', config: { table: 'daily_rollups', data: { total: 64200 } } },
          { id: 'rk2', type: 'redis.set_key', label: 'Advance Watermark', config: { key: 'report:watermark', value: '2026-12-29' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'rk1', targetPort: 'input' },
          { id: 'e2', source: 'rk1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e3', source: 'pg1', sourcePort: 'output', target: 'pg2', targetPort: 'input' },
          { id: 'e4', source: 'pg2', sourcePort: 'output', target: 'rk2', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'DB-06',
    category: 'PostgreSQL & MySQL',
    name: 'Automated database backup verification',
    prompt: 'Read backup metadata table, compare against retention rules, alert on policy gap.',
    expectedOperations: ['postgresql.execute_query', 'ai.classify', 'gmail.send_email'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-db-06',
        name: 'DB Backup Compliance Audit',
        nodes: [
          { id: 'pg1', type: 'postgresql.execute_query', label: 'Query Backup Log', config: { sql: 'SELECT id, completed_at FROM backup_metadata' } },
          { id: 'ai1', type: 'ai.classify', label: 'Compliance Status', config: { categories: ['compliant', 'stale', 'missing'] } },
          { id: 'gm1', type: 'gmail.send_email', label: 'Compliance Report', config: { to: 'dba@sandbox.test', subject: 'Backup Verification', body: '{{nodes.ai1.output.category}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
          { id: 'e2', source: 'pg1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
          { id: 'e3', source: 'ai1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },

  // CATEGORY K — MONGODB ATLAS
  {
    id: 'MNG-01',
    category: 'MongoDB Atlas',
    name: 'Batch document processing & rejection collection',
    prompt: 'Find documents, filter valid vs invalid, store rejected docs separately.',
    expectedOperations: ['mongodb_atlas.find_documents', 'data.filter', 'mongodb_atlas.insert_document'],
    missingOps: ['mongodb_atlas.bulk_write'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-mng-01',
        name: 'Mongo Batch Hygiene',
        nodes: [
          { id: 'mf1', type: 'mongodb_atlas.find_documents', label: 'Read Batch Docs', config: { collection: 'raw_events', filter: {} } },
          { id: 'df1', type: 'data.filter', label: 'Keep High Value', config: { itemsPath: 'nodes.mf1.output.documents', condition: { '>': [{ var: 'item.amount' }, 10000] } } },
          { id: 'mi1', type: 'mongodb_atlas.insert_document', label: 'Store Valid Batch', config: { collection: 'curated_events', document: { count: '{{nodes.df1.output.items.length}}' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'mf1', targetPort: 'input' },
          { id: 'e2', source: 'mf1', sourcePort: 'output', target: 'df1', targetPort: 'input' },
          { id: 'e3', source: 'df1', sourcePort: 'output', target: 'mi1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'MNG-02',
    category: 'MongoDB Atlas',
    name: 'Cross-collection integrity analysis',
    prompt: 'Run safe read-only MongoDB aggregation pipeline across orders/payments and generate integrity report.',
    expectedOperations: ['mongodb_atlas.aggregate', 'ai.summarize'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-mng-02',
        name: 'Mongo Integrity Check',
        nodes: [
          { id: 'ma1', type: 'mongodb_atlas.aggregate', label: 'Aggregate Orphans', config: { collection: 'orders', pipeline: [{ $match: { status: 'open' } }, { $limit: 50 }] } },
          { id: 'ai1', type: 'ai.summarize', label: 'Integrity Report', config: { instruction: 'Summarize orphaned references' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ma1', targetPort: 'input' },
          { id: 'e2', source: 'ma1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'MNG-03',
    category: 'MongoDB Atlas',
    name: 'Document version management & conflict update',
    prompt: 'Inspect document version, store updated snapshot, trigger reconciliation if mismatch.',
    expectedOperations: ['mongodb_atlas.find_documents', 'mongodb_atlas.update_document'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-mng-03',
        name: 'Mongo Version Control',
        nodes: [
          { id: 'mf1', type: 'mongodb_atlas.find_documents', label: 'Fetch Docs', config: { collection: 'specs', filter: {} } },
          { id: 'mu1', type: 'mongodb_atlas.update_document', label: 'Update Version', config: { collection: 'specs', filter: { id: 'TXN-1001' }, update: { version: 2 } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'mf1', targetPort: 'input' },
          { id: 'e2', source: 'mf1', sourcePort: 'output', target: 'mu1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'MNG-04',
    category: 'MongoDB Atlas',
    name: 'AI document classification with Redis checkpoint',
    prompt: 'Process MongoDB documents with Gemini/AI, validate structured metadata, checkpoint progress.',
    expectedOperations: ['mongodb_atlas.find_documents', 'google_gemini.generate_structured', 'redis.set_key'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-mng-04',
        name: 'Mongo AI Classifier',
        nodes: [
          { id: 'mf1', type: 'mongodb_atlas.find_documents', label: 'Read Documents', config: { collection: 'articles', filter: {} } },
          { id: 'gm1', type: 'google_gemini.generate_structured', label: 'Classify Metadata', config: { prompt: 'Classify batch', responseSchema: { type: 'object', properties: { category: { type: 'string' } } } } },
          { id: 'rk1', type: 'redis.set_key', label: 'Checkpoint', config: { key: 'mongo:ai:cursor', value: '4' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'mf1', targetPort: 'input' },
          { id: 'e2', source: 'mf1', sourcePort: 'output', target: 'gm1', targetPort: 'input' },
          { id: 'e3', source: 'gm1', sourcePort: 'output', target: 'rk1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },

  // CATEGORY L — SUPABASE & FIREBASE
  {
    id: 'AUTH-01',
    category: 'Supabase & Firebase',
    name: 'User onboarding pipeline',
    prompt: 'Validate registration, insert Supabase profile, log activation.',
    expectedOperations: ['logic.if_else', 'supabase.insert_rows', 'slack.send_message'],
    missingOps: ['supabase.auth_admin_manage'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-auth-01',
        name: 'User Onboarding Pipeline',
        triggerType: 'trigger.webhook',
        nodes: [
          { id: 'if1', type: 'logic.if_else', label: 'Valid Email?', config: { condition: { '!=': [{ var: 'input.email' }, null] } } },
          { id: 'sb1', type: 'supabase.insert_rows', label: 'Insert Onboarding Row', config: { table: 'onboarding', rows: { email: '{{input.email}}', active: true } } },
          { id: 'sl1', type: 'slack.send_message', label: 'Notify CS', config: { channel: '#onboarding', text: 'Activated {{input.email}}' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'if1', targetPort: 'input' },
          { id: 'e2', source: 'if1', sourcePort: 'true', target: 'sb1', targetPort: 'input' },
          { id: 'e3', source: 'sb1', sourcePort: 'output', target: 'sl1', targetPort: 'input' },
        ],
      }),
    initialInput: { email: 'newuser@sandbox.test' },
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'AUTH-02',
    category: 'Supabase & Firebase',
    name: 'User lifecycle analytics',
    prompt: 'Query Supabase/Firebase user records and generate retention summary.',
    expectedOperations: ['supabase.select_rows', 'firebase.query_collection', 'ai.summarize'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-auth-02',
        name: 'User Retention Stats',
        nodes: [
          { id: 'sb1', type: 'supabase.select_rows', label: 'Query Supabase Users', config: { table: 'users', limit: 50 } },
          { id: 'fb1', type: 'firebase.query_collection', label: 'Query Firestore Profiles', config: { collectionPath: 'users', limit: 50 } },
          { id: 'ai1', type: 'ai.summarize', label: 'Retention Report', config: { instruction: 'Compute active vs inactive metrics' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'sb1', targetPort: 'input' },
          { id: 'e2', source: 'sb1', sourcePort: 'output', target: 'fb1', targetPort: 'input' },
          { id: 'e3', source: 'fb1', sourcePort: 'output', target: 'ai1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'AUTH-03',
    category: 'Supabase & Firebase',
    name: 'Authorized account administration with approval & audit',
    prompt: 'Verify permission, require approval, update Firebase doc, write PostgreSQL audit log.',
    expectedOperations: ['control.approval', 'firebase.update_document', 'postgresql.insert_row'],
    missingOps: ['firebase.auth_admin_manage', 'supabase.auth_admin_manage'],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-auth-03',
        name: 'Account Admin Approval',
        nodes: [
          { id: 'ap1', type: 'control.approval', label: 'Approve Role Update', config: { title: 'Confirm account status change' } },
          { id: 'fb1', type: 'firebase.update_document', label: 'Update Profile Doc', config: { documentPath: 'users/u-1', data: { status: 'suspended' } } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Audit Entry', config: { table: 'audit_logs', data: { target: 'users/u-1', action: 'suspend' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'ap1', targetPort: 'input' },
          { id: 'e2', source: 'ap1', sourcePort: 'approved', target: 'fb1', targetPort: 'input' },
          { id: 'e3', source: 'fb1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
  {
    id: 'AUTH-04',
    category: 'Supabase & Firebase',
    name: 'Multi-database user profile sync',
    prompt: 'Sync user records across Supabase, Firebase Firestore, and PostgreSQL.',
    expectedOperations: ['supabase.select_rows', 'firebase.create_document', 'postgresql.insert_row'],
    missingOps: [],
    buildWorkflow: () =>
      buildWorkflow({
        id: 'wf-auth-04',
        name: 'Multi-DB User Sync',
        nodes: [
          { id: 'sb1', type: 'supabase.select_rows', label: 'Read Supabase', config: { table: 'users' } },
          { id: 'fb1', type: 'firebase.create_document', label: 'Sync to Firestore', config: { collectionPath: 'users', documentId: 'sb-row-1', data: { email: 'newuser@sandbox.test' } } },
          { id: 'pg1', type: 'postgresql.insert_row', label: 'Sync to PG', config: { table: 'users_mirror', data: { id: 'sb-row-1', email: 'newuser@sandbox.test' } } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', sourcePort: 'output', target: 'sb1', targetPort: 'input' },
          { id: 'e2', source: 'sb1', sourcePort: 'output', target: 'fb1', targetPort: 'input' },
          { id: 'e3', source: 'fb1', sourcePort: 'output', target: 'pg1', targetPort: 'input' },
        ],
      }),
    assertResult: (res) => assert.equal(res.status, 'completed'),
  },
];
