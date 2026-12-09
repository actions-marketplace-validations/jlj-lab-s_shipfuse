/**
 * JLJ ShipFuse — Activity Bar Circuit Breakers TreeDataProvider
 *
 * Groups findings under the 4 local Circuit Breakers (COST, SUPA, PAY, APP)
 * plus root summary metrics (Score, Verdict, $/hr Blast Radius, Active Tier).
 */

import path from 'node:path';
import type * as vscode from 'vscode';
import {
  PRODUCT_CONFIG,
  redactText,
  type Finding,
  type LicenseTier,
  type RuleCategory,
  type ScanReport
} from '@jlj-lab/shipfuse-core';

export type LocalBreakerCategory = Exclude<RuleCategory, 'LIVE'>;

export const CIRCUIT_BREAKERS: ReadonlyArray<{
  category: LocalBreakerCategory;
  label: string;
}> = [
  { category: 'COST', label: 'COST — AI Bill-Shock' },
  { category: 'SUPA', label: 'SUPA — Supabase RLS' },
  { category: 'PAY', label: 'PAY — Stripe/Polar Billing' },
  { category: 'APP', label: 'APP — Auth, Secrets & MCP' }
];

type ShipFuseNode =
  | { kind: 'info'; label: string; description?: string }
  | { kind: 'summary'; label: string; description: string; icon: string; command?: string }
  | { kind: 'breaker'; category: LocalBreakerCategory; label: string }
  | { kind: 'finding'; finding: Finding };

function getVscode(injected?: typeof vscode): typeof vscode {
  if (injected) return injected;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('vscode') as typeof vscode;
}

function getTierDisplayName(tier: LicenseTier): string {
  if (tier === 'launch_pass') return PRODUCT_CONFIG.pricing.launchPass.name;
  if (tier === 'pro_agency') return PRODUCT_CONFIG.pricing.proAgency.name;
  return PRODUCT_CONFIG.pricing.free.name;
}

export class ShipFuseTreeProvider implements vscode.TreeDataProvider<ShipFuseNode> {
  private readonly vs: typeof vscode;
  private readonly emitter: vscode.EventEmitter<ShipFuseNode | undefined | void>;
  public readonly onDidChangeTreeData: vscode.Event<ShipFuseNode | undefined | void>;

  private workspaceRoot: string | null = null;
  private report: ScanReport | null = null;

  constructor(vscodeApi?: typeof vscode) {
    this.vs = getVscode(vscodeApi);
    this.emitter = new this.vs.EventEmitter<ShipFuseNode | undefined | void>();
    this.onDidChangeTreeData = this.emitter.event;
  }

  public refresh(workspaceRoot: string | null, report: ScanReport | null): void {
    this.workspaceRoot = workspaceRoot;
    this.report = report;
    this.emitter.fire();
  }

  public getTreeItem(element: ShipFuseNode): vscode.TreeItem {
    if (element.kind === 'info') {
      const item = new this.vs.TreeItem(element.label, this.vs.TreeItemCollapsibleState.None);
      item.description = element.description;
      item.iconPath = new this.vs.ThemeIcon('shield');
      return item;
    }

    if (element.kind === 'summary') {
      const item = new this.vs.TreeItem(element.label, this.vs.TreeItemCollapsibleState.None);
      item.description = element.description;
      item.iconPath = new this.vs.ThemeIcon(element.icon);
      if (element.command) {
        item.command = { command: element.command, title: element.label };
      }
      return item;
    }

    if (element.kind === 'breaker') {
      const report = this.report;
      const summary = report?.categories[element.category];
      const findings = report
        ? report.findings.filter((f) => f.category === element.category)
        : [];
      const collapsible =
        findings.length > 0
          ? this.vs.TreeItemCollapsibleState.Expanded
          : this.vs.TreeItemCollapsibleState.None;

      const item = new this.vs.TreeItem(element.label, collapsible);
      const status = summary?.status ?? 'SAFE';
      item.description = `${status} · ${findings.length} finding${findings.length === 1 ? '' : 's'}`;
      item.iconPath = new this.vs.ThemeIcon(
        status === 'BLOWN' ? 'error' : status === 'WARN' ? 'warning' : 'pass-filled'
      );
      return item;
    }

    const { finding } = element;
    const item = new this.vs.TreeItem(
      `[${finding.severity}] ${finding.ruleId} — ${redactText(finding.title)}`,
      this.vs.TreeItemCollapsibleState.None
    );
    item.description = `${finding.filePath}:${finding.line}`;
    item.tooltip = `${redactText(finding.message)}${finding.snippet ? `\n\n${finding.snippet}` : ''}`;
    item.iconPath = new this.vs.ThemeIcon(
      finding.severity === 'CRITICAL' || finding.severity === 'HIGH'
        ? 'flame'
        : finding.severity === 'MEDIUM'
          ? 'warning'
          : 'info'
    );

    if (this.workspaceRoot) {
      const uri = this.vs.Uri.file(path.resolve(this.workspaceRoot, finding.filePath));
      const line0 = Math.max(0, (finding.line || 1) - 1);
      const col0 = Math.max(0, (finding.column || 1) - 1);
      const pos = new this.vs.Position(line0, col0);
      item.command = {
        command: 'vscode.open',
        title: 'Open Finding Location',
        arguments: [uri, { selection: new this.vs.Range(pos, pos) }]
      };
    }

    return item;
  }

  public getChildren(element?: ShipFuseNode): ShipFuseNode[] {
    if (!this.report) {
      return [
        {
          kind: 'info',
          label: 'Open a workspace and run Scan Workspace',
          description: 'Offline · 0 telemetry'
        }
      ];
    }

    if (!element) {
      const report = this.report;
      const verdictIcon =
        report.verdict === 'NO_GO'
          ? 'flame'
          : report.verdict === 'WARN'
            ? 'warning'
            : 'shield';

      const summaryNodes: ShipFuseNode[] = [
        {
          kind: 'summary',
          label: `Verdict: ${report.verdict.replace('_', '-')} (${report.score}/100)`,
          description: `${report.findings.length} finding${report.findings.length === 1 ? '' : 's'} · ${report.filesScanned} files`,
          icon: verdictIcon,
          command: 'shipfuse.openReceipt'
        },
        {
          kind: 'summary',
          label: `Blast Radius: $${report.blastRadius.hourlyUsd.toFixed(2)}/hr`,
          description: `$${report.blastRadius.dailyUsd.toFixed(2)}/day worst-case`,
          icon: 'pulse',
          command: 'shipfuse.openReceipt'
        },
        {
          kind: 'summary',
          label: `Active Tier: ${getTierDisplayName(report.tierApplied)}`,
          description:
            report.tierApplied === 'free' ? 'Click to activate license' : 'Unlocked',
          icon: 'key',
          command: report.tierApplied === 'free' ? 'shipfuse.activateLicense' : 'shipfuse.openReceipt'
        }
      ];

      const breakerNodes: ShipFuseNode[] = CIRCUIT_BREAKERS.map((b) => ({
        kind: 'breaker',
        category: b.category,
        label: b.label
      }));

      return [...summaryNodes, ...breakerNodes];
    }

    if (element.kind === 'breaker') {
      return this.report.findings
        .filter((f) => f.category === element.category)
        .map((finding) => ({ kind: 'finding', finding }));
    }

    return [];
  }
}
