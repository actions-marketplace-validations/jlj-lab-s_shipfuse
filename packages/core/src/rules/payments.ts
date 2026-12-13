/**
 * JLJ ShipFuse — Pack 3: Stripe & Polar Billing Fuses (PAY-001..PAY-008)
 *
 * Pure ES2022 TypeScript, zero external dependencies, no Node fs.
 * Every snippet is passed through redactSnippet() before returning.
 */

import { redactSnippet } from '../redaction.js';
import type { Finding, RuleContext, RuleDefinition, ScanFileInput } from '../types.js';

const JS_TS_EXT_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/i;
const DOC_OR_SQL_EXT_RE = /\.(?:md|mdx|txt|sql)$/i;
const PAY_SECRET_FILE_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|json|toml|ya?ml)$|(?:^|\/)\.env(?:\.[^/]+)?$/i;

const STRIPE_WEBHOOK_SIGNAL_RE =
  /\b(?:checkout\.session\.completed|customer\.subscription\.(?:created|updated|deleted)|invoice\.(?:paid|payment_succeeded|payment_failed)|payment_intent\.succeeded|stripe-signature)\b|stripe\.webhooks/i;

const POLAR_LS_SIGNAL_RE =
  /@polar-sh|api\.polar\.sh|\b(?:polar|lemonsqueezy|lemon-squeezy|order\.paid|order\.created|order_created|subscription_created|benefit_grant|x-signature|webhook-signature)\b/i;

