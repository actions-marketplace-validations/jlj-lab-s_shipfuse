/**
 * JLJ ShipFuse — High-Contrast ANSI Terminal Blast-Radius Receipt Renderer
 *
 * Pure ES2022 TypeScript. Respects `options.color === false` (zero ANSI escape codes).
 */

import { PRODUCT_CONFIG, getPortalUrl, hasUnlimitedFixPrompts } from '../config/product.js';
import { redactSnippet, redactText } from '../redaction.js';
import type { RuleCategory, ScanReport, TerminalReceiptOptions } from '../types.js';

const ALL_CATEGORIES: readonly RuleCategory[] = ['COST', 'SUPA', 'PAY', 'APP', 'LIVE'];

interface AnsiPalette {
  reset: string;
  bold: string;
  dim: string;
  red: string;
  amber: string;
  green: string;
  cyan: string;
}

function getPalette(useColor: boolean): AnsiPalette {
  if (!useColor) {
    return { reset: '', bold: '', dim: '', red: '', amber: '', green: '', cyan: '' };
  }
  return {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    red: '\x1b[31m',
    amber: '\x1b[33m',
    green: '\x1b[32m',
    cyan: '\x1b[36m'
  };
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function padRight(text: string, width: number): string {
  return text.length >= width ? text : `${text}${' '.repeat(width - text.length)}`;
}

/**
 * Renders a crisp box-drawn terminal Blast-Radius Receipt.
 * When `options.color === false`, emits zero ANSI escape sequences.
 */
export function renderReceiptTerminal(
  report: ScanReport,
  options: TerminalReceiptOptions = {}
): string {
  const useColor = options.color !== false;
  const c = getPalette(useColor);
  const maxFindings = options.maxFindings ?? 10;
  const { launchPass, proAgency, free } = PRODUCT_CONFIG.pricing;

  const verdictColor =
    report.verdict === 'SHIP_READY' ? c.green : report.verdict === 'WARN' ? c.amber : c.red;

  const boxWidth = 68;
  const hr = '─'.repeat(boxWidth);
  const projectTitle = options.projectName ? ` · ${options.projectName}` : '';
  const headerText = `${PRODUCT_CONFIG.product.name} v${report.toolVersion}${projectTitle}`;

  const lines: string[] = [
    `${c.cyan}┌${hr}┐${c.reset}`,
    `${c.cyan}│${c.reset} ${c.bold}${padRight(headerText, boxWidth - 2)}${c.reset} ${c.cyan}│${c.reset}`,
    `${c.cyan}├${hr}┤${c.reset}`,
    `  Verdict:      ${verdictColor}${c.bold}${report.verdict}${c.reset}   Score: ${c.bold}${report.score}/100${c.reset}   Tier: ${report.tierApplied}`,
    `  Blast Radius: ${c.red}${c.bold}${formatUsd(report.blastRadius.hourlyUsd)}/hr${c.reset} (${formatUsd(report.blastRadius.dailyUsd)}/day @ ${PRODUCT_CONFIG.quotas.defaultDdosRpm} req/min)`,
    `  Files:        ${report.filesScanned}   Stack: ${report.detectedStack.join(', ') || 'none'}`,
    `${c.cyan}├${hr}┤${c.reset}`,
    `  5-Fuse Status:`
  ];

  const fuseRow = ALL_CATEGORIES.map((cat) => {
    const s = report.categories[cat];
    const color = s.status === 'BLOWN' ? c.red : s.status === 'WARN' ? c.amber : c.green;
    return `${cat}:${color}${s.status}${c.reset}`;
  }).join('  |  ');
  lines.push(`  ${fuseRow}`);
  lines.push(`${c.cyan}└${hr}┘${c.reset}`);

  if (report.findings.length === 0) {
    lines.push('', `${c.green}${c.bold}✔ All fuses SAFE — 0 findings detected. Cleared for launch.${c.reset}`);
  } else {
    const shown = report.findings.slice(0, maxFindings);
    lines.push('', `${c.bold}Top Findings (${shown.length} of ${report.findings.length}):${c.reset}`);

    shown.forEach((f, idx) => {
      const sevColor =
        f.severity === 'CRITICAL' ? c.red : f.severity === 'HIGH' || f.severity === 'MEDIUM' ? c.amber : c.green;
      const exposure =
        typeof f.estimatedHourlyUsd === 'number' && f.estimatedHourlyUsd > 0
          ? ` ${c.red}(~${formatUsd(f.estimatedHourlyUsd)}/hr)${c.reset}`
          : '';
      lines.push(
        `  ${idx + 1}. ${sevColor}[${f.severity}]${c.reset} ${c.bold}${f.ruleId}${c.reset} ${f.filePath}:${f.line}${exposure}`
      );
      lines.push(`     ${redactText(f.message)}`);

      const snippet = redactSnippet(f.snippet, 120);
      if (snippet) {
        lines.push(`     ${c.dim}> ${snippet}${c.reset}`);
      }

      if (f.gated && !hasUnlimitedFixPrompts(report.tierApplied)) {
        lines.push(
          `     ${c.amber}[Locked on ${free.name}]${c.reset} Unlock all fixes: ${launchPass.name} (${launchPass.billingLabel}) -> ${launchPass.checkoutUrl}`
        );
      } else {
        const preview = redactText(f.fixPrompt).split(/\r?\n/)[0] || '';
        if (preview) {
          lines.push(`     ${c.cyan}Fix:${c.reset} ${preview}`);
        }
      }
    });

    if (report.findings.length > shown.length) {
      lines.push('', `${c.dim}...and ${report.findings.length - shown.length} additional finding(s).${c.reset}`);
    }

    if (!hasUnlimitedFixPrompts(report.tierApplied) && report.findings.length > free.freeFixPrompts) {
      lines.push(
        '',
        `${c.amber}Upgrade:${c.reset} ${launchPass.name} (${launchPass.billingLabel}): ${launchPass.checkoutUrl}`,
        `         ${proAgency.name} (${proAgency.billingLabel}): ${proAgency.checkoutUrl}`
      );
    }
  }

  lines.push('', `${c.dim}Portal: ${getPortalUrl('/')}${c.reset}`);
  return redactText(lines.join('\n'));
}
