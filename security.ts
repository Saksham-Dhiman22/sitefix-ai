import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_HTML_BYTES = 2_500_000; // 2.5 MB limit
const FETCH_TIMEOUT_MS = 12_000; // 12 seconds
const MAX_REDIRECTS = 5;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  '0.0.0.0',
  'metadata.google.internal',
  'metadata.goog',
]);

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p) || Number(p) > 255)) {
    return true;
  }
  const n = ipv4ToInt(ip);
  const inRange = (cidrBase: string, prefix: number): boolean => {
    const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    return (n & mask) === (ipv4ToInt(cidrBase) & mask);
  };

  return (
    inRange('0.0.0.0', 8) ||       // Unspecified / "this network"
    inRange('10.0.0.0', 8) ||      // Private RFC1918
    inRange('100.64.0.0', 10) ||   // Carrier-grade NAT RFC6598
    inRange('127.0.0.0', 8) ||     // Loopback
    inRange('169.254.0.0', 16) ||  // Link-local & cloud metadata
    inRange('172.16.0.0', 12) ||   // Private RFC1918
    inRange('192.0.0.0', 24) ||    // IETF protocol assignments
    inRange('192.0.2.0', 24) ||    // TEST-NET-1
    inRange('192.168.0.0', 16) ||  // Private RFC1918
    inRange('198.18.0.0', 15) ||   // Benchmarking
    inRange('198.51.100.0', 24) || // TEST-NET-2
    inRange('203.0.113.0', 24) ||  // TEST-NET-3
    inRange('224.0.0.0', 4) ||     // Multicast
    inRange('240.0.0.0', 4)        // Reserved
  );
}

function isBlockedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().split('%')[0];
  if (lower === '::' || lower === '::1') return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) {
      return isBlockedIpv4(mapped);
    }
  }

  // Unique local addresses (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
  if (
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe8') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb') ||
    lower.startsWith('ff')
  ) {
    return true;
  }

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

export function normalizeInputUrl(rawInput: string): URL {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please enter a website URL.');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Invalid URL format. Enter a valid http:// or https:// website address.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS protocols are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not permitted.');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('Only standard HTTP (80) and HTTPS (443) ports are permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host.length > 253) {
    throw new Error('Invalid website hostname.');
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local and internal network addresses cannot be audited.');
  }

  if (net.isIP(host) !== 0 && isBlockedIp(host)) {
    throw new Error('Private, loopback, and reserved IP addresses cannot be audited.');
  }

  return parsed;
}

async function validatePublicHostname(parsed: URL): Promise<void> {
  const host = parsed.hostname.toLowerCase();
  if (net.isIP(host) !== 0) {
    if (isBlockedIp(host)) {
      throw new Error('Target IP address is blocked by SSRF security policy.');
    }
    return;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve DNS for "${host}". Verify the domain is public and reachable.`);
  }

  if (!records || records.length === 0) {
    throw new Error(`No public DNS records found for "${host}".`);
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error(`Hostname "${host}" resolves to a restricted network address and cannot be audited.`);
    }
  }
}

export interface SafeFetchResult {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  durationMs: number;
  xRobotsTag: string;
  html: string;
  byteLength: number;
}

export async function safeFetchWebsiteHtml(rawUrl: string): Promise<SafeFetchResult> {
  let currentUrl = normalizeInputUrl(rawUrl);
  const requestedUrl = currentUrl.toString();
  const startedAt = Date.now();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await validatePublicHostname(currentUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'SiteFixAI-Auditor/1.0 (+https://sitefix.ai)',
          'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'en-US,en;q=0.8',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Request timed out after ${FETCH_TIMEOUT_MS / 1000} seconds.`);
      }
      throw new Error(`Unable to connect to ${currentUrl.hostname}. Ensure the website is publicly accessible.`);
    }

    // Handle redirects manually to revalidate each hop against SSRF rules
    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      const location = response.headers.get('location');
      if (!location) {
        throw new Error(`Website returned a redirect (${response.status}) without a Location header.`);
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error(`Exceeded maximum redirect limit (${MAX_REDIRECTS}).`);
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new Error('Redirect target is not a valid URL.');
      }
      currentUrl = normalizeInputUrl(nextUrl.toString());
      continue;
    }

    if (response.status >= 400) {
      clearTimeout(timer);
      throw new Error(`Target website responded with HTTP ${response.status}. Only accessible public pages (2xx) can be audited.`);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml+xml')
    ) {
      clearTimeout(timer);
      throw new Error(`Unsupported content type "${contentType}". SiteFix AI only audits HTML web pages.`);
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_HTML_BYTES) {
      clearTimeout(timer);
      throw new Error('Page HTML exceeds the 2.5 MB audit size limit.');
    }

    // Stream and enforce hard byte cap
    const reader = response.body?.getReader();
    if (!reader) {
      clearTimeout(timer);
      throw new Error('Target website returned an empty response body.');
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_HTML_BYTES) {
            await reader.cancel();
            throw new Error('Page HTML exceeded the 2.5 MB audit size limit while downloading.');
          }
          chunks.push(value);
        }
      }
    } finally {
      clearTimeout(timer);
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const html = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    if (!html.trim()) {
      throw new Error('Target website returned empty HTML.');
    }

    return {
      requestedUrl,
      finalUrl: currentUrl.toString(),
      status: response.status,
      durationMs: Date.now() - startedAt,
      xRobotsTag: response.headers.get('x-robots-tag') || '',
      html,
      byteLength: totalBytes,
    };
  }

  throw new Error('Failed to fetch website after following redirects.');
}

/**
 * Strips control characters, excessive whitespace, and prompt-injection delimiters
 * from untrusted scraped webpage text before storing or forwarding to LLM prompts.
 */
export function sanitizeUntrustedText(input: string, maxLength = 300): string {
  const cleaned = input
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/<\/?untrusted_website_data>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength - 1).trimEnd() + '…';
}
