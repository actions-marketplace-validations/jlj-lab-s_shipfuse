/**
 * JLJ ShipFuse — Pack 1: AI Bill-Shock & DDoS Fuses (COST-001..COST-009)
 *
 * Pure ES2022 TypeScript, zero external dependencies, no Node fs.
 * Every snippet is passed through redactSnippet() before returning.
 */

import { calculateBillShock, detectModelHintFromCode } from '../config/pricing-models.js';
import { redactSnippet } from '../redaction.js';
import type { Finding, RuleContext, RuleDefinition, ScanFileInput } from '../types.js';

const JS_TS_EXT_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/i;
const DOC_OR_SQL_EXT_RE = /\.(?:md|mdx|txt|sql)$/i;

const RATE_LIMIT_GUARD_RE =
  /\b(?:ratelimit|Ratelimit|rateLimiter|checkRateLimit|rateLimit|throttle|upstash|slidingWindow|fixedWindow|tokenBucket)\b|\.limit\s*\(|status\s*[:=]\s*429\b|,\s*429\s*\)/;

const AUTH_GUARD_RE =
  /\b(?:getUser|requireUser|currentUser|getAuth|auth\s*\(|getServerSession|getSession|verifyJwt|verifyToken|jwtVerify|requireAuth|authenticate|withAuth|validateSession)\b|headers(?:\.get)?\s*\(\s*['"`](?:authorization|x-api-key|x-auth-token)['"`]\s*\)|\bAuthorization\b|\bx-api-key\b|status\s*[:=]\s*401\b|,\s*401\s*\)/i;

const LLM_CALL_RE =
  /\b(?:chat\.completions\.create|completions\.create|responses\.create|messages\.create|generateText|streamText|generateObject|streamObject|generateContent|generateContentStream)\s*\(|fetch\s*\(\s*['"`][^'"`]*?(?:api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com)/;

const MEDIA_CALL_RE =
  /\b(?:replicate\.run|replicate\.predictions\.create|fal\.subscribe|fal\.run|images\.generate|images\.edit|textToSpeech|generateAudio|video\.generate)\s*\(|api\.elevenlabs\.io|\belevenlabs\.(?:generate|textToSpeech|stream)\s*\(|\bnew\s+ElevenLabsClient\b|\bsora-(?:\d|turbo)\b/i;

const MAX_TOKENS_CAP_RE =
  /\b(?:max_tokens|maxOutputTokens|maxCompletionTokens|maxTokens|max_output_tokens)\b/;

const QUOTA_CREDIT_GUARD_RE =
  /\b(?:credit|credits|quota|balance|allowance|usage|decrementCredits|consumeCredit|checkQuota|checkUserQuota|remainingCredits|hasCredits)\b/i;

const STREAMING_AI_RE =
  /\b(?:streamText|streamObject|generateContentStream|StreamingTextResponse|toDataStreamResponse|toTextStreamResponse)\b|\bstream\s*:\s*true\b/;

const READABLE_STREAM_RE = /\bnew\s+ReadableStream\b/;

const STREAM_TIMEOUT_GUARD_RE =
  /\b(?:maxDuration|AbortSignal\.timeout|AbortController|req\.signal|request\.signal|signal\s*:)\b/;

const FLAGSHIP_MODEL_RE =
  /['"`](gpt-4o(?!-mini)(?:-[a-z0-9._-]+)?|gpt-4\.1(?!-mini)|gpt-4-turbo|o1(?:-(?:preview|pro))?|o3(?!-mini)|claude-(?:3-)?opus(?:-[a-z0-9._-]+)?)['"`]/i;

const PROXY_HOST_RE =
  /https?:\/\/(?:api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com)/i;

const PROXY_ALLOWLIST_OR_QUOTA_RE =
  /\b(?:ALLOWED_MODELS|allowedModels|allowlist|whitelist|ratelimit|Ratelimit|rateLimiter|checkRateLimit|quota|credits|z\.enum)\b|\.limit\s*\(/i;

function isTestFile(path: string): boolean {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path);
}

function isCodeFile(path: string): boolean {
  if (DOC_OR_SQL_EXT_RE.test(path)) return false;
  if (isTestFile(path)) return false;
  return JS_TS_EXT_RE.test(path);
}

/**
 * Strips // and /* *\/ comments while preserving newlines and URLs (e.g. https://).
 */
function stripCommentsPreservingLines(code: string): string {
  const withoutBlock = code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  return withoutBlock.replace(/(^|[\s;{}(),])(\/\/[^\n]*)/g, (_m, lead: string, comment: string) => lead + ' '.repeat(comment.length));
}

function getLineNumber(content: string, index: number): number {
  if (index <= 0) return 1;
  let line = 1;
  for (let i = 0; i < index && i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function getLineSnippet(content: string, line: number): string {
  const lines = content.split(/\r?\n/);
  const target = lines[Math.max(0, line - 1)] ?? '';
  return redactSnippet(target.trim() || lines.slice(Math.max(0, line - 1), line + 2).join(' ').trim());
}

function isApiRouteFile(path: string, stripped: string): boolean {
  const p = path.toLowerCase();
  if (
    /(?:^|\/)app\/api\/.*\/route\.[tj]sx?$/.test(p) ||
    /(?:^|\/)pages\/api\/.*\.[tj]sx?$/.test(p) ||
    /(?:^|\/)(?:api|routes|handlers|endpoints)\/.*\.[tj]sx?$/.test(p)
  ) {
    return true;
  }
  if (
    /^\s*(?:app|router)\.(?:post|put|patch|get|all)\s*\(/m.test(stripped) ||
    /^\s*export\s+(?:async\s+)?function\s+(?:POST|PUT|PATCH|GET|onRequest)\s*\(/m.test(stripped) ||
    /^\s*export\s+default\s*\{[\s\S]*?\bfetch\s*\(/m.test(stripped)
  ) {
    return true;
  }
  return false;
}

function isServerActionFile(stripped: string): boolean {
  return /['"]use server['"]/.test(stripped);
}

function detectMediaModelHint(stripped: string): string {
  const lower = stripped.toLowerCase();
  if (lower.includes('fal.subscribe') || lower.includes('fal.run') || lower.includes('sora') || lower.includes('kling')) {
    return 'fal.subscribe';
  }
  if (lower.includes('elevenlabs') || lower.includes('texttospeech') || lower.includes('eleven_')) {
    return 'elevenlabs';
  }
  if (lower.includes('replicate.run') || lower.includes('replicate') || lower.includes('flux-')) {
    return 'replicate.run';
  }
  if (lower.includes('images.generate') || lower.includes('dall-e') || lower.includes('gpt-image')) {
    return 'images.generate';
  }
  return detectModelHintFromCode(stripped);
}

/**
 * Extracts balanced (...) call arguments starting at the '(' character index.
 */
function extractBalancedParenArgs(code: string, openParenIdx: number): { fullEnd: number; args: string[] } | null {
  if (code[openParenIdx] !== '(') return null;
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  let escaped = false;
  const args: string[] = [];
  let argStart = openParenIdx + 1;

  for (let i = openParenIdx; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }

    if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        const lastArg = code.slice(argStart, i).trim();
        if (lastArg.length > 0 || args.length > 0) {
          args.push(lastArg);
        }
        return { fullEnd: i, args };
      }
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === ',' && parenDepth === 1 && braceDepth === 0 && bracketDepth === 0) {
      args.push(code.slice(argStart, i).trim());
      argStart = i + 1;
    }
  }
  return null;
}

/**
 * Extracts a balanced { ... } block starting at '{'.
 */
function extractBalancedBraceBlock(code: string, openBraceIdx: number): string | null {
  if (code[openBraceIdx] !== '{') return null;
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let i = openBraceIdx; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return code.slice(openBraceIdx, i + 1);
      }
    }
  }
  return null;
}

function buildCostFinding(params: {
  ruleId: string;
  severity: Finding['severity'];
  title: string;
  message: string;
  file: ScanFileInput;
  line: number;
  estimatedHourlyUsd?: number;
  estimatedModel?: string;
  fixPrompt: string;
  patchSnippet: string;
}): Finding {
  return {
    ruleId: params.ruleId,
    category: 'COST',
    severity: params.severity,
    title: params.title,
    message: params.message,
    filePath: params.file.path,
    line: params.line,
    snippet: getLineSnippet(params.file.content, params.line),
    estimatedHourlyUsd: params.estimatedHourlyUsd,
    estimatedModel: params.estimatedModel,
    fixPrompt: params.fixPrompt,
    patchSnippet: params.patchSnippet,
    docsAnchor: `#rule-${params.ruleId}`
  };
}

function evaluateCost001(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped)) continue;
    const llmMatch = LLM_CALL_RE.exec(stripped);
    if (!llmMatch) continue;
    if (RATE_LIMIT_GUARD_RE.test(stripped)) continue;

    const hint = detectModelHintFromCode(stripped);
    const calc = calculateBillShock(hint);
    const line = getLineNumber(file.content, llmMatch.index);

    findings.push(
      buildCostFinding({
        ruleId: 'COST-001',
        severity: 'CRITICAL',
        title: 'Unthrottled Public AI Route (No Rate Limit)',
        message: `Public route ${file.path} invokes ${calc.model.displayName} with no rate-limit guard. An automated script at 100 req/min could burn ~$${calc.hourlyUsd.toFixed(2)}/hr.`,
        file,
        line,
        estimatedHourlyUsd: calc.hourlyUsd,
        estimatedModel: calc.model.id,
        fixPrompt: `Add sliding-window rate limiting (e.g. Upstash @upstash/ratelimit or Cloudflare Rate Limiting) at the top of ${file.path} before invoking ${calc.model.id}, returning HTTP 429 when exceeded.`,
        patchSnippet: `const { success } = await ratelimit.limit(userId ?? ip);\nif (!success) return Response.json({ error: 'Rate limit exceeded' }, { status: 429 });`
      })
    );
  }
  return findings;
}

function evaluateCost002(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped) && !isServerActionFile(stripped)) continue;
    const aiMatch = LLM_CALL_RE.exec(stripped) ?? MEDIA_CALL_RE.exec(stripped);
    if (!aiMatch) continue;
    if (AUTH_GUARD_RE.test(stripped)) continue;

    const hint = MEDIA_CALL_RE.test(stripped) && !LLM_CALL_RE.test(stripped)
      ? detectMediaModelHint(stripped)
      : detectModelHintFromCode(stripped);
    const calc = calculateBillShock(hint);
    const line = getLineNumber(file.content, aiMatch.index);

    findings.push(
      buildCostFinding({
        ruleId: 'COST-002',
        severity: 'CRITICAL',
        title: 'Unauthenticated AI Endpoint or Server Action',
        message: `${file.path} calls ${calc.model.displayName} without verifying user identity or session. Anonymous bots can invoke paid AI calls directly (~$${calc.hourlyUsd.toFixed(2)}/hr at 100 req/min).`,
        file,
        line,
        estimatedHourlyUsd: calc.hourlyUsd,
        estimatedModel: calc.model.id,
        fixPrompt: `Verify an authenticated user/session (e.g. supabase.auth.getUser() or getServerSession()) at the top of ${file.path} and return 401 Unauthorized before any AI call.`,
        patchSnippet: `const user = await requireUser(req);\nif (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });`
      })
    );
  }
  return findings;
}

function evaluateCost003(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    const llmMatch = LLM_CALL_RE.exec(stripped);
    if (!llmMatch) continue;
    if (MAX_TOKENS_CAP_RE.test(stripped)) continue;

    const hint = detectModelHintFromCode(stripped);
    const calc = calculateBillShock(hint, { multiplier: 1.5 });
    const line = getLineNumber(file.content, llmMatch.index);

    findings.push(
      buildCostFinding({
        ruleId: 'COST-003',
        severity: 'HIGH',
        title: 'Missing max_tokens / maxOutputTokens Output Cap',
        message: `${file.path} invokes ${calc.model.displayName} without a max_tokens / maxOutputTokens limit, letting prompt-injection or verbose completions run up to +50% higher token spend (~$${calc.hourlyUsd.toFixed(2)}/hr).`,
        file,
        line,
        estimatedHourlyUsd: calc.hourlyUsd,
        estimatedModel: calc.model.id,
        fixPrompt: `Set an explicit output token ceiling (max_tokens / maxOutputTokens, e.g. 600–1024) and truncate oversized user prompts in ${file.path}.`,
        patchSnippet: `max_tokens: 600, // or maxOutputTokens: 600 for Vercel AI SDK / Gemini`
      })
    );
  }
  return findings;
}

function evaluateCost004(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped) && !isServerActionFile(stripped)) continue;
    const mediaMatch = MEDIA_CALL_RE.exec(stripped);
    if (!mediaMatch) continue;

    const hasRateLimit = RATE_LIMIT_GUARD_RE.test(stripped);
    const hasQuota = QUOTA_CREDIT_GUARD_RE.test(stripped);
    if (hasRateLimit && hasQuota) continue;

    const hint = detectMediaModelHint(stripped);
    const calc = calculateBillShock(hint);
    const line = getLineNumber(file.content, mediaMatch.index);

    findings.push(
      buildCostFinding({
        ruleId: 'COST-004',
        severity: 'CRITICAL',
        title: 'Unprotected High-Cost Media Generation Route',
        message: `${file.path} invokes ${calc.model.displayName} without both rate limiting and a user credit/quota check. GPU image/video/audio abuse can spike to ~$${calc.hourlyUsd.toFixed(2)}/hr.`,
        file,
        line,
        estimatedHourlyUsd: calc.hourlyUsd,
        estimatedModel: calc.model.id,
        fixPrompt: `Gate ${file.path} behind authenticated user verification, a sliding-window rate limit, and an atomic user credit/quota deduction before calling ${calc.model.provider}.`,
        patchSnippet: `const rl = await ratelimit.limit(user.id);\nif (!rl.success) return Response.json({ error: 'Too many requests' }, { status: 429 });\nconst allowed = await consumeUserCredit(user.id);\nif (!allowed) return Response.json({ error: 'Quota exceeded' }, { status: 402 });`
      })
    );
  }
  return findings;
}

