import { Queue, Worker } from 'bullmq';
import { getRedis, logger } from './config.js';
import { processWorkflowRunJob } from './engine/workflowEngine.js';
import { processOutboxBatch, processDueSchedules } from './scheduler/outboxAndScheduler.js';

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

logger.info('FlowPilot Execution Worker & Scheduler started');

async function shutdown() {
  clearInterval(outboxTimer);
  clearInterval(schedulerTimer);
  await worker.close();
  await runQueue.close();
  await connection.quit();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
