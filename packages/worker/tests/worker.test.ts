import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  PRODUCT_CONFIG,
  containsUnredactedSecret
} from '@jlj-lab/shipfuse-core';
import { scanLiveUrl, validateTargetUrl } from '../src/liveScanner.js';
import { clearPolarCache, verifyPolarLicense } from '../src/polar.js';
import { clearRateLimitBuckets, handleRequest, type Env } from '../src/worker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workerRoot = path.resolve(__dirname, '..');

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj), 'utf8')
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const body = encode(payload);
  return `${header}.${body}.sig_test_1234567890`;
}

function createMemoryKv() {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    }
  };
}

function createCleanLiveFetch(): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();

    if (url === 'https://clean-app.example.com/' || url === 'https://clean-app.example.com') {
      return new Response('<html><head><script src="/app.js"></script></head><body>OK</body></html>', {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
          'X-Frame-Options': 'DENY',
          'X-Content-Type-Options': 'nosniff',
          Server: 'cloudflare'
        }
      });
    }
    if (url.endsWith('/.env') || url.endsWith('/.git/HEAD')) {
      return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    }
    if (url.endsWith('/app.js') && method === 'GET') {
      return new Response('console.log("clean bundle");', {
        status: 200,
        headers: { 'Content-Type': 'application/javascript' }
      });
    }
    if (url.endsWith('/app.js.map') && method === 'HEAD') {
      return new Response(null, { status: 404 });
    }
    return new Response('Not Found', { status: 404 });
  };
}

