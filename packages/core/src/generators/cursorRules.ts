/**
 * JLJ ShipFuse — Stack-Aware Cursor Rules (.cursor/rules/shipfuse.mdc) & CLAUDE.md Generator
 *
 * Pure ES2022 TypeScript. Zero external dependencies.
 */

import { PRODUCT_CONFIG, getPortalUrl, hasCursorRulesGenerator } from '../config/product.js';
import { redactText } from '../redaction.js';
import { buildUpgradeMessage } from '../scoring.js';
import type { CursorRulesOutput, LicenseTier, RuleCategory, ScanReport, TieredCursorRulesOutput } from '../types.js';

interface StackGuardrail {
  label: string;
  rules: readonly string[];
}

const STACK_GUARDRAILS: Record<string, StackGuardrail> = {
  nextjs: {
    label: 'Next.js App Router & Server Actions',
    rules: [
      'Authenticate and authorize inside every `"use server"` mutation and `/api/*` route using server-verified `getUser()` (never trust client-supplied `userId`).',
      'Never store secret tokens in `NEXT_PUBLIC_*` env vars or `"use client"` modules.',
      'Set `productionBrowserSourceMaps: false` in `next.config.*` for production builds.'
    ]
  },
  supabase: {
    label: 'Supabase & Postgres RLS',
    rules: [
      'Every `CREATE TABLE` in SQL migrations MUST be paired with `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and an explicit `auth.uid()` ownership policy.',
      'Never write `USING (true)` or `auth.role() = \'authenticated\'` without scoping rows to `auth.uid() = user_id`; include `WITH CHECK` on `INSERT`/`UPDATE` policies.',
      'Pin `SET search_path = public` on all `SECURITY DEFINER` Postgres functions.',
      'Use `supabase.auth.getUser()` (never `getSession()`) on the server, and keep `SUPABASE_SERVICE_ROLE_KEY` strictly server-side.'
    ]
  },
  stripe: {
    label: 'Stripe Billing & Webhooks',
    rules: [
      'Verify every Stripe webhook with `stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET!)` using `await req.text()` BEFORE `req.json()`.',
      'Deduplicate processed webhook `event.id` values in the database for idempotency.',
      'Never accept `price`, `amount`, `credits`, or `isPro` from client request bodies or `?success=true` query parameters.'
    ]
  },
  polar: {
    label: 'Polar Billing & License Keys',
    rules: [
      'Validate Polar webhooks cryptographically using raw request body (`validateEvent` or HMAC SHA-256 `timingSafeEqual`) before granting access.',
      'Store `POLAR_ACCESS_TOKEN` and `POLAR_WEBHOOK_SECRET` strictly in server environment variables.'
    ]
  },
  openai: {
    label: 'OpenAI Cost & Abuse Guardrails',
    rules: [
      'Protect every OpenAI API route with per-user/IP rate limiting (`429`), verified auth, input length limits, and explicit `max_tokens` / `max_completion_tokens`.',
      'Gate flagship models (`gpt-4o`, `o1`, `o3`) behind paid/authenticated entitlements and cap retry loops at `<= 3`.'
    ]
  },
  anthropic: {
    label: 'Anthropic Claude Cost & Abuse Guardrails',
    rules: [
      'Require verified auth, rate limiting, and explicit `max_tokens` on every `messages.create` / streaming route.',
      'Bound streaming handlers with `maxDuration` and `AbortSignal.timeout`.'
    ]
  },
  gemini: {
    label: 'Google Gemini Cost & Abuse Guardrails',
    rules: [
      'Never expose `AIza...` keys or call `generativelanguage.googleapis.com` directly from unauthenticated browser code without App Check / server proxy.',
      'Always set `maxOutputTokens` and enforce server-side rate limits.'
    ]
  },
  'vercel-ai-sdk': {
    label: 'Vercel AI SDK Streaming Routes',
    rules: [
      'Set `maxOutputTokens`, `maxDuration`, `abortSignal`, auth check, and rate limit on all `streamText` / `generateText` routes.'
    ]
  },
  mcp: {
    label: 'MCP Server Configuration (.mcp.json)',
    rules: [
      'Pin every `npx -y <package>@<exact-version>` in `.mcp.json` and use `https://` remote URLs only.',
      'Never embed raw API tokens inside `.mcp.json`, `.cursor/rules/*`, or `CLAUDE.md`; reference `${ENV_VAR}` placeholders.'
    ]
  },
  vite: {
    label: 'Vite Client Bundle Hygiene',
    rules: [
      'Keep secrets out of `VITE_*` variables (they are inlined into public JS bundles).',
      'Set `build.sourcemap: false` for production builds.'
    ]
  },
  'cloudflare-workers': {
    label: 'Cloudflare Workers Edge Security',
    rules: [
      'Validate SSRF boundaries on outbound fetches (block localhost, loopback, RFC1918, and `169.254.169.254`), enforce strict CSP/HSTS headers, and rate-limit expensive routes.'
    ]
  }
};

