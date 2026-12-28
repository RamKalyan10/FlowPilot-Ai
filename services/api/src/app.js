import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/env.js';
import { getTidbPool, getMongoDb, getRedis } from './config/databases.js';
import { correlationIdMiddleware } from './middleware/correlationId.js';
import { createDistributedRateLimiter } from './middleware/distributedRateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import {
  httpMetricsMiddleware,
  metricsAuthMiddleware,
  renderMetricsResponse,
  setDependencyHealth,
  registerPlatformStatsProvider,
  registerPresentUsersRedisProvider,
  registerDependencyHealthProvider,
} from './observability/metrics.js';
import { logger } from './observability/logger.js';

import meRoutes from './routes/me.js';
import authRoutes from './routes/auth.js';
import workspaceRoutes from './routes/workspaces.js';
import workflowRoutes from './routes/workflows.js';
import runRoutes from './routes/runs.js';
import integrationRoutes from './routes/integrations.js';
import approvalRoutes from './routes/approvals.js';
import scheduleRoutes from './routes/schedules.js';
import webhookRoutes from './routes/webhooks.js';
import dashboardRoutes from './routes/dashboard.js';
import copilotRoutes from './routes/copilot.js';
import telemetryRoutes from './routes/telemetry.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  async function checkDependenciesHealth() {
    const checks = { tidb: 'unknown', mongodb: 'unknown', redis: 'unknown' };
    try {
      await getTidbPool().query('SELECT 1');
      checks.tidb = 'ok';
      setDependencyHealth('tidb', true);
    } catch (e) {
      checks.tidb = `error: ${e.message}`;
      setDependencyHealth('tidb', false);
    }
    try {
      const db = await getMongoDb();
      await db.command({ ping: 1 });
      checks.mongodb = 'ok';
      setDependencyHealth('mongodb', true);
    } catch (e) {
      checks.mongodb = `error: ${e.message}`;
      setDependencyHealth('mongodb', false);
    }
    try {
      const redis = getRedis();
      await redis.ping();
      checks.redis = 'ok';
      setDependencyHealth('redis', true);
    } catch (e) {
      checks.redis = `error: ${e.message}`;
      setDependencyHealth('redis', false);
    }
    return checks;
  }

  if (config.nodeEnv !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    registerDependencyHealthProvider(checkDependenciesHealth);
    registerPresentUsersRedisProvider(() => getRedis());
    registerPlatformStatsProvider(async () => {
      await getRedis().ping().catch(() => {});
      const pool = getTidbPool();
      const [[uRow]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
      const [[aRow]] = await pool.query(
        'SELECT COUNT(*) AS cnt FROM users WHERE last_login_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)'
      );
      const [[rRow]] = await pool.query(
        'SELECT COUNT(*) AS cnt FROM users WHERE last_login_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)'
      );
      const [[wRow]] = await pool.query("SELECT COUNT(*) AS cnt FROM workspaces WHERE status = 'active'");
      return {
        usersTotal: Number(uRow?.cnt || 0),
        activeUsers24h: Number(aRow?.cnt || 0),
        recentUsers15m: Number(rRow?.cnt || 0),
        workspacesTotal: Number(wRow?.cnt || 0),
      };
    });
  }

  app.use(helmet());
  const allowedOrigins = [
    ...(config.appUrl ? config.appUrl.split(',').map((u) => u.trim().replace(/\/$/, '')) : []),
    'http://127.0.0.1:5173',
    'http://localhost:5173',
  ].filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(correlationIdMiddleware);
  app.use(httpMetricsMiddleware);

  app.get('/metrics', metricsAuthMiddleware, renderMetricsResponse);

  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  app.use(
    '/api/v1',
    createDistributedRateLimiter({
      prefix: 'api',
      windowMs: 60 * 1000,
      max: Number(process.env.API_RATE_LIMIT_MAX || 600),
    })
  );

  app.get('/health', async (_req, res) => {
    const checks = await checkDependenciesHealth();

    const healthy = Object.values(checks).every((v) => v === 'ok');
    if (!healthy) {
      logger.warn({ checks }, 'Health check degraded');
    }
    res.status(healthy ? 200 : 503).json({ status: healthy ? 'ok' : 'degraded', checks });
  });

  app.use('/api/v1/telemetry', telemetryRoutes);

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/me', meRoutes);
  app.use('/api/v1/workspaces', workspaceRoutes);
  app.use('/api/v1/workflows', workflowRoutes);
  app.use('/api/v1/runs', runRoutes);
  app.use('/api/v1/integrations', integrationRoutes);
  app.use('/api/v1/approvals', approvalRoutes);
  app.use('/api/v1/schedules', scheduleRoutes);
  app.use('/api/v1/webhooks', webhookRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/copilot', copilotRoutes);

  app.use(errorHandler);
  return app;
}
