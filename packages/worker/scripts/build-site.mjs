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

const SIDEBAR_TOOLS = [
  {
    href: '/',
    label: 'Live URL Check',
    sqClass: 'sq-blue',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>'
  },
  {
    href: '/tools/supabase-rls-auditor/',
    label: 'Supabase RLS',
    sqClass: 'sq-teal',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z"/><path d="M9 12l2 2 4-4"/></svg>'
  },
  {
    href: '/tools/ai-bill-shock-calculator/',
    label: 'AI Bill-Shock',
    sqClass: 'sq-orange',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z"/></svg>'
  },
  {
    href: '/tools/stripe-webhook-checker/',
    label: 'Stripe / Polar',
    sqClass: 'sq-purple',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>'
  },
  {
    href: '/tools/secret-leak-redactor/',
    label: 'Secret Redactor',
    sqClass: 'sq-indigo',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
  },
  {
    href: '/tools/cursor-rules-generator/',
    label: 'Cursor Rules',
    sqClass: 'sq-cyan',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h14"/></svg>'
  },
  {
    href: '/tools/nextjs-action-auditor/',
    label: 'Next.js Actions',
    sqClass: 'sq-royal',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>'
  }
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

function renderMacWindow({ activeHref, windowTitle, endpointBadge, statusBadge, workspaceHtml }) {
  const sidebarItems = SIDEBAR_TOOLS.map((t) => {
    const isActive = t.href === activeHref;
    return `<a class="tab-btn${isActive ? ' active' : ''}" href="${esc(t.href)}"${isActive ? ' aria-current="page"' : ''}><span class="sq-icon ${t.sqClass}">${t.icon}</span><span>${esc(t.label)}</span></a>`;
  }).join('\n          ');

  return `
    <section class="sandbox-window" aria-label="${esc(windowTitle)}">
      <div class="mac-titlebar">
        <div class="mac-title-left">
          <div class="traffic-lights" aria-hidden="true">
            <span class="tl-dot tl-red"></span>
            <span class="tl-dot tl-yellow"></span>
            <span class="tl-dot tl-green"></span>
          </div>
          <div class="window-title-group">
            <span class="window-app-title">${esc(windowTitle)}</span>
            <span class="pane-endpoint">${esc(endpointBadge)}</span>
          </div>
        </div>
        <div class="mac-title-right">
          <span class="local-badge">${esc(statusBadge)}</span>
        </div>
      </div>
      <div class="mac-body">
        <aside class="mac-sidebar" aria-label="ShipFuse Tools">
          <div class="sidebar-heading">Circuit Breakers</div>
          <nav class="sandbox-tabs">
            ${sidebarItems}
          </nav>
          <div class="sidebar-foot">
            <span>45 Rules · 0 Retention</span>
            <a href="/rules/">Browse Full Catalog →</a>
          </div>
        </aside>
        <div class="mac-workspace">
          ${workspaceHtml}
        </div>
      </div>
    </section>`;
}

function renderLayout({ title, description, canonicalPath, bodyHtml }) {
  const canonicalUrl = getPortalUrl(canonicalPath);
  const { product, studio, pricing, marketplace } = PRODUCT_CONFIG;
  const navActive = (p) => (canonicalPath === p ? ' class="active-nav"' : '');

  return `<!doctype html>
<html lang="en" data-theme="light">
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
  <script src="/theme.js"></script>
  <link rel="stylesheet" href="/styles.css" />
  <script src="/app.js" defer></script>
</head>
<body>
  <div class="topbar-wrap">
    <header class="topbar">
      <div class="nav">
        <a class="brand" href="/">
          <img class="logo-dark" src="/jlj-lab-logo-dark.svg" alt="${esc(studio.name)}" width="24" height="24" />
          <img class="logo-light" src="/jlj-lab-logo-light.svg" alt="${esc(studio.name)}" width="24" height="24" />
          <span>${esc(product.name)}</span>
        </a>
        <nav class="nav-links" aria-label="Primary">
          <a href="/"${navActive('/')}>Live Scanner</a>
          <a href="/tools/supabase-rls-auditor/"${navActive('/tools/supabase-rls-auditor/')}>Supabase RLS</a>
          <a href="/tools/ai-bill-shock-calculator/"${navActive('/tools/ai-bill-shock-calculator/')}>Bill-Shock</a>
          <a href="/rules/"${navActive('/rules/')}>45 Rules</a>
          <a href="/#pricing">Pricing</a>
        </nav>
        <div class="nav-right">
          <a class="edge-pill" href="/api/v1/health"><span class="edge-dot" aria-hidden="true"></span><span>Edge Live</span></a>
          <div class="theme-switch" role="group" aria-label="Appearance switch">
            <button type="button" class="theme-opt" data-set-theme="light">Light</button>
            <button type="button" class="theme-opt" data-set-theme="dark">Dark</button>
          </div>
          <a class="btn btn-primary btn-sm nav-cta-desktop" data-checkout="1" href="${esc(pricing.launchPass.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Launch Pass (${esc(pricing.currencySymbol)}${pricing.launchPass.priceUsd})</a>
        </div>
      </div>
    </header>
  </div>

  <main class="wrap">
    ${bodyHtml}
  </main>

  <footer>
    <div class="wrap">
      <div><strong>${esc(product.name)} v${esc(product.version)}</strong> — Operated by ${esc(studio.name)} · Zero payload retention · Zero silent telemetry.</div>
      <div class="foot-links">
        <a href="/">Live Scanner</a>
        <a href="/tools/supabase-rls-auditor/">Supabase RLS</a>
        <a href="/tools/ai-bill-shock-calculator/">Bill-Shock</a>
        <a href="/tools/stripe-webhook-checker/">Stripe / Polar</a>
        <a href="/tools/secret-leak-redactor/">Secrets</a>
        <a href="/tools/cursor-rules-generator/">Cursor Rules</a>
        <a href="/tools/nextjs-action-auditor/">Next.js Actions</a>
        <a href="/rules/">45-Rule Catalog</a>
        <a href="/openapi.json">OpenAPI 3.0</a>
        <a href="/.well-known/mcp/server-card.json">Remote MCP</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${esc(marketplace.openVsxUrl)}" target="_blank" rel="noopener noreferrer">Open VSX</a>
        <a href="${esc(marketplace.npmUrl)}" target="_blank" rel="noopener noreferrer">npm CLI</a>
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

  const workspaceHtml = `
    <div class="mode-switch" role="tablist" aria-label="Audit input mode">
      <button type="button" class="mode-btn active" role="tab" aria-selected="true" data-home-mode="url">Live URL Check</button>
      <button type="button" class="mode-btn" role="tab" aria-selected="false" data-home-mode="code">Paste Code / SQL / Webhook</button>
    </div>

    <div id="home-mode-url">
      <form id="scan-url-form">
        <label class="field-label" for="scan-url-input">Live URL Black-Box Check (Passive Read-Only · ${pricing.free.dailyLiveUrlChecks} free/day · SSRF-Protected)</label>
        <div class="input-row">
          <input id="scan-url-input" class="text-input url-input-flex" type="url" placeholder="https://your-saas-app.com" autocomplete="url" />
          <button id="scan-url-submit" class="btn btn-primary" type="submit">Run Live Fuse Check</button>
          <button id="scan-demo-btn" class="btn btn-run" type="button">Run Live Demo Scan</button>
        </div>
      </form>
      <div class="scanner-meta">
        Checks <code>/.env</code> &amp; <code>/.git/HEAD</code> exposure, leaked keys in public JS chunks, open Supabase REST tables, accessible <code>.js.map</code> source maps &amp; HSTS/CSP headers — zero payload storage.
      </div>
    </div>

    <div id="home-mode-code" class="hidden">
      <form id="home-code-form">
        <div class="input-row">
          <label class="field-label" for="home-code-path">File Context</label>
          <select id="home-code-path" class="select-input home-file-select">
            <option value="supabase/migrations/001_init.sql">supabase/migrations/001_init.sql (Supabase RLS)</option>
            <option value="app/api/chat/route.ts">app/api/chat/route.ts (AI Bill-Shock)</option>
            <option value="app/api/webhooks/stripe/route.ts">app/api/webhooks/stripe/route.ts (Stripe / Polar)</option>
            <option value="app/actions/billing.ts">app/actions/billing.ts (Next.js Server Action)</option>
            <option value=".mcp.json">.mcp.json (MCP Config &amp; Secrets)</option>
          </select>
        </div>
        <textarea id="home-code-input" class="textarea-input" placeholder="Paste any SQL migration, API route, Stripe webhook, or .mcp.json snippet to audit in memory (0 retention)..."></textarea>
        <div class="input-row">
          <button id="home-code-submit" class="btn btn-primary" type="submit">Audit Pasted Code</button>
          <button id="home-code-sample" class="btn btn-run" type="button">Load Vulnerable Sample</button>
        </div>
      </form>
    </div>

    <div id="scan-result" class="result-panel hidden" aria-live="polite"></div>
  `;

  const macWindowHtml = renderMacWindow({
    activeHref: '/',
    windowTitle: 'JLJ ShipFuse — Circuit Breaker',
    endpointBadge: 'POST /api/v1/scan-url',
    statusBadge: 'Zero Retention · SSRF-Safe',
    workspaceHtml
  });

  const bodyHtml = `
    <section class="hero">
      <span class="eyebrow">JLJ LAB · ${totalRules} DETERMINISTIC FUSES · ZERO RETENTION · CLOUDFLARE EDGE · v${esc(product.version)}</span>
      <h1>Pre-Launch Circuit Breaker for AI-Built Apps</h1>
      <p class="lead">Catch Supabase RLS leaks, unverified Stripe/Polar webhooks, exposed secrets, and runaway AI bill-shock bugs before you ship — in your IDE, CLI, PR gate, or live URL.</p>
    </section>

    ${macWindowHtml}

    <section class="section">
      <h2 class="section-title">Run Locally in 10 Seconds (Zero Silent Telemetry)</h2>
      <p class="section-sub">The exact same zero-dependency <code>${esc(product.corePackage)}</code> engine runs offline in your editor, terminal, and GitHub PRs.</p>
      <div class="grid-3">
        <div class="card">
          <h3>CLI &amp; Local MCP Server</h3>
          <div class="cmd-row">
            <code>npx ${esc(product.npmPackage)} scan</code>
            <button type="button" class="btn btn-sm" data-copy-text="npx ${esc(product.npmPackage)} scan">Copy</button>
          </div>
          <p class="scanner-meta">Run <code>npx ${esc(product.npmPackage)} mcp</code> for Cursor/Claude Code/Antigravity, or <code>fix-plan</code> for prioritized patches.</p>
        </div>
        <div class="card">
          <h3>Cursor · Windsurf · VS Code</h3>
          <div class="cmd-row">
            <code>ext install ${esc(product.extensionId)}</code>
            <button type="button" class="btn btn-sm" data-copy-text="ext install ${esc(product.extensionId)}">Copy</button>
          </div>
          <p class="scanner-meta"><a href="${esc(marketplace.openVsxUrl)}" target="_blank" rel="noopener noreferrer">Open VSX</a> · <a href="${esc(marketplace.vsCodeUrl)}" target="_blank" rel="noopener noreferrer">VS Code Marketplace</a></p>
        </div>
        <div class="card">
          <h3>GitHub PR Ship-Gate</h3>
          <div class="cmd-row">
            <code>uses: jlj-lab-s/shipfuse@v0</code>
            <button type="button" class="btn btn-sm" data-copy-text="uses: jlj-lab-s/shipfuse@v0">Copy</button>
          </div>
          <p class="scanner-meta">Posts a deterministic Blast-Radius Receipt comment on every pull request.</p>
        </div>
      </div>
    </section>

    <section id="pricing" class="section">
      <h2 class="section-title">Transparent Pricing (Automated EU VAT Invoice via Polar.sh)</h2>
      <p class="section-sub">Free offline detection forever. Unlock unlimited AI fix prompts &amp; signed Audit Dossiers with a single launch pass.</p>
      <div class="grid-3">
        <div class="pricing-card">
          <div>
            <span class="tag">${esc(pricing.free.tier)}</span>
            <h3>${esc(pricing.free.name)}</h3>
            <div class="price-figure">${esc(pricing.free.billingLabel)}</div>
            <ul class="plain-list">
              <li>All ${ALL_LOCAL_RULES.length} local rules offline (CLI + IDE)</li>
              <li>${pricing.free.freeFixPrompts} full AI Fix Prompt per scan</li>
              <li>${pricing.free.dailyLiveUrlChecks} live URL black-box checks/day</li>
            </ul>
          </div>
          <a class="btn btn-secondary" href="#scan-url-input">Use Free Now</a>
        </div>

        <div class="pricing-card pricing-card-featured">
          <div>
            <span class="tag">Most Popular</span>
            <h3>${esc(pricing.launchPass.name)}</h3>
            <div class="price-figure">${esc(pricing.launchPass.billingLabel)}</div>
            <ul class="plain-list">
              <li>Unlimited AI Fix Prompts, Fix Plan &amp; patches</li>
              <li>Full .cursor/rules/shipfuse.mdc &amp; CLAUDE.md export</li>
              <li>Signed HTML/PDF Audit Dossier with Integrity Stamp</li>
            </ul>
          </div>
          <a class="btn btn-primary" data-checkout="1" href="${esc(pricing.launchPass.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Get ${esc(pricing.launchPass.name)} (${esc(pricing.launchPass.billingLabel)})</a>
        </div>

        <div class="pricing-card">
          <div>
            <span class="tag">Teams &amp; Agencies</span>
            <h3>${esc(pricing.proAgency.name)}</h3>
            <div class="price-figure">${esc(pricing.proAgency.billingLabel)}</div>
            <ul class="plain-list">
              <li>Everything in ${esc(pricing.launchPass.name)}</li>
              <li>Unlimited Live URL Black-Box checks</li>
              <li>Private-repo GitHub PR Ship-Gate + white-label Dossier</li>
            </ul>
          </div>
          <a class="btn btn-secondary" data-checkout="1" href="${esc(pricing.proAgency.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Subscribe ${esc(pricing.proAgency.billingLabel)}</a>
        </div>
      </div>
    </section>

    <section id="activated" class="section">
      <div class="grid-2">
        <div class="card">
          <h3>Activate Polar License Key</h3>
          <p class="section-sub">Already purchased ${esc(pricing.launchPass.name)} or ${esc(pricing.proAgency.name)}? Paste your key to unlock unlimited prompts &amp; live scans in this browser.</p>
          <form id="license-form" class="input-row">
            <input id="license-key-input" class="text-input url-input-flex" type="text" placeholder="${esc(PRODUCT_CONFIG.polar.launchPass.keyPrefix)}-XXXX or ${esc(PRODUCT_CONFIG.polar.proAgency.keyPrefix)}-XXXX" />
            <button id="license-verify-btn" class="btn btn-primary" type="submit">Activate Key</button>
          </form>
          <div id="license-status" class="status-banner hidden" aria-live="polite"></div>
        </div>
        <div class="card">
          <h3>Companion Deterministic Tools by JLJ Lab</h3>
          <p class="section-sub">Zero-retention B2B compliance &amp; automation engines running on the same Cloudflare Edge architecture.</p>
          <div class="input-row">
            <a class="btn btn-secondary btn-sm" href="https://treasury-api.specgrid-api.workers.dev" target="_blank" rel="noopener noreferrer">JLJ Treasury (Norma 43 &amp; SEPA) →</a>
            <a class="btn btn-secondary btn-sm" href="https://eu.specgrid-api.workers.dev" target="_blank" rel="noopener noreferrer">SpecGrid EU e-Invoicing API →</a>
          </div>
        </div>
      </div>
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
  const workspaceHtml = `
    <form id="${esc(formId)}">
      <label class="field-label" for="${esc(inputId)}">Paste source code or migration (evaluated transiently in memory, never stored)</label>
      <textarea id="${esc(inputId)}" class="textarea-input" placeholder="${esc(placeholder)}"></textarea>
      <div class="input-row">
        <button class="btn btn-primary" type="submit">${esc(submitLabel)}</button>
        <button id="${esc(sampleBtnId)}" class="btn btn-run" type="button">Load Vulnerable Sample</button>
      </div>
    </form>
    <div id="${esc(resultId)}" class="result-panel hidden" aria-live="polite"></div>
  `;

  const macWindowHtml = renderMacWindow({
    activeHref: canonicalPath,
    windowTitle: title,
    endpointBadge: 'POST /api/v1/scan-files',
    statusBadge: `${badge} · Zero Retention`,
    workspaceHtml
  });

  const bodyHtml = `
    <section class="hero">
      <span class="eyebrow">${esc(badge)} · FREE INTERACTIVE MICRO-TOOL</span>
      <h1>${esc(title)}</h1>
      <p class="lead">${esc(description)}</p>
    </section>
    ${macWindowHtml}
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

  const workspaceHtml = `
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
        <button class="btn btn-primary" type="submit">Recalculate Exposure</button>
        <a class="btn btn-secondary" href="/rules/#rule-COST-001">View COST Rules</a>
      </div>
    </form>

    <div class="kpi-row">
      <div class="kpi-box">
        <div class="kpi-label">Worst-Case / Hour</div>
        <div id="bill-hourly" class="kpi-value">$0.00</div>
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
        <div class="kpi-label">Rate Limit Guard</div>
        <div class="kpi-value">429 Cap</div>
      </div>
    </div>
    <div id="bill-meta" class="scanner-meta"></div>
  `;

  const macWindowHtml = renderMacWindow({
    activeHref: '/tools/ai-bill-shock-calculator/',
    windowTitle: 'AI Bill-Shock Calculator',
    endpointBadge: 'POST /api/v1/bill-shock',
    statusBadge: 'COST-001..009 · SSoT Rates',
    workspaceHtml
  });

  const bodyHtml = `
    <section class="hero">
      <span class="eyebrow">COST-001..009 · SSOT MODEL PRICING TABLE</span>
      <h1>AI Bill-Shock Calculator</h1>
      <p class="lead">Simulate worst-case $/hr, $/day, and 30-day API exposure if bots hit an unthrottled OpenAI, Anthropic, Gemini, Replicate, or fal.ai endpoint.</p>
    </section>
    ${macWindowHtml}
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

  const workspaceHtml = `
    <form id="tool-cursor-form">
      <div class="checkbox-grid">
        ${checkboxesHtml}
      </div>
      <div class="input-row">
        <button class="btn btn-primary" type="submit">Generate Guardrails</button>
        <button id="copy-mdc-btn" class="btn btn-secondary" type="button">Copy Preview .mdc</button>
        <button id="copy-claude-btn" class="btn btn-secondary" type="button">Copy Preview CLAUDE.md</button>
      </div>
    </form>
    <div id="cursor-upgrade-banner" class="upgrade-inline hidden">
      <div class="upgrade-inline-row">
        <span id="cursor-upgrade-text">Free preview shows the first 3 guardrails. Unlock full stack-aware .cursor/rules/shipfuse.mdc &amp; CLAUDE.md exports:</span>
        <a class="btn btn-primary btn-sm" data-checkout="1" href="${esc(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Unlock Full Pack (${esc(PRODUCT_CONFIG.pricing.launchPass.billingLabel)})</a>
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
  `;

  const macWindowHtml = renderMacWindow({
    activeHref: '/tools/cursor-rules-generator/',
    windowTitle: 'Cursor Rules & CLAUDE.md Generator',
    endpointBadge: 'POST /api/v1/cursor-rules',
    statusBadge: 'Cursor + Claude Code',
    workspaceHtml
  });

  const bodyHtml = `
    <section class="hero">
      <span class="eyebrow">AI CODING GUARDRAILS · CURSOR + CLAUDE CODE</span>
      <h1>Cursor Rules &amp; CLAUDE.md Generator</h1>
      <p class="lead">Select your stack to generate deterministic pre-launch security guardrails for .cursor/rules/shipfuse.mdc and CLAUDE.md.</p>
    </section>
    ${macWindowHtml}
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
    <section class="hero">
      <span class="eyebrow">${allRules.length} DETERMINISTIC RULES · ZERO AI HALLUCINATIONS</span>
      <h1>${esc(PRODUCT_CONFIG.product.name)} Rule Catalog</h1>
      <p class="lead">Every circuit-breaker rule across AI Bill-Shock (COST), Supabase RLS (SUPA), Stripe/Polar Billing (PAY), App Hygiene (APP), and Live URL Black-Box (LIVE).</p>
    </section>
    <section class="section">
      <div class="card">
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
    <section class="hero">
      <span class="eyebrow">LEGAL &amp; RESPONSIBLE SCANNING</span>
      <h1>Terms of Use</h1>
      <p class="lead">${esc(product.name)} is operated by ${esc(studio.name)}.</p>
    </section>
    <section class="section">
      <div class="card">
        <ul class="plain-list">
          <li><strong>Authorized Passive Checks Only:</strong> You may only run the Live URL Black-Box Scanner against domains you own or have explicit authorization to audit. Scans perform passive read-only HTTP GET/HEAD checks and never execute destructive mutations, fuzzing, or exploit payloads.</li>
          <li><strong>SSRF Boundaries:</strong> Scans strictly permit public HTTPS domains on port 443 and block private, loopback, and cloud metadata IP ranges.</li>
          <li><strong>Billing &amp; Licenses:</strong> ${esc(pricing.launchPass.name)} (${esc(pricing.launchPass.billingLabel)}) and ${esc(pricing.proAgency.name)} (${esc(pricing.proAgency.billingLabel)}) are processed and fulfilled via Polar.sh.</li>
          <li><strong>No Warranty:</strong> Automated static and passive black-box checks reduce common pre-launch risks but do not replace comprehensive manual penetration testing or legal advice.</li>
        </ul>
      </div>
    </section>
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
    <section class="hero">
      <span class="eyebrow">ZERO RETENTION &amp; ZERO SILENT TELEMETRY</span>
      <h1>Privacy Policy</h1>
      <p class="lead">${esc(product.name)} (${esc(studio.name)}) is engineered with strict zero-retention privacy.</p>
    </section>
    <section class="section">
      <div class="card">
        <ul class="plain-list">
          <li><strong>Zero Code/Payload Retention:</strong> Source snippets pasted into web micro-tools and Live URL responses are evaluated transiently in memory and immediately discarded. Nothing is written to databases or logs.</li>
          <li><strong>Mandatory Secret Redaction:</strong> Every detected token is masked via <code>redactSnippet()</code> before leaving the scanner engine.</li>
          <li><strong>Zero Silent Telemetry:</strong> Our CLI and IDE extension make zero background HTTP calls. Outbound requests occur solely when you explicitly verify a Polar license key or trigger a Live URL scan.</li>
          <li><strong>Aggregate Funnel Counts Only:</strong> First-party KV metrics store strictly daily aggregate integers (e.g., total tool runs) with zero IP addresses, zero cookies, and zero personal identifiers.</li>
        </ul>
      </div>
    </section>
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
    'jlj-lab-favicon.svg'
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
      title: 'Supabase RLS Migration Auditor',
      badge: 'SUPA-001..010',
      description: 'Audit Postgres and Supabase SQL migrations for missing RLS, USING (true), BOLA policies, and SECURITY DEFINER risks.',
      formId: 'tool-rls-form',
      inputId: 'tool-rls-input',
      sampleBtnId: 'tool-rls-sample',
      resultId: 'tool-rls-result',
      placeholder: 'CREATE TABLE public.orders (...);',
      submitLabel: 'Audit SQL Migration'
    })
  );
  writeRoute('/tools/ai-bill-shock-calculator/', buildBillShockPage());
  writeRoute(
    '/tools/stripe-webhook-checker/',
    buildCodeToolPage({
      canonicalPath: '/tools/stripe-webhook-checker/',
      title: 'Stripe & Polar Webhook Checker',
      badge: 'PAY-001..008',
      description: 'Verify raw-body webhook signature checks, idempotency, and client-controlled billing vulnerabilities before launch.',
      formId: 'tool-stripe-form',
      inputId: 'tool-stripe-input',
      sampleBtnId: 'tool-stripe-sample',
      resultId: 'tool-stripe-result',
      placeholder: 'export async function POST(req: Request) { ... }',
      submitLabel: 'Audit Billing Handler'
    })
  );
  writeRoute(
    '/tools/secret-leak-redactor/',
    buildCodeToolPage({
      canonicalPath: '/tools/secret-leak-redactor/',
      title: 'Secret Leak Redactor',
      badge: 'APP-002 / APP-004',
      description: 'Paste .env, .mcp.json, or frontend config to detect exposed live keys and inspect mandatory masked output.',
      formId: 'tool-secret-form',
      inputId: 'tool-secret-input',
      sampleBtnId: 'tool-secret-sample',
      resultId: 'tool-secret-result',
      placeholder: 'NEXT_PUBLIC_STRIPE_KEY=...',
      submitLabel: 'Scan & Redact Secrets'
    })
  );
  writeRoute('/tools/cursor-rules-generator/', buildCursorRulesPage());
  writeRoute(
    '/tools/nextjs-action-auditor/',
    buildCodeToolPage({
      canonicalPath: '/tools/nextjs-action-auditor/',
      title: 'Next.js Server Action & API Route Auditor',
      badge: 'APP-001 / COST-001..009',
      description: 'Check "use server" mutations and public AI API routes for missing auth, missing rate limits, and SQL/XSS flaws.',
      formId: 'tool-nextjs-form',
      inputId: 'tool-nextjs-input',
      sampleBtnId: 'tool-nextjs-sample',
      resultId: 'tool-nextjs-result',
      placeholder: "'use server'; export async function updatePlan(...) { ... }",
      submitLabel: 'Audit Action / Route'
    })
  );
  writeRoute('/rules/', buildRulesCatalogPage());
  writeRoute('/terms/', buildTermsPage());
  writeRoute('/privacy/', buildPrivacyPage());

  const robotsTxt = `User-agent: *\nAllow: /\nSitemap: ${getPortalUrl('/sitemap.xml')}\n`;
  fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');

  const today = new Date().toISOString().slice(0, 10);
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes
    .map((r) => `  <url><loc>${esc(getPortalUrl(r))}</loc><lastmod>${today}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');

  console.log(`[OK] Static site built to dist/ (${routes.length} HTML routes + ${staticFiles.length} assets + robots.txt + sitemap.xml)`);
}

main();
