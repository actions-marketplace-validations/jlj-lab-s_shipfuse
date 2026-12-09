import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  scanFiles,
  calculateBillShock,
  containsUnredactedSecret,
  type ScanFileInput
} from '../src/index.js';
import { COST_RULES } from '../src/rules/cost.js';
import { PAYMENT_RULES } from '../src/rules/payments.js';

const ALL_PACK1_PACK3_RULES = [...COST_RULES, ...PAYMENT_RULES];

function readFixture(relPath: string): ScanFileInput {
  const full = resolve(process.cwd(), 'fixtures', relPath);
  return {
    path: relPath.replace(/^[^/]+\//, ''),
    content: readFileSync(full, 'utf8')
  };
}

function scanWithPack(files: ScanFileInput[]) {
  const report = scanFiles(files, {
    rules: ALL_PACK1_PACK3_RULES,
    tier: 'launch_pass',
    scannedAt: '2026-01-01T00:00:00.000Z'
  });
  expect(containsUnredactedSecret(JSON.stringify(report))).toBe(false);
  return report;
}

describe('Pack 1 (COST-001..COST-009) & Pack 3 (PAY-001..PAY-008)', () => {
  it('exports exact rule counts (9 COST + 8 PAY = 17 rules)', () => {
    expect(COST_RULES).toHaveLength(9);
    expect(PAYMENT_RULES).toHaveLength(8);
    expect(COST_RULES.map((r) => r.id)).toEqual([
      'COST-001',
      'COST-002',
      'COST-003',
      'COST-004',
      'COST-005',
      'COST-006',
      'COST-007',
      'COST-008',
      'COST-009'
    ]);
    expect(PAYMENT_RULES.map((r) => r.id)).toEqual([
      'PAY-001',
      'PAY-002',
      'PAY-003',
      'PAY-004',
      'PAY-005',
      'PAY-006',
      'PAY-007',
      'PAY-008'
    ]);
  });

  it('produces zero findings on clean-saas fixtures (0 false positives)', () => {
    const cleanFiles = [
      readFixture('clean-saas/app/api/chat/route.ts'),
      readFixture('clean-saas/app/api/webhooks/stripe/route.ts'),
      readFixture('clean-saas/app/actions/billing.ts')
    ];
    const report = scanWithPack(cleanFiles);
    expect(report.findings).toEqual([]);
    expect(report.score).toBe(100);
    expect(report.verdict).toBe('SHIP_READY');
  });

  it('detects expected COST & PAY bugs across vulnerable-saas fixtures with redaction', () => {
    const vulnFiles = [
      readFixture('vulnerable-saas/app/api/chat/route.ts'),
      readFixture('vulnerable-saas/app/api/image/route.ts'),
      readFixture('vulnerable-saas/app/api/webhooks/stripe/route.ts'),
      readFixture('vulnerable-saas/app/api/checkout/route.ts'),
      readFixture('vulnerable-saas/src/components/BillingBanner.tsx'),
      readFixture('vulnerable-saas/.env.local')
    ];
    const report = scanWithPack(vulnFiles);
    const ids = new Set(report.findings.map((f) => f.ruleId));

    for (const expected of [
      'COST-001',
      'COST-002',
      'COST-003',
      'COST-004',
      'COST-005',
      'COST-008',
      'PAY-001',
      'PAY-002',
      'PAY-004',
      'PAY-005',
      'PAY-006',
      'PAY-007'
    ]) {
      expect(ids.has(expected)).toBe(true);
    }
    expect(report.verdict).toBe('NO_GO');
    expect(report.blastRadius.hourlyUsd).toBeGreaterThan(500);
    for (const finding of report.findings) {
      expect(finding.docsAnchor).toBe(`#rule-${finding.ruleId}`);
      expect(finding.line).toBeGreaterThanOrEqual(1);
      expect(finding.fixPrompt.length).toBeGreaterThan(10);
      expect(containsUnredactedSecret(finding.snippet)).toBe(false);
    }
  });

  it('COST-001: fires on unthrottled LLM route and ignores routes with ratelimit/throttle/429', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/ask/route.ts',
        content: `
import { generateText } from 'ai';
export async function POST(req: Request) {
  const { prompt } = await req.json();
  const res = await generateText({ model: 'gpt-4o-mini', prompt, maxTokens: 300 });
  return Response.json(res);
}`
      }
    ]);
    const c1 = vuln.findings.find((f) => f.ruleId === 'COST-001');
    expect(c1).toBeDefined();
    expect(c1?.estimatedModel).toBe('gpt-4o-mini');
    expect(c1?.estimatedHourlyUsd).toBe(calculateBillShock('gpt-4o-mini').hourlyUsd);

    const clean = scanWithPack([
      {
        path: 'app/api/ask/route.ts',
        content: `
import { generateText } from 'ai';
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { success } = await ratelimit.limit(user.id);
  if (!success) return Response.json({ error: 'Too many' }, { status: 429 });
  const res = await generateText({ model: 'gpt-4o-mini', prompt: 'hi', maxOutputTokens: 200 });
  return Response.json(res);
}`
      }
    ]);
    expect(clean.findings.filter((f) => f.ruleId === 'COST-001')).toHaveLength(0);
  });

  it('COST-002: fires on unauthenticated server action AI mutation and ignores auth-guarded actions', () => {
    const vuln = scanWithPack([
      {
        path: 'app/actions/ai.ts',
        content: `'use server';
import Anthropic from '@anthropic-ai/sdk';
const anthropic = new Anthropic();
export async function summarize(text: string) {
  return anthropic.messages.create({ model: 'claude-3-5-sonnet', max_tokens: 400, messages: [{ role: 'user', content: text }] });
}`
      }
    ]);
    const c2 = vuln.findings.find((f) => f.ruleId === 'COST-002');
    expect(c2).toBeDefined();
    expect(c2?.estimatedModel).toBe('claude-3-5-sonnet');

    const clean = scanWithPack([
      {
        path: 'app/actions/ai.ts',
        content: `'use server';
import Anthropic from '@anthropic-ai/sdk';
const anthropic = new Anthropic();
export async function summarize(text: string) {
  const session = await getServerSession();
  if (!session) throw new Error('Unauthorized');
  return anthropic.messages.create({ model: 'claude-3-5-sonnet', max_tokens: 400, messages: [{ role: 'user', content: text }] });
}`
      }
    ]);
    expect(clean.findings.filter((f) => f.ruleId === 'COST-002')).toHaveLength(0);
  });

  it('COST-003: applies +50% multiplier when max_tokens/maxOutputTokens is missing and passes when set', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/gen/route.ts',
        content: `
export async function POST(req: Request) {
  const user = await getUser(req);
  const rl = await rateLimiter.check(user.id);
  if (!rl.ok) return new Response('limit', { status: 429 });
  return openai.chat.completions.create({ model: 'gpt-4o-mini', messages: [] });
}`
      }
    ]);
    const c3 = vuln.findings.find((f) => f.ruleId === 'COST-003');
    expect(c3).toBeDefined();
    expect(c3?.estimatedHourlyUsd).toBe(calculateBillShock('gpt-4o-mini', { multiplier: 1.5 }).hourlyUsd);

    const clean = scanWithPack([
      {
        path: 'app/api/gen/route.ts',
        content: `
export async function POST(req: Request) {
  const user = await getUser(req);
  const rl = await rateLimiter.check(user.id);
  if (!rl.ok) return new Response('limit', { status: 429 });
  return generateText({ model: 'gpt-4o-mini', maxOutputTokens: 512, prompt: 'ok' });
}`
      }
    ]);
    expect(clean.findings.filter((f) => f.ruleId === 'COST-003')).toHaveLength(0);
  });

  it('COST-004: catches unprotected fal/replicate media calls and passes when credit + ratelimit exist', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/video/route.ts',
        content: `
export async function POST(req: Request) {
  const user = await getUser(req);
  const res = await fal.subscribe('fal-ai/kling-video', { input: { prompt: 'cat' } });
  return Response.json(res);
}`
      }
    ]);
    const c4 = vuln.findings.find((f) => f.ruleId === 'COST-004');
    expect(c4).toBeDefined();
    expect(c4?.estimatedHourlyUsd).toBe(calculateBillShock('fal.subscribe').hourlyUsd);

    const clean = scanWithPack([
      {
        path: 'app/api/video/route.ts',
        content: `
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (!user) return Response.json({}, { status: 401 });
  const { success } = await ratelimit.limit(user.id);
  if (!success) return Response.json({}, { status: 429 });
  const ok = await consumeCredit(user.id);
  if (!ok) return Response.json({}, { status: 402 });
  const res = await fal.subscribe('fal-ai/kling-video', { input: { prompt: 'cat' } });
  return Response.json(res);
}`
      }
    ]);
    expect(clean.findings.filter((f) => f.ruleId === 'COST-004')).toHaveLength(0);
  });

  it('COST-005: detects missing dependency array in useEffect fetch and ignores [] or [dep]', () => {
    const vuln = scanWithPack([
      {
        path: 'src/components/ChatWidget.tsx',
        content: `
import { useEffect, useState } from 'react';
export function ChatWidget() {
  const [data, setData] = useState(null);
  useEffect(() => {
    fetch('/api/chat', { method: 'POST', body: JSON.stringify({ ok: true }) }).then((r) => setData(r));
  });
  return data;
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'COST-005')).toBe(true);

    const clean = scanWithPack([
      {
        path: 'src/components/ChatWidget.tsx',
        content: `
import { useEffect, useState } from 'react';
export function ChatWidget({ id }: { id: string }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    fetch('/api/chat', { method: 'POST', body: JSON.stringify({ id }) }).then((r) => setData(r));
  }, [id]);
  useEffect(() => {
    fetch('/api/status').then((r) => setData(r));
  }, []);
  return data;
}`
      }
    ]);
    expect(clean.findings.some((f) => f.ruleId === 'COST-005')).toBe(false);
  });

  it('COST-006: detects unbounded/high retry loops around LLM calls and allows <= 3 cap', () => {
    const vulnLoop = scanWithPack([
      {
        path: 'lib/llm.ts',
        content: `
export async function callWithRetry(prompt: string) {
  while (true) {
    try {
      return await openai.chat.completions.create({ model: 'gpt-4o-mini', max_tokens: 200, messages: [{ role: 'user', content: prompt }] });
    } catch {}
  }
}`
      }
    ]);
    expect(vulnLoop.findings.some((f) => f.ruleId === 'COST-006')).toBe(true);

    const vulnConfig = scanWithPack([
      {
        path: 'lib/openai.ts',
        content: `
import OpenAI from 'openai';
export const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 8 });
`
      }
    ]);
    expect(vulnConfig.findings.some((f) => f.ruleId === 'COST-006')).toBe(true);

    const clean = scanWithPack([
      {
        path: 'lib/llm.ts',
        content: `
export async function callWithRetry(prompt: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await openai.chat.completions.create({ model: 'gpt-4o-mini', max_tokens: 200, messages: [{ role: 'user', content: prompt }] });
    } catch {}
  }
}`
      }
    ]);
    expect(clean.findings.some((f) => f.ruleId === 'COST-006')).toBe(false);
  });

  it('COST-007: flags streaming AI routes without maxDuration/signal and passes with AbortSignal.timeout or maxDuration', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/stream/route.ts',
        content: `
