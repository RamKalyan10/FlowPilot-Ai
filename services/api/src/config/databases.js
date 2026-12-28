import mysql from 'mysql2/promise';
import pg from 'pg';
import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import { config } from './env.js';
import { logger } from '../observability/logger.js';

export { logger };

function translateSqlToPg(sql) {
  let idx = 0;
  let translated = sql
    .replace(/UTC_TIMESTAMP\(3\)/g, 'NOW()')
    .replace(/DATE_SUB\(NOW\(\),\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY)\)/gi, (_, n, unit) => `(NOW() - INTERVAL '${n} ${unit.toLowerCase()}s')`)
    .replace(/DATE_ADD\(NOW\(\),\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY)\)/gi, (_, n, unit) => `(NOW() + INTERVAL '${n} ${unit.toLowerCase()}s')`)
    .replace(/"active"/g, "'active'")
    .replace(/"pending"/g, "'pending'")
    .replace(/"owner"/g, "'owner'")
    .replace(/"connected"/g, "'connected'")
    .replace(/`([^`]+)`/g, '"$1"');

  translated = translated.replace(/\?/g, () => `$${++idx}`);
  return translated;
}

const TRANSIENT_PG_CODES = new Set(['ECONNRESET', 'EPIPE', 'ETIMEDOUT', '57P01', '57P02', '57P03']);

function isTransientPgError(err) {
  if (!err) return false;
  if (TRANSIENT_PG_CODES.has(err.code)) return true;
  const msg = String(err.message || '');
  return msg.includes('ECONNRESET') || msg.includes('Connection terminated') || msg.includes('socket hang up');
}

function wrapPgPool(pgPool) {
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

  return {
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
}

let tidbPool = null;
let mongoClient = null;
let mongoDb = null;
let redisClient = null;

export function getTidbPool() {
  if (!tidbPool) {
    const poolMax = Number(process.env.PG_POOL_MAX || 20);
    if (config.tidb.dialect === 'postgres') {
      const pgPool = new pg.Pool({
        host: config.tidb.host,
        port: config.tidb.port,
        user: config.tidb.user,
        password: config.tidb.password,
        database: config.tidb.database,
        max: poolMax,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
        statement_timeout: 20000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
        ssl: config.tidb.ssl ? { rejectUnauthorized: false } : false,
      });
      pgPool.on('error', (err) => {
        logger.warn({ err: err.message }, 'Postgres idle client error');
      });
      tidbPool = wrapPgPool(pgPool);
    } else {
      tidbPool = mysql.createPool({
        host: config.tidb.host,
        port: config.tidb.port,
        user: config.tidb.user,
        password: config.tidb.password,
        database: config.tidb.database,
        waitForConnections: true,
        connectionLimit: poolMax,
        queueLimit: 0,
        timezone: 'Z',
        ...(config.tidb.ssl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
      });
    }
  }
  return tidbPool;
}

export async function getMongoDb() {
  if (!mongoDb) {
    if (config.mongodb.uri.startsWith('mongodb+srv://')) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
    mongoClient = new MongoClient(config.mongodb.uri, {
      maxPoolSize: Number(process.env.MONGO_POOL_MAX || 25),
      minPoolSize: 2,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 10000,
    });
    await mongoClient.connect();
    mongoDb = mongoClient.db(config.mongodb.database);
  }
  return mongoDb;
}

let lastRedisErrLogMs = 0;

export function getRedis() {
  if (!redisClient) {
    redisClient = new Redis(config.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 10000,
      keepAlive: 10000,
      retryStrategy(times) {
        return Math.min(times * 300, 5000);
      },
    });
    redisClient.on('error', (err) => {
      const now = Date.now();
      if (now - lastRedisErrLogMs >= 15000) {
        lastRedisErrLogMs = now;
        logger.error({ err: err.message }, 'Redis connection error');
      }
    });
  }
  return redisClient;
}

export async function closeAllConnections() {
  if (tidbPool) await tidbPool.end();
  if (mongoClient) await mongoClient.close();
  if (redisClient) await redisClient.quit();
  tidbPool = null;
  mongoClient = null;
  mongoDb = null;
  redisClient = null;
}
