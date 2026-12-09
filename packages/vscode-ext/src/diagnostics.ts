/**
 * JLJ ShipFuse — VS Code Inline Diagnostics & Quick Fix CodeActionProvider
 *
 * Exports pure testable helpers (`findingToDiagnosticData`, `buildQuickFixDescriptors`)
 * plus VS Code host integrations (`ShipFuseDiagnosticsManager`, `ShipFuseCodeActionProvider`).
 */

import path from 'node:path';
import type * as vscode from 'vscode';
import {
  PRODUCT_CONFIG,
  getRuleDocsUrl,
  hasUnlimitedFixPrompts,
  redactText,
  type Finding,
  type ScanReport
} from '@jlj-lab/shipfuse-core';

export type DiagnosticSeverityLevel = 'error' | 'warning' | 'information';

export interface DiagnosticData {
  ruleId: string;
  severity: DiagnosticSeverityLevel;
  lineZeroBased: number;
  columnZeroBased: number;
  source: string;
  message: string;
  docsUrl: string;
}

export interface QuickFixDescriptor {
  title: string;
  kind: 'copy_fix_prompt' | 'unlock_upgrade' | 'open_docs';
  command: string;
  arguments: unknown[];
  isPreferred: boolean;
}

function getVscode(injected?: typeof vscode): typeof vscode {
  if (injected) return injected;
  // Lazy require so pure helpers can be unit-tested in Node/Vitest without VS Code host.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('vscode') as typeof vscode;
}

/**
 * Converts a ShipFuse `Finding` into deterministic, 0-based diagnostic metadata.
 * Severity mapping: CRITICAL/HIGH -> error, MEDIUM -> warning, LOW -> information.
 */
export function findingToDiagnosticData(finding: Finding): DiagnosticData {
  let severity: DiagnosticSeverityLevel;
  if (finding.severity === 'CRITICAL' || finding.severity === 'HIGH') {
    severity = 'error';
  } else if (finding.severity === 'MEDIUM') {
    severity = 'warning';
  } else {
    severity = 'information';
  }

  const lineZeroBased = Math.max(0, Math.floor(finding.line || 1) - 1);
  const columnZeroBased = Math.max(0, Math.floor(finding.column || 1) - 1);
  const source = `[ShipFuse ${finding.ruleId}]`;
  const hourlyNote =
    typeof finding.estimatedHourlyUsd === 'number' && finding.estimatedHourlyUsd > 0
      ? ` (~$${finding.estimatedHourlyUsd.toFixed(0)}/hr exposure)`
      : '';
  const message = `${redactText(finding.title)}: ${redactText(finding.message)}${hourlyNote}`;
  const docsUrl = getRuleDocsUrl(finding.docsAnchor || `#rule-${finding.ruleId}`);

  return {
    ruleId: finding.ruleId,
    severity,
    lineZeroBased,
    columnZeroBased,
    source,
    message,
    docsUrl
  };
}

/**
 * Builds Quick Fix descriptors for a Finding under Option-B tier gating.
 * All titles & prices are sourced dynamically from `PRODUCT_CONFIG`.
 */
export function buildQuickFixDescriptors(
  finding: Finding,
  report: ScanReport
): QuickFixDescriptor[] {
  const unlocked = hasUnlimitedFixPrompts(report.tierApplied) || !finding.gated;
  const { currencySymbol, launchPass } = PRODUCT_CONFIG.pricing;

  const primaryAction: QuickFixDescriptor = unlocked
    ? {
        title: 'Copy AI Fix Prompt',
        kind: 'copy_fix_prompt',
        command: 'shipfuse.copyFixPrompt',
        arguments: [finding, report.detectedStack],
        isPreferred: true
      }
    : {
        title: `Unlock Unlimited Fix Prompts (${currencySymbol}${launchPass.priceUsd} Launch Pass)`,
        kind: 'unlock_upgrade',
        command: 'shipfuse.copyFixPrompt',
        arguments: [finding, report.detectedStack],
        isPreferred: true
      };

  const docsAction: QuickFixDescriptor = {
    title: `View ShipFuse Docs (${finding.ruleId})`,
    kind: 'open_docs',
    command: 'vscode.open',
    arguments: [getRuleDocsUrl(finding.docsAnchor || `#rule-${finding.ruleId}`)],
    isPreferred: false
  };

  return [primaryAction, docsAction];
}

