import fs from 'node:fs';
import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import pg from 'pg';
import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import pino from 'pino';
import { getActiveTraceIds } from './observability/tracing.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const REDACT_PATHS = [
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'apiKey',
  'privateKey',
  'connectionString',
  '*.password',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
  '*.apiKey',
  '*.privateKey',
];

const LEVEL_NAMES = { 10: 'TRACE', 20: 'DEBUG', 30: 'INFO', 40: 'WARN', 50: 'ERROR', 60: 'FATAL' };

function buildWorkerLogDest() {
  if (process.env.LOG_FILE_ENABLED !== 'true' || process.env.NODE_ENV === 'test') return undefined;
  const logDir = path.resolve(__dirname, '../../../logs');
  fs.mkdirSync(logDir, { recursive: true });
  return pino.multistream([
    { stream: process.stdout },
    { stream: fs.createWriteStream(path.join(logDir, 'worker.log'), { flags: 'a' }) },
  ]);
}

export const logger = pino(
  {
    level: process.env.LOG_LEVEL?.toLowerCase() || 'info',
    base: {
      service: 'flowpilot-worker',
      environment: process.env.NODE_ENV || 'development',
      version: process.env.APP_VERSION || '1.0.0',
    },
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
    messageKey: 'message',
    formatters: {
      level(_label, number) {
        return { log_level: LEVEL_NAMES[number] || 'INFO' };
      },
    },
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    mixin() {
      const { traceId, spanId } = getActiveTraceIds();
      const extra = {};
      if (traceId) extra.trace_id = traceId;
      if (spanId) extra.span_id = spanId;
      return extra;
    },
  },
  buildWorkerLogDest()
);

export const workerConfig = {
  tidb: {
    dialect: process.env.TIDB_DIALECT || (Number(process.env.TIDB_PORT) === 5432 ? 'postgres' : 'mysql'),
    host: process.env.TIDB_HOST || '127.0.0.1',
    port: Number(process.env.TIDB_PORT || 4000),
    user: process.env.TIDB_USER || 'root',
    password: process.env.TIDB_PASSWORD || '',
    database: process.env.TIDB_DATABASE || 'flowpilot',
    ssl: process.env.TIDB_SSL === 'true',
  },
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    database: process.env.MONGODB_DATABASE || 'flowpilot',
  },
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  encryptionKey: process.env.CREDENTIAL_ENCRYPTION_KEY || '',
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  browserWorkerUrl: process.env.BROWSER_WORKER_URL || 'http://localhost:4100',
  internalServiceToken: process.env.INTERNAL_SERVICE_TOKEN || '',
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  },
  oauth: {
    github: { clientId: process.env.GITHUB_CLIENT_ID || '', clientSecret: process.env.GITHUB_CLIENT_SECRET || '' },
    notion: { clientId: process.env.NOTION_CLIENT_ID || '', clientSecret: process.env.NOTION_CLIENT_SECRET || '' },
    zoom: { clientId: process.env.ZOOM_CLIENT_ID || '', clientSecret: process.env.ZOOM_CLIENT_SECRET || '' },
    zoho: {
      clientId: process.env.ZOHO_CLIENT_ID || '',
      clientSecret: process.env.ZOHO_CLIENT_SECRET || '',
      accountsUrl: process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.in',
    },
    box: { clientId: process.env.BOX_CLIENT_ID || '', clientSecret: process.env.BOX_CLIENT_SECRET || '' },
    gitlab: {
      clientId: process.env.GITLAB_CLIENT_ID || '',
      clientSecret: process.env.GITLAB_CLIENT_SECRET || '',
      baseUrl: process.env.GITLAB_BASE_URL || 'https://gitlab.com',
    },
    asana: { clientId: process.env.ASANA_CLIENT_ID || '', clientSecret: process.env.ASANA_CLIENT_SECRET || '' },
    bitbucket: { clientId: process.env.BITBUCKET_CLIENT_ID || '', clientSecret: process.env.BITBUCKET_CLIENT_SECRET || '' },
    netlify: { clientId: process.env.NETLIFY_CLIENT_ID || '', clientSecret: process.env.NETLIFY_CLIENT_SECRET || '' },
    hubspot: { clientId: process.env.HUBSPOT_CLIENT_ID || '', clientSecret: process.env.HUBSPOT_CLIENT_SECRET || '' },
    miro: { clientId: process.env.MIRO_CLIENT_ID || '', clientSecret: process.env.MIRO_CLIENT_SECRET || '' },
    vercel: {
      clientId: process.env.VERCEL_CLIENT_ID || '',
      clientSecret: process.env.VERCEL_CLIENT_SECRET || '',
    },
  },
};

let pool;
let mongoClient;
let mongoDb;
let redis;

