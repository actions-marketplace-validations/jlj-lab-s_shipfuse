import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import {
  ALL_LOCAL_RULES,
  PRODUCT_CONFIG,
  MODEL_PRICING_TABLE,
  calculateBillShock,
  redactSnippet,
  containsUnredactedSecret,
  computeScore,
  computeVerdict,
  computeBlastRadius,
  applyTierGating,
  scanFiles,
  renderReceiptHtml,
  renderReceiptMarkdown,
  renderReceiptTerminal,
  formatFixPromptsBundle,
  generateCursorRules,
  type Finding,
  type ScanFileInput
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, '../../../fixtures');

function loadFixtureRepo(name: string): ScanFileInput[] {
  const root = path.join(FIXTURES_DIR, name);
  const out: ScanFileInput[] = [];
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        out.push({
          path: path.relative(root, full).replace(/\\/g, '/'),
          content: fs.readFileSync(full, 'utf8')
        });
      }
    }
  }
  walk(root);
  return out;
}

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    ruleId: 'COST-001',
    category: 'COST',
    severity: 'CRITICAL',
    title: 'Unprotected AI Route',
    message: 'Route invokes OpenAI without a rate limit.',
    filePath: 'app/api/chat/route.ts',
    line: 10,
    snippet: 'await openai.chat.completions.create(...)',
    estimatedHourlyUsd: 142.5,
    estimatedModel: 'gpt-4o',
    fixPrompt: 'Add Upstash rate limiting to app/api/chat/route.ts',
    patchSnippet: 'const { success } = await ratelimit.limit(ip);',
    docsAnchor: '#rule-COST-001',
    ...overrides
  };
}