function toVscodeSeverity(
  vs: typeof vscode,
  level: DiagnosticSeverityLevel
): vscode.DiagnosticSeverity {
  if (level === 'error') return vs.DiagnosticSeverity.Error;
  if (level === 'warning') return vs.DiagnosticSeverity.Warning;
  return vs.DiagnosticSeverity.Information;
}

export class ShipFuseDiagnosticsManager {
  private readonly vs: typeof vscode;
  private readonly collection: vscode.DiagnosticCollection;
  private latestReport: ScanReport | null = null;
  private findingsByUri = new Map<string, Finding[]>();

  constructor(vscodeApi?: typeof vscode) {
    this.vs = getVscode(vscodeApi);
    this.collection = this.vs.languages.createDiagnosticCollection('shipfuse');
  }

  public update(workspaceRoot: string, report: ScanReport): void {
    this.collection.clear();
    this.findingsByUri.clear();
    this.latestReport = report;

    const diagsByUri = new Map<string, { uri: vscode.Uri; diags: vscode.Diagnostic[] }>();

    for (const finding of report.findings) {
      const absPath = path.resolve(workspaceRoot, finding.filePath);
      const uri = this.vs.Uri.file(absPath);
      const uriKey = uri.toString();

      const data = findingToDiagnosticData(finding);
      const range = new this.vs.Range(
        data.lineZeroBased,
        data.columnZeroBased,
        data.lineZeroBased,
        data.columnZeroBased + 120
      );

      const diag = new this.vs.Diagnostic(
        range,
        data.message,
        toVscodeSeverity(this.vs, data.severity)
      );
      diag.source = data.source;
      diag.code = {
        value: data.ruleId,
        target: this.vs.Uri.parse(data.docsUrl)
      };

      const existing = diagsByUri.get(uriKey);
      if (existing) {
        existing.diags.push(diag);
      } else {
        diagsByUri.set(uriKey, { uri, diags: [diag] });
      }

      const list = this.findingsByUri.get(uriKey) ?? [];
      list.push(finding);
      this.findingsByUri.set(uriKey, list);
    }

    for (const entry of diagsByUri.values()) {
      this.collection.set(entry.uri, entry.diags);
    }
  }

  public getLatestReport(): ScanReport | null {
    return this.latestReport;
  }

  public getFindingsForUri(uri: vscode.Uri): Finding[] {
    return this.findingsByUri.get(uri.toString()) ?? [];
  }

  public dispose(): void {
    this.collection.dispose();
  }
}

export class ShipFuseCodeActionProvider implements vscode.CodeActionProvider {
  private readonly vs: typeof vscode;
  private readonly manager: ShipFuseDiagnosticsManager;

  constructor(manager: ShipFuseDiagnosticsManager, vscodeApi?: typeof vscode) {
    this.vs = getVscode(vscodeApi);
    this.manager = manager;
  }

  public provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const report = this.manager.getLatestReport();
    if (!report) return [];

    const fileFindings = this.manager.getFindingsForUri(document.uri);
    if (fileFindings.length === 0) return [];

    const actions: vscode.CodeAction[] = [];

    for (const diagnostic of context.diagnostics) {
      if (!diagnostic.source || !diagnostic.source.startsWith('[ShipFuse ')) {
        continue;
      }

      const ruleId =
        typeof diagnostic.code === 'object' && diagnostic.code !== null
          ? String(diagnostic.code.value)
          : typeof diagnostic.code === 'string'
            ? diagnostic.code
            : '';

      const match = fileFindings.find(
        (f) =>
          f.ruleId === ruleId &&
          Math.max(0, (f.line || 1) - 1) === diagnostic.range.start.line
      );
      if (!match) continue;

      const descriptors = buildQuickFixDescriptors(match, report);
      for (const desc of descriptors) {
        const action = new this.vs.CodeAction(desc.title, this.vs.CodeActionKind.QuickFix);
        action.diagnostics = [diagnostic];
        action.isPreferred = desc.isPreferred;
        action.command = {
          title: desc.title,
          command: desc.command,
          arguments:
            desc.kind === 'open_docs'
              ? [this.vs.Uri.parse(String(desc.arguments[0]))]
              : desc.arguments
        };
        actions.push(action);
      }
    }

    return actions;
  }
}