function translateSqlToPg(sql) {
  let idx = 0;
  return sql
    .replace(/UTC_TIMESTAMP\(3\)/g, 'NOW()')
    .replace(/DATE_SUB\(NOW\(\),\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY)\)/gi, (_, n, unit) => `(NOW() - INTERVAL '${n} ${unit.toLowerCase()}s')`)
    .replace(/DATE_ADD\(NOW\(\),\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY)\)/gi, (_, n, unit) => `(NOW() + INTERVAL '${n} ${unit.toLowerCase()}s')`)
    .replace(/"active"/g, "'active'")
    .replace(/"pending"/g, "'pending'")
    .replace(/"connected"/g, "'connected'")
    .replace(/`([^`]+)`/g, '"$1"')
    .replace(/\?/g, () => `$${++idx}`);
}

export function getTidbPool() {
  if (!pool) {
    const poolMax = Number(process.env.WORKER_PG_POOL_MAX || process.env.PG_POOL_MAX || 15);
    if (workerConfig.tidb.dialect === 'postgres') {
      const pgPool = new pg.Pool({
        host: workerConfig.tidb.host,
        port: workerConfig.tidb.port,
        user: workerConfig.tidb.user,
        password: workerConfig.tidb.password,
        database: workerConfig.tidb.database,
        max: poolMax,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
        statement_timeout: 20000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
        ssl: workerConfig.tidb.ssl ? { rejectUnauthorized: false } : false,
      });
      pgPool.on('error', (err) => {
        logger.warn({ err: err.message }, 'Worker Postgres idle client error');
      });
      const isTransientPgError = (err) => {
        const msg = String(err?.message || '');
        return (
          ['ECONNRESET', 'EPIPE', 'ETIMEDOUT', '57P01', '57P02', '57P03'].includes(err?.code) ||
          msg.includes('ECONNRESET') ||
          msg.includes('Connection terminated') ||
          msg.includes('socket hang up')
        );
      };
      const exec = async (runner, sql, params = [], allowRetry = false) => {
        const pgSql = translateSqlToPg(sql);
        try {
          const res = await runner.query(pgSql, params);
          const rows = res.rows;
          rows.affectedRows = res.rowCount;
          return [rows];
        } catch (err) {
          if (allowRetry && isTransientPgError(err)) {
            const res = await runner.query(pgSql, params);
            const rows = res.rows;
            rows.affectedRows = res.rowCount;
            return [rows];
          }
          throw err;
        }
      };
      pool = {
        query: (sql, params) => exec(pgPool, sql, params, true),
        getConnection: async () => {
          const client = await pgPool.connect();
          return {
            query: (sql, params) => exec(client, sql, params, false),
            beginTransaction: () => client.query('BEGIN'),
            commit: () => client.query('COMMIT'),
            rollback: () => client.query('ROLLBACK'),
            release: () => client.release(),
          };
        },
        end: () => pgPool.end(),
      };
    } else {
      pool = mysql.createPool({
        host: workerConfig.tidb.host,
        port: workerConfig.tidb.port,
        user: workerConfig.tidb.user,
        password: workerConfig.tidb.password,
        database: workerConfig.tidb.database,
        waitForConnections: true,
        connectionLimit: poolMax,
        timezone: 'Z',
        ...(workerConfig.tidb.ssl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
      });
    }
  }
  return pool;
}

export async function getMongoDb() {
  if (!mongoDb) {
    if (workerConfig.mongodb.uri.startsWith('mongodb+srv://')) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
    mongoClient = new MongoClient(workerConfig.mongodb.uri, {
      maxPoolSize: Number(process.env.MONGO_POOL_MAX || 25),
      minPoolSize: 2,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 10000,
    });
    await mongoClient.connect();
    mongoDb = mongoClient.db(workerConfig.mongodb.database);
  }
  return mongoDb;
}

let lastWorkerRedisErrMs = 0;

export function getRedis() {
  if (!redis) {
    redis = new Redis(workerConfig.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      connectTimeout: 10000,
      keepAlive: 10000,
      retryStrategy(times) {
        return Math.min(times * 300, 5000);
      },
    });
    redis.on('error', (err) => {
      const now = Date.now();
      if (now - lastWorkerRedisErrMs >= 15000) {
        lastWorkerRedisErrMs = now;
        logger.error({ err: err.message }, 'Worker Redis connection error');
      }
    });
  }
  return redis;
}

export function encryptCredentialDoc(payload) {
  const raw = workerConfig.encryptionKey;
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return {
    encryptedPayload: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    encryptionAlgorithm: 'AES-256-GCM',
    keyVersion: process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION || 'v1',
  };
}

export function decryptCredentialDoc(doc) {
  const raw = workerConfig.encryptionKey;
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(doc.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(doc.authTag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(doc.encryptedPayload, 'base64')), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}