function evaluateCost005(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  const effectRe = /\b(?:React\.)?useEffect\s*\(/g;

  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!stripped.includes('useEffect')) continue;

    // Detect imported server action names if any
    const actionImportMatch = stripped.match(/import\s*\{([^}]+)\}\s*from\s*['"][^'"]*actions?[^'"]*['"]/i);
    const importedActions = actionImportMatch
      ? actionImportMatch[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean)
      : [];

    effectRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = effectRe.exec(stripped)) !== null) {
      const openParenIdx = stripped.indexOf('(', m.index);
      const extracted = extractBalancedParenArgs(stripped, openParenIdx);
      if (!extracted) continue;

      // Clean useEffect has >= 2 arguments (callback + dependency array)
      if (extracted.args.length >= 2) continue;

      const effectBody = extracted.args[0] ?? '';
      const callsFetchOrAction =
        /\bfetch\s*\(|axios\.(?:get|post|put|patch|delete)\s*\(/.test(effectBody) ||
        importedActions.some((fnName) => new RegExp(`\\b${fnName}\\s*\\(`).test(effectBody));

      if (!callsFetchOrAction) continue;

      const line = getLineNumber(file.content, m.index);
      findings.push(
        buildCostFinding({
          ruleId: 'COST-005',
          severity: 'HIGH',
          title: 'React useEffect Infinite Fetch Loop (Missing Dependency Array)',
          message: `useEffect in ${file.path} invokes fetch/action without a dependency array. Every state update re-triggers the API request in an infinite loop, multiplying backend and AI spend.`,
          file,
          line,
          fixPrompt: `Add an explicit dependency array (e.g. [] for mount-only or [userId]) to the useEffect call on line ${line} of ${file.path}, or move the request to an event handler / React Query.`,
          patchSnippet: `useEffect(() => {\n  // existing effect body\n}, []); // <- explicit dependency array prevents infinite re-renders`
        })
      );
      break;
    }
  }
  return findings;
}

