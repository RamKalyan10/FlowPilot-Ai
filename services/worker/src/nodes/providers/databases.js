import pg from 'pg';
import mysql from 'mysql2/promise';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import {
  AppError,
  ERROR_CODES,
  assertSafeDatabaseUri,
  assertSafeOutboundUrl,
  assertSafeSqlStatement,
  assertSafeIdentifier,
  assertSafeMongoPipeline,
  ALLOWED_REDIS_READ_COMMANDS,
  ALLOWED_REDIS_WRITE_COMMANDS,
} from '@flowpilot/contracts';
import { providerFetch, mintGcpAccessToken, assertWritePermission } from './shared.js';

const MAX_ROWS = 500;
const DB_TIMEOUT_MS = 10000;

export async function executeSupabase(action, config, creds, integration) {
  const baseUrl = await assertSafeOutboundUrl(creds.projectUrl, { requireHttps: true });
  const headers = {
    apikey: creds.apiKey,
    Authorization: `Bearer ${creds.apiKey}`,
    'Content-Type': 'application/json',
  };

  if (action === 'supabase.list_tables') {
    const openapi = await providerFetch(`${baseUrl.replace(/\/$/, '')}/rest/v1/`, { headers }, { provider: 'Supabase' });
    return { tables: Object.keys(openapi?.definitions || {}) };
  }

  const table = assertSafeIdentifier(config.table, 'table');
  const root = `${baseUrl.replace(/\/$/, '')}/rest/v1/${encodeURIComponent(table)}`;

  if (action === 'supabase.select_rows') {
    const qs = new URLSearchParams({
      select: String(config.select || '*'),
      limit: String(Math.min(Number(config.limit || 50), MAX_ROWS)),
    });
    if (config.filters && typeof config.filters === 'object') {
      for (const [k, v] of Object.entries(config.filters)) {
        assertSafeIdentifier(k, 'filter column');
        qs.set(k, `eq.${v}`);
      }
    }
    const rows = await providerFetch(`${root}?${qs.toString()}`, { headers }, { provider: 'Supabase' });
    return { rows, rowCount: Array.isArray(rows) ? rows.length : 0 };
  }

  assertWritePermission(integration, 'supabase', action);

  if (action === 'supabase.insert_rows') {
    const rows = await providerFetch(
      root,
      { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(config.rows) },
      { provider: 'Supabase', supportsRetry: false }
    );
    return { rows };
  }

  if (action === 'supabase.update_rows') {
    if (!config.match || !Object.keys(config.match).length) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Supabase update_rows requires non-empty match criteria', 400);
    }
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(config.match)) {
      assertSafeIdentifier(k, 'match column');
      qs.set(k, `eq.${v}`);
    }
    const rows = await providerFetch(
      `${root}?${qs.toString()}`,
      { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(config.values || {}) },
      { provider: 'Supabase' }
    );
    return { rows };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Supabase action: ${action}`, 400);
}

export async function executePostgreSQL(action, config, creds, integration) {
  await assertSafeDatabaseUri(creds.connectionUri, ['postgres:', 'postgresql:']);
  const started = Date.now();
  const client = new pg.Client({
    connectionString: creds.connectionUri,
    connectionTimeoutMillis: DB_TIMEOUT_MS,
    statement_timeout: DB_TIMEOUT_MS,
  });

  try {
    await client.connect();

    if (action === 'postgresql.list_tables') {
      const schema = assertSafeIdentifier(config.schema || 'public', 'schema');
      const res = await client.query(
        'SELECT table_name, table_type FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name LIMIT 200',
        [schema]
      );
      return { tables: res.rows, rowCount: res.rowCount, durationMs: Date.now() - started };
    }

    if (action === 'postgresql.execute_query') {
      const { normalizedSql, isWrite } = assertSafeSqlStatement(config.sql, { allowWrite: Boolean(config.allowWrite) });
      if (isWrite) assertWritePermission(integration, 'postgresql', action);
      const params = Array.isArray(config.params) ? config.params : [];
      const res = await client.query(normalizedSql, params);
      const rows = Array.isArray(res.rows) ? res.rows.slice(0, MAX_ROWS) : [];
      return { rows, rowCount: res.rowCount ?? rows.length, truncated: (res.rows?.length || 0) > MAX_ROWS, durationMs: Date.now() - started };
    }

    assertWritePermission(integration, 'postgresql', action);
    const table = assertSafeIdentifier(config.table, 'table');

    if (action === 'postgresql.insert_row') {
      const entries = Object.entries(config.data || {});
      if (!entries.length) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'data object cannot be empty', 400);
      const cols = entries.map(([k]) => `"${assertSafeIdentifier(k, 'column')}"`);
      const placeholders = entries.map((_, idx) => `$${idx + 1}`);
      const values = entries.map(([, v]) => v);
      const res = await client.query(
        `INSERT INTO "${table}" (${cols.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
        values
      );
      return { rows: res.rows, rowCount: res.rowCount, durationMs: Date.now() - started };
    }

    if (action === 'postgresql.update_rows') {
      const entries = Object.entries(config.data || {});
      if (!entries.length) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'data object cannot be empty', 400);
      const whereCol = assertSafeIdentifier(config.whereColumn, 'whereColumn');
      const sets = entries.map(([k], idx) => `"${assertSafeIdentifier(k, 'column')}" = $${idx + 1}`);
      const values = [...entries.map(([, v]) => v), config.whereValue];
      const res = await client.query(
        `UPDATE "${table}" SET ${sets.join(', ')} WHERE "${whereCol}" = $${values.length} RETURNING *`,
        values
      );
      return { rows: res.rows.slice(0, MAX_ROWS), rowCount: res.rowCount, durationMs: Date.now() - started };
    }

    if (action === 'postgresql.delete_rows') {
      const whereCol = assertSafeIdentifier(config.whereColumn, 'whereColumn');
      const res = await client.query(`DELETE FROM "${table}" WHERE "${whereCol}" = $1`, [config.whereValue]);
      return { deletedCount: res.rowCount, durationMs: Date.now() - started };
    }

    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported PostgreSQL action: ${action}`, 400);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function executeMySQL(action, config, creds, integration) {
  await assertSafeDatabaseUri(creds.connectionUri, ['mysql:', 'mysql2:']);
  const started = Date.now();
  const conn = await mysql.createConnection({
    uri: creds.connectionUri,
    connectTimeout: DB_TIMEOUT_MS,
  });

  try {
    if (action === 'mysql.list_tables') {
      const [rows] = await conn.query('SHOW TABLES');
      return { tables: rows.slice(0, MAX_ROWS), rowCount: rows.length, durationMs: Date.now() - started };
    }

    if (action === 'mysql.execute_query') {
      const { normalizedSql, isWrite } = assertSafeSqlStatement(config.sql, { allowWrite: Boolean(config.allowWrite) });
      if (isWrite) assertWritePermission(integration, 'mysql', action);
      const params = Array.isArray(config.params) ? config.params : [];
      const [rows] = await conn.execute({ sql: normalizedSql, timeout: DB_TIMEOUT_MS }, params);
      const limited = Array.isArray(rows) ? rows.slice(0, MAX_ROWS) : rows;
      return {
        rows: Array.isArray(limited) ? limited : [],
        result: Array.isArray(limited) ? undefined : limited,
        rowCount: Array.isArray(rows) ? rows.length : rows?.affectedRows || 0,
        durationMs: Date.now() - started,
      };
    }

    assertWritePermission(integration, 'mysql', action);
    const table = assertSafeIdentifier(config.table, 'table');

    if (action === 'mysql.insert_row') {
      const entries = Object.entries(config.data || {});
      if (!entries.length) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'data object cannot be empty', 400);
      const cols = entries.map(([k]) => `\`${assertSafeIdentifier(k, 'column')}\``);
      const placeholders = entries.map(() => '?');
      const values = entries.map(([, v]) => v);
      const [res] = await conn.execute(`INSERT INTO \`${table}\` (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`, values);
      return { insertId: res.insertId, affectedRows: res.affectedRows, durationMs: Date.now() - started };
    }

    if (action === 'mysql.update_rows') {
      const entries = Object.entries(config.data || {});
      if (!entries.length) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'data object cannot be empty', 400);
      const whereCol = assertSafeIdentifier(config.whereColumn, 'whereColumn');
      const sets = entries.map(([k]) => `\`${assertSafeIdentifier(k, 'column')}\` = ?`);
      const values = [...entries.map(([, v]) => v), config.whereValue];
      const [res] = await conn.execute(`UPDATE \`${table}\` SET ${sets.join(', ')} WHERE \`${whereCol}\` = ?`, values);
      return { affectedRows: res.affectedRows, durationMs: Date.now() - started };
    }

    if (action === 'mysql.delete_rows') {
      const whereCol = assertSafeIdentifier(config.whereColumn, 'whereColumn');
      const [res] = await conn.execute(`DELETE FROM \`${table}\` WHERE \`${whereCol}\` = ?`, [config.whereValue]);
      return { affectedRows: res.affectedRows, durationMs: Date.now() - started };
    }

    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported MySQL action: ${action}`, 400);
  } finally {
    await conn.end().catch(() => {});
  }
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) fields[k] = toFirestoreValue(v);
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('integerValue' in v) out[k] = Number(v.integerValue);
    else if ('doubleValue' in v) out[k] = v.doubleValue;
    else if ('booleanValue' in v) out[k] = v.booleanValue;
    else if ('nullValue' in v) out[k] = null;
    else if ('arrayValue' in v) out[k] = (v.arrayValue.values || []).map((x) => fromFirestoreFields({ x }).x);
    else if ('mapValue' in v) out[k] = fromFirestoreFields(v.mapValue.fields || {});
  }
  return out;
}

export async function executeFirebase(action, config, creds, integration) {
  const token = await mintGcpAccessToken(creds.serviceAccountJson, 'https://www.googleapis.com/auth/datastore');
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  if (action === 'firebase.get_document') {
    const doc = await providerFetch(`${base}/${config.documentPath}`, { headers }, { provider: 'Firebase' });
    return { id: doc.name?.split('/').pop(), fields: fromFirestoreFields(doc.fields), raw: doc };
  }
  if (action === 'firebase.query_collection') {
    const limit = Math.min(Number(config.limit || 50), MAX_ROWS);
    const structuredQuery = {
      from: [{ collectionId: config.collectionPath }],
      limit,
    };
    if (config.fieldPath) {
      const opMap = { '==': 'EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL' };
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: config.fieldPath },
          op: opMap[config.opStr || '=='] || 'EQUAL',
          value: toFirestoreValue(config.value),
        },
      };
    }
    const res = await providerFetch(
      `${base}:runQuery`,
      { method: 'POST', headers, body: JSON.stringify({ structuredQuery }) },
      { provider: 'Firebase' }
    );
    const docs = (Array.isArray(res) ? res : [])
      .filter((row) => row.document)
      .map((row) => ({ id: row.document.name?.split('/').pop(), ...fromFirestoreFields(row.document.fields) }));
    return { documents: docs, count: docs.length };
  }

  assertWritePermission(integration, 'firebase', action);

  if (action === 'firebase.create_document') {
    const qs = config.documentId ? `?documentId=${encodeURIComponent(config.documentId)}` : '';
    const res = await providerFetch(
      `${base}/${config.collectionPath}${qs}`,
      { method: 'POST', headers, body: JSON.stringify({ fields: toFirestoreValue(config.data || {}).mapValue.fields }) },
      { provider: 'Firebase', supportsRetry: false }
    );
    return { id: res.name?.split('/').pop(), fields: fromFirestoreFields(res.fields) };
  }
  if (action === 'firebase.update_document') {
    const data = config.data || {};
    const paths = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
    const suffix = paths ? `?${paths}` : '';
    const res = await providerFetch(
      `${base}/${config.documentPath}${suffix}`,
      { method: 'PATCH', headers, body: JSON.stringify({ fields: toFirestoreValue(data).mapValue.fields }) },
      { provider: 'Firebase' }
    );
    return { id: res.name?.split('/').pop(), fields: fromFirestoreFields(res.fields) };
  }
  if (action === 'firebase.delete_document') {
    await providerFetch(`${base}/${config.documentPath}`, { method: 'DELETE', headers }, { provider: 'Firebase' });
    return { deleted: true, documentPath: config.documentPath };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Firebase action: ${action}`, 400);
}