const STRIPE_CONSTRUCT_EVENT_RE = /\bconstructEvent(?:Async)?\s*\(/;
const POLAR_LS_VERIFY_RE = /\b(?:validateEvent|createHmac|timingSafeEqual|verifySignature|verifyWebhookSignature)\b|subtle\.verify\s*\(/;
const ANY_HMAC_OR_VERIFY_RE = /\b(?:constructEvent(?:Async)?|validateEvent|createHmac|timingSafeEqual|verifySignature|verifyWebhookSignature)\b|subtle\.verify\s*\(/;

const REQ_JSON_CALL_RE = /\b(?:req|request|ctx\.req)\s*\.\s*json\s*\(/;
const IDEMPOTENCY_RE =
  /\b(?:event\.id|eventId|processedEvents|processed_events|webhook_events|webhookEvents|idempotenc\w*|dedup\w*|alreadyProcessed|hasProcessed)\b|\.upsert\s*\(|onConflict/i;

const CLIENT_PRICE_DESTRUCTURE_RE =
  /(?:const|let|var)\s*\{[^}]*\b(price|amount|unit_amount|unitAmount|credits|isPro|planPrice|totalAmount)\b[^}]*\}\s*=\s*(?:await\s+)?(?:req|request|ctx\.req)\s*\.\s*(?:json\s*\(\)|body)|(?:const|let|var)\s*\{[^}]*\b(price|amount|unit_amount|unitAmount|credits|isPro|planPrice|totalAmount)\b[^}]*\}\s*=\s*(?:body|payload)\b|\b(?:req|request)\s*\.\s*body\s*\.\s*(price|amount|unit_amount|unitAmount|credits|isPro|planPrice|totalAmount)\b/;

const QUERY_SUCCESS_PARAM_RE =
  /(?:searchParams|params|url\.searchParams)\s*\.\s*get\s*\(\s*['"`](?:success|paid|checkout_success|payment_status|session_id|checkout_id)['"`]\s*\)|(?:query|searchParams)\s*\.\s*(?:success|paid|session_id)\b/;

const CLIENT_TIER_MUTATION_RE =
  /\b(?:setStatus|setIsPro|setPro|setTier|setPlan|grantPro|upgradeUser|activatePro)\s*\(|\bisPro\s*:\s*true\b|localStorage\.setItem\s*\(|\.update\s*\(\s*\{[^}]*\b(?:is_pro|isPro|plan|tier|status)\b/;

const LIVE_PAY_SECRET_RE = /\b(?:sk_live_|rk_live_|whsec_|polar_oat_)[A-Za-z0-9_-]{12,}\b/g;

const CUSTOMER_ID_INPUT_RE =
  /(?:const|let|var)\s*\{[^}]*\b(customerId|customer_id|stripeCustomerId)\b[^}]*\}\s*=\s*(?:await\s+)?(?:req|request|ctx\.req)\s*\.\s*(?:json\s*\(\)|body)|\b(?:req|request)\s*\.\s*(?:body|query)\s*\.\s*(customerId|customer_id|stripeCustomerId)\b|(?:searchParams|params)\s*\.\s*get\s*\(\s*['"`](customerId|customer_id|stripeCustomerId)['"`]\s*\)/;

const AUTH_GUARD_RE =
  /\b(?:getUser|requireUser|currentUser|getAuth|auth\s*\(|getServerSession|getSession|verifyJwt|verifyToken|jwtVerify|requireAuth|authenticate)\b|status\s*[:=]\s*401\b/i;

const OWNER_CHECK_RE =
  /\b(?:user\.id|session\.user\.id|userId)\b[\s\S]{0,200}\b(?:customerId|stripe_customer_id|stripeCustomerId|customer)\b|\b(?:eq\s*\(\s*['"`]user_id['"`]|where\s*:\s*\{[^}]*userId|stripeCustomerId\s*===|===?\s*customerId)\b/;

function isTestFile(path: string): boolean {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path);
}

function isCodeFile(path: string): boolean {
  if (DOC_OR_SQL_EXT_RE.test(path)) return false;
  if (isTestFile(path)) return false;
  return JS_TS_EXT_RE.test(path);
}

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

function isPolarOrLsWebhook(path: string, stripped: string): boolean {
  const inWebhookPath = /webhook/i.test(path);
  const hasPolarOrLs = POLAR_LS_SIGNAL_RE.test(stripped);
  const hasStripe = /\bstripe\b/i.test(stripped) && STRIPE_WEBHOOK_SIGNAL_RE.test(stripped);
  return hasPolarOrLs && !hasStripe && (inWebhookPath || /\b(?:order\.paid|order\.created|subscription\.created|benefit_grant|validateEvent)\b/.test(stripped));
}

function isStripeWebhook(path: string, stripped: string): boolean {
  if (isPolarOrLsWebhook(path, stripped)) return false;
  if (STRIPE_WEBHOOK_SIGNAL_RE.test(stripped)) return true;
  return /webhook/i.test(path) && /\bstripe\b/i.test(stripped);
}

function isBillingWebhook(path: string, stripped: string): boolean {
  return isStripeWebhook(path, stripped) || isPolarOrLsWebhook(path, stripped);
}

function buildPayFinding(params: {
  ruleId: string;
  severity: Finding['severity'];
  title: string;
  message: string;
  file: ScanFileInput;
  line: number;
  fixPrompt: string;
  patchSnippet: string;
}): Finding {
  return {
    ruleId: params.ruleId,
    category: 'PAY',
    severity: params.severity,
    title: params.title,
    message: params.message,
    filePath: params.file.path,
    line: params.line,
    snippet: getLineSnippet(params.file.content, params.line),
    fixPrompt: params.fixPrompt,
    patchSnippet: params.patchSnippet,
    docsAnchor: `#rule-${params.ruleId}`
  };
}

function evaluatePay001(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isStripeWebhook(file.path, stripped)) continue;
    if (STRIPE_CONSTRUCT_EVENT_RE.test(stripped)) continue;

    const match = STRIPE_WEBHOOK_SIGNAL_RE.exec(stripped) ?? /export\s+(?:async\s+)?function\s+POST/.exec(stripped);
    const line = getLineNumber(file.content, match?.index ?? 0);

    findings.push(
      buildPayFinding({
        ruleId: 'PAY-001',
        severity: 'CRITICAL',
        title: 'Stripe Webhook Missing Signature Verification',
        message: `${file.path} handles Stripe webhook events without calling stripe.webhooks.constructEvent(). Anyone can POST forged checkout.session.completed payloads to upgrade accounts for free.`,
        file,
        line,
        fixPrompt: `Read the raw request text with \`await req.text()\`, read \`stripe-signature\`, and verify every webhook payload using \`stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET!)\` in ${file.path}.`,
        patchSnippet: `const rawBody = await req.text();\nconst sig = req.headers.get('stripe-signature') ?? '';\nconst event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET!);`
      })
    );
  }
  return findings;
}

function evaluatePay002(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isBillingWebhook(file.path, stripped)) continue;

    const jsonMatch = REQ_JSON_CALL_RE.exec(stripped);
    if (!jsonMatch) continue;

    const verifyMatch = ANY_HMAC_OR_VERIFY_RE.exec(stripped);
    // Fires if req.json() is used when no verification exists, or before verification (breaking raw-body HMAC)
    if (!verifyMatch || jsonMatch.index < verifyMatch.index) {
      const line = getLineNumber(file.content, jsonMatch.index);
      findings.push(
        buildPayFinding({
          ruleId: 'PAY-002',
          severity: 'CRITICAL',
          title: 'Webhook Parses req.json() Before Raw-Body Verification',
          message: `${file.path} calls req.json() before verifying the webhook HMAC signature. Parsing JSON alters byte formatting and breaks cryptographic signature verification.`,
          file,
          line,
          fixPrompt: `Replace \`await req.json()\` in ${file.path} with \`await req.text()\` and verify the signature against the raw string before parsing JSON.`,
          patchSnippet: `const rawBody = await req.text();\n// Verify HMAC / constructEvent(rawBody, sig, secret) BEFORE parsing JSON`
        })
      );
    }
  }
  return findings;
}

function evaluatePay003(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isPolarOrLsWebhook(file.path, stripped)) continue;
    if (POLAR_LS_VERIFY_RE.test(stripped)) continue;

    const match = POLAR_LS_SIGNAL_RE.exec(stripped);
    const line = getLineNumber(file.content, match?.index ?? 0);

    findings.push(
      buildPayFinding({
        ruleId: 'PAY-003',
        severity: 'CRITICAL',
        title: 'Polar / LemonSqueezy Webhook Missing HMAC Verification',
        message: `${file.path} processes Polar or LemonSqueezy billing events without cryptographic verification (validateEvent or crypto.createHmac + timingSafeEqual). Attackers can spoof paid order events.`,
        file,
        line,
        fixPrompt: `Verify Polar webhooks with \`validateEvent(rawBody, headers, process.env.POLAR_WEBHOOK_SECRET!)\` (or HMAC SHA-256 + \`timingSafeEqual\` for LemonSqueezy) in ${file.path}.`,
        patchSnippet: `import { validateEvent } from '@polar-sh/sdk/webhooks';\nconst rawBody = await req.text();\nconst event = validateEvent(rawBody, Object.fromEntries(req.headers), process.env.POLAR_WEBHOOK_SECRET!);`
      })
    );
  }
  return findings;
}

function evaluatePay004(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (isBillingWebhook(file.path, stripped) || /webhook/i.test(file.path)) continue;

    const isCheckoutOrBillingRoute =
      /\b(?:checkout|order|subscription|billing|payment|upgrade|credits)\b/i.test(file.path) ||
      /\b(?:stripe\.checkout|polar\.checkouts|unit_amount|isPro)\b/.test(stripped);
    if (!isCheckoutOrBillingRoute) continue;

    const match = CLIENT_PRICE_DESTRUCTURE_RE.exec(stripped);
    if (!match) continue;

    const line = getLineNumber(file.content, match.index);
    findings.push(
      buildPayFinding({
        ruleId: 'PAY-004',
        severity: 'CRITICAL',
        title: 'Client-Controlled Price, Credits, or Pro Flag Accepted by Server',
        message: `${file.path} reads billing values (price, amount, credits, or isPro) directly from the client request body. A user can edit the payload to pay $0 or grant themselves Pro access.`,
        file,
        line,
        fixPrompt: `Never trust client-supplied price, amount, credits, or isPro flags in ${file.path}. Accept only a server-known \`planId\` or \`priceId\`, look up the canonical price on the server, and update entitlements strictly from verified webhooks.`,
        patchSnippet: `const { planId } = await req.json();\nconst canonicalPriceId = SERVER_PRICE_MAP[planId];\nif (!canonicalPriceId) return Response.json({ error: 'Invalid plan' }, { status: 400 });`
      })
    );
  }
  return findings;
}

function evaluatePay005(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);

    const isClientContext =
      /['"]use client['"]/.test(stripped) ||
      /\.(?:tsx|jsx)$/i.test(file.path) ||
      /window\.location|useSearchParams|URLSearchParams/.test(stripped);
    if (!isClientContext) continue;

    const paramMatch = QUERY_SUCCESS_PARAM_RE.exec(stripped);
    if (!paramMatch) continue;
    if (!CLIENT_TIER_MUTATION_RE.test(stripped)) continue;

    const line = getLineNumber(file.content, paramMatch.index);
    findings.push(
      buildPayFinding({
        ruleId: 'PAY-005',
        severity: 'HIGH',
        title: 'Client Grants Pro Access From URL Query Parameter',
        message: `${file.path} inspects URL query params (?success=true / ?paid=1 / session_id) on the client to grant Pro status. Anyone can append ?success=true to the URL to bypass payment.`,
        file,
        line,
        fixPrompt: `Remove client-side Pro/tier mutations driven by URL query params in ${file.path}. Use the query param only for UI confirmation and fetch verified subscription status from your server/database populated by webhooks.`,
        patchSnippet: `// Re-fetch authoritative entitlement from server instead of trusting ?success=true\nconst { tier } = await fetch('/api/me/entitlement').then((r) => r.json());`
      })
    );
  }
  return findings;
}

function evaluatePay006(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isBillingWebhook(file.path, stripped)) continue;
    if (IDEMPOTENCY_RE.test(stripped)) continue;

    const match =
      STRIPE_CONSTRUCT_EVENT_RE.exec(stripped) ??
      POLAR_LS_VERIFY_RE.exec(stripped) ??
      STRIPE_WEBHOOK_SIGNAL_RE.exec(stripped) ??
      POLAR_LS_SIGNAL_RE.exec(stripped);
    const line = getLineNumber(file.content, match?.index ?? 0);

    findings.push(
      buildPayFinding({
        ruleId: 'PAY-006',
        severity: 'MEDIUM',
        title: 'Billing Webhook Lacks Idempotency / Event Deduplication',
        message: `${file.path} does not track processed webhook event IDs. Stripe and Polar retry webhooks on timeouts, which can double-grant credits or duplicate invoices.`,
        file,
        line,
        fixPrompt: `Persist \`event.id\` in a unique \`processed_events\` table (or idempotent \`upsert\`) inside ${file.path} and return HTTP 200 early when an event has already been processed.`,
        patchSnippet: `const { error } = await db.from('processed_events').insert({ id: event.id });\nif (error?.code === '23505') return Response.json({ received: true, deduplicated: true });`
      })
    );
  }
  return findings;
}

