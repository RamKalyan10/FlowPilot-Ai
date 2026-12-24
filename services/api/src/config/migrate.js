import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import pg from 'pg';
import { config } from './env.js';
import { getMongoDb, closeAllConnections, logger } from './databases.js';
import { ensureMongoCollectionsAndIndexes } from '../../../../database/mongodb/setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../database/tidb/migrations');

async function runPostgresMigrations() {
  const adminClient = new pg.Client({
    host: config.tidb.host,
    port: config.tidb.port,
    user: config.tidb.user,
    password: config.tidb.password,
    database: 'postgres',
    ssl: config.tidb.ssl ? { rejectUnauthorized: false } : false,
  });
  await adminClient.connect();
  try {
    const res = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [config.tidb.database]);
    if (res.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${config.tidb.database}"`);
      logger.info({ database: config.tidb.database }, 'Created Postgres database');
    }
  } finally {
    await adminClient.end();
  }

  const client = new pg.Client({
    host: config.tidb.host,
    port: config.tidb.port,
    user: config.tidb.user,
    password: config.tidb.password,
    database: config.tidb.database,
    ssl: config.tidb.ssl ? { rejectUnauthorized: false } : false,
  });
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ(3) NOT NULL
      )
    `);
    const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.pg.sql')).sort();
    const appliedRes = await client.query('SELECT filename FROM _migrations');
    const applied = new Set(appliedRes.rows.map((r) => r.filename));

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      logger.info({ file }, 'Applying TiDB Postgres migration');
      await client.query(sql);
      await client.query('INSERT INTO _migrations (filename, applied_at) VALUES ($1, NOW())', [file]);
    }
  } finally {
    await client.end();
  }
}

async function runMysqlMigrations() {
  const conn = await mysql.createConnection({
    host: config.tidb.host,
    port: config.tidb.port,
    user: config.tidb.user,
    password: config.tidb.password,
    multipleStatements: true,
    ...(config.tidb.ssl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
  });

  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${config.tidb.database}\``);
    await conn.query(`USE \`${config.tidb.database}\``);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        applied_at DATETIME(3) NOT NULL
      )
    `);

    const files = (await fs.readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith('.sql') && !f.endsWith('.pg.sql'))
      .sort();
    const [appliedRows] = await conn.query('SELECT filename FROM _migrations');
    const applied = new Set(appliedRows.map((r) => r.filename));

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      logger.info({ file }, 'Applying TiDB MySQL migration');
      await conn.query(sql);
      await conn.query('INSERT INTO _migrations (filename, applied_at) VALUES (?, UTC_TIMESTAMP(3))', [file]);
    }
  } finally {
    await conn.end();
  }
}

export async function runMigrations() {
  if (config.tidb.dialect === 'postgres') {
    await runPostgresMigrations();
  } else {
    await runMysqlMigrations();
  }

  const db = await getMongoDb();
  await ensureMongoCollectionsAndIndexes(db);
  logger.info('MongoDB collections and indexes ensured');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(async () => {
      logger.info('All migrations completed');
      await closeAllConnections();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error({ err }, 'Migration failed');
      await closeAllConnections();
      process.exit(1);
    });
}