function hasLowAttemptCap(loopHeaderAndBody: string): boolean {
  const capMatch = loopHeaderAndBody.match(
    /\b(?:attempt|attempts|retry|retries|tryCount|count|i|n|maxRetries|maxAttempts)\s*(?:<=?|<|>=?)\s*(\d+)\b|\b(?:maxRetries|maxAttempts|MAX_RETRIES|MAX_ATTEMPTS)\s*[:=]\s*(\d+)\b/i
  );
  if (!capMatch) return false;
  const num = Number(capMatch[1] ?? capMatch[2]);
  return Number.isFinite(num) && num >= 0 && num <= 3;
}

function evaluateCost006(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!LLM_CALL_RE.test(stripped) && !/\bnew\s+(?:OpenAI|Anthropic)\b/.test(stripped)) continue;

    // 1. Check SDK / retry config maxRetries > 3
    const highRetryConfig = stripped.match(/\b(?:maxRetries|retries|maxAttempts)\s*[:=]\s*(\d+)\b/);
    if (highRetryConfig && Number(highRetryConfig[1]) > 3) {
      const line = getLineNumber(file.content, highRetryConfig.index ?? 0);
      findings.push(
        buildCostFinding({
          ruleId: 'COST-006',
          severity: 'MEDIUM',
          title: 'High or Uncapped LLM Retry Limit',
          message: `${file.path} configures ${highRetryConfig[0]} (> 3 attempts). Retrying failed or slow LLM requests amplifies token spend and upstream rate-limit cascades.`,
          file,
          line,
          fixPrompt: `Cap LLM client/wrapper retries in ${file.path} to <= 2 or 3 attempts with exponential backoff and abort on 4xx errors.`,
          patchSnippet: `maxRetries: 2`
        })
      );
      continue;
    }

    // 2. Check while/for loops wrapping an LLM call without explicit <= 3 cap
    const loopRe = /\b(?:while|for)\s*\(([^)]*)\)\s*\{/g;
    let foundLine: number | null = null;
    let m: RegExpExecArray | null;
    while ((m = loopRe.exec(stripped)) !== null) {
      const braceIdx = stripped.indexOf('{', m.index);
      const block = extractBalancedBraceBlock(stripped, braceIdx);
      if (!block) continue;
      if (!LLM_CALL_RE.test(block)) continue;
      const combined = `${m[1]} ${block}`;
      if (!hasLowAttemptCap(combined)) {
        foundLine = getLineNumber(file.content, m.index);
        break;
      }
    }

    // 3. Check retry helper wrappers like pRetry(() => openai...) or withRetry(...)
    if (foundLine === null) {
      const retryHelperRe = /\b(?:pRetry|asyncRetry|withRetry|retry)\s*\(/g;
      while ((m = retryHelperRe.exec(stripped)) !== null) {
        const parenIdx = stripped.indexOf('(', m.index);
        const extracted = extractBalancedParenArgs(stripped, parenIdx);
        if (!extracted) continue;
        const callText = extracted.args.join(', ');
        if (LLM_CALL_RE.test(callText) && !hasLowAttemptCap(callText)) {
          foundLine = getLineNumber(file.content, m.index);
          break;
        }
      }
    }

    if (foundLine !== null) {
      findings.push(
        buildCostFinding({
          ruleId: 'COST-006',
          severity: 'MEDIUM',
          title: 'Uncapped Retry Loop Around LLM Call',
          message: `${file.path} wraps an LLM SDK call in a retry loop without an explicit low attempt ceiling (<= 3). Transient errors can trigger runaway token charges.`,
          file,
          line: foundLine,
          fixPrompt: `Add an explicit low retry cap (maxAttempts <= 3) and bail immediately on non-retryable 4xx responses in ${file.path}.`,
          patchSnippet: `const MAX_RETRIES = 2;\nfor (let attempt = 0; attempt <= MAX_RETRIES; attempt++) { /* LLM call */ }`
        })
      );
    }
  }
  return findings;
}