function evaluatePay007(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (DOC_OR_SQL_EXT_RE.test(file.path)) continue;
    if (!PAY_SECRET_FILE_RE.test(file.path)) continue;

    const isEnvOrConfig = /(?:^|\/)\.env(?:\.[^/]+)?$|\.(?:toml|ya?ml)$/i.test(file.path);
    const lines = file.content.split(/\r?\n/);

    for (let idx = 0; idx < lines.length; idx += 1) {
      const lineText = lines[idx];
      if (isEnvOrConfig && /^\s*#/.test(lineText)) continue;

      LIVE_PAY_SECRET_RE.lastIndex = 0;
      const m = LIVE_PAY_SECRET_RE.exec(lineText);
      if (!m) continue;

      // Ignore obvious placeholders
      if (/^(?:sk_live_|rk_live_|whsec_|polar_oat_)(?:xxx+|placeholder|your_|example|replace)/i.test(m[0])) {
        continue;
      }

      const line = idx + 1;
      findings.push(
        buildPayFinding({
          ruleId: 'PAY-007',
          severity: 'CRITICAL',
          title: 'Hardcoded Live Payment Secret in Source or Config',
          message: `${file.path} contains a hardcoded live payment credential (${m[0].slice(0, 8)}…). Anyone with repo or bundle access can charge, refund, or forge billing webhooks.`,
          file,
          line,
          fixPrompt: `Rotate the leaked payment key immediately in Stripe/Polar, remove it from ${file.path}, and load it solely from server environment variables (\`process.env.*\`).`,
          patchSnippet: `const paymentSecret = process.env.STRIPE_SECRET_KEY!; // Rotate leaked key immediately`
        })
      );
      break;
    }
  }
  return findings;
}