function isScanReport(input: ScanReport | string[]): input is ScanReport {
  return !Array.isArray(input);
}

function normalizeStack(stack: readonly string[]): string[] {
  return [...new Set(stack.map((s) => s.trim().toLowerCase()).filter(Boolean))].sort();
}

function buildActiveAlertsSection(report: ScanReport): string[] {
  const alertLines: string[] = [];
  const categories: RuleCategory[] = ['COST', 'SUPA', 'PAY', 'APP', 'LIVE'];

  for (const cat of categories) {
    const summary = report.categories[cat];
    if (!summary || summary.status === 'SAFE') continue;
    alertLines.push(
      `- **${cat} (${summary.status})**: ${summary.critical} CRITICAL, ${summary.high} HIGH, ${summary.medium} MEDIUM`
    );
  }

  const topRules = [...new Set(report.findings.map((f) => `${f.ruleId} (${f.filePath}:${f.line})`))].slice(0, 8);
  if (topRules.length > 0) {
    alertLines.push(`- **Priority open findings:** ${topRules.join('; ')}`);
  }

  return alertLines;
}

/**
 * Generates stack-aware `.cursor/rules/shipfuse.mdc` and `CLAUDE.md` security guardrails.
 */
export function generateCursorRules(input: ScanReport | string[]): CursorRulesOutput {
  const report = isScanReport(input) ? input : null;
  const rawStack = isScanReport(input) ? input.detectedStack : input;
  const detectedStack = normalizeStack(rawStack);
  const activeAlerts = report ? buildActiveAlertsSection(report) : [];
  const portalUrl = getPortalUrl('/');

  const cursorLines: string[] = [
    '---',
    `description: ${PRODUCT_CONFIG.product.name} pre-launch security, billing, RLS, and AI bill-shock guardrails`,
    'globs:',
    '  - "**/*.ts"',
    '  - "**/*.tsx"',
    '  - "**/*.js"',
    '  - "**/*.jsx"',
    '  - "**/*.sql"',
    '  - ".mcp.json"',
    'alwaysApply: true',
    '---',
    '',
    `# ${PRODUCT_CONFIG.product.name} — Pre-Launch Circuit Breaker Rules`,
    '',
    '## Universal Non-Negotiable Invariants',
    '- **Zero Hardcoded Secrets:** Never write API keys, webhook secrets, database credentials, or service-role JWTs in source files, `.cursorrules`, `CLAUDE.md`, or client `NEXT_PUBLIC_*`/`VITE_*` env vars.',
    '- **Fail-Closed Auth & Billing:** Never trust client-supplied `userId`, `customerId`, `price`, `amount`, `credits`, or `isPro`. Derive identity from server-verified sessions and prices from server catalogs.',
    '- **Parameterized Queries & Safe CORS:** Never interpolate user input into raw SQL template strings or combine `Access-Control-Allow-Origin: *` with `Access-Control-Allow-Credentials: true`.'
  ];

  const claudeLines: string[] = [
    `# ${PRODUCT_CONFIG.product.name} Guardrails (CLAUDE.md)`,
    '',
    `Generated by ${PRODUCT_CONFIG.product.name} (${portalUrl}) for stack: ${detectedStack.length ? detectedStack.join(', ') : 'general'}.`,
    '',
    '## Core Security Rules',
    '- Never hardcode secrets, tokens, or `SUPABASE_SERVICE_ROLE_KEY` in client bundles or prompt/config files.',
    '- Always enforce authentication, authorization, and rate limiting before calling LLM/media APIs or mutating DB/billing state.'
  ];

  for (const tech of detectedStack) {
    const guardrail = STACK_GUARDRAILS[tech];
    if (!guardrail) continue;

    cursorLines.push('', `## ${guardrail.label}`);
    claudeLines.push('', `## ${guardrail.label}`);

    for (const rule of guardrail.rules) {
      cursorLines.push(`- ${rule}`);
      claudeLines.push(`- ${rule}`);
    }
  }

  if (activeAlerts.length > 0) {
    cursorLines.push('', '## Active Pre-Launch Fuse Alerts (Fix Before Shipping)', ...activeAlerts);
    claudeLines.push('', '## Active Pre-Launch Fuse Alerts', ...activeAlerts);
  }

  return {
    cursorMdc: redactText(cursorLines.join('\n')),
    claudeMd: redactText(claudeLines.join('\n')),
    detectedStack
  };
}

