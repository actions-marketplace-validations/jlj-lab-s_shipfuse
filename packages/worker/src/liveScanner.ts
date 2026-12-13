/**
 * JLJ ShipFuse — Pack 5: Passive Live URL Black-Box Scanner (LIVE-001..LIVE-008)
 *
 * Implements ironclad SSRF protections:
 * - HTTPS-only, port 443 only, no embedded credentials
 * - Blocks localhost, *.local, *.internal, *.home.arpa, single-label hosts, IPv6 literals,
 *   obfuscated numeric/hex/octal IPs, and private/reserved IPv4 ranges (RFC1918, 127/8, 169.254/16, etc.)
 * - Manual redirect handling (max 3 hops) re-validating every redirect Location
 * - Strict 8000ms timeout and 1.5 MB cumulative response byte budget
 * - Mandatory redactSnippet() defense-in-depth on every finding
 */

import {
  PRODUCT_CONFIG,
  buildReportFromFindings,
  redactSnippet,
  type Finding,
  type LicenseTier,
  type ScanReport
} from '@jlj-lab/shipfuse-core';

export interface SafeFetchState {
  totalBytes: number;
  deadlineAt: number;
}

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

const NUMERIC_LABEL_RE = /^(?:0x[0-9a-f]+|0[0-7]*|[1-9][0-9]*)$/i;
const CANONICAL_OCTET_RE = /^(?:0|[1-9][0-9]{0,2})$/;

function isPrivateOrReservedIpv4(octets: number[]): boolean {
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function extractRawAuthorityHost(raw: string): string {
  const afterScheme = raw.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  const authority = afterScheme.split(/[/?#]/)[0] || '';
  const withoutUser = authority.includes('@') ? authority.split('@').pop() || '' : authority;
  if (withoutUser.startsWith('[')) return withoutUser;
  return withoutUser.split(':')[0] || '';
}

export function validateTargetUrl(raw: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'URL is required and must be under 2048 characters.' };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format. Provide a valid https:// URL.' };
  }

  if (url.protocol !== 'https:') {
    return { ok: false, error: 'Only https:// URLs are permitted for live scans.' };
  }

  if (url.username || url.password) {
    return { ok: false, error: 'Embedded credentials in URLs are not permitted.' };
  }

  if (url.port && url.port !== '443') {
    return { ok: false, error: 'Non-standard ports are blocked; only port 443 is permitted.' };
  }

  const rawHost = extractRawAuthorityHost(trimmed).toLowerCase().replace(/\.+$/, '');
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');

  if (!host || !rawHost) {
    return { ok: false, error: 'URL hostname is missing.' };
  }

  // Block IPv6 bracket literals or any colon inside host
  if (host.startsWith('[') || host.includes(':') || rawHost.startsWith('[') || rawHost.includes(':')) {
    return { ok: false, error: 'IPv6 literal addresses are blocked.' };
  }

  // Block localhost and reserved internal TLDs
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.localdomain')
  ) {
    return { ok: false, error: 'Localhost and internal hostnames are blocked.' };
  }

  // Block single-label hostnames (no dot)
  if (!host.includes('.')) {
    return { ok: false, error: 'Single-label hostnames are blocked; use a public domain.' };
  }

  // Block obfuscated numeric/hex/octal IPv4 in raw host before URL normalization
  const rawParts = rawHost.split('.');
  if (rawParts.every((p) => NUMERIC_LABEL_RE.test(p))) {
    if (
      rawParts.length !== 4 ||
      !rawParts.every((p) => CANONICAL_OCTET_RE.test(p) && Number(p) <= 255)
    ) {
      return { ok: false, error: 'Non-canonical, hex, octal, or integer IPv4 encodings are blocked.' };
    }
  }

  // Check normalized IPv4 octets against private/reserved ranges
  const hostParts = host.split('.');
  if (hostParts.length === 4 && hostParts.every((p) => CANONICAL_OCTET_RE.test(p) && Number(p) <= 255)) {
    const octets = hostParts.map(Number);
    if (isPrivateOrReservedIpv4(octets)) {
      return { ok: false, error: 'Private, loopback, link-local, or reserved IPv4 addresses are blocked.' };
    }
  }

  return { ok: true, url };
}

