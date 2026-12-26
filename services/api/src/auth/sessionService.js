import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { getRedis } from '../config/databases.js';

export const ONE_DAY_SECONDS = 86400;

function getSessionSecret() {
  return config.encryption.key || config.internalServiceToken || 'flowpilot-dev-session-secret';
}

function signSessionId(sid) {
  return crypto.createHmac('sha256', getSessionSecret()).update(sid).digest('hex');
}

export function getSessionTtlSeconds() {
  return Number(config.sessionTtlSeconds || ONE_DAY_SECONDS);
}

export async function createAppSession({ userId, firebaseUid }) {
  const sid = crypto.randomBytes(24).toString('hex');
  const sig = signSessionId(sid);
  const ttlSeconds = getSessionTtlSeconds();
  const expiresAt = Date.now() + ttlSeconds * 1000;

  const redis = getRedis();
  await redis.set(
    `auth:session:${sid}`,
    JSON.stringify({ userId, firebaseUid, expiresAt }),
    'EX',
    ttlSeconds
  );

  return {
    sessionToken: `${sid}.${sig}`,
    expiresAt: new Date(expiresAt).toISOString(),
    ttlSeconds,
  };
}

export async function verifyAppSessionToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || !rawToken.includes('.')) return null;
  const [sid, sig] = rawToken.split('.');
  if (!sid || !sig) return null;

  const expected = signSessionId(sid);
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  const redis = getRedis();
  const raw = await redis.get(`auth:session:${sid}`);
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (!parsed?.userId || (parsed.expiresAt && Date.now() > Number(parsed.expiresAt))) {
    await redis.del(`auth:session:${sid}`).catch(() => {});
    return null;
  }
  return { ...parsed, sid };
}

export async function revokeAppSessionToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || !rawToken.includes('.')) return;
  const [sid] = rawToken.split('.');
  if (!sid) return;
  const redis = getRedis();
  await redis.del(`auth:session:${sid}`).catch(() => {});
}
