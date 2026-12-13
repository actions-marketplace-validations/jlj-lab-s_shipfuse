/**
 * JLJ ShipFuse — Deterministic Scanner Orchestrator
 *
 * Pure ES2022 TypeScript. Accepts normalized in-memory ScanFileInput[], detects stack,
 * evaluates all registered rules, enforces defense-in-depth secret redaction on every
 * Finding, computes score/verdict/blast-radius, and applies Option-B tier gating.
 */

import { PRODUCT_CONFIG } from './config/product.js';
import { redactSnippet, redactText } from './redaction.js';
import { ALL_LOCAL_RULES } from './rules/registry.js';
import {
  applyTierGating,
  computeBlastRadius,
  computeCategorySummaries,
  computeScore,
  computeVerdict
} from './scoring.js';
import type {
  Finding,
  LicenseTier,
  RuleContext,
  ScanFileInput,
  ScanOptions,
  ScanReport
} from './types.js';

export function normalizePosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/**
 * Deterministic stack fingerprint from workspace files and contents.
 */
export function detectStack(files: readonly ScanFileInput[]): string[] {
  const stack = new Set<string>();

  for (const file of files) {
    const p = file.path.toLowerCase();
    const c = file.content;

    if (
      p.includes('next.config.') ||
      p.startsWith('app/') ||
      p.includes('/app/api/') ||
      p.includes('/pages/api/') ||
      /['"]next['"]|'use server'|'use client'/.test(c)
    ) {
      stack.add('nextjs');
    }
    if (p.includes('vite.config.') || /VITE_[A-Z0-9_]+|import\.meta\.env/.test(c)) {
      stack.add('vite');
    }
    if (
      p.includes('supabase') ||
      p.endsWith('.sql') && /\bENABLE ROW LEVEL SECURITY\b|\bCREATE POLICY\b|auth\.uid\(\)/i.test(c) ||
      /@supabase\/supabase-js|SUPABASE_SERVICE_ROLE_KEY|NEXT_PUBLIC_SUPABASE_URL/.test(c)
    ) {
      stack.add('supabase');
    }
    if (/\bstripe\b|stripe\.webhooks\.constructEvent|sk_live_|whsec_/i.test(c)) {
      stack.add('stripe');
    }
    if (/@polar-sh\/|api\.polar\.sh|polar_oat_|webhook-signature/i.test(c)) {
      stack.add('polar');
    }
    if (/from\s+['"]openai['"]|api\.openai\.com|chat\.completions\.create|gpt-4o|dall-e/i.test(c)) {
      stack.add('openai');
    }
    if (/from\s+['"]@anthropic-ai\/sdk['"]|api\.anthropic\.com|claude-/i.test(c)) {
      stack.add('anthropic');
    }
    if (/@google\/generative-ai|@google\/genai|generativelanguage\.googleapis\.com|gemini-/i.test(c)) {
      stack.add('gemini');
    }
    if (/from\s+['"]ai['"]|streamText|generateText/.test(c)) {
      stack.add('vercel-ai-sdk');
    }
    if (/from\s+['"]hono['"]|cloudflare\.config\.|wrangler\./i.test(c) || p.includes('cloudflare.config.')) {
      stack.add('cloudflare-workers');
    }
    if (p.endsWith('.mcp.json') || p.endsWith('/mcp.json') || p === 'mcp.json') {
      stack.add('mcp');
    }
    if (/react|useEffect\s*\(/i.test(c) && /\.(tsx|jsx)$/.test(p)) {
      stack.add('react');
    }
  }

  return [...stack].sort();
}

function sanitizeFinding(finding: Finding): Finding {
  return {
    ...finding,
    filePath: normalizePosixPath(finding.filePath),
    line: Math.max(1, Math.floor(finding.line || 1)),
    snippet: redactSnippet(finding.snippet),
    message: redactText(finding.message),
    fixPrompt: redactText(finding.fixPrompt),
    patchSnippet: finding.patchSnippet ? redactText(finding.patchSnippet) : undefined
  };
}

/**
 * Builds a complete, redacted, scored ScanReport from pre-computed findings (e.g. LIVE-* scans).
 */
export function buildReportFromFindings(params: {
  findings: readonly Finding[];
  filesScanned: number;
  detectedStack?: string[];
  tier?: LicenseTier;
  scannedAt?: string;
}): ScanReport {
  const tier: LicenseTier = params.tier ?? 'free';
  const sanitized = params.findings.map(sanitizeFinding);
  const gatedFindings = applyTierGating(sanitized, tier);
  const score = computeScore(gatedFindings);
  const verdict = computeVerdict(score, gatedFindings);
  const categories = computeCategorySummaries(gatedFindings);
  const blastRadius = computeBlastRadius(gatedFindings);

  return {
    schemaVersion: PRODUCT_CONFIG.product.schemaVersion,
    toolVersion: PRODUCT_CONFIG.product.version,
    scannedAt: params.scannedAt ?? new Date().toISOString(),
    filesScanned: params.filesScanned,
    score,
    verdict,
    blastRadius,
    categories,
    findings: gatedFindings,
    detectedStack: [...(params.detectedStack ?? [])].sort(),
    tierApplied: tier
  };
}

const IGNORE_FILE_RE = /(?:\/\/|--|#|\/\*)\s*shipfuse-ignore-file\b/i;
const IGNORE_NEXT_RE = /(?:\/\/|--|#|\/\*)\s*shipfuse-ignore-next-line\b([^\r\n*]*)/i;
const IGNORE_INLINE_RE = /(?:\/\/|--|#|\/\*)\s*shipfuse-ignore\b(?![-\w])([^\r\n*]*)/i;
const RULE_ID_TOKEN_RE = /\b(?:COST|SUPA|PAY|APP|LIVE)-\d{3}\b/gi;

function directiveMatchesRule(rest: string, ruleId: string): boolean {
  const tokens = rest.match(RULE_ID_TOKEN_RE);
  if (!tokens || tokens.length === 0) return true;
  const upperRule = ruleId.toUpperCase();
  return tokens.some((t) => t.toUpperCase() === upperRule);
}

function isSuppressedFinding(file: ScanFileInput | undefined, finding: Finding): boolean {
  if (!file) return false;
  const lines = file.content.split(/\r?\n/);
  const headLimit = Math.min(5, lines.length);
  for (let i = 0; i < headLimit; i += 1) {
    if (IGNORE_FILE_RE.test(lines[i])) return true;
  }

  const lineIdx = Math.max(0, Math.floor(finding.line || 1) - 1);
  const currentLine = lines[lineIdx] ?? '';
  const inlineMatch = IGNORE_INLINE_RE.exec(currentLine);
  if (inlineMatch && directiveMatchesRule(inlineMatch[1] ?? '', finding.ruleId)) {
    return true;
  }

  if (lineIdx > 0) {
    const prevLine = lines[lineIdx - 1] ?? '';
    const nextMatch = IGNORE_NEXT_RE.exec(prevLine);
    if (nextMatch && directiveMatchesRule(nextMatch[1] ?? '', finding.ruleId)) {
      return true;
    }
  }

  return false;
}

/**
 * Primary entry point: scans an array of workspace files and returns a deterministic ScanReport.
 */
export function scanFiles(rawFiles: readonly ScanFileInput[], options: ScanOptions = {}): ScanReport {
  const maxBytes = PRODUCT_CONFIG.quotas.maxFileSizeBytes;
  const normalizedFiles: ScanFileInput[] = [];
  const fileMap = new Map<string, ScanFileInput>();

  for (const file of rawFiles) {
    if (!file || typeof file.path !== 'string' || typeof file.content !== 'string') continue;
    const normPath = normalizePosixPath(file.path);
    const content = file.content.length > maxBytes ? file.content.slice(0, maxBytes) : file.content;
    const entry: ScanFileInput = { path: normPath, content };
    normalizedFiles.push(entry);
    fileMap.set(normPath, entry);
  }

  const detectedStack = detectStack(normalizedFiles);
  const ctx: RuleContext = {
    files: normalizedFiles,
    fileMap,
    detectedStack
  };

  const rules = options.rules ?? ALL_LOCAL_RULES;
  const collected: Finding[] = [];

  for (const rule of rules) {
    const hits = rule.evaluate(ctx);
    for (const hit of hits) {
      const targetFile = fileMap.get(normalizePosixPath(hit.filePath));
      if (isSuppressedFinding(targetFile, hit)) continue;
      collected.push(hit);
    }
  }

  if (options.extraFindings?.length) {
    collected.push(...options.extraFindings);
  }

  return buildReportFromFindings({
    findings: collected,
    filesScanned: normalizedFiles.length,
    detectedStack,
    tier: options.tier ?? 'free',
    scannedAt: options.scannedAt
  });
}
