import { initApiTracing, shutdownApiTracing } from './observability/tracing.js';

initApiTracing();

const { createApp } = await import('./app.js');
const { config } = await import('./config/env.js');
const { logger, closeAllConnections } = await import('./config/databases.js');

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