export async function safeFetch(
  url: URL,
  init: RequestInit,
  fetchImpl: typeof fetch,
  state: SafeFetchState
): Promise<{ response: Response; finalUrl: URL }> {
  const maxRedirects = PRODUCT_CONFIG.quotas.ssrf.maxRedirects;
  let currentUrl = url;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const check = validateTargetUrl(currentUrl.toString());
    if (!check.ok) {
      throw new SsrfBlockedError(check.error);
    }

    const remainingMs = state.deadlineAt - Date.now();
    if (remainingMs <= 0) {
      throw new Error('Live scan timed out.');
    }

    if (state.totalBytes >= PRODUCT_CONFIG.quotas.ssrf.maxBodyBytes) {
      throw new Error('Live scan response size budget exceeded (1.5 MB).');
    }

    const timeoutMs = Math.min(PRODUCT_CONFIG.quotas.ssrf.timeoutMs, Math.max(250, remainingMs));
    const response = await fetchImpl(currentUrl.toString(), {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: currentUrl };
      }
      if (hop >= maxRedirects) {
        throw new SsrfBlockedError(`Exceeded maximum redirect hops (${maxRedirects}).`);
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new SsrfBlockedError('Invalid redirect Location header.');
      }
      const nextCheck = validateTargetUrl(nextUrl.toString());
      if (!nextCheck.ok) {
        throw new SsrfBlockedError(`Redirect target blocked: ${nextCheck.error}`);
      }
      currentUrl = nextCheck.url;
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new SsrfBlockedError('Exceeded maximum redirect hops.');
}

async function readBoundedText(response: Response, state: SafeFetchState): Promise<string> {
  const maxBytes = PRODUCT_CONFIG.quotas.ssrf.maxBodyBytes;
  const remaining = maxBytes - state.totalBytes;
  if (remaining <= 0) {
    await response.body?.cancel().catch(() => {});
    return '';
  }

  const clHeader = response.headers.get('content-length');
  if (clHeader) {
    const declared = Number(clHeader);
    if (Number.isFinite(declared) && declared > remaining) {
      await response.body?.cancel().catch(() => {});
      return '';
    }
  }

  if (!response.body) {
    const text = await response.text();
    const byteLen = new TextEncoder().encode(text).byteLength;
    if (state.totalBytes + byteLen > maxBytes) {
      const allowed = Math.max(0, maxBytes - state.totalBytes);
      state.totalBytes = maxBytes;
      return text.slice(0, allowed);
    }
    state.totalBytes += byteLen;
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let out = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (state.totalBytes + value.byteLength > maxBytes) {
        const take = Math.max(0, maxBytes - state.totalBytes);
        state.totalBytes = maxBytes;
        if (take > 0) {
          out += decoder.decode(value.subarray(0, take), { stream: false });
        }
        await reader.cancel().catch(() => {});
        break;
      }
      state.totalBytes += value.byteLength;
      out += decoder.decode(value, { stream: true });
    }
    out += decoder.decode();
  } catch {
    // Return what was safely read so far
  }
  return out;
}

function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    if (typeof atob === 'function') {
      return atob(padded);
    }
  } catch {
    return '';
  }
  return '';
}

function getJwtRole(jwt: string): string | null {
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  const payloadText = decodeBase64Url(parts[1]);
  if (!payloadText) return null;
  try {
    const parsed = JSON.parse(payloadText) as { role?: string; iss?: string };
    return parsed.role ? String(parsed.role).toLowerCase() : null;
  } catch {
    const match = payloadText.match(/"role"\s*:\s*"([^"]+)"/i);
    return match ? match[1].toLowerCase() : null;
  }
}

const HIGH_PRIV_SECRET_RE =
  /\b(?:sk_live_|rk_live_)[A-Za-z0-9]{12,}\b|\b(?:sk-proj-|sk-ant-)[A-Za-z0-9_-]{14,}\b|\bwhsec_[A-Za-z0-9]{12,}\b|\bpolar_oat_[A-Za-z0-9_-]{12,}\b/;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const SCRIPT_SRC_RE = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;
const SUPABASE_URL_RE = /https:\/\/([a-z0-9-]+)\.supabase\.co\b/gi;
const ENV_LINE_RE = /^[A-Z][A-Z0-9_]{2,}=/m;
const GIT_HEAD_RE = /^ref:\s*refs\//m;
const VERBOSE_SERVER_VERSION_RE = /(?:nginx|apache|php|express|openresty|iis|kestrel|tomcat|jetty)\/\d/i;

