import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { getActiveTraceIds } from './tracing.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-session-token"]',
  'req.headers["x-internal-service-token"]',
  'req.headers["x-metrics-token"]',
  'password',
  'token',
  'idToken',
  'sessionToken',
  'accessToken',
  'refreshToken',
  'access_token',
  'refresh_token',
  'secret',
  'clientSecret',
  'client_secret',
  'apiKey',
  'api_key',
  'privateKey',
  'private_key',
  'connectionString',
  '*.password',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
  '*.apiKey',
  '*.privateKey',
  '*.connectionString',
];

const LEVEL_NAMES = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO',
  40: 'WARN',
  50: 'ERROR',
  60: 'FATAL',
};

function buildDestination() {
  if (process.env.LOG_FILE_ENABLED !== 'true' || process.env.NODE_ENV === 'test') {
    return undefined;
  }
  const logDir = path.resolve(__dirname, '../../../../logs');
  fs.mkdirSync(logDir, { recursive: true });
  const fileStream = fs.createWriteStream(path.join(logDir, 'api.log'), { flags: 'a' });
  return pino.multistream([{ stream: process.stdout }, { stream: fileStream }]);
}

export function createStructuredLogger(serviceName = 'flowpilot-api') {
  return pino(
    {
      level: process.env.LOG_LEVEL?.toLowerCase() || 'info',
      base: {
        service: serviceName,
        environment: process.env.NODE_ENV || 'development',
        version: process.env.APP_VERSION || '1.0.0',
      },
      timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
      messageKey: 'message',
      formatters: {
        level(_label, number) {
          return { log_level: LEVEL_NAMES[number] || 'INFO' };
        },
      },
      redact: {
        paths: REDACT_PATHS,
        censor: '[REDACTED]',
      },
      mixin() {
        const { traceId, spanId } = getActiveTraceIds();
        const extra = {};
        if (traceId) extra.trace_id = traceId;
        if (spanId) extra.span_id = spanId;
        return extra;
      },
    },
    buildDestination()
  );
}

export const logger = createStructuredLogger('flowpilot-api');
