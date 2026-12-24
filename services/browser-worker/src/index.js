import express from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const PORT = Number(process.env.BROWSER_WORKER_PORT || 4100);
const INTERNAL_TOKEN = process.env.INTERNAL_SERVICE_TOKEN || '';
const ALLOWED_DOMAINS = (process.env.BROWSER_ALLOWED_DOMAINS || '')
  .split(',')
  .map((d) => d.trim().toLowerCase())
  .filter(Boolean);
const MAX_EXEC_MS = Number(process.env.BROWSER_MAX_EXECUTION_TIME || 30000);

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
  res.json({ status: 'ok', service: 'browser-worker' });
});

app.post('/internal/v1/browser/execute', async (req, res) => {
  const token = req.headers['x-internal-service-token'] || '';
  if (!INTERNAL_TOKEN || token.length !== INTERNAL_TOKEN.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(INTERNAL_TOKEN))) {
    return res.status(401).json({ error: 'Unauthorized internal request' });
  }

  const { nodeType, config = {} } = req.body || {};
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ acceptDownloads: false });
    const page = await context.newPage();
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
      return res.status(400).json({ error: `Unsupported browser action: ${nodeType}` });
    }

    await context.close();
    return res.json({ output });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
});

app.listen(PORT, () => {
  console.log(`FlowPilot Browser Worker listening on port ${PORT}`);
});
