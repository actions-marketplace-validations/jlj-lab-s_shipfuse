/**
 * JLJ ShipFuse — Standalone macOS Sequoia Light/Dark Launch-Ready Audit Dossier (HTML / Print PDF)
 *
 * Pure ES2022 TypeScript. Zero external dependencies, zero <script> tags, zero inline event handlers.
 * Strictly escapes all untrusted strings and enforces SSoT pricing, URLs, and pro_agency white-label rules.
 */

import {
  PRODUCT_CONFIG,
  getPortalUrl,
  getRuleDocsUrl,
  hasAgencyFeatures,
  hasDossierExport,
  hasUnlimitedFixPrompts
} from '../config/product.js';
import { redactSnippet, redactText } from '../redaction.js';
import { buildUpgradeMessage } from '../scoring.js';
import type { HtmlReceiptOptions, RuleCategory, ScanReport } from '../types.js';

const ALL_CATEGORIES: readonly RuleCategory[] = ['COST', 'SUPA', 'PAY', 'APP', 'LIVE'];

const CATEGORY_LABELS: Record<RuleCategory, string> = {
  COST: 'AI Bill-Shock & DDoS',
  SUPA: 'Supabase & Postgres RLS',
  PAY: 'Stripe & Polar Billing',
  APP: 'App Auth, Secrets & MCP',
  LIVE: 'Live URL Black-Box'
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHexColor(raw: string | undefined, fallback = '#0071e3'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Computes a deterministic, runtime-agnostic 64-bit integrity stamp (`SF-XXXXXXXXXXXXXXXX`)
 * over the audit report's canonical fields (zero Node crypto dependency).
 */
export function computeDossierIntegrityStamp(report: ScanReport): string {
  const payload = [
    report.toolVersion,
    report.scannedAt,
    String(report.score),
    report.verdict,
    String(report.filesScanned),
    String(report.findings.length),
    report.blastRadius.hourlyUsd.toFixed(2),
    report.findings.map((f) => `${f.ruleId}:${f.filePath}:${f.line}`).join(',')
  ].join('|');

  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  return `SF-${hex1}${hex2}`;
}

/**
 * Renders a self-contained, CSP-safe Launch-Ready Audit Dossier HTML document.
 * Supports optional `styleNonce` for strict VS Code Webview Content-Security-Policy.
 */
export function renderReceiptHtml(
  report: ScanReport,
  options: HtmlReceiptOptions & { styleNonce?: string } = {}
): string {
  const isAgencyWhiteLabel =
    hasAgencyFeatures(report.tierApplied) && Boolean(options.whiteLabel?.brandName?.trim());

  const defaultBrand = `${PRODUCT_CONFIG.product.name} · ${PRODUCT_CONFIG.studio.name}`;
  const brandName = isAgencyWhiteLabel ? options.whiteLabel!.brandName.trim() : defaultBrand;
  const accentColor = isAgencyWhiteLabel
    ? sanitizeHexColor(options.whiteLabel?.brandColor, '#0071e3')
    : '#0071e3';
  const footerNote = isAgencyWhiteLabel
    ? options.whiteLabel?.footerNote?.trim() || `${brandName} Security Audit Dossier`
    : `Generated locally by ${PRODUCT_CONFIG.product.name} v${report.toolVersion} · ${PRODUCT_CONFIG.studio.name} · Zero silent telemetry`;

  const projectName = options.projectName?.trim() || 'Pre-Launch Workspace Audit';
  const unlimitedPrompts = hasUnlimitedFixPrompts(report.tierApplied);
  const fullDossierUnlocked = hasDossierExport(report.tierApplied);
  const integrityStamp = computeDossierIntegrityStamp(report);
  const showUpgradeBanner =
    !fullDossierUnlocked && options.includeUpgradeBanner !== false;

  const verdictMeta =
    report.verdict === 'SHIP_READY'
      ? { label: 'SHIP READY', cls: 'verdict-ship' }
      : report.verdict === 'WARN'
        ? { label: 'WARN', cls: 'verdict-warn' }
        : { label: 'NO GO', cls: 'verdict-nogo' };

  const nonceAttr = options.styleNonce ? ` nonce="${escapeHtml(options.styleNonce)}"` : '';
  const { launchPass, proAgency } = PRODUCT_CONFIG.pricing;

  const fuseCardsHtml = ALL_CATEGORIES.map((cat) => {
    const summary = report.categories[cat];
    const statusCls =
      summary.status === 'BLOWN'
        ? 'status-blown'
        : summary.status === 'WARN'
          ? 'status-warn'
          : 'status-safe';
    return `
      <div class="fuse-card">
        <div class="fuse-top">
          <span class="fuse-code">${escapeHtml(cat)}</span>
          <span class="pill ${statusCls}">${escapeHtml(summary.status)}</span>
        </div>
        <div class="fuse-title">${escapeHtml(CATEGORY_LABELS[cat])}</div>
        <div class="fuse-counts">
          <span>C: ${summary.critical}</span>
          <span>H: ${summary.high}</span>
          <span>M: ${summary.medium}</span>
          <span>L: ${summary.low}</span>
        </div>
      </div>`;
  }).join('');

  const driversHtml =
    report.blastRadius.drivers.length > 0
      ? `<ul class="driver-list">${report.blastRadius.drivers
          .map(
            (d) =>
              `<li><code>${escapeHtml(d.ruleId)}</code> in <code>${escapeHtml(d.filePath)}</code> (${escapeHtml(d.model)}) — <strong>${escapeHtml(formatUsd(d.hourlyUsd))}/hr</strong></li>`
          )
          .join('')}</ul>`
      : `<p class="muted">No unguarded AI/media bill-shock drivers detected.</p>`;

  const findingsHtml =
    report.findings.length === 0
      ? `<div class="empty-state">All fuses intact — 0 security or bill-shock findings detected.</div>`
      : report.findings
          .map((f, idx) => {
            const safeMessage = escapeHtml(redactText(f.message));
            const safeSnippet = escapeHtml(redactSnippet(f.snippet));
            const safeTitle = escapeHtml(redactText(f.title));
            const safePath = escapeHtml(redactText(f.filePath));
            const docsUrl = escapeHtml(getRuleDocsUrl(f.docsAnchor || `#rule-${f.ruleId}`));
            const sevCls = `sev-${f.severity.toLowerCase()}`;
            const isGated = !unlimitedPrompts && Boolean(f.gated);

            const remediationBlock = isGated
              ? `<div class="locked-box">
                  <span class="pill status-warn">LOCKED ON FREE TIER</span>
                  <p>${escapeHtml(redactText(buildUpgradeMessage(f.ruleId))).replace(/\n/g, '<br>')}</p>
                  <div class="cta-row">
                    <a class="btn-primary" href="${escapeHtml(launchPass.checkoutUrl)}" rel="noopener noreferrer" target="_blank">${escapeHtml(launchPass.name)} (${escapeHtml(launchPass.billingLabel)})</a>
                    <a class="btn-secondary" href="${escapeHtml(proAgency.checkoutUrl)}" rel="noopener noreferrer" target="_blank">${escapeHtml(proAgency.name)} (${escapeHtml(proAgency.billingLabel)})</a>
                  </div>
                </div>`
              : `<div class="remediation-box">
                  <div class="rem-label">Copy-Ready AI Fix Prompt</div>
                  <pre class="code-block"><code>${escapeHtml(redactText(f.fixPrompt))}</code></pre>
                  ${
                    f.patchSnippet
                      ? `<div class="rem-label">Deterministic Patch Snippet</div>
                         <pre class="code-block"><code>${escapeHtml(redactText(f.patchSnippet))}</code></pre>`
                      : ''
                  }
                </div>`;

            return `
              <article class="finding-card">
                <div class="finding-header">
                  <div class="finding-meta">
                    <span class="sev-pill ${sevCls}">${escapeHtml(f.severity)}</span>
                    <span class="rule-id">#${idx + 1} · ${escapeHtml(f.ruleId)}</span>
                    <span class="finding-title">${safeTitle}</span>
                  </div>
                  <a class="docs-link" href="${docsUrl}" rel="noopener noreferrer" target="_blank">Rule Docs</a>
                </div>
                <div class="finding-loc"><code>${safePath}:${f.line}</code>${typeof f.estimatedHourlyUsd === 'number' && f.estimatedHourlyUsd > 0 ? ` · <strong class="exposure-tag">~${escapeHtml(formatUsd(f.estimatedHourlyUsd))}/hr risk</strong>` : ''}</div>
                <p class="finding-msg">${safeMessage}</p>
                ${safeSnippet ? `<pre class="snippet-block"><code>${safeSnippet}</code></pre>` : ''}
                ${remediationBlock}
              </article>`;
          })
          .join('');

  const upgradeBannerHtml = showUpgradeBanner
    ? `<section class="upgrade-banner">
        <div>
          <strong>Free Local Guard Preview</strong> — Finding #1 includes a full Fix Prompt. Unlock unlimited Fix Prompts, SQL/Stripe/Rate-Limit patches, <code>.cursor/rules/shipfuse.mdc</code>, and signed Launch-Ready Dossiers.
        </div>
        <div class="cta-row">
          <a class="btn-primary" href="${escapeHtml(launchPass.checkoutUrl)}" rel="noopener noreferrer" target="_blank">${escapeHtml(launchPass.name)} · ${escapeHtml(launchPass.billingLabel)}</a>
          <a class="btn-secondary" href="${escapeHtml(proAgency.checkoutUrl)}" rel="noopener noreferrer" target="_blank">${escapeHtml(proAgency.name)} · ${escapeHtml(proAgency.billingLabel)}</a>
        </div>
      </section>`
    : '';

  const stackBadgesHtml =
    report.detectedStack.length > 0
      ? report.detectedStack.map((s) => `<span class="stack-chip">${escapeHtml(s)}</span>`).join('')
      : `<span class="stack-chip">general</span>`;

  const portalHref = escapeHtml(getPortalUrl('/'));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(projectName)} — ${escapeHtml(brandName)} Audit Dossier</title>
  <style${nonceAttr}>
    :root {
      --bg: #f5f5f7;
      --surface: #ffffff;
      --surface-alt: #f9f9fb;
      --text: #1d1d1f;
      --text-muted: #6e6e73;
      --border: rgba(0, 0, 0, 0.1);
      --accent: ${accentColor};
      --red: #d70015;
      --red-bg: rgba(215, 0, 21, 0.1);
      --amber: #b25000;
      --amber-bg: rgba(255, 149, 0, 0.14);
      --green: #007a3d;
      --green-bg: rgba(52, 199, 89, 0.14);
      --code-bg: #f2f2f7;
      --shadow: 0 2px 12px rgba(0, 0, 0, 0.05);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0c0c0e;
        --surface: #161618;
        --surface-alt: #1c1c1f;
        --text: #f5f5f7;
        --text-muted: #98989d;
        --border: rgba(255, 255, 255, 0.12);
        --red: #ff453a;
        --red-bg: rgba(255, 69, 58, 0.16);
        --amber: #ff9f0a;
        --amber-bg: rgba(255, 159, 10, 0.16);
        --green: #30d158;
        --green-bg: rgba(48, 209, 88, 0.16);
        --code-bg: #101012;
        --shadow: 0 4px 18px rgba(0, 0, 0, 0.4);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 48px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .container { max-width: 1024px; margin: 0 auto; }
    .header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start;
      gap: 16px; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--border);
    }
    .brand-eyebrow { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
    h1 { margin: 4px 0 6px; font-size: 26px; letter-spacing: -0.02em; }
    .meta-row { font-size: 13px; color: var(--text-muted); display: flex; flex-wrap: wrap; gap: 12px; }
    .stack-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .stack-chip {
      font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
      background: var(--surface-alt); border: 1px solid var(--border); color: var(--text-muted);
    }
    .hero-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-bottom: 18px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
      padding: 16px 18px; box-shadow: var(--shadow);
    }
    .card-label { font-size: 12px; font-weight: 600; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .big-num { font-size: 34px; font-weight: 700; letter-spacing: -0.03em; margin: 6px 0; }
    .pill {
      display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: 0.03em;
    }
    .verdict-nogo, .status-blown, .sev-critical { background: var(--red-bg); color: var(--red); }
    .verdict-warn, .status-warn, .sev-high, .sev-medium { background: var(--amber-bg); color: var(--amber); }
    .verdict-ship, .status-safe, .sev-low { background: var(--green-bg); color: var(--green); }
    .gauge-track { width: 100%; height: 8px; border-radius: 999px; background: var(--code-bg); overflow: hidden; margin-top: 8px; }
    .gauge-fill { height: 100%; background: var(--accent); border-radius: 999px; width: ${Math.max(0, Math.min(100, report.score))}%; }
    .fuse-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 22px; }
    .fuse-card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px;
    }
    .fuse-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
    .fuse-code { font-weight: 700; font-size: 13px; }
    .fuse-title { font-size: 12px; color: var(--text-muted); margin-bottom: 8px; }
    .fuse-counts { display: flex; gap: 10px; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--text-muted); }
    .driver-list { margin: 8px 0 0; padding-left: 18px; font-size: 13px; }
    .upgrade-banner {
      background: var(--surface); border: 1px solid var(--accent); border-radius: 14px; padding: 16px 18px;
      margin-bottom: 20px; display: flex; flex-direction: column; gap: 12px;
    }
    .cta-row { display: flex; flex-wrap: wrap; gap: 10px; }
    .btn-primary, .btn-secondary {
      display: inline-block; padding: 8px 14px; border-radius: 9px; font-size: 13px; font-weight: 600; text-decoration: none;
    }
    .btn-primary { background: var(--accent); color: #ffffff; }
    .btn-secondary { background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); }
    .section-title { font-size: 18px; margin: 22px 0 12px; letter-spacing: -0.01em; }
    .finding-card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
      padding: 16px 18px; margin-bottom: 14px; box-shadow: var(--shadow);
    }
    .finding-header { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .finding-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .sev-pill { padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; }
    .rule-id { font-size: 12px; font-weight: 700; color: var(--text-muted); }
    .finding-title { font-weight: 600; font-size: 15px; }
    .docs-link { font-size: 12px; color: var(--accent); text-decoration: none; font-weight: 600; }
    .finding-loc { margin-top: 6px; font-size: 12px; color: var(--text-muted); }
    .exposure-tag { color: var(--red); }
    .finding-msg { margin: 8px 0 10px; font-size: 14px; }
    .snippet-block, .code-block {
      margin: 8px 0 0; padding: 10px 12px; border-radius: 10px; background: var(--code-bg);
      border: 1px solid var(--border); overflow-x: auto; font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      white-space: pre-wrap; word-break: break-word;
    }
    .remediation-box, .locked-box {
      margin-top: 12px; padding: 12px; border-radius: 10px; background: var(--surface-alt); border: 1px solid var(--border);
    }
    .rem-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); margin-top: 6px; }
    .muted { color: var(--text-muted); font-size: 13px; }
    .empty-state {
      background: var(--green-bg); color: var(--green); border-radius: 12px; padding: 18px; font-weight: 600;
    }
    .footer {
      margin-top: 28px; padding-top: 14px; border-top: 1px solid var(--border);
      font-size: 12px; color: var(--text-muted); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px;
    }
    .footer a { color: var(--accent); text-decoration: none; }
    @media print {
      body { background: #ffffff; color: #111111; padding: 0; }
      .card, .finding-card { box-shadow: none; break-inside: avoid; }
      .upgrade-banner { display: none; }
    }
  </style>
</head>
<body>
  <main class="container">
    <header class="header">
      <div>
        <div class="brand-eyebrow">${escapeHtml(brandName)} · Launch-Ready Audit Dossier</div>
        <h1>${escapeHtml(projectName)}</h1>
        <div class="meta-row">
          <span>Scanned: ${escapeHtml(report.scannedAt)}</span>
          <span>Files: ${report.filesScanned}</span>
          <span>Findings: ${report.findings.length}</span>
          <span>Tier: ${escapeHtml(report.tierApplied)}</span>
          ${fullDossierUnlocked ? `<span>Stamp: <code>${escapeHtml(integrityStamp)}</code></span>` : ''}
        </div>
        <div class="stack-row">${stackBadgesHtml}</div>
      </div>
      <div>
        <span class="pill ${verdictMeta.cls}">${verdictMeta.label}</span>
      </div>
    </header>

    <section class="hero-grid">
      <div class="card">
        <div class="card-label">ShipFuse Readiness Score</div>
        <div class="big-num">${report.score}<span style="font-size:18px;color:var(--text-muted)">/100</span></div>
        <div class="gauge-track"><div class="gauge-fill"></div></div>
      </div>
      <div class="card">
        <div class="card-label">Worst-Case Bill-Shock Blast Radius</div>
        <div class="big-num">${escapeHtml(formatUsd(report.blastRadius.hourlyUsd))}<span style="font-size:16px;color:var(--text-muted)">/hr</span></div>
        <div class="muted">${escapeHtml(formatUsd(report.blastRadius.dailyUsd))}/day @ ${PRODUCT_CONFIG.quotas.defaultDdosRpm} req/min</div>
      </div>
      <div class="card">
        <div class="card-label">Cost Drivers</div>
        ${driversHtml}
      </div>
    </section>

    <h2 class="section-title">5-Fuse Circuit Breaker Status</h2>
    <section class="fuse-grid">${fuseCardsHtml}</section>

    ${upgradeBannerHtml}

    <h2 class="section-title">Findings &amp; Remediation (${report.findings.length})</h2>
    <section>${findingsHtml}</section>

    <footer class="footer">
      <span>${escapeHtml(footerNote)}</span>
      ${isAgencyWhiteLabel ? '' : `<a href="${portalHref}" rel="noopener noreferrer" target="_blank">${escapeHtml(PRODUCT_CONFIG.product.name)} Portal</a>`}
    </footer>
  </main>
</body>
</html>`;
}
