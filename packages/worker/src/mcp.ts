/**
 * JLJ ShipFuse — Remote Streamable HTTP MCP Server (`/mcp` & `/.well-known/mcp/server-card.json`)
 *
 * Pure ES2022 JSON-RPC 2.0 handler with 0 external runtime dependencies.
 * Reuses @jlj-lab/shipfuse-core and SSRF-safe liveScanner with strict secret redaction.
 */

import {
  PRODUCT_CONFIG,
  calculateBillShock,
  redactText,
  scanFiles,
  type LicenseTier,
  type ScanFileInput
} from '@jlj-lab/shipfuse-core';
import { scanLiveUrl } from './liveScanner.js';

export const REMOTE_MCP_TOOLS = [
  {
    name: 'shipfuse_audit_snippet',
    description:
      'Audit 1 to 20 source/SQL/config files against 37 deterministic pre-launch rules (AI bill-shock $/hr, Supabase RLS, Stripe/Polar webhooks, Next.js auth & secrets). Zero payload retention.',
    inputSchema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          items: {
            type: 'object',
            required: ['path', 'content'],
            properties: {
              path: { type: 'string', description: 'Relative POSIX path (e.g. supabase/migrations/001.sql)' },
              content: { type: 'string', description: 'UTF-8 source content' }
            },
            additionalProperties: false
          }
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'shipfuse_bill_shock',
    description:
      'Calculate worst-case hourly, daily, and 30-day API abuse cost ($/hr) for an unthrottled OpenAI, Anthropic, Gemini, Replicate, fal.ai, or ElevenLabs endpoint.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID (e.g. gpt-4o, claude-3-5-sonnet, gemini-2.5-pro, flux-pro)' },
        requestsPerMinute: { type: 'number', description: 'Simulated abuse RPM (default 100)' },
        inputTokens: { type: 'number', description: 'Average input tokens per request' },
        outputTokens: { type: 'number', description: 'Average output tokens per request' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'shipfuse_scan_live_url',
    description:
      'Run passive read-only SSRF-protected Black-Box checks (LIVE-001..LIVE-008) against a public deployed https:// URL.',
    inputSchema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'Public https:// origin URL to inspect passively.' }
      },
      additionalProperties: false
    }
  }
] as const;

export function buildMcpServerCard(origin: string = PRODUCT_CONFIG.portalOrigin) {
  return {
    serverInfo: {
      name: 'jlj-shipfuse',
      title: `${PRODUCT_CONFIG.product.name} — Pre-Launch Circuit Breaker MCP`,
      version: PRODUCT_CONFIG.product.version,
      description: PRODUCT_CONFIG.product.tagline,
      websiteUrl: origin
    },
    transport: {
      type: 'streamable-http',
      endpoint: `${origin.replace(/\/+$/, '')}/mcp`
    },
    authentication: {
      required: false,
      optionalBearer: {
        scheme: 'Bearer',
        description: `Optional Polar.sh license key (${PRODUCT_CONFIG.polar.launchPass.keyPrefix}-* or ${PRODUCT_CONFIG.polar.proAgency.keyPrefix}-*) to unlock all AI fix prompts and unlimited live scans.`
      }
    },
    capabilities: {
      tools: { listChanged: false }
    },
    tools: REMOTE_MCP_TOOLS
  };
}

export interface RemoteMcpContext {
  tier: LicenseTier;
  fetchImpl: typeof fetch;
  consumeLiveUrlQuota?: () => Promise<{ allowed: boolean; limit: number; remaining: number | null; unlimited: boolean }>;
}

function mcpText(payload: unknown, isError = false) {
  return {
    content: [{ type: 'text', text: redactText(JSON.stringify(payload, null, 2)) }],
    ...(isError ? { isError: true } : {})
  };
}

