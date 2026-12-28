import { Router } from 'express';
import { z } from 'zod';
import {
  webVitalsHistogram,
  frontendErrorsTotal,
  frontendApiFailuresTotal,
  sanitizeRoutePath,
} from '../observability/metrics.js';
import { logger } from '../observability/logger.js';
import { createDistributedRateLimiter } from '../middleware/distributedRateLimit.js';

const router = Router();

const telemetryLimiter = createDistributedRateLimiter({
  prefix: 'telemetry',
  windowMs: 60 * 1000,
  max: Number(process.env.TELEMETRY_RATE_LIMIT_MAX || 300),
});

const AllowedWebVitals = new Set(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);
const AllowedRatings = new Set(['good', 'needs-improvement', 'poor', 'unknown']);

const eventSchema = z.object({
  kind: z.enum(['web_vital', 'js_error', 'unhandled_rejection', 'api_failure', 'navigation']),
  name: z.string().max(64).optional(),
  value: z.number().min(0).max(600000).optional(),
  rating: z.string().max(32).optional(),
  route: z.string().max(160).optional(),
  statusCode: z.number().int().min(100).max(599).optional(),
  message: z.string().max(240).optional(),
  appVersion: z.string().max(32).optional(),
});

const batchSchema = z.object({
  events: z.array(eventSchema).min(1).max(25),
});

router.post('/web', telemetryLimiter, (req, res) => {
  const parsed = batchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ accepted: false, error: 'Invalid telemetry payload' });
  }

  for (const evt of parsed.data.events) {
    const safeRoute = sanitizeRoutePath(evt.route || '/');
    if (evt.kind === 'web_vital' && evt.name && AllowedWebVitals.has(evt.name) && typeof evt.value === 'number') {
      const rating = evt.rating && AllowedRatings.has(evt.rating) ? evt.rating : 'unknown';
      webVitalsHistogram.observe({ metric: evt.name, route: safeRoute, rating }, evt.value);
    } else if (evt.kind === 'js_error' || evt.kind === 'unhandled_rejection') {
      frontendErrorsTotal.inc({ type: evt.kind, route: safeRoute });
      const safeSummary = String(evt.message || '')
        .replace(/(Bearer\s+|token=|key=|api_key=|secret=|password=)[^\s&]+/gi, '[REDACTED]')
        .slice(0, 200);
      logger.warn(
        {
          correlationId: req.correlationId,
          frontendRoute: safeRoute,
          errorType: evt.kind,
          errorSummary: safeSummary,
          appVersion: evt.appVersion || '1.0.0',
        },
        'Frontend runtime error reported'
      );
    } else if (evt.kind === 'api_failure') {
      const code = evt.statusCode || 500;
      const cls = code >= 500 ? '5xx' : code >= 400 ? '4xx' : 'network';
      frontendApiFailuresTotal.inc({ route: safeRoute, status_class: cls });
    }
  }

  return res.status(202).json({ accepted: true, count: parsed.data.events.length });
});

export default router;
