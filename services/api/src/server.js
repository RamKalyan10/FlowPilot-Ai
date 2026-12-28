import { initApiTracing, shutdownApiTracing } from './observability/tracing.js';

initApiTracing();

import { createApp } from './app.js';
import { config } from './config/env.js';
import { logger, closeAllConnections } from './config/databases.js';

const app = createApp();
const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, 'FlowPilot API service listening');
});

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down FlowPilot API service');
  server.close(async () => {
    await closeAllConnections();
    await shutdownApiTracing();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
