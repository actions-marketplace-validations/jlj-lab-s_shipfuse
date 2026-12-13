/**
 * JLJ ShipFuse — Cloudflare Worker Portal, Live URL Scanner, Micro-Tool APIs & Polar Verifier
 * SSoT: All pricing, quotas, rules, and URLs come strictly from @jlj-lab/shipfuse-core.
 */

import {
  ALL_LOCAL_RULES,
  MODEL_PRICING_TABLE,
  PRODUCT_CONFIG,
  calculateBillShock,
  formatCursorRulesForTier,
  generateCursorRules,
  scanFiles,
  type LicenseTier,
  type ScanFileInput
} from '@jlj-lab/shipfuse-core';
import { scanLiveUrl } from './liveScanner.js';
import { buildMcpServerCard, handleRemoteMcpRpc } from './mcp.js';
import { buildLlmsTxt, buildOpenApiSpec } from './openapi.js';
import { verifyPolarLicense } from './polar.js';
import {
  getPublicPulse,
  isLikelyBotUserAgent,
  isLikelyHumanRequest,
  mapClientEventToMetric,
  recordMetric,
  todayUtcIso,
  type KVNamespaceLike
} from './telemetry.js';

export interface Env {
  ASSETS?: { fetch: (req: Request) => Promise<Response> };
  TELEMETRY_KV?: KVNamespaceLike;
  POLAR_ORGANIZATION_ID?: string;
}

export interface ExecutionContextLike {
  waitUntil?(p: Promise<unknown>): void;
}

export interface WorkerDeps {
  fetchImpl?: typeof fetch;
}

const STRICT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': STRICT_CSP,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

const dailyLiveUrlBuckets = new Map<string, number>();

export function clearRateLimitBuckets(): void {
  dailyLiveUrlBuckets.clear();
}

async function consumeDailyLiveUrlQuota(
  request: Request,
  env: Env,
  tier: LicenseTier
): Promise<{ allowed: boolean; limit: number; remaining: number | null; unlimited: boolean }> {
  const dailyLimit: number = PRODUCT_CONFIG.pricing.free.dailyLiveUrlChecks;
  if (tier === 'pro_agency') {
    return { allowed: true, limit: dailyLimit, remaining: null, unlimited: true };
  }

  const today = todayUtcIso();
  const ipHash = await hashIpForDay(extractClientIp(request), today);
  const bucketKey = `rl:live:${today}:${ipHash}`;

  if (env.TELEMETRY_KV) {
    try {
      const raw = await env.TELEMETRY_KV.get(bucketKey);
      const used = raw ? Number.parseInt(raw, 10) || 0 : 0;
      if (used >= dailyLimit) {
        return { allowed: false, limit: dailyLimit, remaining: 0, unlimited: false };
      }
      await env.TELEMETRY_KV.put(bucketKey, String(used + 1), { expirationTtl: 90_000 });
      return {
        allowed: true,
        limit: dailyLimit,
        remaining: Math.max(0, dailyLimit - (used + 1)),
        unlimited: false
      };
    } catch {
      // Fall back cleanly to isolate memory bucket on KV hiccup
    }
  }

  const used = dailyLiveUrlBuckets.get(bucketKey) ?? 0;
  if (used >= dailyLimit) {
    return { allowed: false, limit: dailyLimit, remaining: 0, unlimited: false };
  }
  dailyLiveUrlBuckets.set(bucketKey, used + 1);
  return {
    allowed: true,
    limit: dailyLimit,
    remaining: Math.max(0, dailyLimit - (used + 1)),
    unlimited: false
  };
}

function track(ctx: ExecutionContextLike | undefined, p: Promise<unknown>): void {
  if (ctx?.waitUntil) {
    ctx.waitUntil(p);
  } else {
    void p;
  }
}