function evaluateCost007(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped)) continue;

    const streamMatch =
      STREAMING_AI_RE.exec(stripped) ??
      (LLM_CALL_RE.test(stripped) ? READABLE_STREAM_RE.exec(stripped) : null);
    if (!streamMatch) continue;
    if (STREAM_TIMEOUT_GUARD_RE.test(stripped)) continue;

    const line = getLineNumber(file.content, streamMatch.index);
    findings.push(
      buildCostFinding({
        ruleId: 'COST-007',
        severity: 'MEDIUM',
        title: 'Streaming AI Route Missing Timeout or Abort Signal',
        message: `Streaming AI route ${file.path} has no maxDuration export or AbortSignal.timeout / req.signal cancellation, leaving long-lived streams billing if the client disconnects.`,
        file,
        line,
        fixPrompt: `Export \`maxDuration\` (e.g. 30) and forward \`AbortSignal.any([req.signal, AbortSignal.timeout(25000)])\` into the AI SDK call in ${file.path}.`,
        patchSnippet: `export const maxDuration = 30;\n// Pass { abortSignal: req.signal } or { signal: AbortSignal.timeout(25000) } to the AI call`
      })
    );
  }
  return findings;
}

function evaluateCost008(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped)) continue;
    if (AUTH_GUARD_RE.test(stripped)) continue;

    const modelMatch = FLAGSHIP_MODEL_RE.exec(stripped);
    if (!modelMatch) continue;

    const flagshipModel = modelMatch[1];
    const calc = calculateBillShock(flagshipModel);
    const line = getLineNumber(file.content, modelMatch.index);

    findings.push(
      buildCostFinding({
        ruleId: 'COST-008',
        severity: 'HIGH',
        title: 'Flagship Expensive Model Exposed on Unauthenticated Route',
        message: `Unauthenticated public route ${file.path} invokes flagship model "${flagshipModel}" (~$${calc.hourlyUsd.toFixed(2)}/hr at 100 req/min). Require authentication or downgrade public tiers to a mini/flash model.`,
        file,
        line,
        estimatedHourlyUsd: calc.hourlyUsd,
        estimatedModel: calc.model.id,
        fixPrompt: `Require authenticated Pro/paid user verification before routing to ${flagshipModel} in ${file.path}, or default unauthenticated/free callers to a lower-cost model like gpt-4o-mini or gemini-2.5-flash.`,
        patchSnippet: `const model = user?.isPro ? '${flagshipModel}' : 'gpt-4o-mini';`
      })
    );
  }
  return findings;
}

