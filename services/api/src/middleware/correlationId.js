import crypto from 'node:crypto';
import { getActiveTraceIds } from '../observability/tracing.js';

export function correlationIdMiddleware(req, res, next) {
  const correlationId = String(req.headers['x-correlation-id'] || crypto.randomUUID());
  req.correlationId = correlationId;
  const { traceId } = getActiveTraceIds();
  if (traceId) {
    req.traceId = traceId;
    res.setHeader('X-Trace-Id', traceId);
  }
  res.setHeader('X-Correlation-Id', correlationId);
  next();
}