function extractScriptUrls(html: string, baseUrl: URL): URL[] {
  const results: URL[] = [];
  const seen = new Set<string>();
  SCRIPT_SRC_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SCRIPT_SRC_RE.exec(html)) !== null) {
    if (results.length >= PRODUCT_CONFIG.quotas.ssrf.maxScriptChunks) break;
    const rawSrc = match[1]?.trim();
    if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) continue;
    try {
      const resolved = new URL(rawSrc, baseUrl);
      const check = validateTargetUrl(resolved.toString());
      if (!check.ok) continue;
      const href = check.url.toString();
      if (seen.has(href)) continue;
      seen.add(href);
      results.push(check.url);
    } catch {
      continue;
    }
  }
  return results;
}

function findHighPrivilegeSecret(text: string): string | null {
  const direct = text.match(HIGH_PRIV_SECRET_RE);
  if (direct?.[0]) return direct[0];

  JWT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = JWT_RE.exec(text)) !== null) {
    if (getJwtRole(m[0]) === 'service_role') {
      return m[0];
    }
  }
  return null;
}

function parseContentRangeTotal(header: string | null): number {
  if (!header) return 0;
  const slashIdx = header.indexOf('/');
  if (slashIdx === -1) return 0;
  const totalPart = header.slice(slashIdx + 1).trim();
  if (!totalPart || totalPart === '*') return 0;
  const parsed = Number.parseInt(totalPart, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export interface LiveScanSuccess {
  ok: true;
  report: ScanReport;
  scannedOrigin: string;
}

export interface LiveScanFailure {
  ok: false;
  error: string;
  status: number;
}

export async function scanLiveUrl(
  rawUrl: string,
  options: { tier?: LicenseTier; fetchImpl?: typeof fetch } = {}
): Promise<LiveScanSuccess | LiveScanFailure> {
  const validated = validateTargetUrl(rawUrl);
  if (!validated.ok) {
    return { ok: false, error: validated.error, status: 400 };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const state: SafeFetchState = {
    totalBytes: 0,
    deadlineAt: Date.now() + PRODUCT_CONFIG.quotas.ssrf.timeoutMs
  };
  const commonHeaders = {
    Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    'User-Agent': `${PRODUCT_CONFIG.product.name.replace(/\s+/g, '-')}-LiveCheck/${PRODUCT_CONFIG.product.version}`
  };

  let homeResp: Response;
  let finalHomeUrl: URL;
  try {
    const fetched = await safeFetch(
      validated.url,
      { method: 'GET', headers: commonHeaders },
      fetchImpl,
      state
    );
    homeResp = fetched.response;
    finalHomeUrl = fetched.finalUrl;
  } catch (err) {
    if (err instanceof SsrfBlockedError) {
      return { ok: false, error: err.message, status: 400 };
    }
    return { ok: false, error: 'Target URL timed out or could not be reached.', status: 502 };
  }

  if (homeResp.status >= 400) {
    await homeResp.body?.cancel().catch(() => {});
    const reason =
      homeResp.status === 403
        ? ' (target blocked passive probe via WAF/bot protection)'
        : homeResp.status === 404
          ? ' (page not found)'
          : '';
    return {
      ok: false,
      error: `Target returned HTTP ${homeResp.status}${reason}; unable to run passive live security audit.`,
      status: 502
    };
  }

  const homeHtml = await readBoundedText(homeResp, state);
  const scannedOrigin = finalHomeUrl.origin;
  const findings: Finding[] = [];
  const detectedStack = new Set<string>();

  if (homeHtml.includes('/_next/')) detectedStack.add('nextjs');
  if (/\/assets\/index-[a-zA-Z0-9_-]+\.js/.test(homeHtml)) detectedStack.add('vite');
  if (homeHtml.includes('js.stripe.com')) detectedStack.add('stripe');

  // Header checks: LIVE-005, LIVE-006, LIVE-007, LIVE-008
  const hsts = homeResp.headers.get('strict-transport-security');
  const csp = homeResp.headers.get('content-security-policy');
  const xfo = homeResp.headers.get('x-frame-options');
  const xcto = homeResp.headers.get('x-content-type-options');
  const xPoweredBy = homeResp.headers.get('x-powered-by');
  const serverHeader = homeResp.headers.get('server');

  if (serverHeader?.toLowerCase().includes('cloudflare')) {
    detectedStack.add('cloudflare-workers');
  }

  if (!hsts || !hsts.trim()) {
    findings.push({
      ruleId: 'LIVE-005',
      category: 'LIVE',
      severity: 'MEDIUM',
      title: 'Missing Strict-Transport-Security (HSTS) Header',
      message:
        'Your production site does not send a Strict-Transport-Security header, leaving visitors vulnerable to SSL-stripping downgrade attacks on initial HTTP visits.',
      filePath: `${scannedOrigin}/`,
      line: 1,
      snippet: redactSnippet(`GET ${scannedOrigin}/ -> Strict-Transport-Security: <missing>`),
      fixPrompt: `Add 'Strict-Transport-Security: max-age=31536000; includeSubDomains' to all HTTPS responses for ${scannedOrigin}.`,
      patchSnippet: `headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');`,
      docsAnchor: '#rule-LIVE-005'
    });
  }

  if (!csp || !csp.trim()) {
    findings.push({
      ruleId: 'LIVE-006',
      category: 'LIVE',
      severity: 'MEDIUM',
      title: 'Missing Content-Security-Policy (CSP) Header',
      message:
        'No Content-Security-Policy header was detected on the homepage, increasing blast radius if any XSS injection ever slips into client code.',
      filePath: `${scannedOrigin}/`,
      line: 1,
      snippet: redactSnippet(`GET ${scannedOrigin}/ -> Content-Security-Policy: <missing>`),
      fixPrompt: `Configure a strict Content-Security-Policy header for ${scannedOrigin} restricting script-src and object-src.`,
      patchSnippet: `headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'");`,
      docsAnchor: '#rule-LIVE-006'
    });
  }

  const hasFrameAncestors = Boolean(csp && /frame-ancestors\s+/i.test(csp));
  if ((!xfo || !xfo.trim()) && !hasFrameAncestors) {
    findings.push({
      ruleId: 'LIVE-007',
      category: 'LIVE',
      severity: 'LOW',
      title: 'Missing Clickjacking Protection (X-Frame-Options / frame-ancestors)',
      message:
        'Neither X-Frame-Options nor CSP frame-ancestors is set, allowing external sites to embed your app inside a hidden iframe.',
      filePath: `${scannedOrigin}/`,
      line: 1,
      snippet: redactSnippet(`GET ${scannedOrigin}/ -> X-Frame-Options: <missing>, CSP frame-ancestors: <missing>`),
      fixPrompt: `Set X-Frame-Options: DENY and CSP frame-ancestors 'none' on ${scannedOrigin}.`,
      patchSnippet: `headers.set('X-Frame-Options', 'DENY');`,
      docsAnchor: '#rule-LIVE-007'
    });
  }

  const missingNoSniff = !xcto || xcto.toLowerCase().trim() !== 'nosniff';
  const verbosePoweredBy = Boolean(xPoweredBy && xPoweredBy.trim().length > 0);
  const verboseServer = Boolean(serverHeader && VERBOSE_SERVER_VERSION_RE.test(serverHeader));

  if (missingNoSniff || verbosePoweredBy || verboseServer) {
    const reasons: string[] = [];
    if (missingNoSniff) reasons.push('X-Content-Type-Options: nosniff missing');
    if (verbosePoweredBy) reasons.push(`X-Powered-By: ${xPoweredBy}`);
    if (verboseServer) reasons.push(`Server: ${serverHeader}`);
    findings.push({
      ruleId: 'LIVE-008',
      category: 'LIVE',
      severity: 'LOW',
      title: 'Missing nosniff or Verbose Server Tech Banner',
      message:
        'Your HTTP response is missing X-Content-Type-Options: nosniff or advertises server/framework versions via X-Powered-By / Server headers.',
      filePath: `${scannedOrigin}/`,
      line: 1,
      snippet: redactSnippet(reasons.join(' | ')),
      fixPrompt: `Set 'X-Content-Type-Options: nosniff' and disable X-Powered-By / detailed Server version banners.`,
      patchSnippet: `headers.set('X-Content-Type-Options', 'nosniff');\nheaders.delete('X-Powered-By');`,
      docsAnchor: '#rule-LIVE-008'
    });
  }

  // LIVE-001: Check /.env and /.git/HEAD
  const sensitivePaths: Array<{ path: string; matcher: RegExp; label: string }> = [
    { path: '/.env', matcher: ENV_LINE_RE, label: 'Exposed .env configuration file' },
    { path: '/.git/HEAD', matcher: GIT_HEAD_RE, label: 'Exposed .git/HEAD repository metadata' }
  ];

  for (const probe of sensitivePaths) {
    if (Date.now() >= state.deadlineAt || state.totalBytes >= PRODUCT_CONFIG.quotas.ssrf.maxBodyBytes) break;
    try {
      const probeUrl = new URL(probe.path, scannedOrigin);
      const { response } = await safeFetch(probeUrl, { method: 'GET' }, fetchImpl, state);
      const ct = (response.headers.get('content-type') || '').toLowerCase();
      if (response.status === 200 && !ct.includes('text/html')) {
        const body = await readBoundedText(response, state);
        if (probe.matcher.test(body)) {
          findings.push({
            ruleId: 'LIVE-001',
            category: 'LIVE',
            severity: 'CRITICAL',
            title: probe.label,
            message: `Public HTTP GET ${probe.path} returned HTTP 200 with live environment or Git internals. Attackers scrape these paths within minutes of deploy.`,
            filePath: probe.path.slice(1),
            line: 1,
            snippet: redactSnippet(body.split(/\r?\n/).slice(0, 3).join(' | ')),
            fixPrompt: `Immediately block public HTTP access to ${probe.path}, rotate all exposed credentials, and redeploy.`,
            patchSnippet: `# Block dotfiles at reverse proxy / edge\nlocation ~ /\\. { deny all; return 404; }`,
            docsAnchor: '#rule-LIVE-001'
          });
        }
      }
    } catch {
      // Ignore unreachable or blocked probe
    }
  }

  // Fetch up to 6 script bundles for LIVE-002, LIVE-003, LIVE-004
  const scriptUrls = extractScriptUrls(homeHtml, finalHomeUrl);
  const loadedScripts: Array<{ url: URL; content: string }> = [];

  for (const scriptUrl of scriptUrls) {
    if (Date.now() >= state.deadlineAt || state.totalBytes >= PRODUCT_CONFIG.quotas.ssrf.maxBodyBytes) break;
    try {
      const { response } = await safeFetch(scriptUrl, { method: 'GET' }, fetchImpl, state);
      if (response.ok) {
        const content = await readBoundedText(response, state);
        loadedScripts.push({ url: scriptUrl, content });
      }
    } catch {
      // Continue remaining scripts
    }
  }

  // LIVE-002: Scan JS chunks (and homepage inline script content) for high-privilege secrets
  const textsToScan: Array<{ label: string; content: string }> = [
    ...loadedScripts.map((s) => ({ label: s.url.pathname || s.url.toString(), content: s.content })),
    { label: `${scannedOrigin}/`, content: homeHtml }
  ];

  for (const item of textsToScan) {
    const rawSecret = findHighPrivilegeSecret(item.content);
    if (rawSecret) {
      findings.push({
        ruleId: 'LIVE-002',
        category: 'LIVE',
        severity: 'CRITICAL',
        title: 'High-Privilege Secret Token Exposed in Public Bundle',
        message:
          'A live secret key or Supabase service_role JWT was found in publicly served JavaScript/HTML. Anyone visiting your site can extract and abuse this credential.',
        filePath: item.label,
        line: 1,
        snippet: redactSnippet(rawSecret),
        fixPrompt: `Remove the secret from client-exposed code in ${item.label}, move it to server-only environment variables, and rotate the compromised key immediately.`,
        docsAnchor: '#rule-LIVE-002'
      });
      break;
    }
  }

  // LIVE-004: Check up to 3 .js scripts for accessible .js.map source maps
  const jsCandidates = scriptUrls
    .filter((u) => /\.js$/i.test(u.pathname))
    .slice(0, 3);

  for (const jsUrl of jsCandidates) {
    if (Date.now() >= state.deadlineAt) break;
    try {
      const mapUrl = new URL(jsUrl.toString());
      mapUrl.pathname = `${mapUrl.pathname}.map`;
      mapUrl.search = '';
      const { response } = await safeFetch(mapUrl, { method: 'HEAD' }, fetchImpl, state);
      const ct = (response.headers.get('content-type') || '').toLowerCase();
      if (response.status === 200 && /(?:json|octet-stream)/i.test(ct) && !ct.includes('text/html')) {
        findings.push({
          ruleId: 'LIVE-004',
          category: 'LIVE',
          severity: 'HIGH',
          title: 'Production JavaScript Source Map Publicly Accessible',
          message:
            'Your production .js.map file returned HTTP 200, letting anyone reconstruct your unminified frontend source code and internal API routes.',
          filePath: mapUrl.pathname,
          line: 1,
          snippet: redactSnippet(`HEAD ${mapUrl.pathname} -> 200 (${ct})`),
          fixPrompt: `Disable production browser source maps (productionBrowserSourceMaps: false in Next.js or build.sourcemap: false in Vite) and strip *.map files from public static assets.`,
          patchSnippet: `// next.config.ts\nexport default { productionBrowserSourceMaps: false };`,
          docsAnchor: '#rule-LIVE-004'
        });
        break;
      }
    } catch {
      // Ignore probe error
    }
  }

  // LIVE-003: Passive Supabase OpenAPI & anonymous row exposure check
  const combinedCorpus = textsToScan.map((t) => t.content).join('\n');
  SUPABASE_URL_RE.lastIndex = 0;
  const supaMatch = SUPABASE_URL_RE.exec(combinedCorpus);
  if (supaMatch?.[0]) {
    detectedStack.add('supabase');
    const supaCheck = validateTargetUrl(supaMatch[0]);
    let anonJwt: string | null = null;
    JWT_RE.lastIndex = 0;
    let jm: RegExpExecArray | null;
    while ((jm = JWT_RE.exec(combinedCorpus)) !== null) {
      if (getJwtRole(jm[0]) === 'anon') {
        anonJwt = jm[0];
        break;
      }
    }

    if (supaCheck.ok && anonJwt && Date.now() < state.deadlineAt) {
      const supaOrigin = supaCheck.url.origin;
      try {
        const restRootUrl = new URL('/rest/v1/', supaOrigin);
        const { response: specResp } = await safeFetch(
          restRootUrl,
          {
            method: 'GET',
            headers: {
              apikey: anonJwt,
              Authorization: `Bearer ${anonJwt}`,
              Accept: 'application/openapi+json, application/json'
            }
          },
          fetchImpl,
          state
        );
        if (specResp.ok) {
          const specText = await readBoundedText(specResp, state);
          let tablePaths: string[] = [];
          try {
            const parsed = JSON.parse(specText) as { paths?: Record<string, unknown> };
            if (parsed.paths && typeof parsed.paths === 'object') {
              tablePaths = Object.keys(parsed.paths)
                .filter((p) => /^\/[A-Za-z0-9_.-]+$/.test(p) && !p.includes('..') && !p.startsWith('/rpc/'))
                .slice(0, 3);
            }
          } catch {
            tablePaths = [];
          }

          const exposedTables: Array<{ table: string; rows: number }> = [];
          for (const tablePath of tablePaths) {
            if (Date.now() >= state.deadlineAt) break;
            try {
              const probeTableUrl = new URL(`/rest/v1${tablePath}?select=*&limit=1`, supaOrigin);
              const { response: rowResp } = await safeFetch(
                probeTableUrl,
                {
                  method: 'HEAD',
                  headers: {
                    apikey: anonJwt,
                    Authorization: `Bearer ${anonJwt}`,
                    Prefer: 'count=exact'
                  }
                },
                fetchImpl,
                state
              );
              if (rowResp.ok) {
                const count = parseContentRangeTotal(rowResp.headers.get('content-range'));
                if (count > 0) {
                  exposedTables.push({ table: tablePath.slice(1), rows: count });
                }
              }
            } catch {
              // Ignore table probe error
            }
          }

          if (exposedTables.length > 0) {
            const summaryList = exposedTables.map((t) => `${t.table} (${t.rows} rows)`).join(', ');
            findings.push({
              ruleId: 'LIVE-003',
              category: 'LIVE',
              severity: 'CRITICAL',
              title: 'Supabase Tables Readable Anonymously Without RLS',
              message: `Using the public anon key found in your frontend bundle, unauthenticated callers can query rows from: ${summaryList}.`,
              filePath: `${supaOrigin}/rest/v1/${exposedTables[0].table}`,
              line: 1,
              snippet: redactSnippet(`Anon REST access exposed: ${summaryList} via ${anonJwt}`),
              fixPrompt: `Enable Row Level Security (ALTER TABLE public.${exposedTables[0].table} ENABLE ROW LEVEL SECURITY;) and restrict SELECT policies to authenticated owners (auth.uid() = user_id).`,
              patchSnippet: `ALTER TABLE public.${exposedTables[0].table} ENABLE ROW LEVEL SECURITY;\nCREATE POLICY "owner_select" ON public.${exposedTables[0].table} FOR SELECT USING (auth.uid() = user_id);`,
              docsAnchor: '#rule-LIVE-003'
            });
          }
        }
      } catch {
        // Ignore unreachable Supabase endpoint
      }
    }
  }

  const report = buildReportFromFindings({
    findings,
    filesScanned: 1 + loadedScripts.length,
    detectedStack: [...detectedStack],
    tier: options.tier ?? 'free'
  });

  return {
    ok: true,
    report,
    scannedOrigin
  };
}