function withSecurityHeaders(response: Response, extraHeaders: Record<string, string> = {}): Response {
  const headers = new Headers(response.headers);
  headers.delete('X-Powered-By');
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  for (const [k, v] of Object.entries(extraHeaders)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function jsonResponse(
  payload: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  const res = new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
  return withSecurityHeaders(res);
}

async function hashIpForDay(ip: string, date: string): Promise<string> {
  const input = new TextEncoder().encode(`${date}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 8; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim();
  return 'anonymous';
}

async function resolveOptionalAuthTier(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch
): Promise<{ ok: true; tier: LicenseTier } | { ok: false; status: number; error: string }> {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) {
    return { ok: true, tier: 'free' };
  }
  const key = auth.slice(7).trim();
  if (!key) {
    return { ok: false, status: 401, error: 'Empty Bearer license key.' };
  }
  const result = await verifyPolarLicense(key, env.POLAR_ORGANIZATION_ID, fetchImpl);
  if (!result.valid || result.status !== 'granted') {
    return {
      ok: false,
      status: result.status === 'revoked' ? 403 : 401,
      error: result.status === 'revoked' ? 'License key revoked.' : 'Invalid Polar license key.'
    };
  }
  return { ok: true, tier: result.tier };
}

async function parseJsonBody<T>(request: Request, maxBytes = 600_000): Promise<T | null> {
  const cl = request.headers.get('content-length');
  if (cl && Number(cl) > maxBytes) return null;
  try {
    const text = await request.text();
    if (text.length > maxBytes) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function handleRequest(
  request: Request,
  env: Env = {},
  ctx?: ExecutionContextLike,
  deps: WorkerDeps = {}
): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return withSecurityHeaders(new Response(null, { status: 204 }), CORS_HEADERS);
  }

  // GET /api/v1/health
  if (method === 'GET' && path === '/api/v1/health') {
    const localRules = ALL_LOCAL_RULES.length;
    const liveRules = 8;
    return jsonResponse({
      ok: true,
      studio: PRODUCT_CONFIG.studio.name,
      service: PRODUCT_CONFIG.product.slug,
      version: PRODUCT_CONFIG.product.version,
      localRules,
      liveRules,
      totalRules: localRules + liveRules
    });
  }

  // GET /openapi.json
  if (method === 'GET' && path === '/openapi.json') {
    return jsonResponse(buildOpenApiSpec(PRODUCT_CONFIG.portalOrigin));
  }

  // GET /llms.txt
  if (method === 'GET' && path === '/llms.txt') {
    return withSecurityHeaders(
      new Response(buildLlmsTxt(PRODUCT_CONFIG.portalOrigin), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          ...CORS_HEADERS
        }
      })
    );
  }

  // GET /.well-known/mcp/server-card.json
  if (method === 'GET' && path === '/.well-known/mcp/server-card.json') {
    return jsonResponse(buildMcpServerCard(PRODUCT_CONFIG.portalOrigin));
  }

  // POST /mcp (Remote Streamable HTTP MCP)
  if (path === '/mcp') {
    if (method !== 'POST') {
      return jsonResponse(
        {
          ok: false,
          error: 'Method Not Allowed. Send MCP JSON-RPC 2.0 POST requests to /mcp.',
          serverCard: `${PRODUCT_CONFIG.portalOrigin}/.well-known/mcp/server-card.json`
        },
        405,
        { Allow: 'POST, OPTIONS' }
      );
    }
    const auth = await resolveOptionalAuthTier(request, env, fetchImpl);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status);
    }
    const body = await parseJsonBody<{
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    }>(request, PRODUCT_CONFIG.quotas.maxFileSizeBytes + 32_768);
    if (!body) {
      return jsonResponse(
        { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON-RPC payload.' } },
        400
      );
    }
    const mcpResult = await handleRemoteMcpRpc(body, {
      tier: auth.tier,
      fetchImpl,
      consumeLiveUrlQuota: () => consumeDailyLiveUrlQuota(request, env, auth.tier)
    });
    if (body.method === 'tools/call') {
      track(ctx, recordMetric(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, 'mcpCalls'));
    }
    return jsonResponse(mcpResult.payload, mcpResult.status);
  }

  // POST /api/v1/scan-url
  if (method === 'POST' && path === '/api/v1/scan-url') {
    const auth = await resolveOptionalAuthTier(request, env, fetchImpl);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status);
    }

    const body = await parseJsonBody<{ url?: unknown }>(request, 16_384);
    if (!body || typeof body.url !== 'string' || !body.url.trim()) {
      return jsonResponse({ ok: false, error: 'Missing required string field: url' }, 400);
    }

    const quota = await consumeDailyLiveUrlQuota(request, env, auth.tier);
    if (!quota.allowed) {
      return jsonResponse(
        {
          ok: false,
          error: `Free daily live URL check quota (${quota.limit}/day) reached. Upgrade to ${PRODUCT_CONFIG.pricing.proAgency.name} (${PRODUCT_CONFIG.pricing.proAgency.billingLabel}) for unlimited live checks.`,
          checkoutUrl: PRODUCT_CONFIG.pricing.proAgency.checkoutUrl,
          quota: { limit: quota.limit, remaining: 0, unlimited: false }
        },
        429
      );
    }

    const scanResult = await scanLiveUrl(body.url, {
      tier: auth.tier,
      fetchImpl
    });

    if (!scanResult.ok) {
      return jsonResponse({ ok: false, error: scanResult.error }, scanResult.status);
    }

    track(ctx, recordMetric(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, 'toolRuns'));

    return jsonResponse({
      ok: true,
      scannedOrigin: scanResult.scannedOrigin,
      report: scanResult.report,
      quota: {
        limit: quota.unlimited ? null : quota.limit,
        remaining: quota.remaining,
        unlimited: quota.unlimited
      }
    });
  }

  // POST /api/v1/scan-files
  if (method === 'POST' && path === '/api/v1/scan-files') {
    const auth = await resolveOptionalAuthTier(request, env, fetchImpl);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status);
    }

    const body = await parseJsonBody<{
      files?: unknown;
      includeCursorRules?: boolean;
    }>(request, PRODUCT_CONFIG.quotas.maxFileSizeBytes + 32_768);

    if (!body || !Array.isArray(body.files) || body.files.length === 0) {
      return jsonResponse({ ok: false, error: 'Provide a non-empty files array.' }, 400);
    }
    if (body.files.length > 20) {
      return jsonResponse({ ok: false, error: 'Maximum 20 files allowed per request.' }, 400);
    }

    let totalBytes = 0;
    const validFiles: ScanFileInput[] = [];
    for (const item of body.files) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as ScanFileInput).path !== 'string' ||
        typeof (item as ScanFileInput).content !== 'string'
      ) {
        return jsonResponse({ ok: false, error: 'Each file must have string path and content.' }, 400);
      }
      const f = item as ScanFileInput;
      totalBytes += f.content.length;
      if (totalBytes > PRODUCT_CONFIG.quotas.maxFileSizeBytes) {
        return jsonResponse(
          {
            ok: false,
            error: `Total payload exceeds ${PRODUCT_CONFIG.quotas.maxFileSizeBytes} byte limit.`
          },
          413
        );
      }
      validFiles.push({ path: f.path, content: f.content });
    }

    const report = scanFiles(validFiles, { tier: auth.tier });
    track(ctx, recordMetric(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, 'toolRuns'));

    return jsonResponse({
      ok: true,
      report,
      ...(body.includeCursorRules
        ? { cursorRules: formatCursorRulesForTier(generateCursorRules(report), auth.tier) }
        : {})
    });
  }

  // POST /api/v1/bill-shock
  if (method === 'POST' && path === '/api/v1/bill-shock') {
    const body = await parseJsonBody<{
      model?: string;
      requestsPerMinute?: number;
      inputTokens?: number;
      outputTokens?: number;
      multiplier?: number;
    }>(request, 16_384);

    if (!body) {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
    }

    const rpm =
      typeof body.requestsPerMinute === 'number' && Number.isFinite(body.requestsPerMinute)
        ? Math.min(100_000, Math.max(1, body.requestsPerMinute))
        : PRODUCT_CONFIG.quotas.defaultDdosRpm;
    const inputTokens =
      typeof body.inputTokens === 'number' && Number.isFinite(body.inputTokens)
        ? Math.min(2_000_000, Math.max(1, body.inputTokens))
        : undefined;
    const outputTokens =
      typeof body.outputTokens === 'number' && Number.isFinite(body.outputTokens)
        ? Math.min(2_000_000, Math.max(1, body.outputTokens))
        : undefined;
    const multiplier =
      typeof body.multiplier === 'number' && Number.isFinite(body.multiplier)
        ? Math.min(10, Math.max(0.1, body.multiplier))
        : undefined;

    const estimate = calculateBillShock(body.model, {
      requestsPerMinute: rpm,
      inputTokens,
      outputTokens,
      multiplier
    });

    track(ctx, recordMetric(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, 'toolRuns'));

    return jsonResponse({
      ok: true,
      estimate,
      models: MODEL_PRICING_TABLE
    });
  }

  // POST /api/v1/cursor-rules
  if (method === 'POST' && path === '/api/v1/cursor-rules') {
    const auth = await resolveOptionalAuthTier(request, env, fetchImpl);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status);
    }
    const body = await parseJsonBody<{ stack?: unknown }>(request, 16_384);
    const rawStack = Array.isArray(body?.stack)
      ? body.stack.filter((s): s is string => typeof s === 'string').slice(0, 20)
      : [];
    const output = formatCursorRulesForTier(generateCursorRules(rawStack), auth.tier);
    track(ctx, recordMetric(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, 'toolRuns'));
    return jsonResponse({
      ok: true,
      tierApplied: auth.tier,
      ...output,
      ...(output.gated
        ? {
            checkoutUrl: PRODUCT_CONFIG.pricing.launchPass.checkoutUrl,
            proCheckoutUrl: PRODUCT_CONFIG.pricing.proAgency.checkoutUrl
          }
        : {})
    });
  }

  // POST /api/v1/license/verify
  if (method === 'POST' && path === '/api/v1/license/verify') {
    const body = await parseJsonBody<{ key?: unknown }>(request, 8_192);
    if (!body || typeof body.key !== 'string' || !body.key.trim()) {
      return jsonResponse({ ok: false, valid: false, status: 'invalid', tier: 'free', error: 'Missing license key.' }, 400);
    }
    const res = await verifyPolarLicense(body.key, env.POLAR_ORGANIZATION_ID, fetchImpl);
    return jsonResponse(res, 200);
  }

  // POST /api/v1/telemetry/event
  if (method === 'POST' && path === '/api/v1/telemetry/event') {
    if (isLikelyBotUserAgent(request)) {
      return jsonResponse({ ok: true, recorded: false });
    }
    const body = await parseJsonBody<{ event?: unknown }>(request, 4_096);
    const metric = typeof body?.event === 'string' ? mapClientEventToMetric(body.event) : null;
    if (metric) {
      track(ctx, recordMetric(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, metric));
    }
    return jsonResponse({ ok: true, recorded: Boolean(metric) });
  }

  // GET /api/v1/telemetry/public-pulse
  if (method === 'GET' && path === '/api/v1/telemetry/public-pulse') {
    const daysParam = Number(url.searchParams.get('days') || 7);
    const pulse = await getPublicPulse(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, daysParam);
    return jsonResponse(pulse);
  }

  // Static HTML/CSS/JS Assets via ASSETS binding
  if ((method === 'GET' || method === 'HEAD') && env.ASSETS) {
    const assetResponse = await env.ASSETS.fetch(request);
    const ct = (assetResponse.headers.get('content-type') || '').toLowerCase();
    if (method === 'GET' && assetResponse.ok && ct.includes('text/html') && isLikelyHumanRequest(request)) {
      track(ctx, recordMetric(env.TELEMETRY_KV, PRODUCT_CONFIG.product.slug, 'humanViews'));
    }
    return withSecurityHeaders(assetResponse);
  }

  return jsonResponse({ ok: false, error: 'Not found' }, 404);
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
    return handleRequest(request, env, ctx);
  }
};
