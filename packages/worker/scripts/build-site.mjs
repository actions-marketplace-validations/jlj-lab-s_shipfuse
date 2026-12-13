import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_LOCAL_RULES,
  MODEL_PRICING_TABLE,
  PRODUCT_CONFIG,
  getPortalUrl
} from '@jlj-lab/shipfuse-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workerRoot = path.resolve(__dirname, '..');
const publicDir = path.join(workerRoot, 'public');
const distDir = path.join(workerRoot, 'dist');

const LIVE_RULES_CATALOG = [
  { id: 'LIVE-001', category: 'LIVE', severity: 'CRITICAL', title: 'Exposed /.env or /.git/HEAD on Public Origin' },
  { id: 'LIVE-002', category: 'LIVE', severity: 'CRITICAL', title: 'High-Privilege Secret Leaked in Public JS Bundle' },
  { id: 'LIVE-003', category: 'LIVE', severity: 'CRITICAL', title: 'Supabase REST Tables Anonymously Readable Without RLS' },
  { id: 'LIVE-004', category: 'LIVE', severity: 'HIGH', title: 'Production JavaScript Source Map (.js.map) Publicly Accessible' },
  { id: 'LIVE-005', category: 'LIVE', severity: 'MEDIUM', title: 'Missing Strict-Transport-Security (HSTS) Header' },
  { id: 'LIVE-006', category: 'LIVE', severity: 'MEDIUM', title: 'Missing Content-Security-Policy (CSP) Header' },
  { id: 'LIVE-007', category: 'LIVE', severity: 'LOW', title: 'Missing Clickjacking Protection (X-Frame-Options / frame-ancestors)' },
  { id: 'LIVE-008', category: 'LIVE', severity: 'LOW', title: 'Missing nosniff or Verbose Server / X-Powered-By Banner' }
];

const TOOL_LINKS = [
  { href: '/tools/supabase-rls-auditor/', label: 'Supabase RLS' },
  { href: '/tools/ai-bill-shock-calculator/', label: 'AI Bill-Shock' },
  { href: '/tools/stripe-webhook-checker/', label: 'Stripe / Polar' },
  { href: '/tools/secret-leak-redactor/', label: 'Secrets' },
  { href: '/tools/cursor-rules-generator/', label: 'Cursor Rules' },
  { href: '/tools/nextjs-action-auditor/', label: 'Next.js Actions' }
];

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function writeRoute(routePath, html) {
  const clean = routePath.replace(/^\/+/, '');
  const fullPath = clean === '' ? path.join(distDir, 'index.html') : path.join(distDir, clean, 'index.html');
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, html, 'utf8');
}

function renderToolsBar(activeHref) {
  const pills = TOOL_LINKS.map((t) => {
    const active = t.href === activeHref;
    return `<a class="tool-pill${active ? ' active' : ''}" href="${esc(t.href)}"${active ? ' aria-current="page"' : ''}>${esc(t.label)}</a>`;
  }).join('\n      ');
  return `<nav class="tools-bar" aria-label="ShipFuse Tools">
      <a class="tool-pill" href="/">← Live Scanner</a>
      ${pills}
    </nav>`;
}

function renderLayout({ title, description, canonicalPath, bodyHtml }) {
  const canonicalUrl = getPortalUrl(canonicalPath);
  const { product, studio, pricing, marketplace } = PRODUCT_CONFIG;
  const isToolRoute = canonicalPath.startsWith('/tools/');
  const navActive = (match) => (match ? ' class="active-nav"' : '');

  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <link rel="icon" type="image/svg+xml" href="/jlj-lab-favicon.svg" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:image" content="${esc(getPortalUrl('/og-shipfuse.png'))}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(getPortalUrl('/og-shipfuse.png'))}" />
  <script src="/theme.js"></script>
  <link rel="stylesheet" href="/styles.css" />
  <script src="/app.js" defer></script>
