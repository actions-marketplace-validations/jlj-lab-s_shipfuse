/**
 * JLJ ShipFuse — GitHub PR Comment & README Trust Badge Markdown Renderer
 *
 * Pure ES2022 TypeScript. Zero external dependencies.
 */

import {
  PRODUCT_CONFIG,
  getPortalUrl,
  getRuleDocsUrl,
  hasUnlimitedFixPrompts
} from '../config/product.js';
import { redactSnippet, redactText } from '../redaction.js';
import type { MarkdownReceiptOptions, RuleCategory, ScanReport } from '../types.js';

export const PR_COMMENT_MARKER = '<!-- jlj-shipfuse-pr-gate -->';

const ALL_CATEGORIES: readonly RuleCategory[] = ['COST', 'SUPA', 'PAY', 'APP', 'LIVE'];

function escapeCell(text: string): string {
  return redactText(text)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Generates a Shields.io-style README Trust Badge linking to the ShipFuse portal.
 */
export function renderTrustBadgeMarkdown(
  report: ScanReport,
  options: MarkdownReceiptOptions = {}
): string {
  const label = encodeURIComponent(PRODUCT_CONFIG.product.shortName);
  const verdictText =
    report.verdict === 'SHIP_READY'
      ? `SHIP_READY ${report.score}/100`
      : report.verdict === 'WARN'
        ? `WARN ${report.score}/100`
        : `NO_GO ${report.score}/100`;
  const message = encodeURIComponent(verdictText);
  const color =
    report.verdict === 'SHIP_READY'
      ? 'brightgreen'
      : report.verdict === 'WARN'
        ? 'orange'
        : 'red';

  const badgeUrl = `https://img.shields.io/badge/${label}-${message}-${color}?style=flat-square`;
  const targetUrl = getPortalUrl('/');
  const titlePrefix = options.projectName ? `${options.projectName} · ` : '';

  return `[![${titlePrefix}${PRODUCT_CONFIG.product.name}: ${report.verdict} (${report.score}/100)](${badgeUrl})](${targetUrl})`;
}

/**
 * Renders a concise, high-signal GitHub PR Ship-Gate comment with `PR_COMMENT_MARKER`.
 */
export function renderReceiptMarkdown(
  report: ScanReport,
  options: MarkdownReceiptOptions = {}
): string {
  const { launchPass, proAgency } = PRODUCT_CONFIG.pricing;
  const projectLabel = options.projectName || options.repoSlug || 'Repository Scan';
  const verdictEmoji =
    report.verdict === 'SHIP_READY' ? '🟢' : report.verdict === 'WARN' ? '🟡' : '🔴';

  const lines: string[] = [
    PR_COMMENT_MARKER,
    `## ${verdictEmoji} ${PRODUCT_CONFIG.product.name} Gate — \`${report.verdict}\` (${report.score}/100)`,
    '',
    `**Target:** ${escapeCell(projectLabel)} · **Files Scanned:** ${report.filesScanned} · **Blast Radius:** ${formatUsd(report.blastRadius.hourlyUsd)}/hr (${formatUsd(report.blastRadius.dailyUsd)}/day)`,
    `**Detected Stack:** ${report.detectedStack.length > 0 ? report.detectedStack.map((s) => `\`${s}\``).join(', ') : '_none_'}`
  ];

  if (options.includeBadge) {
    lines.push('', renderTrustBadgeMarkdown(report, options));
  }

  lines.push(
    '',
    '### 5-Fuse Circuit Breaker',
    '| Fuse | Status | Critical | High | Medium | Low |',
    '| :--- | :---: | :---: | :---: | :---: | :---: |'
  );

  for (const cat of ALL_CATEGORIES) {
    const s = report.categories[cat];
    const icon = s.status === 'BLOWN' ? '🔴 BLOWN' : s.status === 'WARN' ? '🟡 WARN' : '🟢 SAFE';
    lines.push(`| **${cat}** | ${icon} | ${s.critical} | ${s.high} | ${s.medium} | ${s.low} |`);
  }

  if (report.findings.length === 0) {
    lines.push('', '✅ **All 5 fuses SAFE — 0 findings detected. Ready to ship.**');
  } else {
    lines.push(
      '',
      `### Findings Summary (${report.findings.length})`,
      '| Severity | Rule | Location | Plain-English Summary | Exposure |',
      '| :--- | :--- | :--- | :--- | :---: |'
    );

    const visibleFindings = report.findings.slice(0, 20);
    for (const f of visibleFindings) {
      const docsUrl = getRuleDocsUrl(f.docsAnchor || `#rule-${f.ruleId}`);
      const exposure =
        typeof f.estimatedHourlyUsd === 'number' && f.estimatedHourlyUsd > 0
          ? `${formatUsd(f.estimatedHourlyUsd)}/hr`
          : '—';
      lines.push(
        `| **${f.severity}** | [${f.ruleId}](${docsUrl}) | \`${escapeCell(f.filePath)}:${f.line}\` | ${escapeCell(f.message)} | ${exposure} |`
      );
    }

    if (report.findings.length > visibleFindings.length) {
      lines.push('', `_…and ${report.findings.length - visibleFindings.length} more finding(s)._`);
    }

    const first = report.findings[0];
    if (first && !first.gated) {
      const safeSnippet = redactSnippet(first.snippet);
      lines.push(
        '',
        `<details><summary>Top Fix Prompt (#1 · ${first.ruleId} in ${escapeCell(first.filePath)}:${first.line})</summary>`,
        '',
        safeSnippet ? `\`\`\`\n${safeSnippet}\n\`\`\`` : '',
        '',
        redactText(first.fixPrompt),
        '',
        '</details>'
      );
    }

    if (!hasUnlimitedFixPrompts(report.tierApplied) && report.findings.length > 1) {
      lines.push(
        '',
        `> 🔒 **${report.findings.length - 1} additional fix prompt(s) locked on ${PRODUCT_CONFIG.pricing.free.name}.** Upgrade via [${launchPass.name} (${launchPass.billingLabel})](${launchPass.checkoutUrl}) or [${proAgency.name} (${proAgency.billingLabel})](${proAgency.checkoutUrl}).`
      );
    }
  }

  lines.push(
    '',
    `<sub>Powered by [${PRODUCT_CONFIG.product.name}](${getPortalUrl('/')}) · ${PRODUCT_CONFIG.studio.name}</sub>`
  );

  return redactText(lines.join('\n'));
}
