import crypto from 'node:crypto';
import { getRedis } from '../config/databases.js';

const memoryBuckets = new Map();

function getRateLimitIdentity(req) {
  const sessionToken = req.headers['x-session-token'];
  if (sessionToken) {
    return `sess:${crypto.createHash('sha256').update(String(sessionToken)).digest('hex').slice(0, 20)}`;
  }
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ') && authHeader.length > 16) {
    return `tok:${crypto.createHash('sha256').update(authHeader.slice(7)).digest('hex').slice(0, 20)}`;
  }
  return `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
}

/**
 * Multi-instance Redis-backed fixed-window rate limiter with per-user identity keying
 * and transparent in-memory fallback when Redis is disconnected.
 */
export function createDistributedRateLimiter({
  prefix = 'api',
  windowMs = 60 * 1000,
  max = 600,
} = {}) {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));

  return async function distributedRateLimiter(req, res, next) {
    const identity = getRateLimitIdentity(req);
    const windowSlot = Math.floor(Date.now() / windowMs);
    const bucketKey = `rl:${prefix}:${windowSlot}:${identity}`;

    let currentCount = null;
    try {
      const redis = getRedis();
      if (redis && redis.status === 'ready') {
        const pipe = redis.pipeline().incr(bucketKey).expire(bucketKey, windowSec + 2);
        const results = await pipe.exec();
        const incrVal = results?.[0]?.[1];
        if (typeof incrVal === 'number') {
          currentCount = incrVal;
        }
      }
    } catch {
      // Fall back safely to in-memory counter
    }

    if (currentCount === null) {
      const existing = memoryBuckets.get(bucketKey);
      currentCount = (existing || 0) + 1;
      memoryBuckets.set(bucketKey, currentCount);
      if (memoryBuckets.size > 5000) {
        const stalePrefix = `rl:${prefix}:${windowSlot - 2}:`;
        for (const k of memoryBuckets.keys()) {
          if (k.startsWith(stalePrefix) || memoryBuckets.size > 4000) memoryBuckets.delete(k);
        }
      }
    }

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - currentCount)));

    if (currentCount > max) {
      res.setHeader('Retry-After', String(windowSec));
      return res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please slow down and retry shortly.',
        },
      });
    }

    return next();
  };
}