function evaluatePay008(ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path)) continue;
    const stripped = stripCommentsPreservingLines(file.content);

    const isPortalOrCancelRoute =
      /\b(?:portal|billingPortal|billing\/portal|cancel[-_]?subscription|cancelSubscription|subscriptions\.cancel|billingPortal\.sessions\.create)\b/i.test(
        `${file.path} ${stripped}`
      );
    if (!isPortalOrCancelRoute) continue;

    const match = CUSTOMER_ID_INPUT_RE.exec(stripped);
    if (!match) continue;

    const hasAuth = AUTH_GUARD_RE.test(stripped);
    const hasOwnerCheck = OWNER_CHECK_RE.test(stripped);
    if (hasAuth && hasOwnerCheck) continue;

    const line = getLineNumber(file.content, match.index);
    findings.push(
      buildPayFinding({
        ruleId: 'PAY-008',
        severity: 'HIGH',
        title: 'Billing Portal / Cancel Route Trusts Client customerId (IDOR)',
        message: `${file.path} accepts a customerId from the request body or query string without verifying authenticated ownership. Any user could open or cancel another customer's billing subscription.`,
        file,
        line,
        fixPrompt: `Authenticate the caller in ${file.path} and look up their \`stripeCustomerId\` directly from your database using \`user.id\` instead of accepting \`customerId\` from the request.`,
        patchSnippet: `const user = await requireUser(req);\nif (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });\nconst customerId = await getVerifiedCustomerIdForUser(user.id);`
      })
    );
  }
  return findings;
}

