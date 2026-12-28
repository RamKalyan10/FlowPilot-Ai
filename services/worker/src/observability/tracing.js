import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { context, propagation, trace, SpanStatusCode } from '@opentelemetry/api';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { IORedisInstrumentation } from '@opentelemetry/instrumentation-ioredis';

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

export function initWorkerTracing() {
  if (initialized) return sdk;
  initialized = true;

  if (process.env.NODE_ENV === 'test' || process.env.OTEL_ENABLED === 'false') {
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
      [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME || 'flowpilot-worker',
      [ATTR_SERVICE_VERSION]: process.env.APP_VERSION || '1.0.0',
      'deployment.environment': process.env.NODE_ENV || 'development',
    }),
    traceExporter,
    instrumentations: [
      new HttpInstrumentation(),
      new IORedisInstrumentation(),
    ],
  });

  sdk.start();
  return sdk;
}

export async function shutdownWorkerTracing() {
  if (sdk) {
    await sdk.shutdown().catch(() => {});
    sdk = null;
  }
}

export function getWorkerTracer() {
  return trace.getTracer('flowpilot-worker', process.env.APP_VERSION || '1.0.0');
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

export function injectWorkerTraceHeaders(carrier = {}) {
  const out = { ...carrier };
  propagation.inject(context.active(), out);
  return out;
}

export async function withExtractedSpan(name, traceContext, attributes, fn) {
  const parentCtx = traceContext && typeof traceContext === 'object'
    ? propagation.extract(context.active(), traceContext)
    : context.active();
  const tracer = getWorkerTracer();
  return context.with(parentCtx, () =>
    tracer.startActiveSpan(name, { attributes }, async (span) => {
      try {
        const res = await fn(span);
        span.setStatus({ code: SpanStatusCode.OK });
        return res;
      } catch (err) {
        span.recordException(err);
        span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
        throw err;
      } finally {
        span.end();
      }
    })
  );
}

export async function withWorkerSpan(name, attributes, fn) {
  const tracer = getWorkerTracer();
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      const res = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return res;
    } catch (err) {
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      throw err;
    } finally {
      span.end();
    }
  });
}
