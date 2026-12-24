import dns from 'node:dns/promises';
import net from 'node:net';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isPrivateIPv6(ip) {
  const lower = ip.toLowerCase();
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80') ||
    lower.startsWith('::ffff:127.') ||
    lower.startsWith('::ffff:10.') ||
    lower.startsWith('::ffff:169.254.') ||
    lower.startsWith('::ffff:192.168.')
  );
}

export function isProhibitedIp(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateIPv6(ip);
  return true;
}

/**
 * Validates an outbound URL against SSRF rules before making a request.
 */
export async function assertSafeOutboundUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Invalid URL: ${rawUrl}`, 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Blocked URL protocol: ${parsed.protocol}`, 403);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Blocked internal hostname: ${hostname}`, 403);
  }

  if (net.isIP(hostname)) {
    if (isProhibitedIp(hostname)) {
      throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Blocked private/metadata IP: ${hostname}`, 403);
    }
    return parsed.toString();
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new AppError(ERROR_CODES.SSRF_BLOCKED, `Could not resolve hostname: ${hostname}`, 400);
  }
  for (const rec of records) {
    if (isProhibitedIp(rec.address)) {
      throw new AppError(ERROR_CODES.SSRF_BLOCKED, `DNS resolved to prohibited IP ${rec.address}`, 403);
    }
  }
  return parsed.toString();
}