</head>
<body>
  <header class="topbar">
    <div class="nav">
      <a class="brand" href="/">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z"/></svg>
        </span>
        <span>${esc(product.name)}</span>
      </a>
      <nav class="nav-links" aria-label="Primary">
        <a href="/"${navActive(canonicalPath === '/')}>Scanner</a>
        <a href="/tools/supabase-rls-auditor/"${navActive(isToolRoute)}>Tools</a>
        <a href="/rules/"${navActive(canonicalPath === '/rules/')}>45 Rules</a>
        <a href="/#pricing">Pricing</a>
      </nav>
      <div class="nav-right">
        <button type="button" class="icon-btn" data-toggle-theme="1" aria-label="Toggle color theme" title="Toggle theme">
          <svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
          <svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
        <a class="btn btn-primary btn-sm nav-cta-desktop" data-checkout="1" href="${esc(pricing.launchPass.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Launch Pass · ${esc(pricing.currencySymbol)}${pricing.launchPass.priceUsd}</a>
      </div>
    </div>
  </header>

  <main class="wrap">
    ${bodyHtml}
  </main>

  <footer>
    <div class="wrap foot-grid">
      <div><strong>${esc(product.name)} v${esc(product.version)}</strong> · ${esc(studio.name)} · Zero retention · Zero silent telemetry</div>
      <div class="foot-links">
        <a href="/tools/supabase-rls-auditor/">Supabase RLS</a>
        <a href="/tools/ai-bill-shock-calculator/">Bill-Shock</a>
        <a href="/tools/stripe-webhook-checker/">Stripe</a>
        <a href="/tools/secret-leak-redactor/">Secrets</a>
        <a href="/tools/cursor-rules-generator/">Cursor Rules</a>
        <a href="/tools/nextjs-action-auditor/">Next.js</a>
        <a href="/rules/">45 Rules</a>
        <a href="/openapi.json">OpenAPI</a>
        <a href="/.well-known/mcp/server-card.json">MCP</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${esc(marketplace.openVsxUrl)}" target="_blank" rel="noopener noreferrer">Open VSX</a>
        <a href="${esc(marketplace.vsCodeUrl)}" target="_blank" rel="noopener noreferrer">VS Code</a>
        <a href="${esc(marketplace.npmUrl)}" target="_blank" rel="noopener noreferrer">npm</a>
        <a href="${esc(marketplace.githubUrl)}" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="/terms/">Terms</a>
        <a href="/privacy/">Privacy</a>
      </div>
    </div>
  </footer>
