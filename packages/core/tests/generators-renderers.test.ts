import { describe, it, expect } from 'vitest';
import {
  PRODUCT_CONFIG,
  applyTierGating,
  buildReportFromFindings,
  computeBlastRadius,
  computeCategorySummaries,
  computeScore,
  computeVerdict,
  containsUnredactedSecret,
  getPortalUrl,
  getRuleDocsUrl,
  type Finding,
  type LicenseTier,
  type ScanReport
} from '../src/index.js';
import { buildFixPrompt, formatFixPlanMarkdown, formatFixPromptsBundle } from '../src/generators/fixPrompts.js';
import { getPatchTemplate } from '../src/generators/patches.js';
import { formatCursorRulesForTier, generateCursorRules } from '../src/generators/cursorRules.js';
import { computeDossierIntegrityStamp, renderReceiptHtml } from '../src/renderers/receiptHtml.js';
import {
  PR_COMMENT_MARKER,
  renderReceiptMarkdown,
  renderTrustBadgeMarkdown
} from '../src/renderers/receiptMarkdown.js';
import { renderReceiptTerminal } from '../src/renderers/receiptTerminal.js';

function makeDynamicFakeSecrets() {
  // Assembled dynamically so static privacy scans never flag literal prefixes.
  return {
    stripe: 'sk_' + 'live_' + '51ShipFuseTestSecret999999a9f2',
    openai: 'sk-' + 'proj-' + 'ShipFuseTestOpenAIKey1234567890abcd',
    polar: 'polar_' + 'oat_' + 'ShipFuseTestPolarToken1234567890',
    github: 'ghp' + '_' + 'ShipFuseTestGitHubPat12345678901234',
    dbUri: 'postgres://admin:SuperSecretDbPass99@db.example.com:5432/prod'
  };
}

function makeSampleFindings(): Finding[] {
  return [
    {
      ruleId: 'COST-001',
      category: 'COST',
      severity: 'CRITICAL',
      title: 'Unprotected AI Route',
      message: 'Public route calls OpenAI without rate limiting.',
      filePath: 'app/api/chat/route.ts',
      line: 14,
      snippet: 'await openai.chat.completions.create({ model: "gpt-4o", messages })',
      estimatedHourlyUsd: 185.5,
      estimatedModel: 'gpt-4o',
      fixPrompt: 'Add Upstash sliding-window rate limiting and auth check.',
      patchSnippet: 'const { success } = await ratelimit.limit(user.id);',
      docsAnchor: '#rule-COST-001'
    },
    {
      ruleId: 'SUPA-001',
      category: 'SUPA',
      severity: 'CRITICAL',
      title: 'Table Missing RLS',
      message: 'CREATE TABLE public.invoices lacks ENABLE ROW LEVEL SECURITY.',
      filePath: 'supabase/migrations/001_init.sql',
      line: 22,
      snippet: 'CREATE TABLE public.invoices (id uuid primary key, user_id uuid);',
      fixPrompt: 'Enable RLS on public.invoices and scope policies to auth.uid().',
      patchSnippet: 'ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;',
      docsAnchor: '#rule-SUPA-001'
    },
    {
      ruleId: 'PAY-002',
      category: 'PAY',
      severity: 'HIGH',
      title: 'Webhook Parses JSON Before Signature Check',
      message: 'await req.json() called before stripe.webhooks.constructEvent.',
      filePath: 'app/api/stripe/webhook/route.ts',
      line: 8,
      snippet: 'const body = await req.json();',
      fixPrompt: 'Read raw text via await req.text() before constructEvent.',
      patchSnippet: 'const rawBody = await req.text();',
      docsAnchor: '#rule-PAY-002'
    }
  ];
}

function makeReport(tier: LicenseTier = 'free', findings: Finding[] = makeSampleFindings()): ScanReport {
  return buildReportFromFindings({
    findings,
    filesScanned: 12,
    detectedStack: ['nextjs', 'supabase', 'stripe', 'openai'],
    tier,
    scannedAt: '2026-12-09T21:00:00.000Z'
  });
}