function evaluateCost009(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped) && !isServerActionFile(stripped)) continue;

    const hostMatch = PROXY_HOST_RE.exec(stripped);
    if (!hostMatch) continue;

    const forwardsClientBody =
      /\b(?:req|request)\.body\b|body\s*:\s*(?:await\s+(?:req|request)\.(?:text|json)\(\)|JSON\.stringify\s*\(\s*(?:body|payload|await\s+(?:req|request)\.json\(\))\s*\)|rawBody)/.test(
        stripped
      );
    if (!forwardsClientBody) continue;
    if (PROXY_ALLOWLIST_OR_QUOTA_RE.test(stripped)) continue;

    const calc = calculateBillShock(detectModelHintFromCode(stripped));
    const line = getLineNumber(file.content, hostMatch.index);

    findings.push(
      buildCostFinding({
        ruleId: 'COST-009',
        severity: 'HIGH',
        title: 'Open LLM Proxy Forwarding Raw Client Body',
        message: `${file.path} forwards client request payloads directly to ${hostMatch[0]} without a model allowlist or quota check. Attackers can supply arbitrary models (e.g. o1/opus) and max_tokens.`,
        file,
        line,
        estimatedHourlyUsd: calc.hourlyUsd,
        estimatedModel: calc.model.id,
        fixPrompt: `Replace raw req.body passthrough in ${file.path} with strict schema validation (zod), an explicit ALLOWED_MODELS whitelist, capped max_tokens, and per-user rate/quota enforcement.`,
        patchSnippet: `const ALLOWED_MODELS = new Set(['gpt-4o-mini']);\nif (!ALLOWED_MODELS.has(body.model)) return Response.json({ error: 'Model not allowed' }, { status: 400 });`
      })
    );
  }
  return findings;
}

