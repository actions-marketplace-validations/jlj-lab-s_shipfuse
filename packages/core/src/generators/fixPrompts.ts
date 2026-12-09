/**
 * JLJ ShipFuse — Context-Aware Cursor / Claude Code / Lovable Fix Prompt Generator
 *
 * Pure ES2022 TypeScript. Enforces Option-B free-tier gating and SSoT product metadata.
 */

import {
  PRODUCT_CONFIG,
  getRuleDocsUrl,
  hasUnlimitedFixPrompts
} from '../config/product.js';
import { redactSnippet, redactText } from '../redaction.js';
import { buildUpgradeMessage } from '../scoring.js';
import type { Finding, ScanReport } from '../types.js';
import { getPatchTemplate } from './patches.js';

/**
 * Builds a copy-paste-ready Cursor / Claude Code / Lovable remediation prompt for a single Finding.
 * If `finding.gated` is true, returns the clean upgrade CTA from SSoT without leaking gated fixes.
 */
export function buildFixPrompt(finding: Finding, detectedStack: readonly string[] = []): string {
  if (finding.gated) {
    return redactText(buildUpgradeMessage(finding.ruleId));
  }

  const stackLine = detectedStack.length > 0 ? detectedStack.join(', ') : 'web/api';
  const safeMessage = redactText(finding.message);
  const safeSnippet = redactSnippet(finding.snippet);
  const safeCustomPrompt = redactText(finding.fixPrompt || '');
  const patch = redactText(
    finding.patchSnippet || getPatchTemplate(finding.ruleId, { filePath: finding.filePath })
  );
  const docsUrl = getRuleDocsUrl(finding.docsAnchor || `#rule-${finding.ruleId}`);

  const lines: string[] = [
    `Fix [${finding.ruleId}] (${finding.severity}) in \`${finding.filePath}:${finding.line}\` — ${finding.title}.`,
    `Stack context: ${stackLine}.`,
    `Root cause: ${safeMessage}`
  ];

  if (typeof finding.estimatedHourlyUsd === 'number' && finding.estimatedHourlyUsd > 0) {
    lines.push(
      `Bill-shock exposure: ~$${finding.estimatedHourlyUsd.toFixed(2)}/hr at ${PRODUCT_CONFIG.quotas.defaultDdosRpm} req/min.`
    );
  }

  if (safeSnippet) {
    lines.push(`Flagged code:\n\`\`\`\n${safeSnippet}\n\`\`\``);
  }

  if (safeCustomPrompt) {
    lines.push(`Remediation instructions:\n${safeCustomPrompt}`);
  }

  lines.push(`Reference patch pattern:\n\`\`\`\n${patch}\n\`\`\``);
  lines.push(
    `Verification: Preserve existing functionality, ensure zero hardcoded secrets or client-trusted prices/roles, and re-run ${PRODUCT_CONFIG.product.shortName}. Docs: ${docsUrl}`
  );

  return redactText(lines.join('\n\n'));
}

/**
 * Formats a complete Markdown bundle of Fix Prompts for a ScanReport,
 * strictly enforcing Option-B tier gating (`freeFixPrompts` on free tier).
 */
export function formatFixPromptsBundle(report: ScanReport): string {
  const { launchPass, proAgency, free } = PRODUCT_CONFIG.pricing;
  const unlimited = hasUnlimitedFixPrompts(report.tierApplied);
  const stackLabel = report.detectedStack.length > 0 ? report.detectedStack.join(', ') : 'none detected';

  const sections: string[] = [
    `# ${PRODUCT_CONFIG.product.name} — Fix Prompts Bundle`,
    `- **Verdict:** ${report.verdict} (${report.score}/100)`,
    `- **Tier:** ${report.tierApplied}`,
    `- **Stack:** ${stackLabel}`,
    `- **Findings:** ${report.findings.length}`
  ];

  if (report.findings.length === 0) {
    sections.push('', `All fuses SAFE — 0 findings require remediation.`);
    return redactText(sections.join('\n'));
  }

  let lockedCount = 0;

  report.findings.forEach((finding, index) => {
    const isLocked = !unlimited && (Boolean(finding.gated) || index >= free.freeFixPrompts);
    sections.push(
      '',
      `---`,
      `## ${index + 1}. [${finding.severity}] ${finding.ruleId} — ${finding.title}`,
      `**Location:** \`${finding.filePath}:${finding.line}\``
    );

    if (isLocked) {
      lockedCount += 1;
      sections.push('', buildUpgradeMessage(finding.ruleId));
    } else {
      const unlockedFinding: Finding = { ...finding, gated: false };
      sections.push('', buildFixPrompt(unlockedFinding, report.detectedStack));
    }
  });

  if (lockedCount > 0) {
    sections.push(
      '',
      '---',
      `> **${lockedCount} additional fix prompt(s) locked on ${free.name}.**`,
      `> - **${launchPass.name} (${launchPass.billingLabel}):** ${launchPass.checkoutUrl}`,
      `> - **${proAgency.name} (${proAgency.billingLabel}):** ${proAgency.checkoutUrl}`
    );
  }

  return redactText(sections.join('\n'));
}