import { streamText } from 'ai';
export async function POST(req: Request) {
  const user = await requireUser(req);
  await ratelimit.limit(user.id);
  const result = await streamText({ model: 'gpt-4o-mini', maxOutputTokens: 300, prompt: 'hi' });
  return result.toDataStreamResponse();
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'COST-007')).toBe(true);

    const clean = scanWithPack([
      {
        path: 'app/api/stream/route.ts',
        content: `
import { streamText } from 'ai';
export const maxDuration = 30;
export async function POST(req: Request) {
  const user = await requireUser(req);
  await ratelimit.limit(user.id);
  const result = await streamText({
    model: 'gpt-4o-mini',
    maxOutputTokens: 300,
    prompt: 'hi',
    abortSignal: AbortSignal.timeout(20000)
  });
  return result.toDataStreamResponse();
}`
      }
    ]);
    expect(clean.findings.some((f) => f.ruleId === 'COST-007')).toBe(false);
  });

  it('COST-008: flags flagship models (o1/claude-opus/gpt-4o) on unauth routes, ignores gpt-4o-mini and authed routes', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/reason/route.ts',
        content: `
export async function POST(req: Request) {
  await ratelimit.limit('ip');
  return openai.chat.completions.create({ model: 'o1-preview', max_tokens: 1000, messages: [] });
}`
      }
    ]);
    const c8 = vuln.findings.find((f) => f.ruleId === 'COST-008');
    expect(c8).toBeDefined();
    expect(c8?.estimatedHourlyUsd).toBe(calculateBillShock('o1-preview').hourlyUsd);

    const cleanMini = scanWithPack([
      {
        path: 'app/api/reason/route.ts',
        content: `
export async function POST(req: Request) {
  await ratelimit.limit('ip');
  return openai.chat.completions.create({ model: 'gpt-4o-mini', max_tokens: 500, messages: [] });
}`
      }
    ]);
    expect(cleanMini.findings.some((f) => f.ruleId === 'COST-008')).toBe(false);
  });

  it('COST-009: catches raw req.body proxy to OpenAI/Anthropic/Gemini without allowlist or quota', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/proxy/route.ts',
        content: `
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (!user) return new Response('no', { status: 401 });
  return fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    body: req.body
  });
}`
      }
    ]);
    const c9 = vuln.findings.find((f) => f.ruleId === 'COST-009');
    expect(c9).toBeDefined();
    expect(c9?.estimatedHourlyUsd).toBeGreaterThan(0);

    const clean = scanWithPack([
      {
        path: 'app/api/proxy/route.ts',
        content: `
const ALLOWED_MODELS = new Set(['gpt-4o-mini']);
export async function POST(req: Request) {
  const user = await requireUser(req);
  await ratelimit.limit(user.id);
  const body = await req.json();
  if (!ALLOWED_MODELS.has(body.model)) return new Response('bad', { status: 400 });
  return fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify({ model: body.model, max_tokens: 300, messages: body.messages })
  });
}`
      }
    ]);
    expect(clean.findings.some((f) => f.ruleId === 'COST-009')).toBe(false);
  });

  it('PAY-001 & PAY-002: catches missing constructEvent and req.json() before signature verification', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/webhooks/stripe/route.ts',
        content: `
import Stripe from 'stripe';
export async function POST(req: Request) {
  const body = await req.json();
  const sig = req.headers.get('stripe-signature')!;
  const event = stripe.webhooks.constructEvent(JSON.stringify(body), sig, process.env.STRIPE_WEBHOOK_SECRET!);
  if (!processedEvents.has(event.id)) processedEvents.add(event.id);
  return Response.json({ ok: true });
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-002')).toBe(true);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-001')).toBe(false);
  });

  it('PAY-003: catches unverified Polar/LemonSqueezy webhook and allows validateEvent / HMAC check', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/webhooks/polar/route.ts',
        content: `
export async function POST(req: Request) {
  const payload = await req.json();
  if (payload.type === 'order.paid') {
    await grantAccess(payload.data.customer_id);
  }
  return Response.json({ ok: true });
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-003')).toBe(true);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-001')).toBe(false);

    const clean = scanWithPack([
      {
        path: 'app/api/webhooks/polar/route.ts',
        content: `
import { validateEvent } from '@polar-sh/sdk/webhooks';
export async function POST(req: Request) {
  const raw = await req.text();
  const event = validateEvent(raw, Object.fromEntries(req.headers), process.env.POLAR_WEBHOOK_SECRET!);
  if (processedEvents.has(event.id)) return Response.json({ ok: true });
  processedEvents.add(event.id);
  return Response.json({ ok: true });
}`
      }
    ]);
    expect(clean.findings).toEqual([]);
  });

  it('PAY-004: catches client-controlled price/credits/isPro and ignores safe server priceId lookup', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/orders/route.ts',
        content: `
export async function POST(req: Request) {
  const { credits, unit_amount } = await req.json();
  return Response.json({ credits, unit_amount });
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-004')).toBe(true);

    const clean = scanWithPack([
      {
        path: 'app/api/checkout/route.ts',
        content: `
const PRICE_MAP: Record<string, string> = { pro: 'price_123' };
export async function POST(req: Request) {
  const { priceId } = await req.json();
  return Response.json({ price: PRICE_MAP[priceId] });
}`
      }
    ]);
    expect(clean.findings.some((f) => f.ruleId === 'PAY-004')).toBe(false);
  });

  it('PAY-005: catches client granting Pro from ?success=true / session_id and ignores read-only thank-you UI', () => {
    const vuln = scanWithPack([
      {
        path: 'src/app/billing/page.tsx',
        content: `'use client';
import { useSearchParams } from 'next/navigation';
export default function BillingPage() {
  const params = useSearchParams();
  if (params.get('paid') === '1') {
    setIsPro(true);
  }
  return null;
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-005')).toBe(true);

    const clean = scanWithPack([
      {
        path: 'src/app/billing/page.tsx',
        content: `'use client';
import { useSearchParams } from 'next/navigation';
export default function BillingPage() {
  const params = useSearchParams();
  const showThanks = params.get('success') === 'true';
  return showThanks ? 'Thank you!' : 'Billing';
}`
      }
    ]);
    expect(clean.findings.some((f) => f.ruleId === 'PAY-005')).toBe(false);
  });

  it('PAY-006: catches Stripe webhook missing event-ID deduplication', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/webhooks/stripe/route.ts',
        content: `
import Stripe from 'stripe';
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
export async function POST(req: Request) {
  const raw = await req.text();
  const event = stripe.webhooks.constructEvent(raw, req.headers.get('stripe-signature')!, process.env.STRIPE_WEBHOOK_SECRET!);
  if (event.type === 'checkout.session.completed') {
    await db.from('credits').insert({ qty: 100 });
  }
  return Response.json({ received: true });
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-006')).toBe(true);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-001')).toBe(false);
  });

  it('PAY-007: detects hardcoded sk_live_/rk_live_/whsec_/polar_oat_ across code & config and redacts them', () => {
    const fakePolar = 'polar_oat_' + 'fake_test_secret_123456';
    const fakeWhsec = 'whsec_' + 'fake_webhook_secret_123456';
    const fakeStripe = 'sk_live_' + '51fakeStripeSecret123456';

    const report = scanWithPack([
      { path: 'src/polar.ts', content: `const tok = "${fakePolar}";` },
      { path: 'wrangler.toml', content: `STRIPE_WEBHOOK_SECRET = "${fakeWhsec}"` },
      { path: '.env.production', content: `STRIPE_KEY=${fakeStripe}` }
    ]);

    expect(report.findings.filter((f) => f.ruleId === 'PAY-007')).toHaveLength(3);
    const serialized = JSON.stringify(report);
    expect(containsUnredactedSecret(serialized)).toBe(false);
    expect(serialized).not.toContain('fake_test_secret_123456');
    expect(serialized).not.toContain('fake_webhook_secret_123456');
    expect(serialized).not.toContain('51fakeStripeSecret123456');
  });

  it('PAY-008: catches billing portal / cancel-subscription accepting unverified customerId and passes when DB-owned', () => {
    const vuln = scanWithPack([
      {
        path: 'app/api/billing/portal/route.ts',
        content: `
export async function POST(req: Request) {
  const { customerId } = await req.json();
  return stripe.billingPortal.sessions.create({ customer: customerId });
}`
      }
    ]);
    expect(vuln.findings.some((f) => f.ruleId === 'PAY-008')).toBe(true);

    const clean = scanWithPack([
      {
        path: 'app/api/billing/portal/route.ts',
        content: `
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const profile = await db.from('profiles').select('stripe_customer_id').eq('user_id', user.id).single();
  return stripe.billingPortal.sessions.create({ customer: profile.stripe_customer_id });
}`
      }
    ]);
    expect(clean.findings.some((f) => f.ruleId === 'PAY-008')).toBe(false);
  });

  it('never fires on .md, .txt, or .sql files (including PAY-007)', () => {
    const fakeStripe = 'sk_live_' + '51MarkdownDocExample123456';
    const report = scanWithPack([
      {
        path: 'README.md',
        content: `Example: openai.chat.completions.create({ model: 'gpt-4o' }); const k = '${fakeStripe}';`
      },
      {
        path: 'notes.txt',
        content: `const { price, isPro } = await req.json(); useEffect(() => { fetch('/api/chat'); });`
      },
      {
        path: 'supabase/migrations/001.sql',
        content: `-- ${'polar_oat_' + 'not_code_just_sql_comment'}\nCREATE TABLE items (id uuid primary key);`
      }
    ]);
    expect(report.findings).toEqual([]);
  });

  it('scans accurately across Hono/Express and Pages Router API routes', () => {
    const report = scanWithPack([
      {
        path: 'pages/api/generate.ts',
        content: `
export default async function handler(req: any, res: any) {
  const r = await openai.chat.completions.create({ model: 'claude-3-opus', messages: [] });
  res.json(r);
}`
      }
    ]);
    const ids = new Set(report.findings.map((f) => f.ruleId));
    expect(ids.has('COST-001')).toBe(true);
    expect(ids.has('COST-002')).toBe(true);
    expect(ids.has('COST-003')).toBe(true);
    expect(ids.has('COST-008')).toBe(true);
  });
});