export const COST_RULES: readonly RuleDefinition[] = [
  {
    id: 'COST-001',
    category: 'COST',
    severity: 'CRITICAL',
    title: 'Unthrottled Public AI Route (No Rate Limit)',
    docsAnchor: '#rule-COST-001',
    evaluate: evaluateCost001
  },
  {
    id: 'COST-002',
    category: 'COST',
    severity: 'CRITICAL',
    title: 'Unauthenticated AI Endpoint or Server Action',
    docsAnchor: '#rule-COST-002',
    evaluate: evaluateCost002
  },
  {
    id: 'COST-003',
    category: 'COST',
    severity: 'HIGH',
    title: 'Missing max_tokens / maxOutputTokens Output Cap',
    docsAnchor: '#rule-COST-003',
    evaluate: evaluateCost003
  },
  {
    id: 'COST-004',
    category: 'COST',
    severity: 'CRITICAL',
    title: 'Unprotected High-Cost Media Generation Route',
    docsAnchor: '#rule-COST-004',
    evaluate: evaluateCost004
  },
  {
    id: 'COST-005',
    category: 'COST',
    severity: 'HIGH',
    title: 'React useEffect Infinite Fetch Loop (Missing Dependency Array)',
    docsAnchor: '#rule-COST-005',
    evaluate: evaluateCost005
  },
  {
    id: 'COST-006',
    category: 'COST',
    severity: 'MEDIUM',
    title: 'Uncapped Retry Loop Around LLM Call',
    docsAnchor: '#rule-COST-006',
    evaluate: evaluateCost006
  },
  {
    id: 'COST-007',
    category: 'COST',
    severity: 'MEDIUM',
    title: 'Streaming AI Route Missing Timeout or Abort Signal',
    docsAnchor: '#rule-COST-007',
    evaluate: evaluateCost007
  },
  {
    id: 'COST-008',
    category: 'COST',
    severity: 'HIGH',
    title: 'Flagship Expensive Model Exposed on Unauthenticated Route',
    docsAnchor: '#rule-COST-008',
    evaluate: evaluateCost008
  },
  {
    id: 'COST-009',
    category: 'COST',
    severity: 'HIGH',
    title: 'Open LLM Proxy Forwarding Raw Client Body',
    docsAnchor: '#rule-COST-009',
    evaluate: evaluateCost009
  }
];
