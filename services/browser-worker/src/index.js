import crypto from 'node:crypto';
import fs from 'node:fs';
import dns from 'node:dns/promises';
import net from 'node:net';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import promClient from 'prom-client';
import { context, trace, SpanStatusCode } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

let sdk = null;
if (process.env.NODE_ENV !== 'test' && process.env.OTEL_ENABLED !== 'false') {
  const otlpBase = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim().replace(/\/$/, '');
  const traceExporter = otlpBase
    ? new OTLPTraceExporter({ url: otlpBase.endsWith('/v1/traces') ? otlpBase : `${otlpBase}/v1/traces` })
    : undefined;
  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME || 'flowpilot-browser-worker',
      [ATTR_SERVICE_VERSION]: process.env.APP_VERSION || '1.0.0',
      'deployment.environment': process.env.NODE_ENV || 'development',
    }),
    traceExporter,
    instrumentations: [
      new HttpInstrumentation({ ignoreIncomingRequestHook: (req) => req.url === '/metrics' || req.url === '/health' }),
      new ExpressInstrumentation(),
    ],
  });
  sdk.start();
}

const { default: express } = await import('express');
const { chromium } = await import('playwright');

const PORT = Number(process.env.BROWSER_WORKER_PORT || 4100);
const INTERNAL_TOKEN = process.env.INTERNAL_SERVICE_TOKEN || '';
const ALLOWED_DOMAINS = (process.env.BROWSER_ALLOWED_DOMAINS || '')
  .split(',')
  .map((d) => d.trim().toLowerCase())
  .filter(Boolean);
const MAX_EXEC_MS = Number(process.env.BROWSER_MAX_EXECUTION_TIME || 30000);

function logJson(level, message, extra = {}) {
  const span = trace.getSpan(context.active());
  const sc = span?.spanContext();
  const payload = {
    timestamp: new Date().toISOString(),
    service: 'flowpilot-browser-worker',
    environment: process.env.NODE_ENV || 'development',
    log_level: level,
    message,
    ...(sc?.traceId && sc.traceId !== '00000000000000000000000000000000'
      ? { trace_id: sc.traceId, span_id: sc.spanId }
      : {}),
    ...extra,
  };
  const line = JSON.stringify(payload);
  process.stdout.write(`${line}\n`);
  if (process.env.LOG_FILE_ENABLED === 'true' && process.env.NODE_ENV !== 'test') {
    const logDir = path.resolve(__dirname, '../../../logs');
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, 'browser-worker.log'), `${line}\n`);
  }
}

// --- Prometheus Metrics ---
export const browserRegistry = new promClient.Registry();
browserRegistry.setDefaultLabels({
  service: 'flowpilot-browser-worker',
  environment: process.env.NODE_ENV || 'development',
});
if (process.env.NODE_ENV !== 'test') {
  promClient.collectDefaultMetrics({ register: browserRegistry, prefix: 'flowpilot_process_' });
}

const browserActionsTotal = new promClient.Counter({
  name: 'flowpilot_browser_actions_total',
  help: 'Total Playwright automation actions executed',
  labelNames: ['action', 'result'],
  registers: [browserRegistry],
});

const browserActionDurationSeconds = new promClient.Histogram({
  name: 'flowpilot_browser_action_duration_seconds',
  help: 'Playwright automation execution duration in seconds',
  labelNames: ['action'],
  buckets: [0.1, 0.5, 1, 2.5, 5, 10, 20, 30, 60],
  registers: [browserRegistry],
});

function metricsAuth(req, res, next) {
  const expected = process.env.METRICS_AUTH_TOKEN || '';
  const isProd = process.env.NODE_ENV === 'production';
  if (!expected) {
    if (isProd) return res.status(503).json({ error: 'METRICS_AUTH_TOKEN required in production' });
    const ip = req.ip || req.socket?.remoteAddress || '';
    if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return next();
    return res.status(401).json({ error: 'Metrics authentication required' });
  }
  const auth = String(req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const provided = bearer || String(req.headers['x-metrics-token'] || '');
  if (!provided || provided.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
    return res.status(401).json({ error: 'Invalid metrics token' });
  }
  return next();
}

function isProhibitedIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return ip === '::1' || ip === '::' || ip.toLowerCase().startsWith('fc') || ip.toLowerCase().startsWith('fd') || ip.toLowerCase().startsWith('fe80');
}

