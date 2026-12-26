import http from 'node:http';
import { Queue, Worker } from 'bullmq';
import { getRedis, logger } from './config.js';
import { processWorkflowRunJob } from './engine/workflowEngine.js';
import { processOutboxBatch, processDueSchedules, processDuePollingTriggers } from './scheduler/outboxAndScheduler.js';

const connection = getRedis();
const runQueue = new Queue('workflow-runs', { connection });

const worker = new Worker(
  'workflow-runs',
  async (job) => {
    logger.info({ jobId: job.id, runId: job.data.runId }, 'Processing workflow run job');
    await processWorkflowRunJob(job.data, runQueue);
  },
  {
    connection,
    concurrency: 5,
  }
);

worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err: err.message }, 'BullMQ job failed');
});

const outboxTimer = setInterval(() => {
  processOutboxBatch(runQueue).catch((err) => logger.error({ err: err.message }, 'Outbox loop error'));
}, 2000);

const schedulerTimer = setInterval(() => {
  processDueSchedules().catch((err) => logger.error({ err: err.message }, 'Scheduler loop error'));
}, 15000);

const pollingTimer = setInterval(() => {
  processDuePollingTriggers().catch((err) => logger.error({ err: err.message }, 'Polling trigger loop error'));
}, 60000);

const healthPort =
  process.env.WORKER_PORT || process.env.NODE_ENV === 'production'
    ? Number(process.env.WORKER_PORT || process.env.PORT || 10000)
    : null;
const healthServer = healthPort
  ? http
      .createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', service: 'flowpilot-worker' }));
      })
      .listen(healthPort, () => {
        logger.info({ port: healthPort }, 'Worker health endpoint listening');
      })
  : null;

logger.info('FlowPilot Execution Worker & Scheduler started');

async function shutdown() {
  clearInterval(outboxTimer);
  clearInterval(schedulerTimer);
  clearInterval(pollingTimer);
  if (healthServer) await new Promise((r) => healthServer.close(r));
  await worker.close();
  await runQueue.close();
  await connection.quit();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
