import { describe, it, expect } from 'vitest';
import {
  scanFiles,
  containsUnredactedSecret,
  type Finding,
  type ScanFileInput
} from '../src/index.js';
import { SUPABASE_RULES } from '../src/rules/supabase.js';
import { APP_RULES } from '../src/rules/app.js';

const COMBINED_RULES = [...SUPABASE_RULES, ...APP_RULES];

function runRules(files: ScanFileInput[]): Finding[] {
  const report = scanFiles(files, {
    rules: COMBINED_RULES,
    tier: 'launch_pass',
    scannedAt: '2026-01-01T00:00:00.000Z'
  });
  for (const f of report.findings) {
    expect(containsUnredactedSecret(JSON.stringify(f))).toBe(false);
    expect(f.line).toBeGreaterThanOrEqual(1);
    expect(f.docsAnchor).toBe(`#rule-${f.ruleId}`);
    expect(f.fixPrompt.length).toBeGreaterThan(10);
  }
  return report.findings;
}

describe('ShipFuse Pack 2 (SUPA-001..010) & Pack 4 (APP-001..010)', () => {
  it('exports exactly 10 SUPA rules and 10 APP rules', () => {
    expect(SUPABASE_RULES).toHaveLength(10);
    expect(APP_RULES).toHaveLength(10);
    expect(SUPABASE_RULES.map((r) => r.id)).toEqual([
      'SUPA-001',
      'SUPA-002',
      'SUPA-003',
      'SUPA-004',
      'SUPA-005',
      'SUPA-006',
      'SUPA-007',
      'SUPA-008',
      'SUPA-009',
      'SUPA-010'
    ]);
    expect(APP_RULES.map((r) => r.id)).toEqual([
      'APP-001',
      'APP-002',
      'APP-003',
      'APP-004',
      'APP-005',
      'APP-006',
      'APP-007',
      'APP-008',
      'APP-009',
      'APP-010'
    ]);
  });

  it('SUPA-001: aggregates ALTER TABLE ENABLE RLS across multiple .sql files and skips TEMP tables', () => {
    const missingRls = runRules([
      {
        path: 'supabase/migrations/001_tables.sql',
        content: [
          'CREATE TABLE public.orders (id uuid PRIMARY KEY);',
          'CREATE TEMP TABLE scratch_calc (id int);',
          'CREATE TEMPORARY TABLE scratch_tmp (id int);',
          'CREATE TABLE IF NOT EXISTS public.invoices (id uuid PRIMARY KEY);'
        ].join('\n')
      },
      {
        path: 'supabase/migrations/002_rls.sql',
        content: 'ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;'
      }
    ]);

    const supa1 = missingRls.filter((f) => f.ruleId === 'SUPA-001');
    expect(supa1).toHaveLength(1);
    expect(supa1[0].message).toContain('public.invoices');
    expect(supa1[0].line).toBe(4);
  });

  it('SUPA-002: flags USING (true) on user tables but skips public_* tables', () => {
    const hits = runRules([
      {
        path: 'supabase/migrations/001.sql',
        content: [
          'CREATE POLICY "read_profiles" ON public.profiles FOR SELECT USING (true);',
          'CREATE POLICY "read_blog" ON public.blog_posts FOR SELECT USING (true);',
          'CREATE POLICY "read_catalog" ON public.public_posts FOR SELECT USING (true);'
        ].join('\n')
      }
    ]);

    const supa2 = hits.filter((f) => f.ruleId === 'SUPA-002');
    expect(supa2).toHaveLength(2);
    expect(supa2[0].message).toContain('profiles');
    expect(supa2[1].message).toContain('blog_posts');
  });

  it('SUPA-003: detects auth.role() = authenticated or TO authenticated USING (true) without auth.uid()', () => {
    const hits = runRules([
      {
        path: 'supabase/migrations/001.sql',
        content: [
          "CREATE POLICY \"p1\" ON public.profiles FOR UPDATE USING (auth.role() = 'authenticated') WITH CHECK (true);",
          'CREATE POLICY "p2" ON public.orders FOR SELECT TO authenticated USING (true);',
          'CREATE POLICY "p3" ON public.invoices FOR SELECT TO authenticated USING (auth.uid() = user_id);'
        ].join('\n')
      }
    ]);

    const supa3 = hits.filter((f) => f.ruleId === 'SUPA-003');
    expect(supa3).toHaveLength(2);
    expect(supa3[0].line).toBe(1);
    expect(supa3[1].line).toBe(2);
  });

  it('SUPA-004: flags INSERT/UPDATE policies missing WITH CHECK across split statements', () => {
    const hits = runRules([
      {
        path: 'supabase/migrations/001.sql',
        content: [
          'CREATE POLICY "bad_insert" ON public.profiles FOR INSERT TO authenticated;',
          'CREATE POLICY "bad_update" ON public.profiles FOR UPDATE USING (auth.uid() = id);',
          'CREATE POLICY "good_insert" ON public.orders FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);'
        ].join('\n')
      }
    ]);

    const supa4 = hits.filter((f) => f.ruleId === 'SUPA-004');
    expect(supa4).toHaveLength(2);
    expect(supa4.map((f) => f.line)).toEqual([1, 2]);
  });

  it('SUPA-005: flags SUPABASE_SERVICE_ROLE_KEY in client files/env, ignores server actions', () => {
    const hits = runRules([
      {
        path: 'src/components/AdminCard.tsx',
        content: "const k = process.env.SUPABASE_SERVICE_ROLE_KEY;"
      },
      {
        path: 'app/banner.tsx',
        content: "'use client';\nconst k = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;"
      },
      {
        path: 'app/actions/admin.ts',
        content: "'use server';\nconst k = process.env.SUPABASE_SERVICE_ROLE_KEY;"
      }
    ]);

    const supa5 = hits.filter((f) => f.ruleId === 'SUPA-005');
    expect(supa5).toHaveLength(2);
    expect(supa5.map((f) => f.filePath)).toEqual(['app/banner.tsx', 'src/components/AdminCard.tsx']);
  });

  it('SUPA-006: flags verify_jwt = false without HMAC check, passes when constructEvent/subtle.verify exists', () => {
    const hits = runRules([
      {
        path: 'supabase/config.toml',
        content: [
          '[functions.unprotected-hook]',
          'verify_jwt = false',
          '',
          '[functions.stripe-hook]',
          'verify_jwt = false'
        ].join('\n')
      },
      {
        path: 'supabase/functions/unprotected-hook/index.ts',
        content: 'Deno.serve(async (req) => new Response("ok"));'
      },
      {
        path: 'supabase/functions/stripe-hook/index.ts',
        content: 'const event = stripe.webhooks.constructEvent(body, sig, secret);'
      }
    ]);

    const supa6 = hits.filter((f) => f.ruleId === 'SUPA-006');
    expect(supa6).toHaveLength(1);
    expect(supa6[0].message).toContain('unprotected-hook');
    expect(supa6[0].line).toBe(2);
  });

  it('SUPA-007: flags storage.objects write policies lacking auth.uid(), ignores read-only or guarded policies', () => {
    const hits = runRules([
      {
        path: 'supabase/migrations/002_storage.sql',
        content: [
          "CREATE POLICY \"anyone_upload\" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'avatars');",
          "CREATE POLICY \"public_read\" ON storage.objects FOR SELECT USING (bucket_id = 'avatars');",
          "CREATE POLICY \"owner_upload\" ON storage.objects FOR INSERT TO authenticated WITH CHECK (auth.uid()::text = (storage.foldername(name))[1]);"
        ].join('\n')
      }
    ]);

    const supa7 = hits.filter((f) => f.ruleId === 'SUPA-007');
    expect(supa7).toHaveLength(1);
    expect(supa7[0].line).toBe(1);
  });

  it('SUPA-008: flags SECURITY DEFINER without SET search_path, passes with SET search_path = public or empty string', () => {
    const hits = runRules([
      {
        path: 'supabase/migrations/003_funcs.sql',
        content: [
          'CREATE OR REPLACE FUNCTION public.unsafe_fn() RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1; $$;',
          "CREATE OR REPLACE FUNCTION public.safe_empty() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT 1; $$;",
          'CREATE OR REPLACE FUNCTION public.safe_pub() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT 1; $$;'
        ].join('\n')
      }
    ]);

    const supa8 = hits.filter((f) => f.ruleId === 'SUPA-008');
    expect(supa8).toHaveLength(1);
    expect(supa8[0].message).toContain('unsafe_fn');
  });

  it('SUPA-009: flags server-side .auth.getSession() and ignores client components or .auth.getUser()', () => {
    const hits = runRules([
      {
        path: 'app/api/me/route.ts',
        content: 'const { data } = await supabase.auth.getSession();\nconst { data: u } = await supabase.auth.getUser();'
      },
      {
        path: 'src/components/Navbar.tsx',
        content: "'use client';\nconst s = await supabase.auth.getSession();"
      }
    ]);

    const supa9 = hits.filter((f) => f.ruleId === 'SUPA-009');
    expect(supa9).toHaveLength(1);
    expect(supa9[0].filePath).toBe('app/api/me/route.ts');
    expect(supa9[0].line).toBe(1);
  });

  it('SUPA-010: flags localhost site_url alongside production deploy config, ignores local-only repos', () => {
    const prodHits = runRules([
      {
        path: 'supabase/config.toml',
        content: '[auth]\nsite_url = "http://localhost:3000"'
      },
      {
        path: 'cloudflare.config.ts',
        content: 'export default { name: "my-worker" };'
      }
    ]);
    expect(prodHits.filter((f) => f.ruleId === 'SUPA-010')).toHaveLength(1);

    const localOnlyHits = runRules([
      {
        path: 'supabase/config.toml',
        content: '[auth]\nsite_url = "http://127.0.0.1:3000"'
      }
    ]);
    expect(localOnlyHits.filter((f) => f.ruleId === 'SUPA-010')).toHaveLength(0);
  });

  it('APP-001: flags unauthenticated Server Action mutations and passes authenticated ones', () => {
    const hits = runRules([
      {
        path: 'app/actions/unsafe.ts',
        content: "'use server';\nexport async function wipe(id: string) { return db.from('orders').delete().eq('id', id); }"
      },
      {
        path: 'app/actions/safe.ts',
        content: "'use server';\nexport async function wipe(id: string) { const { data } = await supabase.auth.getUser(); if (!data.user) throw new Error('401'); return db.from('orders').delete().eq('id', id); }"
      }
    ]);

    const app1 = hits.filter((f) => f.ruleId === 'APP-001');
    expect(app1).toHaveLength(1);
    expect(app1[0].filePath).toBe('app/actions/unsafe.ts');
  });

  it('APP-002: detects secret tokens (with dynamic assembly) and redacts every snippet, excluding agent configs', () => {
    const fakeGh = 'ghp_' + 'FakeTestGitHubToken01234567890';
    const fakeStripe = 'sk_live_' + '51FakeStripeSecret0000000000';
    const fakeOpenAi = 'sk-proj-' + 'FakeOpenAISecretKey00000000';
    const fakeAnthropic = 'sk-ant-' + 'api03-FakeAnthropicKey0000000';
    const fakeGoogle = 'AIza' + 'SyFakeGoogleApiKey012345678901234';
    const fakeResend = 're_' + 'FakeResendApiKey01234567890';
    const fakeDb = 'postgres://' + 'admin:SuperSecretPass99@db.example.com:5432/app';
    const fakeMongo = 'mongodb+srv://' + 'admin:MongoSecret99@cluster.example.net/app';
    const serviceRoleJwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
      'eyJyb2xlIjoic2VydmljZV9yb2xlIn0.' +
      'FakeSignature00000000000';
    const anonJwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
      'eyJyb2xlIjoiYW5vbiJ9.' +
      'FakeAnonSignature00000000';

    const hits = runRules([
      {
        path: '.env.local',
        content: [
          `GH=${fakeGh}`,
          `NEXT_PUBLIC_STRIPE=${fakeStripe}`,
          `OPENAI=${fakeOpenAi}`,
          `ANTHROPIC=${fakeAnthropic}`,
          `GOOGLE=${fakeGoogle}`,
          `RESEND=${fakeResend}`,
          `DATABASE_URL=${fakeDb}`,
          `MONGO_URI=${fakeMongo}`,
          `SERVICE_ROLE=${serviceRoleJwt}`,
          `NEXT_PUBLIC_ANON_KEY=${anonJwt}`
        ].join('\n')
      },
      {
        path: '.gitignore',
        content: '.env\n.env.local\n'
      },
      {
        path: '.mcp.json',
        content: JSON.stringify({ env: { OPENAI_API_KEY: fakeOpenAi } })
      }
    ]);

    const app2 = hits.filter((f) => f.ruleId === 'APP-002');
    // 9 secrets in .env.local (anon JWT is NOT flagged; .mcp.json is owned by APP-004, not APP-002)
    expect(app2).toHaveLength(9);
    expect(app2.every((f) => f.filePath === '.env.local')).toBe(true);
    const app4 = hits.filter((f) => f.ruleId === 'APP-004');
    expect(app4).toHaveLength(1);
    expect(app4[0].filePath).toBe('.mcp.json');
  });

  it('APP-003: flags missing .env/.env.local in .gitignore, passes when ignored', () => {
    const badHits = runRules([
      { path: '.env.local', content: 'PORT=3000' },
      { path: '.gitignore', content: 'node_modules/\ndist/\n.env\n' }
    ]);
    expect(badHits.filter((f) => f.ruleId === 'APP-003')).toHaveLength(1);

    const noGitignoreHits = runRules([{ path: '.env', content: 'PORT=3000' }]);
    expect(noGitignoreHits.filter((f) => f.ruleId === 'APP-003')).toHaveLength(1);

    const goodHits = runRules([
      { path: '.env', content: 'PORT=3000' },
      { path: '.env.local', content: 'PORT=3001' },
      { path: '.gitignore', content: '.env*\n' }
    ]);
    expect(goodHits.filter((f) => f.ruleId === 'APP-003')).toHaveLength(0);
  });

  it('APP-004: flags hardcoded keys in .cursorrules, CLAUDE.md, AGENTS.md, and .mcp.json', () => {
    const fakeKey = 'sk-proj-' + 'CursorLeakSecret0000000000';
    const hits = runRules([
      { path: '.cursorrules', content: `OPENAI_API_KEY=${fakeKey}` },
      { path: 'CLAUDE.md', content: `Use token: ${fakeKey}` },
      { path: '.cursor/rules/db.mdc', content: 'Always read process.env.OPENAI_API_KEY' }
    ]);

    const app4 = hits.filter((f) => f.ruleId === 'APP-004');
    expect(app4).toHaveLength(2);
    expect(app4.map((f) => f.filePath)).toEqual(['.cursorrules', 'CLAUDE.md']);
  });

  it('APP-005: flags unpinned npx -y packages and non-localhost http:// MCP URLs, passes pinned & localhost', () => {
    const hits = runRules([
      {
        path: '.mcp.json',
        content: JSON.stringify(
          {
            mcpServers: {
              unpinned: { command: 'npx', args: ['-y', '@supabase/mcp-server-supabase'] },
              pinned: { command: 'npx', args: ['-y', '@supabase/mcp-server-supabase@0.5.4'] },
              insecureRemote: { url: 'http://mcp.internal.example.com/sse' },
              safeLocal: { url: 'http://localhost:3333/sse' }
            }
          },
          null,
          2
        )
      }
    ]);

    const app5 = hits.filter((f) => f.ruleId === 'APP-005');
    expect(app5).toHaveLength(2);
  });

  it('APP-006: flags Access-Control-Allow-Origin * with Access-Control-Allow-Credentials true', () => {
    const badHits = runRules([
      {
        path: 'app/api/cors/route.ts',
        content: [
          'const headers = {',
          "  'Access-Control-Allow-Origin': '*',",
          "  'Access-Control-Allow-Credentials': 'true'",
          '};'
        ].join('\n')
      }
    ]);
    expect(badHits.filter((f) => f.ruleId === 'APP-006')).toHaveLength(1);

    const safeHits = runRules([
      {
        path: 'app/api/cors/route.ts',
        content: "const headers = { 'Access-Control-Allow-Origin': '*' };"
      }
    ]);
    expect(safeHits.filter((f) => f.ruleId === 'APP-006')).toHaveLength(0);
  });

  it('APP-007: detects raw SQL template interpolation and unsanitized dangerouslySetInnerHTML, allows tagged sql & DOMPurify', () => {
    const hits = runRules([
      {
        path: 'app/api/items/route.ts',
        content: [
          'const bad = await db.query(`SELECT * FROM items WHERE id = ${id}`);',
          'const good = await sql`SELECT * FROM items WHERE id = ${id}`;'
        ].join('\n')
      },
      {
        path: 'app/components/Preview.tsx',
        content: [
          'export function Bad({ html }: { html: string }) { return <div dangerouslySetInnerHTML={{ __html: html }} />; }',
          'export function Good({ html }: { html: string }) { return <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />; }'
        ].join('\n')
      }
    ]);

    const app7 = hits.filter((f) => f.ruleId === 'APP-007');
    expect(app7).toHaveLength(2);
  });

  it('APP-008: flags production source maps in next.config.* and vite.config.*, ignores false', () => {
    const hits = runRules([
      { path: 'next.config.mjs', content: 'export default { productionBrowserSourceMaps: true };' },
      { path: 'vite.config.ts', content: 'export default { build: { sourcemap: true } };' },
      { path: 'apps/web/next.config.mjs', content: 'export default { productionBrowserSourceMaps: false };' }
    ]);

    const app8 = hits.filter((f) => f.ruleId === 'APP-008');
    expect(app8).toHaveLength(2);
  });

  it('APP-009: flags auth/otp/reset-password API routes lacking rate limiting, passes when ratelimit/429 present', () => {
    const hits = runRules([
      { path: 'app/api/auth/otp/route.ts', content: 'export async function POST(req: Request) { return Response.json({ ok: true }); }' },
      { path: 'app/api/reset-password/route.ts', content: 'export async function POST(req: Request) { if (limited) return new Response("429", { status: 429 }); return Response.json({ ok: true }); }' }
    ]);

    const app9 = hits.filter((f) => f.ruleId === 'APP-009');
    expect(app9).toHaveLength(1);
    expect(app9[0].filePath).toBe('app/api/auth/otp/route.ts');
  });

  it('APP-010: flags console.log printing process.env, headers.authorization, or secret identifiers, ignores plain string messages', () => {
    const hits = runRules([
      {
        path: 'app/api/debug/route.ts',
        content: [
          "console.log('env', process.env);",
          "console.log(req.headers.authorization);",
          "console.log('Invalid token provided');",
          "console.log({ apiKey });"
        ].join('\n')
      }
    ]);

    const app10 = hits.filter((f) => f.ruleId === 'APP-010');
    expect(app10).toHaveLength(3);
    expect(app10.map((f) => f.line)).toEqual([1, 2, 4]);
  });

  it('produces 0 CRITICAL/HIGH false positives on clean-saas patterns', () => {
    const cleanFiles: ScanFileInput[] = [
      {
        path: 'supabase/migrations/001_init.sql',
        content: [
          'CREATE TABLE public.invoices (id uuid PRIMARY KEY, user_id uuid NOT NULL);',
          'ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;',
          'CREATE POLICY "own_select" ON public.invoices FOR SELECT TO authenticated USING (auth.uid() = user_id);',
          'CREATE POLICY "own_insert" ON public.invoices FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);',
          'CREATE POLICY "own_update" ON public.invoices FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
          'CREATE OR REPLACE FUNCTION public.get_total(uid uuid) RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT 0; $$;'
        ].join('\n')
      },
      {
        path: 'app/actions/billing.ts',
        content: [
          "'use server';",
          'export async function deleteOwnInvoice(id: string) {',
          '  const { data } = await supabase.auth.getUser();',
          "  if (!data.user) throw new Error('Unauthorized');",
          "  return supabase.from('invoices').delete().eq('id', id);",
          '}'
        ].join('\n')
      },
      {
        path: '.mcp.json',
        content: JSON.stringify({
          mcpServers: {
            supabase: { command: 'npx', args: ['-y', '@supabase/mcp-server-supabase@0.5.4'] }
          }
        })
      },
      {
        path: '.gitignore',
        content: 'node_modules/\ndist/\n.env\n.env.local\n.env*.local\n'
      },
      {
        path: 'next.config.mjs',
        content: 'export default { productionBrowserSourceMaps: false };'
      }
    ];

    const findings = runRules(cleanFiles);
    expect(findings.filter((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH')).toHaveLength(0);
    expect(findings).toHaveLength(0);
  });

  it('catches planted SUPA and APP vulnerabilities in vulnerable-saas patterns with full redaction', () => {
    const fakeMcpOpenAi = 'sk-proj-' + 'TestFixtureMcpSecret000000000000';
    const fakePublicStripe = 'sk_live_' + '51TestFixturePublicEnv000000000000';
    const fakeServiceJwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
      'eyJyb2xlIjoic2VydmljZV9yb2xlIn0.' +
      'TestFixtureSignature000000';

    const vulnFiles: ScanFileInput[] = [
      {
        path: 'supabase/migrations/001_init.sql',
        content: [
          'CREATE TABLE public.invoices (id uuid PRIMARY KEY, user_id uuid NOT NULL);',
          'CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text NOT NULL);',
          'ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;',
          'CREATE POLICY "public read all profiles" ON public.profiles FOR SELECT USING (true);',
          "CREATE POLICY \"any auth user updates\" ON public.profiles FOR UPDATE USING (auth.role() = 'authenticated');",
          'CREATE POLICY "insert profile" ON public.profiles FOR INSERT TO authenticated;',
          "CREATE POLICY \"anyone upload avatars\" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'avatars');",
          'CREATE OR REPLACE FUNCTION public.promote_user(uid uuid) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1; $$;'
        ].join('\n')
      },
      {
        path: 'app/actions/billing.ts',
        content: "'use server';\nexport async function del(id: string) { return db.from('invoices').delete().eq('id', id); }"
      },
      {
        path: 'src/components/BillingBanner.tsx',
        content: "'use client';\nconst k = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;"
      },
      {
        path: '.mcp.json',
        content: JSON.stringify({
          mcpServers: {
            supabase: {
              command: 'npx',
              args: ['-y', '@supabase/mcp-server-supabase'],
              env: { OPENAI_API_KEY: fakeMcpOpenAi }
            }
          }
        })
      },
      {
        path: '.env.local',
        content: `NEXT_PUBLIC_STRIPE_SECRET=${fakePublicStripe}\nSUPABASE_SERVICE_ROLE_KEY=${fakeServiceJwt}`
      },
      {
        path: '.gitignore',
        content: 'node_modules/\ndist/\n'
      }
    ];

    const findings = runRules(vulnFiles);
    const ids = new Set(findings.map((f) => f.ruleId));
    for (const expected of [
      'SUPA-001',
      'SUPA-002',
      'SUPA-003',
      'SUPA-004',
      'SUPA-005',
      'SUPA-007',
      'SUPA-008',
      'APP-001',
      'APP-002',
      'APP-003',
      'APP-004',
      'APP-005'
    ]) {
      expect(ids.has(expected)).toBe(true);
    }
  });

  it('SUPA-001 & SUPA-008 edge cases: matches unqualified ALTER TABLE to public CREATE TABLE and skips SECURITY INVOKER', () => {
    const hits = runRules([
      {
        path: 'supabase/migrations/010_edge.sql',
        content: [
          'CREATE TABLE public."Invoices" (id uuid PRIMARY KEY);',
          'ALTER TABLE "Invoices" ENABLE ROW LEVEL SECURITY;',
          'CREATE FUNCTION public.invoker_fn() RETURNS void LANGUAGE sql SECURITY INVOKER AS $$ SELECT 1; $$;'
        ].join('\n')
      }
    ]);

    expect(hits.filter((f) => f.ruleId === 'SUPA-001' || f.ruleId === 'SUPA-008')).toHaveLength(0);
  });

  it('APP-002 & APP-010 edge cases: ignores placeholder DB URIs, catches headers.get(authorization) and template logs', () => {
    const hits = runRules([
      {
        path: 'src/lib/env.ts',
        content: [
          'const tpl = "postgres://user:${DB_PASSWORD}@localhost:5432/app";',
          "console.log(req.headers.get('authorization'));",
          'console.log(`token=${userToken}`);'
        ].join('\n')
      }
    ]);

    expect(hits.filter((f) => f.ruleId === 'APP-002')).toHaveLength(0);
    expect(hits.filter((f) => f.ruleId === 'APP-010')).toHaveLength(2);
  });

  it('APP-007 & APP-009 edge cases: allows static HTML in dangerouslySetInnerHTML and flags magic-link/forgot-password routes', () => {
    const hits = runRules([
      {
        path: 'src/components/StaticBanner.tsx',
        content: 'export function Static() { return <div dangerouslySetInnerHTML={{ __html: "<b>Safe</b>" }} />; }'
      },
      {
        path: 'app/api/magic-link/route.ts',
        content: 'export async function POST(req: Request) { return Response.json({ sent: true }); }'
      },
      {
        path: 'app/api/forgot-password/route.ts',
        content: 'export async function POST(req: Request) { return Response.json({ sent: true }); }'
      }
    ]);

    expect(hits.filter((f) => f.ruleId === 'APP-007')).toHaveLength(0);
    expect(hits.filter((f) => f.ruleId === 'APP-009')).toHaveLength(2);
  });
});