function makeRawReportWithSecretLeak(tier: LicenseTier = 'launch_pass'): ScanReport {
  const s = makeDynamicFakeSecrets();
  const rawFindings: Finding[] = [
    {
      ruleId: 'APP-002',
      category: 'APP',
      severity: 'CRITICAL',
      title: 'Hardcoded Secret Exposed',
      message: `Found ${s.stripe} and ${s.polar} and ${s.dbUri}`,
      filePath: 'src/lib/client.ts',
      line: 3,
      snippet: `const k = "${s.openai}"; const gh = "${s.github}";`,
      fixPrompt: `Remove ${s.stripe} and read process.env instead.`,
      patchSnippet: `const key = process.env.STRIPE_SECRET_KEY!; // never ${s.polar}`,
      docsAnchor: '#rule-APP-002'
    },
    {
      ruleId: 'PAY-007',
      category: 'PAY',
      severity: 'CRITICAL',
      title: 'Payment Key Leak',
      message: `Exposed ${s.github}`,
      filePath: 'src/lib/pay.ts',
      line: 9,
      snippet: `POLAR_TOKEN=${s.polar}`,
      fixPrompt: `Rotate ${s.polar}`,
      docsAnchor: '#rule-PAY-007'
    }
  ];
  const gated = applyTierGating(rawFindings, tier);
  const score = computeScore(gated);
  return {
    schemaVersion: PRODUCT_CONFIG.product.schemaVersion,
    toolVersion: PRODUCT_CONFIG.product.version,
    scannedAt: '2026-12-09T21:00:00.000Z',
    filesScanned: 5,
    score,
    verdict: computeVerdict(score, gated),
    blastRadius: computeBlastRadius(gated),
    categories: computeCategorySummaries(gated),
    findings: gated,
    detectedStack: ['nextjs', 'stripe', 'polar'],
    tierApplied: tier
  };
}

