/**
 * JLJ ShipFuse — Zero-Dependency Local MCP Server (`npx shipfuse mcp`, stdio JSON-RPC 2.0)
 *
 * Allows AI coding agents (Cursor, Windsurf, Claude Code, Antigravity) to audit local
 * workspaces and code snippets 100% offline with zero silent telemetry, plus explicit
 * opt-in Live URL Black-Box scanning.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  PRODUCT_CONFIG,
  getScanUrlApiEndpoint,
  redactText,
  scanFiles,
  type ScanFileInput
} from '@jlj-lab/shipfuse-core';
import { walkWorkspaceFiles } from './fsWalker.js';
import { readStoredLicense } from './license.js';

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface McpServerDeps {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
}

export const MCP_LOCAL_TOOLS = [
  {
    name: 'shipfuse_scan_workspace',
    description:
      'Run JLJ ShipFuse deterministic 37-rule pre-launch audit (AI bill-shock $/hr, Supabase RLS, Stripe/Polar webhooks, auth & secrets) locally offline with zero telemetry and automatic secret redaction.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Workspace directory path to scan (defaults to current working directory).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'shipfuse_scan_snippet',
    description:
      'Audit 1 to 20 in-memory source files (SQL migrations, Next.js routes, Stripe webhooks, .mcp.json) deterministically before saving or shipping.',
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
              path: { type: 'string', description: 'Relative POSIX file path (e.g. supabase/migrations/001.sql)' },
              content: { type: 'string', description: 'UTF-8 file contents to audit' }
            },
            additionalProperties: false
          }
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'shipfuse_scan_live_url',
    description:
      'Explicitly run passive SSRF-protected Black-Box checks (LIVE-001..LIVE-008) against a deployed public https:// URL via JLJ ShipFuse Edge Scanner.',
    inputSchema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: {
          type: 'string',
          description: 'Public deployed https:// URL to inspect passively.'
        }
      },
      additionalProperties: false
    }
  }
] as const;

function okToolResult(payload: unknown, isError = false) {
  return {
    content: [{ type: 'text', text: redactText(JSON.stringify(payload, null, 2)) }],
    ...(isError ? { isError: true } : {})
  };
}

export async function handleMcpJsonRpc(
  req: JsonRpcRequest,
  deps: McpServerDeps = {}
): Promise<JsonRpcResponse | null> {
  const id = req.id ?? null;
  const method = req.method;

  if (!method || typeof method !== 'string') {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC request: missing method.' }
    };
  }

  // Notifications carry no id and expect no response
  if (method.startsWith('notifications/') && req.id === undefined) {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: {
          name: 'jlj-shipfuse',
          version: PRODUCT_CONFIG.product.version
        }
      }
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_LOCAL_TOOLS }
    };
  }

  if (method === 'tools/call') {
    const params = (req.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
    const toolName = params.name;
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    const cwd = deps.cwd ?? process.cwd();
    const env = deps.env ?? process.env;
    const fetchImpl = deps.fetch ?? fetch;
    const stored = readStoredLicense(env);

    if (toolName === 'shipfuse_scan_workspace') {
      const rawDir = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : '.';
      const targetDir = path.resolve(cwd, rawDir);
      if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
        return {
          jsonrpc: '2.0',
          id,
          result: okToolResult({ ok: false, error: `Directory not found: ${rawDir}` }, true)
        };
      }
      const files = walkWorkspaceFiles(targetDir);
      const report = scanFiles(files, { tier: stored.tier });
      return {
        jsonrpc: '2.0',
        id,
        result: okToolResult({ ok: true, scannedDir: path.basename(targetDir), report })
      };
    }

    if (toolName === 'shipfuse_scan_snippet') {
      const rawFiles = args.files;
      if (!Array.isArray(rawFiles) || rawFiles.length === 0 || rawFiles.length > 20) {
        return {
          jsonrpc: '2.0',
          id,
          result: okToolResult({ ok: false, error: 'Provide between 1 and 20 files with string path and content.' }, true)
        };
      }
      const validFiles: ScanFileInput[] = [];
      for (const item of rawFiles) {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as ScanFileInput).path !== 'string' ||
          typeof (item as ScanFileInput).content !== 'string'
        ) {
          return {
            jsonrpc: '2.0',
            id,
            result: okToolResult({ ok: false, error: 'Each file must contain string path and content.' }, true)
          };
        }
        validFiles.push({ path: (item as ScanFileInput).path, content: (item as ScanFileInput).content });
      }
      const report = scanFiles(validFiles, { tier: stored.tier });
      return {
        jsonrpc: '2.0',
        id,
        result: okToolResult({ ok: true, report })
      };
    }

    if (toolName === 'shipfuse_scan_live_url') {
      const targetUrl = typeof args.url === 'string' ? args.url.trim() : '';
      if (!targetUrl.startsWith('https://')) {
        return {
          jsonrpc: '2.0',
          id,
          result: okToolResult({ ok: false, error: 'Provide a public https:// URL.' }, true)
        };
      }
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (stored.key) headers.Authorization = `Bearer ${stored.key}`;
        const res = await fetchImpl(getScanUrlApiEndpoint(), {
          method: 'POST',
          headers,
          body: JSON.stringify({ url: targetUrl })
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        return {
          jsonrpc: '2.0',
          id,
          result: okToolResult(data, !res.ok)
        };
      } catch (err) {
        return {
          jsonrpc: '2.0',
          id,
          result: okToolResult(
            { ok: false, error: err instanceof Error ? err.message : String(err) },
            true
          )
        };
      }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unknown MCP tool: ${String(toolName)}` }
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` }
  };
}

export async function startStdioMcpServer(deps: McpServerDeps = {}): Promise<number> {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity
  });

  for await (const rawLine of rl) {
    const line = rawLine.trim();
    if (!line) continue;
    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(line) as JsonRpcRequest;
    } catch {
      const parseErr: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON.' }
      };
      process.stdout.write(`${JSON.stringify(parseErr)}\n`);
      continue;
    }

    const response = await handleMcpJsonRpc(parsed, deps);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  }

  return 0;
}