export async function executeMongoDbAtlas(action, config, creds, integration) {
  await assertSafeDatabaseUri(creds.connectionUri, ['mongodb:', 'mongodb+srv:'], {
    skipDnsLookup: creds.connectionUri.startsWith('mongodb+srv://'),
  });
  const client = new MongoClient(creds.connectionUri, {
    serverSelectionTimeoutMS: DB_TIMEOUT_MS,
    socketTimeoutMS: DB_TIMEOUT_MS,
  });

  try {
    await client.connect();
    const db = client.db(config.database || creds.database || 'admin');

    if (action === 'mongodb_atlas.list_collections') {
      const cols = await db.listCollections().toArray();
      return { collections: cols.map((c) => c.name) };
    }

    const colName = assertSafeIdentifier(config.collection, 'collection');
    const col = db.collection(colName);

    if (action === 'mongodb_atlas.find_documents') {
      const limit = Math.min(Number(config.limit || 50), MAX_ROWS);
      const documents = await col.find(config.filter || {}).limit(limit).toArray();
      return { documents, count: documents.length };
    }

    if (action === 'mongodb_atlas.aggregate') {
      assertSafeMongoPipeline(config.pipeline);
      const documents = await col.aggregate(config.pipeline, { maxTimeMS: DB_TIMEOUT_MS }).toArray();
      return { documents: documents.slice(0, MAX_ROWS), count: documents.length };
    }

    assertWritePermission(integration, 'mongodb_atlas', action);

    if (action === 'mongodb_atlas.insert_document') {
      const res = await col.insertOne(config.document || {});
      return { insertedId: String(res.insertedId), acknowledged: res.acknowledged };
    }

    if (action === 'mongodb_atlas.update_document') {
      if (!config.filter || !Object.keys(config.filter).length) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'update_document requires a non-empty filter', 400);
      }
      const updateDoc = '$set' in (config.update || {}) ? config.update : { $set: config.update || {} };
      const res = await col.updateMany(config.filter, updateDoc);
      return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount };
    }

    if (action === 'mongodb_atlas.delete_document') {
      if (!config.filter || !Object.keys(config.filter).length) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'delete_document requires a non-empty filter', 400);
      }
      const res = await col.deleteMany(config.filter);
      return { deletedCount: res.deletedCount };
    }

    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported MongoDB action: ${action}`, 400);
  } finally {
    await client.close().catch(() => {});
  }
}

export async function executeRedisProvider(action, config, creds, integration) {
  await assertSafeDatabaseUri(creds.redisUrl, ['redis:', 'rediss:']);
  const client = new Redis(creds.redisUrl, {
    connectTimeout: DB_TIMEOUT_MS,
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });

  try {
    await client.connect();

    if (action === 'redis.get_key') {
      const value = await client.get(String(config.key));
      return { key: config.key, value };
    }
    if (action === 'redis.key_metadata') {
      const [type, ttl] = await Promise.all([client.type(String(config.key)), client.ttl(String(config.key))]);
      return { key: config.key, type, ttlSeconds: ttl };
    }
    if (action === 'redis.set_key') {
      assertWritePermission(integration, 'redis', action);
      if (config.ttlSeconds) {
        await client.set(String(config.key), String(config.value), 'EX', Number(config.ttlSeconds));
      } else {
        await client.set(String(config.key), String(config.value));
      }
      return { ok: true, key: config.key };
    }
    if (action === 'redis.delete_key') {
      assertWritePermission(integration, 'redis', action);
      const deleted = await client.del(String(config.key));
      return { deletedCount: deleted, key: config.key };
    }
    if (action === 'redis.hash_operation' || action === 'redis.list_operation') {
      const op = String(config.operation || '').toLowerCase();
      const isRead = ALLOWED_REDIS_READ_COMMANDS.has(op);
      const isWrite = ALLOWED_REDIS_WRITE_COMMANDS.has(op);
      if (!isRead && !isWrite) {
        throw new AppError(ERROR_CODES.AUTHORIZATION_ERROR, `Redis command "${op}" is not in the allowlist`, 403);
      }
      if (isWrite) assertWritePermission(integration, 'redis', op);

      if (op === 'hget') return { value: await client.hget(String(config.key), String(config.field)) };
      if (op === 'hgetall') return { hash: await client.hgetall(String(config.key)) };
      if (op === 'hset') return { updated: await client.hset(String(config.key), String(config.field), String(config.value ?? '')) };
      if (op === 'hdel') return { deleted: await client.hdel(String(config.key), String(config.field)) };
      if (op === 'lrange') return { items: await client.lrange(String(config.key), Number(config.start ?? 0), Number(config.stop ?? 49)) };
      if (op === 'llen') return { length: await client.llen(String(config.key)) };
      if (op === 'lpush') return { length: await client.lpush(String(config.key), String(config.value ?? '')) };
      if (op === 'rpush') return { length: await client.rpush(String(config.key), String(config.value ?? '')) };
    }

    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Redis action: ${action}`, 400);
  } finally {
    await client.quit().catch(() => {});
  }
}

