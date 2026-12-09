/**
 * JLJ ShipFuse — Deterministic Code, SQL & Config Patch Templates
 *
 * Pure ES2022 TypeScript. Zero external dependencies, zero Node fs/DOM usage.
 * Provides ready-to-paste remediation snippets across COST-*, SUPA-*, PAY-*, APP-*, and LIVE-* rules.
 */

import { redactText } from '../redaction.js';

export interface PatchContext {
  filePath?: string;
  tableName?: string;
}

function sanitizeSqlIdentifier(raw: string | undefined, fallback = 'public.records'): string {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_.]/g, '');
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeFileComment(filePath?: string): string {
  if (!filePath) return 'target route/file';
  return redactText(filePath.replace(/[\r\n*\/]/g, ' ').trim()) || 'target route/file';
}

const PATCH_BUILDERS: Record<string, (ctx: { table: string; file: string }) => string> = {
  // --- Pack 1: AI Bill-Shock & DDoS Fuses (COST-001..COST-009) ---
  'COST-001': ({ file }) => `// ${file}: Enforce Upstash sliding-window rate limit + 429 guard
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, '1 m'),
  analytics: true
});

export async function enforceAiRateLimit(identifier: string): Promise<Response | null> {
  const { success, reset } = await ratelimit.limit(identifier);
  if (!success) {
    return Response.json(
      { error: 'Rate limit exceeded. Please wait before retrying.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((reset - Date.now()) / 1000)) } }
    );
  }
  return null;
}`,

  'COST-002': ({ file }) => `// ${file}: Verify authenticated session before invoking LLM or media APIs
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function requireAuthenticatedUser() {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  );
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return { user: null, unauthorizedResponse: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  return { user, unauthorizedResponse: null };
}`,

  'COST-003': ({ file }) => `// ${file}: Cap output tokens & validate prompt length before calling LLM
const MAX_INPUT_CHARS = 4000;
if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > MAX_INPUT_CHARS) {
  return Response.json({ error: 'Prompt length out of bounds' }, { status: 400 });
}

// Pass explicit output token ceiling (OpenAI: max_tokens / max_completion_tokens; Vercel AI/Gemini: maxOutputTokens)
const completion = await openai.chat.completions.create({
  model: 'gpt-4o-mini',
  messages: [{ role: 'user', content: prompt }],
  max_tokens: 800
});`,

  'COST-004': ({ file }) => `// ${file}: Gate expensive image/video/audio generation behind auth, rate limit, and credit balance
const limited = await enforceAiRateLimit(\`media:\${user.id}\`);
if (limited) return limited;

const { data: balance } = await supabase
  .from('user_credits')
  .select('credits_remaining')
  .eq('user_id', user.id)
  .single();

if (!balance || balance.credits_remaining < 1) {
  return Response.json({ error: 'Insufficient credits' }, { status: 402 });
}`,

  'COST-005': ({ file }) => `// ${file}: Prevent infinite React useEffect fetch loops with explicit deps + AbortController
useEffect(() => {
  const controller = new AbortController();
  fetch('/api/data', { signal: controller.signal })
    .then((res) => res.json())
    .then(setData)
    .catch((err) => {
      if (err.name !== 'AbortError') console.error(err);
    });
  return () => controller.abort();
}, []);`,

  'COST-006': ({ file }) => `// ${file}: Cap LLM retry loops explicitly to prevent runaway bill amplification
const MAX_RETRIES = 2;
for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
  try {
    return await callModel();
  } catch (err) {
    if (attempt === MAX_RETRIES) throw err;
    await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
  }
}`,

  'COST-007': ({ file }) => `// ${file}: Bound streaming AI routes with maxDuration and AbortSignal.timeout
export const maxDuration = 30;

const result = await streamText({
  model: openai('gpt-4o-mini'),
  prompt,
  maxOutputTokens: 1024,
  abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(25_000)])
});`,

  'COST-008': ({ file }) => `// ${file}: Protect flagship models behind paid-tier check + lower-cost default
const isAllowedFlagship = user.app_metadata?.plan === 'pro' || profile?.is_pro === true;
const model = isAllowedFlagship ? 'gpt-4o' : 'gpt-4o-mini';`,

  'COST-009': ({ file }) => `// ${file}: Replace raw req.body proxy forwarding with strict model & parameter allowlist
const ALLOWED_MODELS = new Set(['gpt-4o-mini', 'claude-3-5-haiku-latest']);
const body = await req.json();
const model = typeof body?.model === 'string' && ALLOWED_MODELS.has(body.model) ? body.model : 'gpt-4o-mini';
const messages = Array.isArray(body?.messages) ? body.messages.slice(-10) : [];`,

  // --- Pack 2: Supabase & Postgres RLS Fuses (SUPA-001..SUPA-010) ---
  'SUPA-001': ({ table }) => `-- Enable strict Row Level Security on ${table}
ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;

CREATE POLICY "${table.replace(/\./g, '_')}_owner_all"
ON ${table}
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);`,

  'SUPA-002': ({ table }) => `-- Replace overly permissive USING (true) policy on ${table}
DROP POLICY IF EXISTS "allow_all" ON ${table};

CREATE POLICY "${table.replace(/\./g, '_')}_tenant_read"
ON ${table}
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);`,

  'SUPA-003': ({ table }) => `-- Enforce per-tenant auth.uid() ownership check instead of broad authenticated access
CREATE POLICY "${table.replace(/\./g, '_')}_owner_only"
ON ${table}
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);`,

  'SUPA-004': ({ table }) => `-- Add explicit WITH CHECK clause to INSERT/UPDATE policy on ${table}
CREATE POLICY "${table.replace(/\./g, '_')}_owner_write"
ON ${table}
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);`,

  'SUPA-005': ({ file }) => `// ${file}: NEVER import or expose SUPABASE_SERVICE_ROLE_KEY in client code or NEXT_PUBLIC_*/VITE_*
// Move privileged operations into a server-only Route Handler or Server Action:
import { createClient } from '@supabase/supabase-js';

export function getAdminSupabase() {
  if (typeof window !== 'undefined') {
    throw new Error('Admin Supabase client must never run in the browser');
  }
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}`,

  'SUPA-006': ({ file }) => `// ${file}: Verify webhook HMAC signature before processing when verify_jwt = false
const sig = req.headers.get('stripe-signature') ?? req.headers.get('webhook-signature') ?? '';
const rawBody = await req.text();
if (!sig || !(await verifyWebhookHmac(rawBody, sig, Deno.env.get('WEBHOOK_SECRET')!))) {
  return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), { status: 401 });
}`,

  'SUPA-007': () => `-- Scope storage.objects writes strictly to each user's own UID folder prefix
CREATE POLICY "user_own_folder_write"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'user-uploads'
  AND (storage.foldername(name))[1] = auth.uid()::text
);`,

  'SUPA-008': () => `-- Pin search_path on SECURITY DEFINER functions to prevent schema hijacking
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;`,

  'SUPA-009': ({ file }) => `// ${file}: Replace spoofable getSession() with server-verified getUser()
const { data: { user }, error } = await supabase.auth.getUser();
if (error || !user) {
  return Response.json({ error: 'Unauthorized' }, { status: 401 });
}`,

  'SUPA-010': () => `# supabase/config.toml — Replace localhost with your production domain before launch
[auth]
site_url = "https://your-production-domain.com"
additional_redirect_urls = ["https://your-production-domain.com/auth/callback"]`,

  // --- Pack 3: Stripe & Polar Billing Fuses (PAY-001..PAY-008) ---
  'PAY-001': ({ file }) => `// ${file}: Verify Stripe webhook signature using raw body text before parsing
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get('stripe-signature');
  if (!signature) return Response.json({ error: 'Missing signature' }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return Response.json({ error: 'Invalid Stripe signature' }, { status: 400 });
  }
  // Check idempotency before granting entitlements
  return Response.json({ received: true, id: event.id });
}`,

  'PAY-002': ({ file }) => `// ${file}: Read await req.text() FIRST (never await req.json() before constructEvent)
const rawBody = await req.text();
const signature = req.headers.get('stripe-signature') ?? '';
const event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET!);`,

  'PAY-003': ({ file }) => `// ${file}: Verify Polar / LemonSqueezy webhook HMAC signature using raw body
import { validateEvent } from '@polar-sh/sdk/webhooks';

export async function POST(req: Request) {
  const rawBody = await req.text();
  const headers = Object.fromEntries(req.headers.entries());
  const event = validateEvent(rawBody, headers, process.env.POLAR_WEBHOOK_SECRET!);
  return Response.json({ received: true, type: event.type });
}`,

  'PAY-004': ({ file }) => `// ${file}: Never accept price/amount/credits/isPro from client req.body; look up server-side
const SERVER_PRICE_CATALOG: Record<string, { stripePriceId: string; credits: number }> = {
  starter: { stripePriceId: process.env.STRIPE_STARTER_PRICE_ID!, credits: 100 },
  pro: { stripePriceId: process.env.STRIPE_PRO_PRICE_ID!, credits: 1000 }
};

const { planKey } = await req.json();
const plan = SERVER_PRICE_CATALOG[String(planKey)];
if (!plan) return Response.json({ error: 'Invalid plan' }, { status: 400 });`,

  'PAY-005': ({ file }) => `// ${file}: Never grant Pro status from ?success=true or ?session_id= URL params
// Poll or read verified entitlement from your database updated strictly by the signed webhook:
const { data: entitlement } = await supabase
  .from('subscriptions')
  .select('status, plan')
  .eq('user_id', user.id)
  .single();`,

  'PAY-006': ({ file }) => `// ${file}: Deduplicate webhook events using a unique processed_webhook_events table
const { error: dedupeErr } = await supabase
  .from('processed_webhook_events')
  .insert({ event_id: event.id, provider: 'stripe' });

if (dedupeErr?.code === '23505') {
  return Response.json({ received: true, duplicate: true });
}`,

  'PAY-007': ({ file }) => `// ${file}: Remove hardcoded payment keys immediately, rotate in dashboard, and load via env
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);`,

  'PAY-008': ({ file }) => `// ${file}: Verify authenticated user owns customerId before opening billing portal or canceling
const { data: billingRow } = await supabase
  .from('billing_customers')
  .select('stripe_customer_id')
  .eq('user_id', user.id)
  .single();

if (!billingRow?.stripe_customer_id) {
  return Response.json({ error: 'Forbidden' }, { status: 403 });
}`,

  // --- Pack 4: App Auth, Client Bundles & Agent Config Fuses (APP-001..APP-010) ---
  'APP-001': ({ file }) => `// ${file}: Require verified auth session inside every 'use server' mutation
'use server';
import { requireAuthenticatedUser } from '@/lib/auth';

export async function updateRecordAction(input: { title: string }) {
  const { user, unauthorizedResponse } = await requireAuthenticatedUser();
  if (!user || unauthorizedResponse) throw new Error('Unauthorized');
  // Scope mutation strictly to user.id
}`,

  'APP-002': ({ file }) => `// ${file}: Move secret credentials to server-only env vars and rotate exposed tokens
// Keep client env vars strictly public (anon keys only). Server code reads process.env.API_SECRET_KEY.`,

  'APP-003': () => `# .gitignore — Ignore all local secret env files while allowing .env.example
.env
.env.local
.env.*.local
.secrets/
!.env.example`,

  'APP-004': ({ file }) => `# ${file}: Never store raw API tokens in AI rules or .mcp.json; reference env variables instead
# Example: "Authorization": "Bearer \${GITHUB_PERSONAL_ACCESS_TOKEN}"`,

  'APP-005': () => `{
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github@2025.4.8"],
      "env": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "\${GITHUB_TOKEN}"
      }
    }
  }
}`,

  'APP-006': ({ file }) => `// ${file}: Never combine Access-Control-Allow-Origin: * with Allow-Credentials: true
const ALLOWED_ORIGINS = new Set(['https://your-app.com']);
const origin = req.headers.get('origin') ?? '';
const headers: Record<string, string> = {
  Vary: 'Origin',
  ...(ALLOWED_ORIGINS.has(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' }
    : {})
};`,

  'APP-007': ({ file }) => `// ${file}: Use parameterized SQL queries ($1) and avoid raw HTML injection
const rows = await sql\`SELECT id, name FROM projects WHERE owner_id = \${user.id} AND id = \${projectId}\`;
// In React, render plain text {userBio} or sanitize via DOMPurify before dangerouslySetInnerHTML.`,

  'APP-008': ({ file }) => `// ${file}: Disable client source maps in production builds
// next.config.ts:
export default { productionBrowserSourceMaps: false };
// vite.config.ts:
// build: { sourcemap: false }`,

  'APP-009': ({ file }) => `// ${file}: Rate-limit auth, OTP, magic-link, and password-reset endpoints by IP + email
const { success } = await authRatelimit.limit(\`auth:\${clientIp}:\${normalizedEmail}\`);
if (!success) {
  return Response.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
}`,

  'APP-010': ({ file }) => `// ${file}: Never log raw process.env, auth headers, or tokens
console.info('Auth check complete', { userId: user?.id ?? null, hasAuthHeader: Boolean(req.headers.get('authorization')) });`,

  // --- Pack 5: Live Deployed URL Black-Box Fuses (LIVE-001..LIVE-008) ---
  'LIVE-001': () => `# Block dotfiles (/.env, /.git) at CDN / edge / server level
location ~ /\\. {
  deny all;
  return 404;
}`,

  'LIVE-002': () => `// Remove server secrets from NEXT_PUBLIC_* / VITE_* bundles, redeploy, and rotate exposed keys immediately.`,

  'LIVE-003': ({ table }) => `-- Enable RLS on ${table} and verify anonymous REST access returns 0 rows
ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE ${table} FROM anon;`,

  'LIVE-004': () => `// Disable production source maps (productionBrowserSourceMaps: false / build.sourcemap: false) and purge *.js.map assets.`,

  'LIVE-005': () => `# Security Headers (Cloudflare / Next.js / Edge Response)
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`,

  'LIVE-006': () => `# Content-Security-Policy (restrict scripts & framing)
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self';`,

  'LIVE-007': () => `# Clickjacking Defense
X-Frame-Options: DENY
Content-Security-Policy: frame-ancestors 'none';`,

  'LIVE-008': () => `# MIME Sniffing Protection & Minimal Server Banner
X-Content-Type-Options: nosniff
X-Powered-By: ""`
};

/**
 * Returns a deterministic, copy-paste-ready SQL/code/config remediation snippet for a rule ID.
 */
export function getPatchTemplate(ruleId: string, context: PatchContext = {}): string {
  const normalizedId = ruleId.trim().toUpperCase();
  const table = sanitizeSqlIdentifier(context.tableName);
  const file = sanitizeFileComment(context.filePath);

  const builder = PATCH_BUILDERS[normalizedId];
  if (builder) {
    return redactText(builder({ table, file }));
  }

  return redactText(
    `// ${file} (${normalizedId}): Review auth, rate-limiting, RLS, and server-side validation before shipping.`
  );
}