</body>
</html>
`;
}

function buildHomePage() {
  const { product, pricing, marketplace } = PRODUCT_CONFIG;
  const totalRules = ALL_LOCAL_RULES.length + LIVE_RULES_CATALOG.length;

  const bodyHtml = `
    <section class="hero">
      <div class="version-pill"><span class="live-dot" aria-hidden="true"></span><span>v${esc(product.version)} · ${totalRules} offline rules · 0 telemetry</span></div>
      <h1>Catch launch-breaking bugs before shipping.</h1>
      <p class="lead">Supabase RLS, Stripe webhooks, leaked secrets, and runaway AI costs — caught locally.</p>
      <div class="hero-cli-bar">
        <span class="cli-chip"><span class="cli-prompt">$</span><code>npx ${esc(product.npmPackage)} scan .</code><button type="button" class="copy-mini" data-copy-text="npx ${esc(product.npmPackage)} scan .">Copy</button></span>
        <a class="btn btn-ghost" href="${esc(marketplace.openVsxUrl)}" target="_blank" rel="noopener noreferrer">Cursor / Windsurf</a>
        <a class="btn btn-ghost" href="${esc(marketplace.vsCodeUrl)}" target="_blank" rel="noopener noreferrer">VS Code</a>
      </div>
    </section>

    <section class="scanner-shell" aria-label="ShipFuse Interactive Scanner">
      <div class="scanner-top">
        <div class="mode-switch" role="tablist" aria-label="Scan mode">
          <button type="button" class="mode-btn active" role="tab" aria-selected="true" data-home-mode="url">Live URL</button>
          <button type="button" class="mode-btn" role="tab" aria-selected="false" data-home-mode="code">Paste Code</button>
        </div>
        <div class="trust-inline">
          <span>Passive only</span>
          <span>·</span>
          <span>Zero retention</span>
          <span>·</span>
          <span>${pricing.free.dailyLiveUrlChecks} free/day</span>
        </div>
      </div>

      <div class="scanner-body">
        <div id="home-mode-url">
          <form id="scan-url-form" class="input-row">
            <label class="sr-only" for="scan-url-input">Deployed HTTPS URL</label>
            <input id="scan-url-input" class="text-input url-input-flex" type="url" placeholder="https://your-saas-app.com" autocomplete="url" />
            <button id="scan-url-submit" class="btn btn-primary" type="submit">Scan URL</button>
            <button id="scan-demo-btn" class="btn btn-ghost" type="button">Try Demo</button>
          </form>
        </div>

        <div id="home-mode-code" class="hidden">
          <form id="home-code-form">
            <div class="input-row">
              <label class="sr-only" for="home-code-path">File type</label>
              <select id="home-code-path" class="select-input home-file-select">
                <option value="supabase/migrations/001_init.sql">supabase/migrations/001_init.sql</option>
                <option value="app/api/chat/route.ts">app/api/chat/route.ts</option>
                <option value="app/api/webhooks/stripe/route.ts">app/api/webhooks/stripe/route.ts</option>
                <option value="app/actions/billing.ts">app/actions/billing.ts</option>
                <option value=".mcp.json">.mcp.json</option>
              </select>
              <button id="home-code-sample" class="btn btn-ghost btn-sm" type="button">Load Sample</button>
            </div>
            <label class="sr-only" for="home-code-input">Source code to audit</label>
            <textarea id="home-code-input" class="textarea-input" placeholder="Paste SQL migration, API route, Stripe webhook, or .mcp.json..."></textarea>
            <div class="input-row">
              <button id="home-code-submit" class="btn btn-primary" type="submit">Audit Code</button>
            </div>
          </form>
        </div>

        <div id="scan-result" class="result-panel hidden" aria-live="polite"></div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>Four fuses. Zero noise.</h2>
        <p>Deterministic rules tuned for AI-built Next.js, Supabase, and Stripe apps.</p>
      </div>
      <div class="bento-grid">
        <article class="bento-card">
          <div class="bento-top">
            <span class="sev-pill sev-CRITICAL">COST</span>
            <a href="/tools/ai-bill-shock-calculator/">Calculator →</a>
          </div>
          <h3>AI Bill-Shock Guard</h3>
          <p>Flags public LLM routes missing rate limits or token caps and calculates $/hr exposure.</p>
          <div class="diff-box">
            <span class="diff-bad">- openai.chat.completions.create({ model: 'gpt-4o' }) // $142/hr</span>
            <span class="diff-good">+ await ratelimit.limit(ip); // max_tokens: 1024</span>
          </div>
        </article>

        <article class="bento-card">
          <div class="bento-top">
            <span class="sev-pill sev-CRITICAL">SUPA</span>
            <a href="/tools/supabase-rls-auditor/">RLS Auditor →</a>
          </div>
          <h3>Supabase RLS Isolation</h3>
          <p>Catches missing RLS, permissive USING (true), and client-side service_role keys.</p>
          <div class="diff-box">
            <span class="diff-bad">- CREATE POLICY "all" ON invoices FOR SELECT USING (true);</span>
            <span class="diff-good">+ USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);</span>
          </div>
        </article>

        <article class="bento-card">
          <div class="bento-top">
            <span class="sev-pill sev-CRITICAL">PAY</span>
            <a href="/tools/stripe-webhook-checker/">Webhook Checker →</a>
          </div>
          <h3>Stripe &amp; Polar Integrity</h3>
          <p>Blocks broken req.json() webhook verification and client-trusted price fields.</p>
          <div class="diff-box">
            <span class="diff-bad">- const event = await req.json(); // spoofable</span>
            <span class="diff-good">+ stripe.webhooks.constructEvent(await req.text(), sig, secret);</span>
          </div>
        </article>

        <article class="bento-card">
          <div class="bento-top">
            <span class="sev-pill sev-HIGH">APP</span>
            <a href="/tools/secret-leak-redactor/">Secret Redactor →</a>
          </div>
          <h3>Auth, Secrets &amp; MCP</h3>
          <p>Catches unauthenticated Server Actions and live keys inside .mcp.json or NEXT_PUBLIC_.</p>
          <div class="diff-box">
            <span class="diff-bad">- NEXT_PUBLIC_KEY="sk_live_••••••••0001"</span>
            <span class="diff-good">+ process.env.STRIPE_SECRET_KEY // server-only</span>
          </div>
        </article>
      </div>
    </section>

    <section id="install" class="section">
      <div class="section-head">
        <h2>Runs where you ship.</h2>
        <p>Same zero-dependency engine across IDE, CLI, MCP agents, and GitHub PRs.</p>
      </div>
      <div class="grid-3">
        <div class="card">
          <h3>IDE Extension</h3>
          <p>Inline diagnostics, status bar $/hr meter, and signed Audit Dossier export.</p>
          <div class="cmd-row">
            <code>ext install ${esc(product.extensionId)}</code>
            <button type="button" class="copy-mini" data-copy-text="ext install ${esc(product.extensionId)}">Copy</button>
          </div>
          <div class="link-row">
            <a href="${esc(marketplace.openVsxUrl)}" target="_blank" rel="noopener noreferrer">Open VSX →</a>
            <a href="${esc(marketplace.vsCodeUrl)}" target="_blank" rel="noopener noreferrer">VS Code →</a>
          </div>
        </div>

        <div class="card">
          <h3>CLI &amp; Local MCP</h3>
          <p>Run in CI, pre-commit hooks, or connect directly to Cursor and Claude Code.</p>
          <div class="cmd-row">
            <code>npx ${esc(product.npmPackage)} mcp</code>
            <button type="button" class="copy-mini" data-copy-text="npx ${esc(product.npmPackage)} mcp">Copy</button>
          </div>
          <div class="link-row">
            <a href="${esc(marketplace.npmUrl)}" target="_blank" rel="noopener noreferrer">npm package →</a>
            <a href="/.well-known/mcp/server-card.json">Remote MCP →</a>
          </div>
        </div>

        <div class="card">
          <h3>GitHub PR Ship-Gate</h3>
          <p>Posts a Blast-Radius Receipt on every PR. Free forever on public repos.</p>
          <div class="cmd-row">
            <code>uses: jlj-lab-s/shipfuse@v0</code>
            <button type="button" class="copy-mini" data-copy-text="uses: jlj-lab-s/shipfuse@v0">Copy</button>
          </div>
          <div class="link-row">
            <a href="${esc(marketplace.githubUrl)}" target="_blank" rel="noopener noreferrer">GitHub Repo →</a>
            <a href="/rules/">45 Rules →</a>
          </div>
        </div>
      </div>
    </section>

    <section id="pricing" class="section">
      <div class="section-head">
        <h2>Simple pricing.</h2>
        <p>Free offline scanning forever. Automated EU VAT invoice via Polar.sh.</p>
      </div>
      <div class="grid-3">
        <div class="pricing-card">
          <div>
            <span class="tag">FREE</span>
            <div class="price-figure">$0<span class="price-unit">forever</span></div>
            <ul class="plain-list">
              <li>All ${ALL_LOCAL_RULES.length} offline local rules (IDE, CLI, MCP)</li>
              <li>${pricing.free.freeFixPrompts} full AI Fix Prompt per scan</li>
              <li>${pricing.free.dailyLiveUrlChecks} live URL checks/day &amp; public PR gate</li>
            </ul>
          </div>
          <a class="btn btn-ghost" href="#scan-url-input">Start Free</a>
        </div>

        <div class="pricing-card pricing-featured">
          <div>
            <span class="tag">${esc(pricing.launchPass.name)}</span>
            <div class="price-figure">$${pricing.launchPass.priceUsd}<span class="price-unit">one-time</span></div>
            <ul class="plain-list">
              <li>Unlimited AI Fix Prompts &amp; prioritized Fix Plan</li>
              <li>Full .cursor/rules/shipfuse.mdc &amp; CLAUDE.md</li>
              <li>Signed HTML/PDF Audit Dossier (Integrity Stamp)</li>
            </ul>
          </div>
          <a class="btn btn-primary" data-checkout="1" href="${esc(pricing.launchPass.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Get ${esc(pricing.launchPass.name)} (${esc(pricing.launchPass.billingLabel)})</a>
        </div>

        <div class="pricing-card">
          <div>
            <span class="tag">${esc(pricing.proAgency.name)}</span>
            <div class="price-figure">$${pricing.proAgency.priceUsd}<span class="price-unit">/ month</span></div>
            <ul class="plain-list">
              <li>Everything in ${esc(pricing.launchPass.name)}</li>
              <li>Private-repo GitHub PR Ship-Gate blocking</li>
              <li>Unlimited Live URL checks &amp; white-label Dossiers</li>
            </ul>
          </div>
          <a class="btn btn-ghost" data-checkout="1" href="${esc(pricing.proAgency.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Subscribe (${esc(pricing.proAgency.billingLabel)})</a>
        </div>
      </div>

      <details id="activated" class="license-drawer">
        <summary>Already have a Polar license key? Activate it here →</summary>
        <div class="license-drawer-body">
          <form id="license-form" class="input-row">
            <label class="sr-only" for="license-key-input">Polar license key</label>
            <input id="license-key-input" class="text-input url-input-flex" type="text" placeholder="${esc(PRODUCT_CONFIG.polar.launchPass.keyPrefix)}-XXXX or ${esc(PRODUCT_CONFIG.polar.proAgency.keyPrefix)}-XXXX" />
            <button id="license-verify-btn" class="btn btn-primary" type="submit">Activate Key</button>
          </form>
          <div id="license-status" class="status-banner hidden" aria-live="polite"></div>
        </div>
      </details>
    </section>
  `;

  return renderLayout({
    title: `${product.name} — Pre-Launch Circuit Breaker for AI-Built Apps`,
    description: product.tagline,
    canonicalPath: '/',
    bodyHtml
  });
}

function buildCodeToolPage({
  canonicalPath,
  title,
  badge,
  description,
  formId,
  inputId,
  sampleBtnId,
  resultId,
  placeholder,
  submitLabel
}) {
  const bodyHtml = `
    <section class="hero hero-compact">
      <div class="version-pill"><span class="live-dot" aria-hidden="true"></span><span>${esc(badge)} · Zero retention</span></div>
      <h1>${esc(title)}</h1>
      <p class="lead">${esc(description)}</p>
    </section>

    ${renderToolsBar(canonicalPath)}

    <section class="scanner-shell" aria-label="${esc(title)}">
      <div class="scanner-body">
        <form id="${esc(formId)}">
          <label class="sr-only" for="${esc(inputId)}">Source code</label>
          <textarea id="${esc(inputId)}" class="textarea-input" placeholder="${esc(placeholder)}"></textarea>
          <div class="input-row">
            <button class="btn btn-primary" type="submit">${esc(submitLabel)}</button>
            <button id="${esc(sampleBtnId)}" class="btn btn-ghost" type="button">Load Sample</button>
          </div>
        </form>
        <div id="${esc(resultId)}" class="result-panel hidden" aria-live="polite"></div>
      </div>
    </section>
  `;

  return renderLayout({
    title: `${title} — ${PRODUCT_CONFIG.product.name}`,
    description,
    canonicalPath,
    bodyHtml
  });
}

function buildBillShockPage() {
  const optionsHtml = MODEL_PRICING_TABLE.map(
    (m) => `<option value="${esc(m.id)}">${esc(m.displayName)}</option>`
  ).join('\n');

  const bodyHtml = `
    <section class="hero hero-compact">
      <div class="version-pill"><span class="live-dot" aria-hidden="true"></span><span>COST-001..009 · Model rates</span></div>
      <h1>AI Bill-Shock Calculator</h1>
      <p class="lead">Estimate worst-case $/hr and $/day exposure on unthrottled LLM or media endpoints.</p>
    </section>

    ${renderToolsBar('/tools/ai-bill-shock-calculator/')}

    <section class="scanner-shell" aria-label="AI Bill-Shock Calculator">
      <div class="scanner-body">
        <form id="tool-bill-form">
          <div class="grid-2">
            <div>
              <label class="field-label" for="bill-model">AI / Media Model</label>
              <select id="bill-model" class="select-input">
                ${optionsHtml}
              </select>
            </div>
            <div>
              <label class="field-label" for="bill-rpm">Abuse Traffic (Requests / Minute)</label>
              <input id="bill-rpm" class="text-input" type="number" min="1" max="100000" value="${PRODUCT_CONFIG.quotas.defaultDdosRpm}" />
              <input id="bill-rpm-range" class="range-input" type="range" min="10" max="1000" value="${PRODUCT_CONFIG.quotas.defaultDdosRpm}" aria-label="Requests per minute slider" />
            </div>
            <div>
              <label class="field-label" for="bill-in-tokens">Avg Input Tokens / Req</label>
              <input id="bill-in-tokens" class="text-input" type="number" min="1" max="2000000" value="1500" />
            </div>
            <div>
              <label class="field-label" for="bill-out-tokens">Avg Output Tokens / Req</label>
              <input id="bill-out-tokens" class="text-input" type="number" min="1" max="2000000" value="2000" />
            </div>
          </div>
          <div class="input-row">
            <button class="btn btn-primary" type="submit">Recalculate</button>
            <a class="btn btn-ghost" href="/rules/#rule-COST-001">COST Rules →</a>
          </div>
        </form>

        <div class="kpi-strip">
          <div class="kpi-box">
            <div class="kpi-label">Worst-Case / Hour</div>
            <div id="bill-hourly" class="kpi-value kpi-value-danger">$0.00</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Worst-Case / Day</div>
            <div id="bill-daily" class="kpi-value">$0.00</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">30-Day Run Rate</div>
            <div id="bill-monthly" class="kpi-value">$0.00</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Mitigation</div>
            <div class="kpi-value">429 Cap</div>
          </div>
        </div>
        <div id="bill-meta" class="status-banner"></div>
      </div>
    </section>
  `;

  return renderLayout({
    title: `AI Bill-Shock Calculator — ${PRODUCT_CONFIG.product.name}`,
    description: 'Calculate worst-case $/hr and $/day AI API DDoS costs across OpenAI, Anthropic, Gemini, Replicate, fal.ai, and ElevenLabs.',
    canonicalPath: '/tools/ai-bill-shock-calculator/',
    bodyHtml
  });
}

function buildCursorRulesPage() {
  const stacks = [
    { id: 'nextjs', label: 'Next.js' },
    { id: 'supabase', label: 'Supabase' },
    { id: 'stripe', label: 'Stripe' },
    { id: 'polar', label: 'Polar' },
    { id: 'openai', label: 'OpenAI' },
    { id: 'anthropic', label: 'Anthropic' },
    { id: 'gemini', label: 'Gemini' },
    { id: 'mcp', label: 'MCP (.mcp.json)' }
  ];

  const checkboxesHtml = stacks
    .map(
      (s, i) => `
      <label class="check-pill">
        <input type="checkbox" name="stack" value="${esc(s.id)}" ${i < 3 ? 'checked' : ''} />
        <span>${esc(s.label)}</span>
      </label>`
    )
    .join('\n');

  const bodyHtml = `
    <section class="hero hero-compact">
      <div class="version-pill"><span class="live-dot" aria-hidden="true"></span><span>Cursor + Claude Code</span></div>
      <h1>Cursor Rules &amp; CLAUDE.md Generator</h1>
      <p class="lead">Generate stack-aware guardrails to prevent AI coding agents from reintroducing security bugs.</p>
    </section>

    ${renderToolsBar('/tools/cursor-rules-generator/')}

    <section class="scanner-shell" aria-label="Cursor Rules Generator">
      <div class="scanner-body">
        <form id="tool-cursor-form">
          <div class="checkbox-grid">
            ${checkboxesHtml}
          </div>
          <div class="input-row">
            <button class="btn btn-primary" type="submit">Generate Guardrails</button>
            <button id="copy-mdc-btn" class="btn btn-ghost" type="button">Copy Preview .mdc</button>
            <button id="copy-claude-btn" class="btn btn-ghost" type="button">Copy Preview CLAUDE.md</button>
          </div>
        </form>
        <div id="cursor-upgrade-banner" class="upgrade-inline hidden">
          <div class="upgrade-inline-row">
            <span id="cursor-upgrade-text">Free preview shows the first 3 guardrails. Unlock full stack-aware exports:</span>
            <div class="input-row">
              <a class="btn btn-primary btn-sm" data-checkout="1" href="${esc(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Unlock Full Pack (${esc(PRODUCT_CONFIG.pricing.launchPass.billingLabel)})</a>
              <a class="btn btn-ghost btn-sm" href="/#activated">Have a key? Activate →</a>
            </div>
          </div>
        </div>
        <div class="grid-2 result-panel">
          <div>
            <div class="field-label">.cursor/rules/shipfuse.mdc</div>
            <pre id="cursor-mdc-out" class="code-block"></pre>
          </div>
          <div>
            <div class="field-label">CLAUDE.md</div>
            <pre id="claude-md-out" class="code-block"></pre>
          </div>
        </div>
      </div>
    </section>
  `;

  return renderLayout({
    title: `Cursor Rules & CLAUDE.md Generator — ${PRODUCT_CONFIG.product.name}`,
    description: 'Generate stack-specific .cursor/rules/shipfuse.mdc and CLAUDE.md security guardrails.',
    canonicalPath: '/tools/cursor-rules-generator/',
    bodyHtml
  });
}

function buildRulesCatalogPage() {
  const allRules = [
    ...ALL_LOCAL_RULES.map((r) => ({
      id: r.id,
      category: r.category,
      severity: r.severity,
      title: r.title
    })),
    ...LIVE_RULES_CATALOG
  ];

  const rowsHtml = allRules
    .map(
      (r) => `
      <tr id="rule-${esc(r.id)}">
        <td class="mono"><strong>${esc(r.id)}</strong></td>
        <td><span class="tag">${esc(r.category)}</span></td>
        <td><span class="sev-pill sev-${esc(r.severity)}">${esc(r.severity)}</span></td>
        <td>${esc(r.title)}</td>
      </tr>`
    )
    .join('\n');

  const bodyHtml = `
    <section class="hero hero-compact">
      <div class="version-pill"><span class="live-dot" aria-hidden="true"></span><span>${allRules.length} deterministic rules</span></div>
      <h1>Rule Catalog</h1>
      <p class="lead">Every local and live circuit-breaker rule across COST, SUPA, PAY, APP, and LIVE.</p>
    </section>

    <section class="scanner-shell">
      <div class="table-wrap">
        <table class="rules-table">
          <thead>
            <tr>
              <th>Rule ID</th>
              <th>Pack</th>
              <th>Severity</th>
              <th>Title</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </section>
  `;

  return renderLayout({
    title: `45-Rule Catalog — ${PRODUCT_CONFIG.product.name}`,
    description: 'Complete catalog of all 45 deterministic security, billing, RLS, and AI cost circuit-breaker rules.',
    canonicalPath: '/rules/',
    bodyHtml
  });
}

function buildTermsPage() {
  const { product, studio, pricing } = PRODUCT_CONFIG;
  const bodyHtml = `
    <section class="hero hero-compact">
      <div class="version-pill"><span>Legal</span></div>
      <h1>Terms of Use</h1>
      <p class="lead">${esc(product.name)} is operated by ${esc(studio.name)}.</p>
    </section>
    <div class="wrap-narrow">
      <div class="card">
        <ul class="plain-list">
          <li><strong>Authorized Passive Checks Only:</strong> Only scan domains you own or are authorized to audit. Checks are strictly read-only GET/HEAD probes.</li>
          <li><strong>SSRF Boundaries:</strong> Only public HTTPS domains on port 443 are permitted; private, loopback, and metadata IP ranges are blocked.</li>
          <li><strong>Billing &amp; Licenses:</strong> ${esc(pricing.launchPass.name)} (${esc(pricing.launchPass.billingLabel)}) and ${esc(pricing.proAgency.name)} (${esc(pricing.proAgency.billingLabel)}) are fulfilled via Polar.sh.</li>
          <li><strong>No Warranty:</strong> Automated checks reduce common launch risks and do not replace manual security audits or legal counsel.</li>
        </ul>
      </div>
    </div>
  `;
  return renderLayout({
    title: `Terms of Use — ${product.name}`,
    description: 'Terms of use and authorized passive scanning policy for JLJ ShipFuse.',
    canonicalPath: '/terms/',
    bodyHtml
  });
}

function buildPrivacyPage() {
  const { product, studio } = PRODUCT_CONFIG;
  const bodyHtml = `
    <section class="hero hero-compact">
      <div class="version-pill"><span>Zero retention</span></div>
      <h1>Privacy Policy</h1>
      <p class="lead">${esc(product.name)} (${esc(studio.name)}) collects zero code and runs zero silent telemetry.</p>
    </section>
    <div class="wrap-narrow">
      <div class="card">
        <ul class="plain-list">
          <li><strong>Zero Payload Retention:</strong> Code snippets and Live URL responses are audited transiently in memory and discarded immediately.</li>
          <li><strong>Mandatory Secret Redaction:</strong> Every detected token is masked before leaving the scanner engine.</li>
          <li><strong>Zero Silent Telemetry:</strong> CLI and IDE extension make zero background HTTP calls unless you explicitly verify a license key or scan a Live URL.</li>
          <li><strong>Aggregate Counts Only:</strong> First-party KV metrics store strictly daily integer counters with zero IPs, cookies, or PII.</li>
        </ul>
      </div>
    </div>
  `;
  return renderLayout({
    title: `Privacy Policy — ${product.name}`,
    description: 'Zero-retention and zero-silent-telemetry privacy pledge for JLJ ShipFuse.',
    canonicalPath: '/privacy/',
    bodyHtml
  });
}

function main() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  const staticFiles = [
    'styles.css',
    'app.js',
    'theme.js',
    'jlj-lab-logo-light.svg',
    'jlj-lab-logo-dark.svg',
    'jlj-lab-favicon.svg',
    'og-shipfuse.png',
    'f4c9a8e1b2d740339c5f6a1e8d2b7a91.txt'
  ];
  for (const file of staticFiles) {
    fs.copyFileSync(path.join(publicDir, file), path.join(distDir, file));
  }

  const routes = [
    '/',
    '/tools/supabase-rls-auditor/',
    '/tools/ai-bill-shock-calculator/',
    '/tools/stripe-webhook-checker/',
    '/tools/secret-leak-redactor/',
    '/tools/cursor-rules-generator/',
    '/tools/nextjs-action-auditor/',
    '/rules/',
    '/terms/',
    '/privacy/'
  ];

  writeRoute('/', buildHomePage());
  writeRoute(
    '/tools/supabase-rls-auditor/',
    buildCodeToolPage({
      canonicalPath: '/tools/supabase-rls-auditor/',
      title: 'Supabase RLS Auditor',
      badge: 'SUPA-001..010',
      description: 'Paste a Postgres or Supabase SQL migration to catch missing RLS, USING (true), and BOLA gaps.',
      formId: 'tool-rls-form',
      inputId: 'tool-rls-input',
      sampleBtnId: 'tool-rls-sample',
      resultId: 'tool-rls-result',
      placeholder: 'CREATE TABLE public.orders (...);',
      submitLabel: 'Audit SQL'
    })
  );
  writeRoute('/tools/ai-bill-shock-calculator/', buildBillShockPage());
  writeRoute(
    '/tools/stripe-webhook-checker/',
    buildCodeToolPage({
      canonicalPath: '/tools/stripe-webhook-checker/',
      title: 'Stripe & Polar Webhook Checker',
      badge: 'PAY-001..008',
      description: 'Catch broken raw-body signature verification, missing idempotency, and client-trusted prices.',
      formId: 'tool-stripe-form',
      inputId: 'tool-stripe-input',
      sampleBtnId: 'tool-stripe-sample',
      resultId: 'tool-stripe-result',
      placeholder: 'export async function POST(req: Request) { ... }',
      submitLabel: 'Audit Webhook'
    })
  );
  writeRoute(
    '/tools/secret-leak-redactor/',
    buildCodeToolPage({
      canonicalPath: '/tools/secret-leak-redactor/',
      title: 'Secret Leak Redactor',
      badge: 'APP-002 / APP-004',
      description: 'Scan .env, .mcp.json, or frontend config for exposed keys with automatic redaction.',
      formId: 'tool-secret-form',
      inputId: 'tool-secret-input',
      sampleBtnId: 'tool-secret-sample',
      resultId: 'tool-secret-result',
      placeholder: 'NEXT_PUBLIC_STRIPE_KEY=...',
      submitLabel: 'Scan Secrets'
    })
  );
  writeRoute('/tools/cursor-rules-generator/', buildCursorRulesPage());
  writeRoute(
    '/tools/nextjs-action-auditor/',
    buildCodeToolPage({
      canonicalPath: '/tools/nextjs-action-auditor/',
      title: 'Next.js Action & Route Auditor',
      badge: 'APP-001 / COST-001',
      description: 'Detect unauthenticated Server Actions and unthrottled AI routes in App Router.',
      formId: 'tool-nextjs-form',
      inputId: 'tool-nextjs-input',
      sampleBtnId: 'tool-nextjs-sample',
      resultId: 'tool-nextjs-result',
      placeholder: "'use server';\nexport async function updatePlan(...) { ... }",
      submitLabel: 'Audit Handler'
    })
  );
  writeRoute('/rules/', buildRulesCatalogPage());
  writeRoute('/terms/', buildTermsPage());
  writeRoute('/privacy/', buildPrivacyPage());

  const robotsTxt = `User-agent: *\nAllow: /\nSitemap: ${getPortalUrl('/sitemap.xml')}\n`;
  fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes
    .map((r) => `  <url><loc>${esc(getPortalUrl(r))}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');

  console.log(`[OK] Static site built to dist/ (${routes.length} HTML routes + ${staticFiles.length} assets + robots.txt + sitemap.xml)`);
}

main();
