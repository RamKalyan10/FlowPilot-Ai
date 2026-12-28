import { context, propagation, trace, SpanStatusCode } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { IORedisInstrumentation } from '@opentelemetry/instrumentation-ioredis';
import { config } from '../config/env.js';

let sdk = null;
let initialized = false;

function parseOtlpHeaders(raw = '') {
  const out = {};
  for (const pair of String(raw).split(',')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      if (k) out[k] = v;
    }
  }
  return out;
}

export function initApiTracing() {
  if (initialized) return sdk;
  initialized = true;

  if (config.nodeEnv === 'test' || process.env.OTEL_ENABLED === 'false') {
    return null;
  }

  const otlpBase = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim().replace(/\/$/, '');
  const traceExporter = otlpBase
    ? new OTLPTraceExporter({
        url: otlpBase.endsWith('/v1/traces') ? otlpBase : `${otlpBase}/v1/traces`,
        headers: parseOtlpHeaders(process.env.OTEL_EXPORTER_OTLP_HEADERS || ''),
      })
    : undefined;

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME || 'flowpilot-api',
      [ATTR_SERVICE_VERSION]: process.env.APP_VERSION || '1.0.0',
      'deployment.environment': config.nodeEnv,
    }),
    traceExporter,
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => req.url === '/metrics' || req.url === '/health',
      }),
      new ExpressInstrumentation(),
      new IORedisInstrumentation(),
    ],
  });

  sdk.start();
  return sdk;
}

export async function shutdownApiTracing() {
  if (sdk) {
    await sdk.shutdown().catch(() => {});
    sdk = null;
  }
}

export function getTracer() {
  return trace.getTracer('flowpilot-api', process.env.APP_VERSION || '1.0.0');
}

export function getActiveTraceIds() {
  const span = trace.getSpan(context.active());
  if (!span) return { traceId: null, spanId: null };
  const sc = span.spanContext();
  if (!sc || !sc.traceId || sc.traceId === '00000000000000000000000000000000') {
    return { traceId: null, spanId: null };
  }
  return { traceId: sc.traceId, spanId: sc.spanId };
}

export function injectTraceContext(carrier = {}) {
  const out = { ...carrier };
  propagation.inject(context.active(), out);
  return out;
}

export async function withApiSpan(name, attributes, fn) {
  const tracer = getTracer();
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (err) {
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      throw err;
    } finally {
      span.end();
    }
  });
}
