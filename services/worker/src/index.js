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
  queueJobWaitSeconds,
  queueJobsExhaustedTotal,
  queueJobsTimedOutTotal,
  workflowRetriesTotal,
  classifyErrorCategory,
} = await import('./observability/metrics.js');

const QUEUE_NAME = 'workflow-runs';
const connection = getRedis();
const runQueue = new Queue(QUEUE_NAME, { connection });

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const startNs = process.hrtime.bigint();
    if (job.timestamp) {
      const processedMs = job.processedOn || Date.now();
      const waitSec = Math.max(0, (processedMs - job.timestamp) / 1000);
      queueJobWaitSeconds.observe({ queue: QUEUE_NAME }, waitSec);
    }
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
    concurrency: Number(process.env.WORKER_CONCURRENCY || 20),
    lockDuration: 60000,
    stalledInterval: 30000,
  }
);

worker.on('completed', (job) => {
  queueJobsCompletedTotal.inc({ queue: QUEUE_NAME });
  if (job?.attemptsMade > 0) {
    workflowRetriesTotal.inc({ outcome: 'succeeded' });
  }
});

worker.on('failed', (job, err) => {
  queueJobsFailedTotal.inc({ queue: QUEUE_NAME });
  if (job?.attemptsMade > 0) {
    workflowRetriesTotal.inc({ outcome: 'failed' });
  }
  const maxAttempts = Number(job?.opts?.attempts || 1);
  if (job && job.attemptsMade >= maxAttempts) {
    queueJobsExhaustedTotal.inc({ queue: QUEUE_NAME });
    workflowRetriesTotal.inc({ outcome: 'exhausted' });
  }
  if (classifyErrorCategory(err) === 'timeout') {
    queueJobsTimedOutTotal.inc({ queue: QUEUE_NAME });
  }
  logger.error({ jobId: job?.id, err: err.message, errorType: err.code || 'JOB_ERROR' }, 'BullMQ job failed');
});

worker.on('stalled', () => {
  queueJobsStalledTotal.inc({ queue: QUEUE_NAME });
  logger.warn({ queue: QUEUE_NAME }, 'BullMQ job stalled');
});

let shuttingDown = false;
const activeTimers = new Set();

function startNonOverlappingLoop(fn, intervalMs, maxBackoffMs, label) {
  let failures = 0;
  let lastErrLogMs = 0;

  const tick = async () => {
    if (shuttingDown) return;
    try {
      await fn();
      failures = 0;
    } catch (err) {
      failures += 1;
      const now = Date.now();
      if (now - lastErrLogMs >= 10000) {
        lastErrLogMs = now;
        logger.error({ err: err.message, consecutiveFailures: failures }, label);
      }
    }
    if (shuttingDown) return;
    const delay = failures === 0 ? intervalMs : Math.min(intervalMs * 2 ** Math.min(failures, 5), maxBackoffMs);
    const timer = setTimeout(() => {
      activeTimers.delete(timer);
      tick();
    }, delay);
    activeTimers.add(timer);
  };

  const initialTimer = setTimeout(() => {
    activeTimers.delete(initialTimer);
    tick();
  }, intervalMs);
  activeTimers.add(initialTimer);
}

startNonOverlappingLoop(() => processOutboxBatch(runQueue), 2000, 30000, 'Outbox loop error');
startNonOverlappingLoop(() => processDueSchedules(), 15000, 60000, 'Scheduler loop error');
startNonOverlappingLoop(() => processDuePollingTriggers(), 60000, 120000, 'Polling trigger loop error');
startNonOverlappingLoop(() => refreshQueueMetrics(runQueue, QUEUE_NAME), 10000, 30000, 'Queue metrics refresh error');

const metricsServer = startWorkerMetricsServer({ runQueue, logger });

logger.info({ concurrency: Number(process.env.WORKER_CONCURRENCY || 20) }, 'FlowPilot Execution Worker & Scheduler started');

async function shutdown() {
  shuttingDown = true;
  for (const t of activeTimers) clearTimeout(t);
  activeTimers.clear();
  if (metricsServer) await new Promise((r) => metricsServer.close(r));
  await worker.close();
  await runQueue.close();
  await connection.quit();
  await shutdownWorkerTracing();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