export const PAYMENT_RULES: readonly RuleDefinition[] = [
  {
    id: 'PAY-001',
    category: 'PAY',
    severity: 'CRITICAL',
    title: 'Stripe Webhook Missing Signature Verification',
    docsAnchor: '#rule-PAY-001',
    evaluate: evaluatePay001
  },
  {
    id: 'PAY-002',
    category: 'PAY',
    severity: 'CRITICAL',
    title: 'Webhook Parses req.json() Before Raw-Body Verification',
    docsAnchor: '#rule-PAY-002',
    evaluate: evaluatePay002
  },
  {
    id: 'PAY-003',
    category: 'PAY',
    severity: 'CRITICAL',
    title: 'Polar / LemonSqueezy Webhook Missing HMAC Verification',
    docsAnchor: '#rule-PAY-003',
    evaluate: evaluatePay003
  },
  {
    id: 'PAY-004',
    category: 'PAY',
    severity: 'CRITICAL',
    title: 'Client-Controlled Price, Credits, or Pro Flag Accepted by Server',
    docsAnchor: '#rule-PAY-004',
    evaluate: evaluatePay004
  },
  {
    id: 'PAY-005',
    category: 'PAY',
    severity: 'HIGH',
    title: 'Client Grants Pro Access From URL Query Parameter',
    docsAnchor: '#rule-PAY-005',
    evaluate: evaluatePay005
  },
  {
    id: 'PAY-006',
    category: 'PAY',
    severity: 'MEDIUM',
    title: 'Billing Webhook Lacks Idempotency / Event Deduplication',
    docsAnchor: '#rule-PAY-006',
    evaluate: evaluatePay006
  },
  {
    id: 'PAY-007',
    category: 'PAY',
    severity: 'CRITICAL',
    title: 'Hardcoded Live Payment Secret in Source or Config',
    docsAnchor: '#rule-PAY-007',
    evaluate: evaluatePay007
  },
  {
    id: 'PAY-008',
    category: 'PAY',
    severity: 'HIGH',
    title: 'Billing Portal / Cancel Route Trusts Client customerId (IDOR)',
    docsAnchor: '#rule-PAY-008',
    evaluate: evaluatePay008
  }
];