function truncateRulesDocument(markdown: string, maxRuleBullets: number, upgradeMessage: string): {
  text: string;
  lockedCount: number;
} {
  const lines = markdown.split('\n');
  const kept: string[] = [];
  let seenBullets = 0;
  let lockedCount = 0;
  let inFrontmatter = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i === 0 && line.trim() === '---') {
      inFrontmatter = true;
      kept.push(line);
      continue;
    }
    if (inFrontmatter) {
      kept.push(line);
      if (line.trim() === '---') {
        inFrontmatter = false;
      }
      continue;
    }

    const isRuleBullet = line.startsWith('- ');
    if (isRuleBullet) {
      if (seenBullets < maxRuleBullets) {
        seenBullets += 1;
        kept.push(line);
      } else {
        lockedCount += 1;
      }
      continue;
    }

    if (seenBullets < maxRuleBullets) {
      kept.push(line);
    }
  }

  if (lockedCount > 0) {
    kept.push(
      '',
      `# [${lockedCount} additional stack-specific guardrails locked on ${PRODUCT_CONFIG.pricing.free.name}]`,
      ...upgradeMessage.split('\n').map((l) => `# ${l}`)
    );
  }

  return {
    text: redactText(kept.join('\n')),
    lockedCount
  };
}

/**
 * Enforces Option-B tier gating on `.cursor/rules/shipfuse.mdc` and `CLAUDE.md` consistently
 * across Web Portal, CLI `--preview`, and IDE extension.
 */
export function formatCursorRulesForTier(
  output: CursorRulesOutput,
  tier: LicenseTier
): TieredCursorRulesOutput {
  if (hasCursorRulesGenerator(tier)) {
    return {
      ...output,
      gated: false,
      lockedRulesCount: 0
    };
  }

  const maxBullets = PRODUCT_CONFIG.pricing.free.freeCursorRulesPreviewRules;
  const upgradeMessage = buildUpgradeMessage('CURSOR-RULES');
  const mdcPreview = truncateRulesDocument(output.cursorMdc, maxBullets, upgradeMessage);
  const claudePreview = truncateRulesDocument(output.claudeMd, maxBullets, upgradeMessage);

  return {
    cursorMdc: mdcPreview.text,
    claudeMd: claudePreview.text,
    detectedStack: output.detectedStack,
    gated: true,
    lockedRulesCount: Math.max(mdcPreview.lockedCount, claudePreview.lockedCount),
    upgradeMessage
  };
}
