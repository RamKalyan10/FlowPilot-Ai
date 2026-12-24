import mysql from 'mysql2/promise';
import pg from 'pg';
import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import pino from 'pino';
import { config } from './env.js';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: ['req.headers.authorization', 'password', 'token', 'accessToken', 'refreshToken', 'secret'],
});

function translateSqlToPg(sql) {
  let idx = 0;
  let translated = sql
    .replace(/UTC_TIMESTAMP\(3\)/g, 'NOW()')
    .replace(/DATE_SUB\(NOW\(\),\s*INTERVAL\s+(\d+)\s+DAY\)/gi, "(NOW() - INTERVAL '$1 days')")
    .replace(/DATE_ADD\(NOW\(\),\s*INTERVAL\s+(\d+)\s+HOUR\)/gi, "(NOW() + INTERVAL '$1 hours')")
    .replace(/DATE_ADD\(NOW\(\),\s*INTERVAL\s+(\d+)\s+SECOND\)/gi, "(NOW() + INTERVAL '$1 seconds')")
    .replace(/"active"/g, "'active'")
    .replace(/"pending"/g, "'pending'")
    .replace(/"owner"/g, "'owner'")
    .replace(/"connected"/g, "'connected'")
    .replace(/`([^`]+)`/g, '"$1"');

  translated = translated.replace(/\?/g, () => `$${++idx}`);
  return translated;
}

function wrapPgPool(pgPool) {
  const exec = async (runner, sql, params = []) => {
    const pgSql = translateSqlToPg(sql);
    const res = await runner.query(pgSql, params);
    const rows = res.rows;
    rows.affectedRows = res.rowCount;
    return [rows];
  };

  return {
    query: (sql, params) => exec(pgPool, sql, params),
    getConnection: async () => {
      const client = await pgPool.connect();
      return {
        query: (sql, params) => exec(client, sql, params),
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
    if (config.tidb.dialect === 'postgres') {
      const pgPool = new pg.Pool({
        host: config.tidb.host,
        port: config.tidb.port,
        user: config.tidb.user,
        password: config.tidb.password,
        database: config.tidb.database,
        max: 10,
        ssl: config.tidb.ssl ? { rejectUnauthorized: false } : false,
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
        connectionLimit: 10,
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
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    });
    await mongoClient.connect();
    mongoDb = mongoClient.db(config.mongodb.database);
  }
  return mongoDb;
}

export function getRedis() {
  if (!redisClient) {
    redisClient = new Redis(config.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
    });
    redisClient.on('error', (err) => {
      logger.error({ err: err.message }, 'Redis connection error');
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
