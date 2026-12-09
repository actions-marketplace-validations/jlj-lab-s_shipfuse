/**
 * JLJ ShipFuse — Status Bar Meter
 *
 * Displays live Readiness Score, Verdict, and $/hr Blast Radius exposure.
 */

import type * as vscode from 'vscode';
import type { ScanReport } from '@jlj-lab/shipfuse-core';

function getVscode(injected?: typeof vscode): typeof vscode {
  if (injected) return injected;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('vscode') as typeof vscode;
}

function formatHourlyUsd(hourlyUsd: number): string {
  if (hourlyUsd <= 0) return '';
  const rounded = Math.round(hourlyUsd * 100) / 100;
  const formatted = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return ` ($${formatted}/hr)`;
}

/**
 * Pure formatter for the VS Code Status Bar text.
 * Example: `$(flame) ShipFuse: NO-GO 42/100 ($720/hr)` or `$(shield) ShipFuse: SHIP READY 100/100`.
 */
export function formatStatusBarText(report: ScanReport): string {
  const hourlySuffix = formatHourlyUsd(report.blastRadius.hourlyUsd);

  if (report.verdict === 'NO_GO') {
    return `$(flame) ShipFuse: NO-GO ${report.score}/100${hourlySuffix}`;
  }
  if (report.verdict === 'WARN') {
    return `$(warning) ShipFuse: WARN ${report.score}/100${hourlySuffix}`;
  }
  return `$(shield) ShipFuse: SHIP READY ${report.score}/100${hourlySuffix}`;
}

export class ShipFuseStatusBar {
  private readonly vs: typeof vscode;
  private readonly item: vscode.StatusBarItem;

  constructor(vscodeApi?: typeof vscode) {
    this.vs = getVscode(vscodeApi);
    this.item = this.vs.window.createStatusBarItem(this.vs.StatusBarAlignment.Left, 100);
    this.item.command = 'shipfuse.openReceipt';
    this.item.text = '$(shield) ShipFuse: Ready';
    this.item.tooltip = 'Click to open JLJ ShipFuse Blast-Radius Receipt';
    this.item.show();
  }

  public update(report: ScanReport): void {
    this.item.text = formatStatusBarText(report);
    this.item.tooltip = [
      `JLJ ShipFuse — ${report.verdict.replace('_', ' ')} (${report.score}/100)`,
      `Files scanned: ${report.filesScanned}`,
      `Findings: ${report.findings.length}`,
      `Blast Radius: $${report.blastRadius.hourlyUsd.toFixed(2)}/hr ($${report.blastRadius.dailyUsd.toFixed(2)}/day)`,
      `Tier: ${report.tierApplied}`,
      `Click to open Blast-Radius Receipt`
    ].join('\n');

    if (report.verdict === 'NO_GO') {
      this.item.backgroundColor = new this.vs.ThemeColor('statusBarItem.errorBackground');
    } else if (report.verdict === 'WARN') {
      this.item.backgroundColor = new this.vs.ThemeColor('statusBarItem.warningBackground');
    } else {
      this.item.backgroundColor = undefined;
    }

    this.item.show();
  }

  public dispose(): void {
    this.item.dispose();
  }
}