async function assertSafeBrowserUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Blocked protocol: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error(`Blocked internal hostname: ${host}`);
  }
  if (ALLOWED_DOMAINS.length > 0 && !ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) {
    throw new Error(`Domain "${host}" is not in BROWSER_ALLOWED_DOMAINS`);
  }
  const records = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  for (const r of records) {
    if (isProhibitedIp(r.address)) {
      throw new Error(`Blocked private/metadata IP: ${r.address}`);
    }
  }
  return parsed.toString();
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'flowpilot-browser-worker' });
});

app.get('/metrics', metricsAuth, async (_req, res) => {
  res.setHeader('Content-Type', browserRegistry.contentType);
  res.end(await browserRegistry.metrics());
});

app.post('/internal/v1/browser/execute', async (req, res) => {
  const token = req.headers['x-internal-service-token'] || '';
  if (!INTERNAL_TOKEN || token.length !== INTERNAL_TOKEN.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(INTERNAL_TOKEN))) {
    return res.status(401).json({ error: 'Unauthorized internal request' });
  }

  const { nodeType, config = {} } = req.body || {};
  const actionName = String(nodeType || 'browser.unknown');
  const startNs = process.hrtime.bigint();
  const tracer = trace.getTracer('flowpilot-browser-worker');

  return tracer.startActiveSpan('playwright.execute', { attributes: { 'flowpilot.node_type': actionName } }, async (span) => {
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
      const browserCtx = await browser.newContext({ acceptDownloads: false });
      const page = await browserCtx.newPage();
      page.setDefaultTimeout(MAX_EXEC_MS);

      if (config.url) {
        const safeUrl = await assertSafeBrowserUrl(config.url);
        await page.goto(safeUrl, { waitUntil: 'domcontentloaded' });
      }

      let output = {};
      if (nodeType === 'browser.navigate') {
        output = { url: page.url(), title: await page.title() };
      } else if (nodeType === 'browser.extract_text') {
        const text = await page.locator(config.selector).first().innerText();
        output = { text };
      } else if (nodeType === 'browser.click') {
        await page.locator(config.selector).first().click();
        output = { clicked: config.selector };
      } else if (nodeType === 'browser.fill') {
        await page.locator(config.selector).first().fill(String(config.value || ''));
        output = { filled: config.selector };
      } else if (nodeType === 'browser.select') {
        await page.locator(config.selector).first().selectOption(String(config.value || ''));
        output = { selected: config.selector };
      } else if (nodeType === 'browser.wait_for_selector') {
        await page.waitForSelector(config.selector, { timeout: config.timeoutMs || 10000 });
        output = { found: config.selector };
      } else if (nodeType === 'browser.screenshot') {
        const buf = await page.screenshot({ fullPage: Boolean(config.fullPage), type: 'png' });
        output = { screenshotBase64: buf.toString('base64'), mimeType: 'image/png' };
      } else {
        browserActionsTotal.inc({ action: actionName, result: 'error' });
        span.setStatus({ code: SpanStatusCode.ERROR, message: 'Unsupported action' });
        return res.status(400).json({ error: `Unsupported browser action: ${nodeType}` });
      }

      await browserCtx.close();
      browserActionsTotal.inc({ action: actionName, result: 'success' });
      browserActionDurationSeconds.observe({ action: actionName }, Number(process.hrtime.bigint() - startNs) / 1e9);
      span.setStatus({ code: SpanStatusCode.OK });
      logJson('INFO', 'Playwright action succeeded', { action: actionName });
      return res.json({ output });
    } catch (err) {
      browserActionsTotal.inc({ action: actionName, result: 'error' });
      browserActionDurationSeconds.observe({ action: actionName }, Number(process.hrtime.bigint() - startNs) / 1e9);
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      logJson('ERROR', 'Playwright action failed', { action: actionName, error_type: err.name || 'PlaywrightError', err: err.message });
      return res.status(400).json({ error: err.message });
    } finally {
      span.end();
      if (browser) await browser.close().catch(() => {});
    }
  });
});

app.listen(PORT, () => {
  logJson('INFO', 'FlowPilot Browser Worker listening', { port: PORT });
});
