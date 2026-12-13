/**
 * JLJ ShipFuse — OpenAPI 3.0.3 Specification & llms.txt Discovery
 * SSoT: Version, origin, pricing, and checkout URLs come strictly from PRODUCT_CONFIG.
 */

import { ALL_LOCAL_RULES, PRODUCT_CONFIG } from '@jlj-lab/shipfuse-core';

export function buildOpenApiSpec(origin: string = PRODUCT_CONFIG.portalOrigin) {
  const { product, studio, pricing, quotas, marketplace } = PRODUCT_CONFIG;
  const totalRules = ALL_LOCAL_RULES.length + 8;

  return {
    openapi: '3.0.3',
    info: {
      title: `${product.name} — Pre-Launch Circuit Breaker & Live URL Scanner API`,
      version: product.version,
      description: `${product.tagline} Operates ${ALL_LOCAL_RULES.length} local static rules + 8 passive SSRF-safe live URL rules (${totalRules} total). Zero payload retention.`,
      contact: {
        name: studio.name,
        url: origin
      },
      license: {
        name: 'MIT / Zero Payload Retention',
        url: `${origin}/terms/`
      },
      'x-pricing': {
        free: {
          name: pricing.free.name,
          label: pricing.free.billingLabel,
          freeFixPrompts: pricing.free.freeFixPrompts,
          dailyLiveUrlChecks: pricing.free.dailyLiveUrlChecks
        },
        launchPass: {
          name: pricing.launchPass.name,
          label: pricing.launchPass.billingLabel,
          priceUsd: pricing.launchPass.priceUsd,
          checkoutUrl: pricing.launchPass.checkoutUrl
        },
        proAgency: {
          name: pricing.proAgency.name,
          label: pricing.proAgency.billingLabel,
          priceUsd: pricing.proAgency.priceUsd,
          checkoutUrl: pricing.proAgency.checkoutUrl
        }
      }
    },
    externalDocs: {
      description: 'CLI, GitHub Action & VS Code / Open VSX Extension',
      url: marketplace.githubUrl
    },
    servers: [
      {
        url: origin,
        description: `${product.name} Production Edge (Cloudflare Workers)`
      }
    ],
    components: {
      securitySchemes: {
        PolarBearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: `Optional Polar.sh license key (${PRODUCT_CONFIG.polar.launchPass.keyPrefix}-* or ${PRODUCT_CONFIG.polar.proAgency.keyPrefix}-*) for unlimited prompts and live URL checks.`
        }
      }
    },
    paths: {
      '/api/v1/health': {
        get: {
          operationId: 'getHealth',
          summary: 'Service health and rule pack counts',
          responses: {
            '200': {
              description: 'Healthy edge service metadata',
              content: {
                'application/json': {
                  example: {
                    ok: true,
                    studio: studio.name,
                    service: product.slug,
                    version: product.version,
                    localRules: ALL_LOCAL_RULES.length,
                    liveRules: 8,
                    totalRules
                  }
                }
              }
            }
          }
        }
      },
      '/api/v1/scan-url': {
        post: {
          operationId: 'scanLiveUrl',
          summary: `Passive read-only black-box scan (LIVE-001..LIVE-008) with SSRF protection (free quota: ${pricing.free.dailyLiveUrlChecks}/day; unlimited on ${pricing.proAgency.name})`,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['url'],
                  properties: {
                    url: { type: 'string', format: 'uri', example: 'https://example.com' }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Deterministic ScanReport with redacted snippets' },
            '400': { description: 'Invalid or SSRF-blocked target URL' },
            '429': { description: 'Free daily live URL check quota exceeded' }
          }
        }
      },
      '/api/v1/scan-files': {
        post: {
          operationId: 'scanFiles',
          summary: `Scan up to 20 source/SQL/config files (max ${quotas.maxFileSizeBytes} bytes total) against ${ALL_LOCAL_RULES.length} deterministic rules`,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['files'],
                  properties: {
                    files: {
                      type: 'array',
                      maxItems: 20,
                      items: {
                        type: 'object',
                        required: ['path', 'content'],
                        properties: {
                          path: { type: 'string' },
                          content: { type: 'string' }
                        }
                      }
                    },
                    includeCursorRules: { type: 'boolean' }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Deterministic ScanReport' }
          }
        }
      },
      '/api/v1/bill-shock': {
        post: {
          operationId: 'calculateBillShock',
          summary: 'Estimate worst-case $/hr and $/day AI API abuse cost from SSoT model pricing table',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    model: { type: 'string', example: 'gpt-4o' },
                    requestsPerMinute: { type: 'number', example: quotas.defaultDdosRpm },
                    inputTokens: { type: 'number', example: 1500 },
                    outputTokens: { type: 'number', example: 2000 }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Bill-shock calculation and model pricing table' }
          }
        }
      },
      '/api/v1/cursor-rules': {
        post: {
          operationId: 'generateCursorRules',
          summary: 'Generate stack-aware .cursor/rules/shipfuse.mdc and CLAUDE.md guardrails',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['stack'],
                  properties: {
                    stack: { type: 'array', items: { type: 'string' } }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Generated Cursor MDC and CLAUDE.md text' }
          }
        }
      },
      '/api/v1/license/verify': {
        post: {
          operationId: 'verifyLicense',
          summary: 'Verify a Polar.sh ShipFuse license key',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['key'],
                  properties: {
                    key: { type: 'string' }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'License verification response' }
          }
        }
      },
      '/api/v1/telemetry/public-pulse': {
        get: {
          operationId: 'getPublicPulse',
          summary: 'Privacy-safe aggregate daily usage counts (zero IPs or PII)',
          responses: {
            '200': { description: '7-day aggregate pulse metrics' }
          }
        }
      },
      '/mcp': {
        post: {
          operationId: 'mcpJsonRpc',
          summary: 'Remote Streamable HTTP MCP JSON-RPC 2.0 endpoint (shipfuse_audit_snippet, shipfuse_bill_shock, shipfuse_scan_live_url)',
          responses: {
            '200': { description: 'MCP JSON-RPC 2.0 response' }
          }
        }
      },
      '/.well-known/mcp/server-card.json': {
        get: {
          operationId: 'getMcpServerCard',
          summary: 'MCP server discovery metadata card',
          responses: {
            '200': { description: 'MCP Server Card JSON' }
          }
        }
      }
    }
  };
}

