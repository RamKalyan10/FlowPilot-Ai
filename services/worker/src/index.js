import { initWorkerTracing, shutdownWorkerTracing, withExtractedSpan } from './observability/tracing.js';

initWorkerTracing();

const { Queue, Worker } = await import('bullmq');
const { getRedis, logger } = await import('./config.js');
const { processWorkflowRunJob } = await import('./engine/workflowEngine.js');
const { processOutboxBatch, processDueSchedules, processDuePollingTriggers } = await import('./scheduler/outboxAndScheduler.js');
const {
  startWorkerMetricsServer,
  refreshQueueMetrics,
  queueJobsCompletedTotal,
  queueJobsFailedTotal,
  queueJobsRetriedTotal,
  queueJobsStalledTotal,
  queueJobDurationSeconds,
} = await import('./observability/metrics.js');

const QUEUE_NAME = 'workflow-runs';
const connection = getRedis();
const runQueue = new Queue(QUEUE_NAME, { connection });

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const startNs = process.hrtime.bigint();
    if (job.attemptsMade > 0) {
      queueJobsRetriedTotal.inc({ queue: QUEUE_NAME });
    }
    return withExtractedSpan(
      'bullmq.workflow_run',
      job.data?.traceContext,
      {
        'messaging.system': 'bullmq',
        'messaging.destination.name': QUEUE_NAME,
        'flowpilot.attempt': job.attemptsMade + 1,
      },
      async () => {
        logger.info({ jobId: job.id, runId: job.data.runId, attempt: job.attemptsMade + 1 }, 'Processing workflow run job');
        try {
          await processWorkflowRunJob(job.data, runQueue);
          queueJobDurationSeconds.observe({ queue: QUEUE_NAME, status: 'completed' }, Number(process.hrtime.bigint() - startNs) / 1e9);
        } catch (err) {
          queueJobDurationSeconds.observe({ queue: QUEUE_NAME, status: 'failed' }, Number(process.hrtime.bigint() - startNs) / 1e9);
          throw err;
        }
      }
    );
  },
  {
    connection,
    concurrency: 5,
  }
);

worker.on('completed', () => {
  queueJobsCompletedTotal.inc({ queue: QUEUE_NAME });
});

worker.on('failed', (job, err) => {
  queueJobsFailedTotal.inc({ queue: QUEUE_NAME });
  logger.error({ jobId: job?.id, err: err.message, errorType: err.code || 'JOB_ERROR' }, 'BullMQ job failed');
});

worker.on('stalled', () => {
  queueJobsStalledTotal.inc({ queue: QUEUE_NAME });
  logger.warn({ queue: QUEUE_NAME }, 'BullMQ job stalled');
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

const queueMetricsTimer = setInterval(() => {
  refreshQueueMetrics(runQueue, QUEUE_NAME).catch(() => {});
}, 10000);

const metricsServer = startWorkerMetricsServer({ runQueue, logger });

logger.info('FlowPilot Execution Worker & Scheduler started');

async function shutdown() {
  clearInterval(outboxTimer);
  clearInterval(schedulerTimer);
  clearInterval(pollingTimer);
  clearInterval(queueMetricsTimer);
  if (metricsServer) await new Promise((r) => metricsServer.close(r));
  await worker.close();
  await runQueue.close();
  await connection.quit();
  await shutdownWorkerTracing();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
