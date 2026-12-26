import dns from 'node:dns/promises';
import net from 'node:net';
import { AppError, ERROR_CODES } from '../errors/apiErrors.js';

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isPrivateIPv6(ip) {
  const lower = ip.toLowerCase();
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80') ||
    lower.startsWith('::ffff:127.') ||
    lower.startsWith('::ffff:10.') ||
    lower.startsWith('::ffff:169.254.') ||
    lower.startsWith('::ffff:192.168.')
  );
}

export function isProhibitedIp(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateIPv6(ip);
  return true;
}

const BLOCKED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

export async function assertSafeHost(hostname, { skipDnsLookup = false } = {}) {
  const lower = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, 'Missing target hostname', 400);
  }
  if (
    BLOCKED_HOSTS.has(lower) ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.localhost')
  ) {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Blocked internal hostname: ${lower}`, 403);
  }

  if (net.isIP(lower)) {
    if (isProhibitedIp(lower)) {
      throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Blocked private/metadata IP: ${lower}`, 403);
    }
    return lower;
  }

  if (skipDnsLookup) return lower;

  let records;
  try {
    records = await dns.lookup(lower, { all: true });
  } catch {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Could not resolve hostname: ${lower}`, 400);
  }
  if (!records?.length) {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Could not resolve hostname: ${lower}`, 400);
  }
  for (const rec of records) {
    if (isProhibitedIp(rec.address)) {
      throw new AppError(ERROR_CODES.SSRF_BLOCKED, `DNS resolved to prohibited IP ${rec.address}`, 403);
    }
  }
  return lower;
}

export async function assertSafeOutboundUrl(rawUrl, options = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Invalid URL: ${rawUrl}`, 400);
  }

  const allowedProtocols = options.allowedProtocols || ['http:', 'https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Blocked URL protocol: ${parsed.protocol}`, 403);
  }
  if (options.requireHttps && parsed.protocol !== 'https:') {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, 'HTTPS is required for this external endpoint', 400);
  }

  await assertSafeHost(parsed.hostname, options);
  return parsed.toString();
}

export async function assertSafeDatabaseUri(rawUri, allowedProtocols, options = {}) {
  let parsed;
  try {
    parsed = new URL(rawUri);
  } catch {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, 'Invalid database connection URI format', 400);
  }
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new AppError(
      ERROR_CODES.SSRF_BLOCKED,
      `Unsupported connection URI protocol "${parsed.protocol}". Expected: ${allowedProtocols.join(', ')}`,
      400
    );
  }
  await assertSafeHost(parsed.hostname, options);
  return parsed;
}

const DANGEROUS_SQL_PATTERN =
  /\b(DROP|TRUNCATE|ALTER|GRANT|REVOKE|CREATE|EXEC|EXECUTE|CALL|LOAD_FILE|INTO\s+OUTFILE|INTO\s+DUMPFILE|COPY|SHUTDOWN|ATTACH|PRAGMA)\b/i;

const WRITE_SQL_PATTERN = /^\s*(INSERT|UPDATE|DELETE|REPLACE|MERGE|UPSERT)\b/i;
const READ_SQL_PATTERN = /^\s*(SELECT|WITH|SHOW|DESCRIBE|DESC|EXPLAIN)\b/i;

export function assertSafeSqlStatement(rawSql, { allowWrite = false } = {}) {
  const sql = String(rawSql || '').trim();
  if (!sql) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'SQL statement cannot be empty', 400);
  }
  const stripped = sql.replace(/;+$/, '');
  if (stripped.includes(';')) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      'Multiple SQL statements separated by semicolons are prohibited.',
      400
    );
  }
  if (DANGEROUS_SQL_PATTERN.test(stripped)) {
    throw new AppError(
      ERROR_CODES.AUTHORIZATION_ERROR,
      'Dangerous DDL or administrative SQL operations (DROP/TRUNCATE/ALTER/GRANT/CREATE/EXEC) are blocked.',
      403
    );
  }
  if (READ_SQL_PATTERN.test(stripped)) {
    return { normalizedSql: stripped, isWrite: false };
  }
  if (WRITE_SQL_PATTERN.test(stripped)) {
    if (!allowWrite) {
      throw new AppError(
        ERROR_CODES.AUTHORIZATION_ERROR,
        'Write SQL queries require explicit allowWrite=true AND Read & Write integration access.',
        403
      );
    }
    return { normalizedSql: stripped, isWrite: true };
  }
  throw new AppError(
    ERROR_CODES.VALIDATION_ERROR,
    'Only SELECT/WITH/SHOW/EXPLAIN (or explicitly enabled INSERT/UPDATE/DELETE) statements are permitted.',
    400
  );
}

export function assertSafeIdentifier(identifier, label = 'identifier') {
  const value = String(identifier || '').trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_$.]{0,127}$/.test(value)) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsafe ${label}: "${value}"`, 400);
  }
  return value;
}

export function assertSafeMongoPipeline(pipeline) {
  if (!Array.isArray(pipeline)) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Aggregation pipeline must be an array', 400);
  }
  for (const stage of pipeline) {
    if (!stage || typeof stage !== 'object') {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Each pipeline stage must be an object', 400);
    }
    if ('$out' in stage || '$merge' in stage || '$function' in stage || '$accumulator' in stage) {
      throw new AppError(
        ERROR_CODES.AUTHORIZATION_ERROR,
        'MongoDB pipeline stages $out, $merge, $function, and $accumulator are blocked for security.',
        403
      );
    }
  }
}

export const ALLOWED_REDIS_READ_COMMANDS = new Set(['get', 'ttl', 'type', 'hget', 'hgetall', 'lrange', 'llen']);
export const ALLOWED_REDIS_WRITE_COMMANDS = new Set(['set', 'del', 'hset', 'hdel', 'lpush', 'rpush']);