export async function handleRemoteMcpRpc(
  body: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> },
  ctx: RemoteMcpContext
): Promise<{ status: number; payload: unknown }> {
  const id = body.id ?? null;
  const method = body.method;

  if (!method || typeof method !== 'string') {
    return {
      status: 400,
      payload: { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid JSON-RPC request: missing method.' } }
    };
  }

  if (method.startsWith('notifications/')) {
    return { status: 202, payload: { ok: true } };
  }

  if (method === 'initialize') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'jlj-shipfuse',
            version: PRODUCT_CONFIG.product.version
          }
        }
      }
    };
  }

  if (method === 'ping') {
    return { status: 200, payload: { jsonrpc: '2.0', id, result: {} } };
  }

  if (method === 'tools/list') {
    return {
      status: 200,
      payload: { jsonrpc: '2.0', id, result: { tools: REMOTE_MCP_TOOLS } }
    };
  }

  if (method === 'tools/call') {
    const params = (body.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
    const toolName = params.name;
    const args = (params.arguments ?? {}) as Record<string, unknown>;

    if (toolName === 'shipfuse_audit_snippet') {
      const rawFiles = args.files;
      if (!Array.isArray(rawFiles) || rawFiles.length === 0 || rawFiles.length > 20) {
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: mcpText({ ok: false, error: 'Provide between 1 and 20 files with path and content.' }, true)
          }
        };
      }
      const validFiles: ScanFileInput[] = [];
      let totalBytes = 0;
      for (const item of rawFiles) {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as ScanFileInput).path !== 'string' ||
          typeof (item as ScanFileInput).content !== 'string'
        ) {
          return {
            status: 200,
            payload: {
              jsonrpc: '2.0',
              id,
              result: mcpText({ ok: false, error: 'Each file must have string path and content.' }, true)
            }
          };
        }
        const f = item as ScanFileInput;
        totalBytes += f.content.length;
        if (totalBytes > PRODUCT_CONFIG.quotas.maxFileSizeBytes) {
          return {
            status: 200,
            payload: {
              jsonrpc: '2.0',
              id,
              result: mcpText({ ok: false, error: 'Total file payload exceeds 512 KB limit.' }, true)
            }
          };
        }
        validFiles.push({ path: f.path, content: f.content });
      }
      const report = scanFiles(validFiles, { tier: ctx.tier });
      return {
        status: 200,
        payload: { jsonrpc: '2.0', id, result: mcpText({ ok: true, report }) }
      };
    }

    if (toolName === 'shipfuse_bill_shock') {
      const rpm =
        typeof args.requestsPerMinute === 'number' && Number.isFinite(args.requestsPerMinute)
          ? Math.min(100_000, Math.max(1, args.requestsPerMinute))
          : PRODUCT_CONFIG.quotas.defaultDdosRpm;
      const estimate = calculateBillShock(typeof args.model === 'string' ? args.model : undefined, {
        requestsPerMinute: rpm,
        inputTokens: typeof args.inputTokens === 'number' ? Math.min(2_000_000, Math.max(1, args.inputTokens)) : undefined,
        outputTokens: typeof args.outputTokens === 'number' ? Math.min(2_000_000, Math.max(1, args.outputTokens)) : undefined
      });
      return {
        status: 200,
        payload: { jsonrpc: '2.0', id, result: mcpText({ ok: true, estimate }) }
      };
    }

    if (toolName === 'shipfuse_scan_live_url') {
      const targetUrl = typeof args.url === 'string' ? args.url.trim() : '';
      if (!targetUrl) {
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: mcpText({ ok: false, error: 'Missing required https:// url.' }, true)
          }
        };
      }
      if (ctx.consumeLiveUrlQuota) {
        const quota = await ctx.consumeLiveUrlQuota();
        if (!quota.allowed) {
          return {
            status: 200,
            payload: {
              jsonrpc: '2.0',
              id,
              result: mcpText(
                {
                  ok: false,
                  error: `Free daily live URL check quota (${quota.limit}/day) reached. Upgrade to ${PRODUCT_CONFIG.pricing.proAgency.name} (${PRODUCT_CONFIG.pricing.proAgency.billingLabel}) for unlimited live checks.`,
                  checkoutUrl: PRODUCT_CONFIG.pricing.proAgency.checkoutUrl
                },
                true
              )
            }
          };
        }
      }
      const scanResult = await scanLiveUrl(targetUrl, { tier: ctx.tier, fetchImpl: ctx.fetchImpl });
      if (!scanResult.ok) {
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: mcpText({ ok: false, error: scanResult.error }, true)
          }
        };
      }
      return {
        status: 200,
        payload: {
          jsonrpc: '2.0',
          id,
          result: mcpText({ ok: true, scannedOrigin: scanResult.scannedOrigin, report: scanResult.report })
        }
      };
    }

    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown MCP tool: ${String(toolName)}` }
      }
    };
  }

  return {
    status: 200,
    payload: {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` }
    }
  };
}