export function buildLlmsTxt(origin: string = PRODUCT_CONFIG.portalOrigin): string {
  const { product, studio, pricing, marketplace } = PRODUCT_CONFIG;
  const totalRules = ALL_LOCAL_RULES.length + 8;

  return [
    `# ${product.name} (${studio.name})`,
    ``,
    `> ${product.tagline}`,
    ``,
    `- Version: ${product.version}`,
    `- Portal: ${origin}`,
    `- OpenAPI Spec: ${origin}/openapi.json`,
    `- Remote MCP Endpoint: ${origin}/mcp (Server Card: ${origin}/.well-known/mcp/server-card.json)`,
    `- Local MCP Server (Cursor/Claude/Antigravity): npx ${product.npmPackage} mcp`,
    `- Rule Catalog (${totalRules} rules = ${ALL_LOCAL_RULES.length} local + 8 live): ${origin}/rules/`,
    `- CLI: npx ${product.npmPackage} scan`,
    `- IDE Extension: ${marketplace.openVsxUrl}`,
    ``,
    `## Pricing (Option B)`,
    `- ${pricing.free.name}: ${pricing.free.billingLabel} (${pricing.free.freeFixPrompts} free AI fix prompt, ${pricing.free.dailyLiveUrlChecks} live URL checks/day)`,
    `- ${pricing.launchPass.name}: ${pricing.launchPass.billingLabel} — ${pricing.launchPass.checkoutUrl}`,
    `- ${pricing.proAgency.name}: ${pricing.proAgency.billingLabel} — ${pricing.proAgency.checkoutUrl}`,
    ``,
    `## Free Interactive Micro-Tools`,
    `- Live URL Black-Box Scanner: ${origin}/`,
    `- Supabase RLS Auditor: ${origin}/tools/supabase-rls-auditor/`,
    `- AI Bill-Shock Calculator: ${origin}/tools/ai-bill-shock-calculator/`,
    `- Stripe Webhook Checker: ${origin}/tools/stripe-webhook-checker/`,
    `- Secret Leak Redactor: ${origin}/tools/secret-leak-redactor/`,
    `- Cursor Rules & CLAUDE.md Generator: ${origin}/tools/cursor-rules-generator/`,
    `- Next.js Server Action Auditor: ${origin}/tools/nextjs-action-auditor/`,
    ``,
    `## API Endpoints`,
    `- GET ${origin}/api/v1/health`,
    `- POST ${origin}/api/v1/scan-url`,
    `- POST ${origin}/api/v1/scan-files`,
    `- POST ${origin}/api/v1/bill-shock`,
    `- POST ${origin}/api/v1/cursor-rules`,
    `- POST ${origin}/api/v1/license/verify`,
    `- GET ${origin}/api/v1/telemetry/public-pulse`
  ].join('\n');
}