describe('Core Frozen SSoT Contracts & Audit Gate 1 E2E', () => {
  it('registers exactly 37 unique local rules across COST (9), SUPA (10), PAY (8), and APP (10)', () => {
    expect(ALL_LOCAL_RULES).toHaveLength(37);
    const ids = new Set(ALL_LOCAL_RULES.map((r) => r.id));
    expect(ids.size).toBe(37);
    for (let i = 1; i <= 9; i++) expect(ids.has(`COST-00${i}`)).toBe(true);
    for (let i = 1; i <= 10; i++) expect(ids.has(`SUPA-${String(i).padStart(3, '0')}`)).toBe(true);
    for (let i = 1; i <= 8; i++) expect(ids.has(`PAY-00${i}`)).toBe(true);
    for (let i = 1; i <= 10; i++) expect(ids.has(`APP-${String(i).padStart(3, '0')}`)).toBe(true);
  });

  it('exposes Option B commercial pricing from single PRODUCT_CONFIG', () => {
    expect(PRODUCT_CONFIG.pricing.free.freeFixPrompts).toBe(1);
    expect(PRODUCT_CONFIG.pricing.free.dailyLiveUrlChecks).toBe(2);
    expect(PRODUCT_CONFIG.pricing.launchPass.priceUsd).toBe(12);
    expect(PRODUCT_CONFIG.pricing.proAgency.priceUsd).toBe(9);
    expect(PRODUCT_CONFIG.polar.launchPass.checkoutUrl).toMatch(/^https:\/\/buy\.polar\.sh\//);
    expect(PRODUCT_CONFIG.polar.proAgency.checkoutUrl).toMatch(/^https:\/\/buy\.polar\.sh\//);
  });

  it('redacts every secret token class without leaking raw credentials', () => {
    const fakePolar = 'polar_oat_' + 'fakeTestToken0123456789';
    const fakeGh = 'ghp_' + 'FakeTestGitHubToken01234567890';
    const fakeStripe1 = ['sk', 'live', '51TestSecretValue99999999a9f2'].join('_');
    const fakeStripe2 = ['sk', 'live', 'test-with_dash_99999999abcd'].join('_');
    const fakeOpenAi = ['sk', 'proj', 'TestSecretOpenAIKey99999999abcd'].join('-');
    const samples = [
      `const k = "${fakeStripe1}";`,
      `const k2 = "${fakeStripe2}";`,
      `OPENAI_API_KEY=${fakeOpenAi}`,
      `POLAR_TOKEN=${fakePolar}`,
      `GH=${fakeGh}`,
      '"MY_CUSTOM_API_KEY": "custom_secret_99999999"',
      '"DB_PASSWORD": "My$ecretPassword!9999"',
      'const s = "sbp_1234567890";',
      'DATABASE_URL=postgres://admin:SuperSecretPass99@db.example.com:5432/app',
      'JWT=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.FakeSigValue123456'
    ];
    for (const raw of samples) {
      const redacted = redactSnippet(raw);
      expect(containsUnredactedSecret(redacted)).toBe(false);
      expect(redacted).not.toContain('SuperSecretPass99');
      expect(redacted).not.toContain('My$ecretPassword');
      expect(redacted).not.toContain('custom_secret_9999');
      expect(redacted).not.toContain('99999999');
    }
  });

  it('implements exact deterministic scoring and verdict formulas', () => {
    const oneCrit = [makeFinding({ ruleId: 'COST-001', severity: 'CRITICAL' })];
    expect(computeScore(oneCrit)).toBe(75);
    expect(computeVerdict(75, oneCrit)).toBe('NO_GO');

    const fiveSameCrit = Array.from({ length: 5 }, (_, i) =>
      makeFinding({ ruleId: 'COST-001', severity: 'CRITICAL', line: i + 1 })
    );
    expect(computeScore(fiveSameCrit)).toBe(60);

    const warnFindings = [
      makeFinding({ ruleId: 'COST-003', severity: 'HIGH' }),
      makeFinding({ ruleId: 'APP-008', category: 'APP', severity: 'MEDIUM' })
    ];
    expect(computeScore(warnFindings)).toBe(83);
    expect(computeVerdict(83, warnFindings)).toBe('WARN');

    expect(computeScore([])).toBe(100);
    expect(computeVerdict(100, [])).toBe('SHIP_READY');
  });

  it('enforces Option B free-tier gating (1 free fix prompt) and unlocks paid tiers', () => {
    const twoFindings = [
      makeFinding({ ruleId: 'COST-001', severity: 'CRITICAL', line: 5 }),
      makeFinding({ ruleId: 'PAY-001', category: 'PAY', severity: 'CRITICAL', filePath: 'app/api/webhook/route.ts', line: 12 })
    ];

    const freeGated = applyTierGating(twoFindings, 'free');
    expect(freeGated[0].gated).toBe(false);
    expect(freeGated[0].fixPrompt).toContain('Upstash');
    expect(freeGated[1].gated).toBe(true);
    expect(freeGated[1].patchSnippet).toBeUndefined();
    expect(freeGated[1].fixPrompt).toContain('$12');

    const paidUnlocked = applyTierGating(twoFindings, 'launch_pass');
    expect(paidUnlocked.every((f) => f.gated === false && Boolean(f.patchSnippet))).toBe(true);
  });

  it('calculates deterministic $/hr AI bill-shock from pricing-models SSoT', () => {
    expect(MODEL_PRICING_TABLE.length).toBeGreaterThanOrEqual(10);
    const gpt4o = calculateBillShock('gpt-4o', { requestsPerMinute: 100 });
    expect(gpt4o.model.id).toBe('gpt-4o');
    expect(gpt4o.hourlyUsd).toBeGreaterThan(100);
    expect(gpt4o.dailyUsd).toBeCloseTo(gpt4o.hourlyUsd * 24, 1);

    const blast = computeBlastRadius([
      makeFinding({ filePath: 'app/api/chat/route.ts', estimatedHourlyUsd: 142.5 }),
      makeFinding({ filePath: 'app/api/image/route.ts', ruleId: 'COST-004', estimatedHourlyUsd: 720 })
    ]);
    expect(blast.hourlyUsd).toBe(862.5);
    expect(blast.drivers).toHaveLength(2);
  });

  it('Audit Gate 1 E2E: vulnerable-saas triggers all 4 categories, NO_GO, $/hr blast radius, and ZERO secret leaks across all renderers', () => {
    const files = loadFixtureRepo('vulnerable-saas');
    const freeReport = scanFiles(files, { tier: 'free' });
    const paidReport = scanFiles(files, { tier: 'launch_pass' });

    expect(freeReport.verdict).toBe('NO_GO');
    expect(freeReport.score).toBeLessThan(60);
    expect(freeReport.categories.COST.status).toBe('BLOWN');
    expect(freeReport.categories.SUPA.status).toBe('BLOWN');
    expect(freeReport.categories.PAY.status).toBe('BLOWN');
    expect(freeReport.categories.APP.status).toBe('BLOWN');
    expect(freeReport.blastRadius.hourlyUsd).toBeGreaterThan(500);

    // Free gating: exactly 1 unlocked finding, rest gated
    expect(freeReport.findings.filter((f) => !f.gated)).toHaveLength(1);
    expect(freeReport.findings.filter((f) => f.gated).length).toBeGreaterThan(5);
    // Paid unlocked: 0 gated
    expect(paidReport.findings.filter((f) => f.gated)).toHaveLength(0);

    // Zero secret leaks across JSON, HTML, Markdown, Terminal, Fix Prompts, and Cursor Rules
    const outputs = [
      JSON.stringify(freeReport),
      JSON.stringify(paidReport),
      renderReceiptHtml(paidReport, { projectName: 'vulnerable-saas' }),
      renderReceiptMarkdown(paidReport, { projectName: 'vulnerable-saas' }),
      renderReceiptTerminal(paidReport, { color: false, projectName: 'vulnerable-saas' }),
      formatFixPromptsBundle(paidReport),
      generateCursorRules(paidReport).cursorMdc,
      generateCursorRules(paidReport).claudeMd
    ];
    for (const out of outputs) {
      expect(containsUnredactedSecret(out)).toBe(false);
    }
  });

  it('Audit Gate 1 E2E: clean-saas produces SHIP_READY with 0 CRITICAL and 0 HIGH false positives', () => {
    const files = loadFixtureRepo('clean-saas');
    const report = scanFiles(files, { tier: 'free' });
    const critOrHigh = report.findings.filter((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH');
    expect(critOrHigh).toEqual([]);
    expect(report.verdict).toBe('SHIP_READY');
    expect(report.score).toBeGreaterThanOrEqual(85);
  });

  it('v0.2.1 E2E fixes: skips test files in COST/PAY/SUPA-005, scopes SUPA-001 per monorepo app, ignores doc hosts & supports shipfuse-ignore directives', () => {
    const report = scanFiles([
      {
        path: 'src/__tests__/billing.test.ts',
        content: [
          "import OpenAI from 'openai';",
          "export async function POST(req: Request) { const e = await req.json(); if (e.type === 'checkout.session.completed') return Response.json({}); return openai.chat.completions.create({ model: 'gpt-4o', messages: [] }); }",
          "const k = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;"
        ].join('\n')
      },
      {
        path: 'scripts/docs.mjs',
        content: 'const desc = "Supports OpenAI, Anthropic, and ElevenLabs. Example: export async function POST(req) {}";'
      },
      {
        path: 'src/docs-example.ts',
        content: 'export const SAMPLE_DB = "postgres://admin:DemoPass123@db.example.com:5432/app";'
      },
      {
        path: 'apps/clean/supabase/migrations/001.sql',
        content: 'CREATE TABLE public.orders (id uuid primary key);\nALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;'
      },
      {
        path: 'apps/vuln/supabase/migrations/001.sql',
        content: 'CREATE TABLE public.orders (id uuid primary key);'
      },
      {
        path: 'app/api/suppressed/route.ts',
        content: [
          "import OpenAI from 'openai';",
          'export async function POST(req: Request) {',
          '  // shipfuse-ignore-next-line COST-001 COST-002 COST-003 COST-008',
          "  return openai.chat.completions.create({ model: 'gpt-4o', messages: [] });",
          '}'
        ].join('\n')
      }
    ]);

    // Zero false positives from tests, docs script, example.com URI, or suppressed lines
    expect(report.findings.some((f) => f.filePath.includes('billing.test.ts'))).toBe(false);
    expect(report.findings.some((f) => f.filePath === 'scripts/docs.mjs')).toBe(false);
    expect(report.findings.some((f) => f.filePath === 'src/docs-example.ts')).toBe(false);
    expect(report.findings.some((f) => f.filePath === 'app/api/suppressed/route.ts')).toBe(false);
    // Monorepo SUPA-001 accurately catches apps/vuln despite apps/clean enabling RLS on public.orders
    expect(report.findings.some((f) => f.ruleId === 'SUPA-001' && f.filePath === 'apps/vuln/supabase/migrations/001.sql')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'SUPA-001' && f.filePath === 'apps/clean/supabase/migrations/001.sql')).toBe(false);
  });
});