export async function executeBigQuery(action, config, creds, integration) {
  const scope = integration?.access_mode === 'read_write'
    ? 'https://www.googleapis.com/auth/bigquery'
    : 'https://www.googleapis.com/auth/bigquery.readonly';
  const token = await mintGcpAccessToken(creds.serviceAccountJson, scope);
  const project = encodeURIComponent(creds.projectId);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const base = `https://bigquery.googleapis.com/bigquery/v2/projects/${project}`;

  if (action === 'google_bigquery.list_datasets') {
    return providerFetch(`${base}/datasets`, { headers }, { provider: 'BigQuery' });
  }
  if (action === 'google_bigquery.list_tables') {
    return providerFetch(
      `${base}/datasets/${encodeURIComponent(config.datasetId)}/tables`,
      { headers },
      { provider: 'BigQuery' }
    );
  }
  if (action === 'google_bigquery.execute_query') {
    const { normalizedSql, isWrite } = assertSafeSqlStatement(config.sql, { allowWrite: false });
    if (isWrite) assertWritePermission(integration, 'google_bigquery', action);
    const data = await providerFetch(
      `${base}/queries`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          query: normalizedSql,
          useLegacySql: false,
          maxResults: MAX_ROWS,
          timeoutMs: DB_TIMEOUT_MS,
          maximumBytesBilled: String(config.maximumBytesBilled || '1073741824'),
          ...(Array.isArray(config.queryParameters) && config.queryParameters.length
            ? { queryParameters: config.queryParameters, parameterMode: 'NAMED' }
            : {}),
        }),
      },
      { provider: 'BigQuery', timeoutMs: 25000 }
    );

    const fields = data.schema?.fields || [];
    const rows = (data.rows || []).map((r) => {
      const obj = {};
      (r.f || []).forEach((cell, idx) => {
        const name = fields[idx]?.name || `col_${idx}`;
        obj[name] = cell.v;
      });
      return obj;
    });
    return { rows, totalRows: Number(data.totalRows || rows.length), jobComplete: data.jobComplete };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported BigQuery action: ${action}`, 400);
}

export async function executeGoogleCloudStorage(action, config, creds, integration) {
  const isWrite = action === 'google_cloud_storage.upload_object';
  if (isWrite) assertWritePermission(integration, 'google_cloud_storage', action);
  const scope = isWrite
    ? 'https://www.googleapis.com/auth/devstorage.read_write'
    : 'https://www.googleapis.com/auth/devstorage.read_only';
  const token = await mintGcpAccessToken(creds.serviceAccountJson, scope);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const base = 'https://storage.googleapis.com/storage/v1';

  if (action === 'google_cloud_storage.list_buckets') {
    const params = new URLSearchParams({
      project: creds.projectId,
      maxResults: String(Math.min(Number(config.maxResults || 50), 500)),
    });
    if (config.prefix) params.set('prefix', String(config.prefix));
    return providerFetch(`${base}/b?${params.toString()}`, { headers }, { provider: 'Google Cloud Storage' });
  }

  if (action === 'google_cloud_storage.list_objects') {
    const params = new URLSearchParams({
      maxResults: String(Math.min(Number(config.maxResults || 100), 1000)),
    });
    if (config.prefix) params.set('prefix', String(config.prefix));
    return providerFetch(
      `${base}/b/${encodeURIComponent(config.bucket)}/o?${params.toString()}`,
      { headers },
      { provider: 'Google Cloud Storage' }
    );
  }

  if (action === 'google_cloud_storage.get_object') {
    const url = `${base}/b/${encodeURIComponent(config.bucket)}/o/${encodeURIComponent(config.objectName)}`;
    const meta = await providerFetch(url, { headers }, { provider: 'Google Cloud Storage' });
    if (config.asText === false) {
      return { metadata: meta };
    }
    const contentRes = await fetch(`${url}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20000),
    });
    const text = await contentRes.text();
    if (!contentRes.ok) {
      throw new AppError(ERROR_CODES.INTEGRATION_ERROR, `Google Cloud Storage HTTP ${contentRes.status}: ${text.slice(0, 200)}`, 502);
    }
    return { metadata: meta, content: text };
  }

  if (action === 'google_cloud_storage.upload_object') {
    const bodyText = typeof config.content === 'string' ? config.content : JSON.stringify(config.content ?? '', null, 2);
    const params = new URLSearchParams({
      uploadType: 'media',
      name: String(config.objectName),
    });
    return providerFetch(
      `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(config.bucket)}/o?${params.toString()}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': config.contentType || 'text/plain; charset=utf-8',
        },
        body: bodyText,
      },
      { provider: 'Google Cloud Storage', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Google Cloud Storage action: ${action}`, 400);
}