describe('Generators & Renderers (W1-C)', () => {
  it('enforces Option-B free vs launch_pass vs pro_agency gating in Fix Prompts bundle', () => {
    const freeReport = makeReport('free');
    const freeBundle = formatFixPromptsBundle(freeReport);
    expect(freeBundle).toContain(PRODUCT_CONFIG.product.name);
    expect(freeBundle).toContain('Fix [COST-001]');
    expect(freeBundle).toContain(PRODUCT_CONFIG.pricing.launchPass.billingLabel);
    expect(freeBundle).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(freeBundle).toContain(PRODUCT_CONFIG.pricing.proAgency.checkoutUrl);
    expect(freeBundle).not.toContain('Enable RLS on public.invoices');

    const launchBundle = formatFixPromptsBundle(makeReport('launch_pass'));
    expect(launchBundle).toContain('Fix [COST-001]');
    expect(launchBundle).toContain('Fix [SUPA-001]');
    expect(launchBundle).toContain('Fix [PAY-002]');
    expect(launchBundle).not.toContain('additional fix prompt(s) locked');

    const proBundle = formatFixPromptsBundle(makeReport('pro_agency'));
    expect(proBundle).toContain('Fix [SUPA-001]');
    expect(proBundle).toContain('Fix [PAY-002]');
  });

  it('buildFixPrompt returns upgrade message when finding is gated and full prompt when unlocked', () => {
    const freeReport = makeReport('free');
    const unlockedPrompt = buildFixPrompt(freeReport.findings[0], freeReport.detectedStack);
    expect(unlockedPrompt).toContain('app/api/chat/route.ts:14');
    expect(unlockedPrompt).toContain('COST-001');
    expect(unlockedPrompt).toContain(getRuleDocsUrl('#rule-COST-001'));

    const gatedPrompt = buildFixPrompt(freeReport.findings[1], freeReport.detectedStack);
    expect(gatedPrompt).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(gatedPrompt).toContain(PRODUCT_CONFIG.pricing.launchPass.billingLabel);
    expect(gatedPrompt).not.toContain('supabase/migrations/001_init.sql');
  });

  it('generates deterministic patch templates across COST, SUPA, PAY, APP, and LIVE rules', () => {
    const supaPatch = getPatchTemplate('SUPA-001', { tableName: 'public.orders' });
    expect(supaPatch).toContain('ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY');
    expect(supaPatch).toContain('auth.uid()');

    const payPatch = getPatchTemplate('PAY-002', { filePath: 'app/api/webhook/route.ts' });
    expect(payPatch).toContain('await req.text()');
    expect(payPatch).toContain('constructEvent');

    const costPatch = getPatchTemplate('COST-001');
    expect(costPatch).toContain('Ratelimit');
    expect(costPatch).toContain('429');

    const mcpPatch = getPatchTemplate('APP-005');
    expect(mcpPatch).toContain('@modelcontextprotocol/server-github@');

    const livePatch = getPatchTemplate('LIVE-005');
    expect(livePatch).toContain('Strict-Transport-Security');
  });

  it('generates stack-aware .cursor/rules/shipfuse.mdc and CLAUDE.md with valid YAML frontmatter', () => {
    const report = makeReport('launch_pass');
    const rules = generateCursorRules(report);

    expect(rules.cursorMdc).toMatch(/^---\n[\s\S]*alwaysApply: true\n---/);
    expect(rules.cursorMdc).toContain('globs:');
    expect(rules.cursorMdc).toContain('Supabase & Postgres RLS');
    expect(rules.cursorMdc).toContain('Stripe Billing & Webhooks');
    expect(rules.cursorMdc).toContain('OpenAI Cost & Abuse Guardrails');
    expect(rules.cursorMdc).toContain('Active Pre-Launch Fuse Alerts');
    expect(rules.cursorMdc).toContain('COST (BLOWN)');

    expect(rules.claudeMd).toContain(PRODUCT_CONFIG.product.name);
    expect(rules.claudeMd).toContain(getPortalUrl('/'));
    expect(rules.claudeMd).toContain('Supabase & Postgres RLS');

    const fromArray = generateCursorRules(['mcp', 'cloudflare-workers', 'polar', 'vite', 'gemini', 'anthropic']);
    expect(fromArray.cursorMdc).toContain('MCP Server Configuration');
    expect(fromArray.cursorMdc).toContain('Cloudflare Workers Edge Security');
    expect(fromArray.cursorMdc).toContain('Polar Billing & License Keys');
    expect(fromArray.cursorMdc).toContain('Google Gemini');
    expect(fromArray.cursorMdc).toContain('Anthropic Claude');
  });

  it('enforces free vs paid gating and SSoT checkout links in HTML Dossier', () => {
    const freeHtml = renderReceiptHtml(makeReport('free'), { projectName: 'My SaaS' });
    expect(freeHtml).toContain('Free Local Guard Preview');
    expect(freeHtml).toContain('LOCKED ON FREE TIER');
    expect(freeHtml).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(freeHtml).toContain(PRODUCT_CONFIG.pricing.proAgency.checkoutUrl);
    expect(freeHtml).toContain(PRODUCT_CONFIG.pricing.launchPass.billingLabel);
    expect(freeHtml).toContain(PRODUCT_CONFIG.pricing.proAgency.billingLabel);

    const paidHtml = renderReceiptHtml(makeReport('launch_pass'), { projectName: 'My SaaS' });
    expect(paidHtml).not.toContain('Free Local Guard Preview');
    expect(paidHtml).not.toContain('LOCKED ON FREE TIER');
    expect(paidHtml).toContain('Deterministic Patch Snippet');
  });

  it('allows white-label branding ONLY on pro_agency tier and sanitizes brandColor', () => {
    const whiteLabel = {
      brandName: 'Acme Security Lab',
      brandColor: '#11aa55',
      footerNote: 'Confidential Client Audit'
    };

    const freeHtml = renderReceiptHtml(makeReport('free'), { whiteLabel });
    expect(freeHtml).not.toContain('Acme Security Lab');
    expect(freeHtml).toContain(PRODUCT_CONFIG.product.name);

    const launchHtml = renderReceiptHtml(makeReport('launch_pass'), { whiteLabel });
    expect(launchHtml).not.toContain('Acme Security Lab');
    expect(launchHtml).toContain(PRODUCT_CONFIG.studio.name);

    const agencyHtml = renderReceiptHtml(makeReport('pro_agency'), { whiteLabel });
    expect(agencyHtml).toContain('Acme Security Lab');
    expect(agencyHtml).toContain('Confidential Client Audit');
    expect(agencyHtml).toContain('#11aa55');
    expect(agencyHtml).not.toContain(PRODUCT_CONFIG.studio.name);

    const unsafeColorHtml = renderReceiptHtml(makeReport('pro_agency'), {
      whiteLabel: { brandName: 'SafeCo', brandColor: 'red; background:url(javascript:alert(1))' }
    });
    expect(unsafeColorHtml).not.toContain('javascript:alert');
  });

  it('escapes HTML XSS payloads, emits zero <script> tags or inline handlers, and supports styleNonce', () => {
    const xssFinding: Finding = {
      ruleId: 'APP-007',
      category: 'APP',
      severity: 'HIGH',
      title: '<script>alert(1)</script>',
      message: 'Unsafe HTML <img src=x onerror=alert(1)> detected',
      filePath: 'app/<evil>/page.tsx',
      line: 5,
      snippet: '<div onclick="alert(2)">danger</div>',
      fixPrompt: 'Remove <script>xss</script>',
      patchSnippet: 'const safe = "<script>nope</script>";',
      docsAnchor: '#rule-APP-007'
    };
    const report = makeReport('launch_pass', [xssFinding]);
    const html = renderReceiptHtml(report, {
      projectName: '<script>alert("proj")</script>',
      styleNonce: 'nonce-12345'
    });

    expect(html).toContain('<style nonce="nonce-12345">');
    expect(html.toLowerCase()).not.toContain('<script');
    expect(html.toLowerCase()).not.toContain('<img');
    expect(html).not.toMatch(/<[^>]+\son[a-z]+\s*=/i);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;div onclick=&quot;alert(2)&quot;&gt;danger&lt;/div&gt;');
  });

  it('includes macOS Sequoia dark mode and print media styles in HTML Dossier', () => {
    const html = renderReceiptHtml(makeReport('launch_pass'));
    expect(html).toContain('@media (prefers-color-scheme: dark)');
    expect(html).toContain('@media print');
    expect(html).toContain('5-Fuse Circuit Breaker Status');
    expect(html).toContain('$185.50');
  });

  it('guarantees zero unredacted secrets across HTML, Markdown, Terminal, Fix Prompts, and Cursor Rules', () => {
    const leakyReport = makeRawReportWithSecretLeak('launch_pass');
    const s = makeDynamicFakeSecrets();

    const html = renderReceiptHtml(leakyReport);
    const md = renderReceiptMarkdown(leakyReport, { includeBadge: true });
    const term = renderReceiptTerminal(leakyReport, { color: false });
    const bundle = formatFixPromptsBundle(leakyReport);
    const rules = generateCursorRules(leakyReport);

    for (const output of [html, md, term, bundle, rules.cursorMdc, rules.claudeMd]) {
      expect(containsUnredactedSecret(output)).toBe(false);
      expect(output).not.toContain(s.stripe);
      expect(output).not.toContain(s.openai);
      expect(output).not.toContain(s.polar);
      expect(output).not.toContain(s.github);
      expect(output).not.toContain('SuperSecretDbPass99');
    }
  });

  it('renders GitHub PR Markdown comment with marker, Trust Badge, escaped table cells, and SSoT URLs', () => {
    const freeReport = makeReport('free');
    const md = renderReceiptMarkdown(freeReport, {
      projectName: 'my|repo',
      includeBadge: true
    });

    expect(md.startsWith(PR_COMMENT_MARKER)).toBe(true);
    expect(md).toContain('my\\|repo');
    expect(md).toContain('5-Fuse Circuit Breaker');
    expect(md).toContain('NO_GO');
    expect(md).toContain('$185.50/hr');
    expect(md).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(md).toContain(getPortalUrl('/'));

    const badge = renderTrustBadgeMarkdown(makeReport('launch_pass', []), { projectName: 'CleanApp' });
    expect(badge).toContain('SHIP_READY');
    expect(badge).toContain('brightgreen');
    expect(badge).toContain(`](${getPortalUrl('/')})`);
  });

  it('strips all ANSI escape sequences when color: false in renderReceiptTerminal', () => {
    const report = makeReport('free');
    const plain = renderReceiptTerminal(report, { color: false, projectName: 'DemoApp' });
    // eslint-disable-next-line no-control-regex
    expect(plain).not.toMatch(/\x1b\[/);
    expect(plain).toContain('NO_GO');
    expect(plain).toContain('$185.50/hr');
    expect(plain).toContain('COST:BLOWN');
    expect(plain).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);

    const colored = renderReceiptTerminal(report, { color: true });
    // eslint-disable-next-line no-control-regex
    expect(colored).toMatch(/\x1b\[/);
  });

  it('respects maxFindings truncation in renderReceiptTerminal', () => {
    const report = makeReport('launch_pass');
    const truncated = renderReceiptTerminal(report, { color: false, maxFindings: 1 });
    expect(truncated).toContain('Top Findings (1 of 3)');
    expect(truncated).toContain('...and 2 additional finding(s).');
  });

  it('renders SHIP_READY clean state properly across all renderers and Fix Prompts bundle', () => {
    const clean = makeReport('free', []);
    expect(clean.verdict).toBe('SHIP_READY');
    expect(clean.score).toBe(100);

    const bundle = formatFixPromptsBundle(clean);
    expect(bundle).toContain('0 findings require remediation');

    const html = renderReceiptHtml(clean);
    expect(html).toContain('SHIP READY');
    expect(html).toContain('0 security or bill-shock findings detected');

    const md = renderReceiptMarkdown(clean);
    expect(md).toContain('All 5 fuses SAFE');

    const term = renderReceiptTerminal(clean, { color: false });
    expect(term).toContain('Clea');
    expect(term).toContain('0 findings detected');
  });

  it('keeps SSoT URLs and pricing strictly sourced from PRODUCT_CONFIG in all surfaces', () => {
    const report = makeReport('free');
    const bundle = formatFixPromptsBundle(report);
    const html = renderReceiptHtml(report);
    const md = renderReceiptMarkdown(report);
    const term = renderReceiptTerminal(report, { color: false });

    for (const out of [bundle, html, md, term]) {
      expect(out).toContain(PRODUCT_CONFIG.pricing.launchPass.billingLabel);
      expect(out).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    }
  });

  it('truncates cursorRules on free tier via formatCursorRulesForTier and unlocks completely on launch_pass', () => {
    const report = makeReport('launch_pass');
    const raw = generateCursorRules(report);
    const freeTiered = formatCursorRulesForTier(raw, 'free');
    expect(freeTiered.gated).toBe(true);
    expect(freeTiered.lockedRulesCount).toBeGreaterThan(0);
    expect(freeTiered.cursorMdc).toContain('locked on Free Local Guard');
    expect(freeTiered.cursorMdc).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(freeTiered.cursorMdc.length).toBeLessThan(raw.cursorMdc.length);

    const proTiered = formatCursorRulesForTier(raw, 'launch_pass');
    expect(proTiered.gated).toBe(false);
    expect(proTiered.lockedRulesCount).toBe(0);
    expect(proTiered.cursorMdc).toBe(raw.cursorMdc);
    expect(proTiered.claudeMd).toBe(raw.claudeMd);
  });

  it('embeds deterministic integrity stamp on unlocked HTML dossiers and generates prioritized fix-plan', () => {
    const freeReport = makeReport('free');
    const paidReport = makeReport('launch_pass');
    const stamp1 = computeDossierIntegrityStamp(paidReport);
    const stamp2 = computeDossierIntegrityStamp(paidReport);
    expect(stamp1).toMatch(/^SF-[0-9A-F]{16}$/);
    expect(stamp1).toBe(stamp2);

    const freeHtml = renderReceiptHtml(freeReport);
    const paidHtml = renderReceiptHtml(paidReport);
    expect(freeHtml).not.toContain(`Stamp: <code>${stamp1}</code>`);
    expect(paidHtml).toContain(`Stamp: <code>${stamp1}</code>`);

    const freePlan = formatFixPlanMarkdown(freeReport, 'demo-app');
    const paidPlan = formatFixPlanMarkdown(paidReport, 'demo-app');
    expect(freePlan).toContain('Execution Checklist');
    expect(freePlan).toContain('remediation step(s) locked');
    expect(paidPlan).not.toContain('remediation step(s) locked');
    expect(paidPlan).toContain('Fix [SUPA-001]');
  });
});