describe('ShipFuse Worker — SSoT, SSRF, LIVE-001..008, Polar & CSP', () => {
  beforeEach(() => {
    clearPolarCache();
    clearRateLimitBuckets();
  });

  it('1. GET /api/v1/health returns exact SSoT metadata and 45 total rules', async () => {
    const res = await handleRequest(new Request('https://shipfuse.test/api/v1/health'));
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.ok).toBe(true);
    expect(data.studio).toBe(PRODUCT_CONFIG.studio.name);
    expect(data.service).toBe(PRODUCT_CONFIG.product.slug);
    expect(data.version).toBe(PRODUCT_CONFIG.product.version);
    expect(data.localRules).toBe(37);
    expect(data.liveRules).toBe(8);
    expect(data.totalRules).toBe(45);
  });

  it('2. GET /openapi.json exposes SSoT pricing and Polar checkout URLs', async () => {
    const res = await handleRequest(new Request('https://shipfuse.test/openapi.json'));
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      openapi: string;
      info: { version: string; 'x-pricing': { launchPass: { checkoutUrl: string; priceUsd: number }; proAgency: { checkoutUrl: string; priceUsd: number } } };
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info.version).toBe(PRODUCT_CONFIG.product.version);
    expect(spec.info['x-pricing'].launchPass.priceUsd).toBe(PRODUCT_CONFIG.pricing.launchPass.priceUsd);
    expect(spec.info['x-pricing'].launchPass.checkoutUrl).toBe(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(spec.info['x-pricing'].proAgency.checkoutUrl).toBe(PRODUCT_CONFIG.pricing.proAgency.checkoutUrl);
    expect(spec.paths['/api/v1/scan-url']).toBeDefined();
  });

  it('3. GET /llms.txt renders SSoT portal origin, pricing, and checkout links', async () => {
    const res = await handleRequest(new Request('https://shipfuse.test/llms.txt'));
    expect(res.status).toBe(200);
    const txt = await res.text();
    expect(txt).toContain(PRODUCT_CONFIG.portalOrigin);
    expect(txt).toContain(PRODUCT_CONFIG.pricing.launchPass.billingLabel);
    expect(txt).toContain(PRODUCT_CONFIG.pricing.proAgency.checkoutUrl);
  });

  it('4. validateTargetUrl blocks non-HTTPS, localhost, loopback, RFC1918, metadata, IPv6, and custom ports', () => {
    const blockedUrls = [
      'http://example.com',
      'https://localhost',
      'https://sub.localhost',
      'https://127.0.0.1',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.5',
      'https://172.16.5.4',
      'https://192.168.1.10',
      'https://[::1]',
      'https://example.com:8443',
      'https://user:pass@example.com',
      'https://internal-host',
      'https://api.internal',
      'https://0x7f.0.0.1'
    ];
    for (const bad of blockedUrls) {
      const check = validateTargetUrl(bad);
      expect(check.ok, `Expected SSRF block for ${bad}`).toBe(false);
    }

    const good = validateTargetUrl('https://example.com/app');
    expect(good.ok).toBe(true);
  });

  it('5. scanLiveUrl rejects a 302 redirect from safe domain to 169.254.169.254 metadata IP', async () => {
    const redirectFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { Location: 'https://169.254.169.254/latest/meta-data' }
      });

    const result = await scanLiveUrl('https://safe.example.com', { fetchImpl: redirectFetch });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.error.toLowerCase()).toContain('redirect target blocked');
    }
  });

  it('6. LIVE-001 detects exposed /.env and /.git/HEAD and redacts secrets', async () => {
    const secretVal = ['sk', 'live', 'ABCDEF1234567890'].join('_');
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://leaky.example.com/') {
        return new Response('<html><body>App</body></html>', {
          status: 200,
          headers: {
            'Strict-Transport-Security': 'max-age=31536000',
            'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
            'X-Content-Type-Options': 'nosniff'
          }
        });
      }
      if (url === 'https://leaky.example.com/.env') {
        return new Response(`STRIPE_SECRET_KEY=${secretVal}\nNODE_ENV=production\n`, {
          status: 200,
          headers: { 'Content-Type': 'text/plain' }
        });
      }
      if (url === 'https://leaky.example.com/.git/HEAD') {
        return new Response('ref: refs/heads/main\n', {
          status: 200,
          headers: { 'Content-Type': 'text/plain' }
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const res = await scanLiveUrl('https://leaky.example.com', { fetchImpl: mockFetch });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const ruleIds = res.report.findings.map((f) => f.ruleId);
      expect(ruleIds).toContain('LIVE-001');
      expect(res.report.verdict).toBe('NO_GO');
      const serialized = JSON.stringify(res.report);
      expect(serialized).not.toContain(secretVal);
      expect(containsUnredactedSecret(serialized)).toBe(false);
    }
  });

  it('7. LIVE-002 detects leaked secret & service_role JWT inside <script src> and redacts output', async () => {
    const serviceRoleJwt = makeJwt({ role: 'service_role', iss: 'supabase' });
    const openaiKey = ['sk', 'proj', 'TestSecretValue1234567890'].join('-');
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://bundle.example.com/') {
        return new Response('<html><head><script src="/assets/main.js"></script></head></html>', {
          status: 200,
          headers: {
            'Strict-Transport-Security': 'max-age=31536000',
            'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
            'X-Content-Type-Options': 'nosniff'
          }
        });
      }
      if (url === 'https://bundle.example.com/assets/main.js') {
        return new Response(`window.__CFG = { key: "${openaiKey}", srv: "${serviceRoleJwt}" };`, {
          status: 200,
          headers: { 'Content-Type': 'application/javascript' }
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const res = await scanLiveUrl('https://bundle.example.com', { fetchImpl: mockFetch });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.report.findings.some((f) => f.ruleId === 'LIVE-002')).toBe(true);
      const serialized = JSON.stringify(res.report);
      expect(serialized).not.toContain(openaiKey);
      expect(serialized).not.toContain(serviceRoleJwt);
      expect(containsUnredactedSecret(serialized)).toBe(false);
    }
  });

  it('8. LIVE-003 detects anonymously readable Supabase tables via OpenAPI + HEAD Content-Range', async () => {
    const anonJwt = makeJwt({ role: 'anon', iss: 'supabase' });
    const supaOrigin = 'https://xyzabc.supabase.co';
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      if (url === 'https://supa-app.example.com/') {
        return new Response('<html><head><script src="/app.js"></script></head></html>', {
          status: 200,
          headers: {
            'Strict-Transport-Security': 'max-age=31536000',
            'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
            'X-Content-Type-Options': 'nosniff'
          }
        });
      }
      if (url === 'https://supa-app.example.com/app.js') {
        return new Response(`const SUPA="${supaOrigin}"; const ANON="${anonJwt}";`, {
          status: 200,
          headers: { 'Content-Type': 'application/javascript' }
        });
      }
      if (url === `${supaOrigin}/rest/v1/` && method === 'GET') {
        return new Response(JSON.stringify({ paths: { '/': {}, '/users': {} } }), {
          status: 200,
          headers: { 'Content-Type': 'application/openapi+json' }
        });
      }
      if (url === `${supaOrigin}/rest/v1/users?select=*&limit=1` && method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'Content-Range': '0-0/42' }
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const res = await scanLiveUrl('https://supa-app.example.com', { fetchImpl: mockFetch });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const hit = res.report.findings.find((f) => f.ruleId === 'LIVE-003');
      expect(hit).toBeDefined();
      expect(hit?.message).toContain('users (42 rows)');
      expect(containsUnredactedSecret(JSON.stringify(res.report))).toBe(false);
    }
  });

  it('9. LIVE-004 detects exposed production .js.map source map', async () => {
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      if (url === 'https://maps.example.com/') {
        return new Response('<html><head><script src="/bundle.js"></script></head></html>', {
          status: 200,
          headers: {
            'Strict-Transport-Security': 'max-age=31536000',
            'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
            'X-Content-Type-Options': 'nosniff'
          }
        });
      }
      if (url === 'https://maps.example.com/bundle.js' && method === 'GET') {
        return new Response('console.log(1);', { status: 200 });
      }
      if (url === 'https://maps.example.com/bundle.js.map' && method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const res = await scanLiveUrl('https://maps.example.com', { fetchImpl: mockFetch });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.report.findings.some((f) => f.ruleId === 'LIVE-004')).toBe(true);
    }
  });

  it('10. LIVE-005..LIVE-008 detect missing HSTS, CSP, XFO, nosniff, and verbose Express/nginx banners', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://headers.example.com/') {
        return new Response('<html><body>Hello</body></html>', {
          status: 200,
          headers: {
            'Content-Type': 'text/html',
            'X-Powered-By': 'Express',
            Server: 'nginx/1.18.0'
          }
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const res = await scanLiveUrl('https://headers.example.com', { fetchImpl: mockFetch });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const ids = res.report.findings.map((f) => f.ruleId);
      expect(ids).toContain('LIVE-005');
      expect(ids).toContain('LIVE-006');
      expect(ids).toContain('LIVE-007');
      expect(ids).toContain('LIVE-008');
    }
  });

  it('11. Clean HTTPS origin produces SHIP_READY with score 100 and 0 findings', async () => {
    const res = await scanLiveUrl('https://clean-app.example.com/', {
      fetchImpl: createCleanLiveFetch()
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.report.verdict).toBe('SHIP_READY');
      expect(res.report.score).toBe(100);
      expect(res.report.findings).toHaveLength(0);
    }
  });

  it('12. POST /api/v1/scan-url enforces 2/day free quota (3rd returns 429) while pro_agency bypasses limit', async () => {
    const cleanFetch = createCleanLiveFetch();
    const proKey = `${PRODUCT_CONFIG.polar.proAgency.keyPrefix}-VALID-999`;

    const combinedFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === PRODUCT_CONFIG.polar.validateEndpoint) {
        return new Response(
          JSON.stringify({
            status: 'granted',
            benefit_id: PRODUCT_CONFIG.polar.proAgency.benefitId
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return cleanFetch(input, init);
    };

    const makeReq = (auth?: string) =>
      new Request('https://shipfuse.test/api/v1/scan-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '203.0.113.55',
          ...(auth ? { Authorization: `Bearer ${auth}` } : {})
        },
        body: JSON.stringify({ url: 'https://clean-app.example.com' })
      });

    const r1 = await handleRequest(makeReq(), {}, undefined, { fetchImpl: combinedFetch });
    expect(r1.status).toBe(200);
    const r2 = await handleRequest(makeReq(), {}, undefined, { fetchImpl: combinedFetch });
    expect(r2.status).toBe(200);
    const r3 = await handleRequest(makeReq(), {}, undefined, { fetchImpl: combinedFetch });
    expect(r3.status).toBe(429);

    const rPro1 = await handleRequest(makeReq(proKey), {}, undefined, { fetchImpl: combinedFetch });
    const rPro2 = await handleRequest(makeReq(proKey), {}, undefined, { fetchImpl: combinedFetch });
    const rPro3 = await handleRequest(makeReq(proKey), {}, undefined, { fetchImpl: combinedFetch });
    expect(rPro1.status).toBe(200);
    expect(rPro2.status).toBe(200);
    expect(rPro3.status).toBe(200);
    const proBody = (await rPro3.json()) as { quota: { unlimited: boolean } };
    expect(proBody.quota.unlimited).toBe(true);
  });

  it('13. Polar license verifier maps launch_pass, pro_agency, revoked, and invalid accurately', async () => {
    const mockPolarFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body || '{}')) as { key?: string };
      if (body.key === 'SFPASS-1234') {
        return new Response(
          JSON.stringify({
            status: 'granted',
            benefit_id: PRODUCT_CONFIG.polar.launchPass.benefitId
          }),
          { status: 200 }
        );
      }
      if (body.key === 'SFPRO-5678') {
        return new Response(
          JSON.stringify({
            status: 'granted',
            benefit_id: PRODUCT_CONFIG.polar.proAgency.benefitId
          }),
          { status: 200 }
        );
      }
      if (body.key === 'REVOKED-KEY') {
        return new Response(JSON.stringify({ status: 'revoked' }), { status: 200 });
      }
      return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
    };

    const launchRes = await verifyPolarLicense('SFPASS-1234', undefined, mockPolarFetch);
    expect(launchRes.valid).toBe(true);
    expect(launchRes.status).toBe('granted');
    expect(launchRes.tier).toBe('launch_pass');

    const proRes = await verifyPolarLicense('SFPRO-5678', undefined, mockPolarFetch);
    expect(proRes.valid).toBe(true);
    expect(proRes.status).toBe('granted');
    expect(proRes.tier).toBe('pro_agency');

    const revRes = await verifyPolarLicense('REVOKED-KEY', undefined, mockPolarFetch);
    expect(revRes.valid).toBe(false);
    expect(revRes.status).toBe('revoked');
    expect(revRes.tier).toBe('free');

    const invRes = await verifyPolarLicense('NOPE-0000', undefined, mockPolarFetch);
    expect(invRes.valid).toBe(false);
    expect(invRes.status).toBe('invalid');
    expect(invRes.tier).toBe('free');
  });

  it('14. POST /api/v1/license/verify endpoint returns verified tier JSON', async () => {
    const mockPolarFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          status: 'granted',
          benefit_id: PRODUCT_CONFIG.polar.launchPass.benefitId
        }),
        { status: 200 }
      );

    const res = await handleRequest(
      new Request('https://shipfuse.test/api/v1/license/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'SFPASS-WEB-01' })
      }),
      {},
      undefined,
      { fetchImpl: mockPolarFetch }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { valid: boolean; tier: string };
    expect(body.valid).toBe(true);
    expect(body.tier).toBe('launch_pass');
  });

  it('15. POST /api/v1/scan-files executes @jlj-lab/shipfuse-core and enforces max files & redaction', async () => {
    const fakeKey = ['sk', 'live', '9999888877776666'].join('_');
    const res = await handleRequest(
      new Request('https://shipfuse.test/api/v1/scan-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: [
            {
              path: 'src/env.ts',
              content: `export const NEXT_PUBLIC_KEY = "${fakeKey}";`
            }
          ],
          includeCursorRules: true
        })
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; report: { findings: Array<{ ruleId: string }> }; cursorRules?: { cursorMdc: string } };
    expect(json.ok).toBe(true);
    expect(json.report.findings.some((f) => f.ruleId === 'APP-002')).toBe(true);
    expect(json.cursorRules?.cursorMdc).toContain(PRODUCT_CONFIG.product.name);
    expect(JSON.stringify(json)).not.toContain(fakeKey);
    expect(containsUnredactedSecret(JSON.stringify(json))).toBe(false);
  });

  it('16. POST /api/v1/bill-shock returns SSoT model calculations', async () => {
    const res = await handleRequest(
      new Request('https://shipfuse.test/api/v1/bill-shock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-4o', requestsPerMinute: 100 })
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; estimate: { hourlyUsd: number; dailyUsd: number }; models: unknown[] };
    expect(json.ok).toBe(true);
    expect(json.estimate.hourlyUsd).toBeGreaterThan(0);
    expect(json.estimate.dailyUsd).toBe(Math.round(json.estimate.hourlyUsd * 24 * 100) / 100);
    expect(json.models.length).toBeGreaterThanOrEqual(8);
  });

  it('17. Privacy-safe TELEMETRY_KV records toolRuns and humanViews without storing IPs or PII', async () => {
    const kv = createMemoryKv();
    const env: Env = {
      TELEMETRY_KV: kv,
      ASSETS: {
        fetch: async () =>
          new Response('<html><body>Home</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' }
          })
      }
    };

    await handleRequest(
      new Request('https://shipfuse.test/', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
          Accept: 'text/html',
          'CF-Connecting-IP': '198.51.100.42'
        }
      }),
      env
    );

    await handleRequest(
      new Request('https://shipfuse.test/api/v1/bill-shock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-4o', requestsPerMinute: 50 })
      }),
      env
    );

    const pulseRes = await handleRequest(
      new Request('https://shipfuse.test/api/v1/telemetry/public-pulse?days=1'),
      env
    );
    const pulse = (await pulseRes.json()) as {
      ok: boolean;
      totals: { humanViews: number; toolRuns: number };
    };
    expect(pulse.ok).toBe(true);
    expect(pulse.totals.humanViews).toBe(1);
    expect(pulse.totals.toolRuns).toBe(1);

    const kvRaw = JSON.stringify([...kv.store.entries()]);
    expect(kvRaw).not.toContain('198.51.100.42');
  });

  it('18. Strict CSP, HSTS, X-Frame-Options, nosniff, and no X-Powered-By on HTML & API responses', async () => {
    const env: Env = {
      ASSETS: {
        fetch: async () =>
          new Response('<html><body>Portal</body></html>', {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'X-Powered-By': 'ShouldBeStripped'
            }
          })
      }
    };

    const htmlRes = await handleRequest(new Request('https://shipfuse.test/'), env);
    const apiRes = await handleRequest(new Request('https://shipfuse.test/api/v1/health'), env);

    for (const res of [htmlRes, apiRes]) {
      expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
      expect(res.headers.get('content-security-policy')).toContain("script-src 'self'");
      expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-powered-by')).toBeNull();
    }
  });

  it('19. Generated dist/ HTML files contain ZERO inline <script>, ZERO onclick=, and ZERO style= attributes', () => {
    const distDir = path.join(workerRoot, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    expect(fs.existsSync(indexHtmlPath)).toBe(true);

    const htmlFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.html')) htmlFiles.push(full);
      }
    };
    walk(distDir);
    expect(htmlFiles.length).toBe(10);

    for (const file of htmlFiles) {
      const content = fs.readFileSync(file, 'utf8');
      // Only external <script src="/theme.js"> and <script src="/app.js" defer> are permitted
      const scriptMatches = [...content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
      for (const m of scriptMatches) {
        expect(m[1]).toMatch(/src="\/(theme|app)\.js"/);
        expect(m[2].trim()).toBe('');
      }
      expect(content).not.toMatch(/\bonclick\s*=/i);
      expect(content).not.toMatch(/\sstyle\s*=/i);
      expect(content).not.toMatch(/<style\b/i);
    }

    const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
    expect(indexHtml).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(indexHtml).toContain(PRODUCT_CONFIG.pricing.proAgency.checkoutUrl);
    expect(indexHtml).toContain(PRODUCT_CONFIG.pricing.launchPass.billingLabel);
    expect(indexHtml).toContain(PRODUCT_CONFIG.pricing.proAgency.billingLabel);
  });

  it('20. POST /api/v1/cursor-rules enforces free preview gating and unlocks completely with valid Polar Bearer key', async () => {
    const freeRes = await handleRequest(
      new Request('https://shipfuse.test/api/v1/cursor-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stack: ['nextjs', 'supabase', 'stripe', 'openai'] })
      })
    );
    expect(freeRes.status).toBe(200);
    const freeJson = (await freeRes.json()) as {
      ok: boolean;
      gated: boolean;
      lockedRulesCount: number;
      cursorMdc: string;
      checkoutUrl?: string;
    };
    expect(freeJson.ok).toBe(true);
    expect(freeJson.gated).toBe(true);
    expect(freeJson.lockedRulesCount).toBeGreaterThan(0);
    expect(freeJson.cursorMdc).toContain('locked on Free Local Guard');
    expect(freeJson.checkoutUrl).toBe(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);

    const paidFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          valid: true,
          status: 'granted',
          benefit_id: PRODUCT_CONFIG.polar.launchPass.benefitId
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const paidRes = await handleRequest(
      new Request('https://shipfuse.test/api/v1/cursor-rules', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer SFPASS-UNLOCKED-CURSOR-TEST'
        },
        body: JSON.stringify({ stack: ['nextjs', 'supabase', 'stripe', 'openai'] })
      }),
      {},
      undefined,
      { fetchImpl: paidFetch }
    );
    expect(paidRes.status).toBe(200);
    const paidJson = (await paidRes.json()) as { ok: boolean; gated: boolean; lockedRulesCount: number; cursorMdc: string };
    expect(paidJson.ok).toBe(true);
    expect(paidJson.gated).toBe(false);
    expect(paidJson.lockedRulesCount).toBe(0);
    expect(paidJson.cursorMdc).not.toContain('locked on Free Local Guard');
  });

  it('21. Remote MCP server card & POST /mcp execute JSON-RPC tools and record mcpCalls', async () => {
    const kv = createMemoryKv();
    const env: Env = { TELEMETRY_KV: kv };

    const cardRes = await handleRequest(new Request('https://shipfuse.test/.well-known/mcp/server-card.json'), env);
    expect(cardRes.status).toBe(200);
    const card = (await cardRes.json()) as { serverInfo: { name: string; version: string }; tools: unknown[] };
    expect(card.serverInfo.name).toBe('jlj-shipfuse');
    expect(card.serverInfo.version).toBe(PRODUCT_CONFIG.product.version);
    expect(card.tools.length).toBe(3);

    const initRes = await handleRequest(
      new Request('https://shipfuse.test/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })
      }),
      env
    );
    expect(initRes.status).toBe(200);

    const callRes = await handleRequest(
      new Request('https://shipfuse.test/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'shipfuse_bill_shock',
            arguments: { model: 'gpt-4o', requestsPerMinute: 100 }
          }
        })
      }),
      env
    );
    expect(callRes.status).toBe(200);
    const callJson = (await callRes.json()) as { result: { content: Array<{ text: string }> } };
    expect(callJson.result.content[0].text).toContain('hourlyUsd');

    const pulseRes = await handleRequest(new Request('https://shipfuse.test/api/v1/telemetry/public-pulse?days=1'), env);
    const pulse = (await pulseRes.json()) as { totals: { mcpCalls: number } };
    expect(pulse.totals.mcpCalls).toBe(1);
  });

  it('22. BUG-01: scanLiveUrl returns error on HTTP 403/500 instead of fake SHIP_READY or missing header findings', async () => {
    const blockedFetch: typeof fetch = async () =>
      new Response('<html>Access Denied</html>', { status: 403, headers: { 'Content-Type': 'text/html' } });
    const res = await scanLiveUrl('https://waf-protected.example.com', { fetchImpl: blockedFetch });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(502);
      expect(res.error).toContain('HTTP 403');
    }
  });

  it('23. BUG-02 & BUG-03: Polar rejects other JLJ Lab product benefit_ids; KV quota is enforced across both /api/v1/scan-url and /mcp', async () => {
    const otherProductFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          valid: true,
          status: 'granted',
          benefit_id: '738b7c7a-f274-4d8b-a98a-07f3b8e0a8d2' // JLJ Treasury benefit ID (not ShipFuse!)
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const verifyRes = await handleRequest(
      new Request('https://shipfuse.test/api/v1/license/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'JLJTR-OTHER-PRODUCT-KEY' })
      }),
      {},
      undefined,
      { fetchImpl: otherProductFetch }
    );
    const verifyJson = (await verifyRes.json()) as { valid: boolean; tier: string };
    expect(verifyJson.valid).toBe(false);
    expect(verifyJson.tier).toBe('free');

    // Shared KV 2/day quota enforced across /api/v1/scan-url AND /mcp shipfuse_scan_live_url
    const kv = createMemoryKv();
    const env: Env = { TELEMETRY_KV: kv };
    const cleanSiteFetch: typeof fetch = async () =>
      new Response('<html><body>OK</body></html>', {
        status: 200,
        headers: {
          'Strict-Transport-Security': 'max-age=31536000',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
          'X-Content-Type-Options': 'nosniff'
        }
      });

    // Call 1 via /api/v1/scan-url
    const r1 = await handleRequest(
      new Request('https://shipfuse.test/api/v1/scan-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.77' },
        body: JSON.stringify({ url: 'https://clean-a.example.com' })
      }),
      env,
      undefined,
      { fetchImpl: cleanSiteFetch }
    );
    expect(r1.status).toBe(200);

    // Call 2 via /mcp (consumes 2nd and final free slot in shared KV)
    const r2 = await handleRequest(
      new Request('https://shipfuse.test/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.77' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: { name: 'shipfuse_scan_live_url', arguments: { url: 'https://clean-b.example.com' } }
        })
      }),
      env,
      undefined,
      { fetchImpl: cleanSiteFetch }
    );
    const r2Json = (await r2.json()) as { result: { isError?: boolean } };
    expect(r2Json.result.isError).not.toBe(true);

    // Call 3 via /mcp MUST hit shared 2/day quota limit
    const r3 = await handleRequest(
      new Request('https://shipfuse.test/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.77' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: { name: 'shipfuse_scan_live_url', arguments: { url: 'https://clean-c.example.com' } }
        })
      }),
      env,
      undefined,
      { fetchImpl: cleanSiteFetch }
    );
    const r3Json = (await r3.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } };
    expect(r3Json.result.isError).toBe(true);
    expect(r3Json.result.content[0].text).toContain('quota (2/day) reached');
  });

  it('24. BUG-10 & IMP-04: dist/index.html has og:image + twitter:card + IndexNow asset, and bot events are ignored', async () => {
    const distDir = path.join(workerRoot, 'dist');
    const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    expect(indexHtml).toContain('property="og:image"');
    expect(indexHtml).toContain('name="twitter:card"');
    expect(fs.existsSync(path.join(distDir, 'og-shipfuse.png'))).toBe(true);
    expect(fs.existsSync(path.join(distDir, 'f4c9a8e1b2d740339c5f6a1e8d2b7a91.txt'))).toBe(true);

    const kv = createMemoryKv();
    const botRes = await handleRequest(
      new Request('https://shipfuse.test/api/v1/telemetry/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'curl/8.4.0' },
        body: JSON.stringify({ event: 'checkout_click' })
      }),
      { TELEMETRY_KV: kv }
    );
    const botJson = (await botRes.json()) as { recorded: boolean };
    expect(botJson.recorded).toBe(false);
  });
});
