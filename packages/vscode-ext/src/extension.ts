/**
 * JLJ ShipFuse — VS Code / Cursor / Windsurf / Antigravity Extension Entrypoint
 *
 * ZERO SILENT TELEMETRY INVARIANT:
 * - `activate()`, workspace scans, and `onDidSaveTextDocument` make ZERO HTTP/fetch calls.
 * - Outbound `fetch` occurs ONLY in two explicit user-triggered commands:
 *   1. `shipfuse.activateLicense` -> POST `getLicenseVerifyUrl()`
 *   2. `shipfuse.scanLiveUrl`     -> POST `getScanUrlApiEndpoint()`
 */

import fs from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
import {
  PRODUCT_CONFIG,
  buildFixPrompt,
  generateCursorRules,
  getScanUrlApiEndpoint,
  hasAgencyFeatures,
  hasCursorRulesGenerator,
  hasDossierExport,
  hasUnlimitedFixPrompts,
  renderReceiptHtml,
  type Finding,
  type LicenseTier,
  type ScanReport
} from '@jlj-lab/shipfuse-core';
import {
  ShipFuseCodeActionProvider,
  ShipFuseDiagnosticsManager
} from './diagnostics.js';
import {
  activatePolarKey,
  clearLicense,
  getCachedTier,
  getStoredLicense
} from './licenseStore.js';
import { openReceiptWebview } from './receiptWebview.js';
import { ShipFuseTreeProvider } from './sidebarProvider.js';
import { ShipFuseStatusBar } from './statusBar.js';
import { scanWorkspaceDir } from './workspaceScanner.js';

let saveDebounceTimer: ReturnType<typeof setTimeout> | undefined;

function getPrimaryWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return undefined;
  if (folders.length === 1) return folders[0];
  const activeUri = vscode.window.activeTextEditor?.document.uri;
  if (activeUri) {
    const match = vscode.workspace.getWorkspaceFolder(activeUri);
    if (match) return match;
  }
  return folders[0];
}

function getScanConfig(): { scanOnSave: boolean; maxFiles: number } {
  const cfg = vscode.workspace.getConfiguration('shipfuse');
  const scanOnSave = cfg.get<boolean>('scanOnSave', true);
  const rawMax = cfg.get<number>('maxFiles', 500);
  const maxFiles = typeof rawMax === 'number' && rawMax > 0 ? Math.min(rawMax, 5000) : 500;
  return { scanOnSave, maxFiles };
}

async function promptUpgradeNotification(featureLabel: string): Promise<void> {
  const { launchPass, proAgency } = PRODUCT_CONFIG.pricing;
  const buyLaunchLabel = `${launchPass.name} (${launchPass.billingLabel})`;
  const buyProLabel = `${proAgency.name} (${proAgency.billingLabel})`;
  const enterKeyLabel = 'Activate License Key';

  const choice = await vscode.window.showInformationMessage(
    `ShipFuse Free Guard: ${featureLabel} requires ${launchPass.name} (${launchPass.billingLabel}) or ${proAgency.name} (${proAgency.billingLabel}).`,
    buyLaunchLabel,
    buyProLabel,
    enterKeyLabel
  );

  if (choice === buyLaunchLabel) {
    await vscode.env.openExternal(vscode.Uri.parse(launchPass.checkoutUrl));
  } else if (choice === buyProLabel) {
    await vscode.env.openExternal(vscode.Uri.parse(proAgency.checkoutUrl));
  } else if (choice === enterKeyLabel) {
    await vscode.commands.executeCommand('shipfuse.activateLicense');
  }
}

const STATE_SCANS_WITH_FINDINGS = 'shipfuse.scansWithFindingsCount';
const STATE_RATING_DISMISSED = 'shipfuse.ratingPromptDismissed';

async function maybeOfferOfflineRatingPrompt(
  context: vscode.ExtensionContext,
  report: ScanReport
): Promise<void> {
  if (report.findings.length === 0) return;
  if (context.globalState.get<boolean>(STATE_RATING_DISMISSED, false)) return;

  const prevCount = context.globalState.get<number>(STATE_SCANS_WITH_FINDINGS, 0);
  const nextCount = prevCount + 1;
  await context.globalState.update(STATE_SCANS_WITH_FINDINGS, nextCount);
  if (nextCount !== 3) return;

  const rateOpenVsx = 'Rate on Open VSX';
  const rateVsCode = 'Rate on VS Code Marketplace';
  const dismiss = 'No Thanks';
  const choice = await vscode.window.showInformationMessage(
    `JLJ ShipFuse caught ${report.findings.length} pre-launch issue(s) locally offline. If it saved you time, a quick rating helps other builders find it.`,
    rateOpenVsx,
    rateVsCode,
    dismiss
  );

  await context.globalState.update(STATE_RATING_DISMISSED, true);
  if (choice === rateOpenVsx) {
    await vscode.env.openExternal(vscode.Uri.parse(PRODUCT_CONFIG.marketplace.openVsxUrl));
  } else if (choice === rateVsCode) {
    await vscode.env.openExternal(vscode.Uri.parse(PRODUCT_CONFIG.marketplace.vsCodeUrl));
  }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const diagnosticsManager = new ShipFuseDiagnosticsManager(vscode);
  const treeProvider = new ShipFuseTreeProvider(vscode);
  const statusBar = new ShipFuseStatusBar(vscode);

  let latestReport: ScanReport | null = null;
  let latestWorkspaceRoot: string | null = null;

  const runLocalWorkspaceScan = async (): Promise<ScanReport | null> => {
    const folder = getPrimaryWorkspaceFolder();
    if (!folder) {
      treeProvider.refresh(null, null);
      return null;
    }

    const tier: LicenseTier = await getCachedTier(context.secrets);
    const { maxFiles } = getScanConfig();
    const report = scanWorkspaceDir(folder.uri.fsPath, tier, maxFiles);

    latestReport = report;
    latestWorkspaceRoot = folder.uri.fsPath;

    diagnosticsManager.update(folder.uri.fsPath, report);
    treeProvider.refresh(folder.uri.fsPath, report);
    statusBar.update(report);

    return report;
  };

  const codeActionProvider = new ShipFuseCodeActionProvider(diagnosticsManager, vscode);
  context.subscriptions.push(
    diagnosticsManager,
    statusBar,
    vscode.window.registerTreeDataProvider('shipfuse.fusesView', treeProvider),
    vscode.languages.registerCodeActionsProvider(
      { scheme: 'file' },
      codeActionProvider,
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
    )
  );

  // Command 1: Scan Workspace (100% offline)
  context.subscriptions.push(
    vscode.commands.registerCommand('shipfuse.scanWorkspace', async () => {
      const report = await runLocalWorkspaceScan();
      if (!report) {
        vscode.window.showWarningMessage('ShipFuse: Open a workspace folder first to scan.');
        return;
      }

      const hourly =
        report.blastRadius.hourlyUsd > 0
          ? ` · Blast Radius: $${report.blastRadius.hourlyUsd.toFixed(2)}/hr`
          : '';
      vscode.window.showInformationMessage(
        `ShipFuse: ${report.verdict.replace('_', '-')} (${report.score}/100) · ${report.findings.length} finding(s) across ${report.filesScanned} files${hourly}.`
      );
      void maybeOfferOfflineRatingPrompt(context, report);
    })
  );

  // Command 2b: Export Signed Launch-Ready Audit Dossier (HTML/PDF)
  context.subscriptions.push(
    vscode.commands.registerCommand('shipfuse.exportDossier', async () => {
      const folder = getPrimaryWorkspaceFolder();
      if (!folder) {
        vscode.window.showWarningMessage('ShipFuse: Open a workspace folder first.');
        return;
      }
      const report = latestReport ?? (await runLocalWorkspaceScan());
      if (!report) return;
      const tier = report.tierApplied ?? (await getCachedTier(context.secrets));
      if (!hasDossierExport(tier)) {
        await promptUpgradeNotification('Signed Launch-Ready HTML/PDF Audit Dossier export');
        return;
      }

      let whiteLabel: { brandName: string } | undefined;
      if (hasAgencyFeatures(tier)) {
        const brandInput = await vscode.window.showInputBox({
          prompt: 'Optional white-label agency name for dossier header (leave empty for default)',
          placeHolder: 'Acme Security Studio'
        });
        if (brandInput && brandInput.trim()) {
          whiteLabel = { brandName: brandInput.trim() };
        }
      }

      const html = renderReceiptHtml(report, {
        projectName: folder.name,
        whiteLabel
      });
      const outPath = path.join(folder.uri.fsPath, 'shipfuse-launch-dossier.html');
      fs.writeFileSync(outPath, html, 'utf8');
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(outPath));
      await vscode.window.showTextDocument(doc);
      vscode.window.showInformationMessage(
        `ShipFuse: Exported signed Launch-Ready Audit Dossier to ${outPath} (open in browser and Print -> Save as PDF).`
      );
    })
  );

  // Command 2: Open Blast-Radius Receipt Webview
  context.subscriptions.push(
    vscode.commands.registerCommand('shipfuse.openReceipt', async () => {
      const report = latestReport ?? (await runLocalWorkspaceScan());
      if (!report) {
        vscode.window.showWarningMessage('ShipFuse: Open a workspace folder to generate a receipt.');
        return;
      }
      const folder = getPrimaryWorkspaceFolder();
      const projectName = folder?.name ?? PRODUCT_CONFIG.product.name;
      openReceiptWebview(context, report, projectName, vscode);
    })
  );

  // Command 3: Copy AI Fix Prompt
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'shipfuse.copyFixPrompt',
      async (argFinding?: Finding, argStack?: readonly string[]) => {
        const report = latestReport ?? (await runLocalWorkspaceScan());
        const tier = report?.tierApplied ?? (await getCachedTier(context.secrets));
        let targetFinding = argFinding;

        if (!targetFinding) {
          if (!report || report.findings.length === 0) {
            vscode.window.showInformationMessage(
              'ShipFuse: All Circuit Breakers are SAFE — 0 findings to fix.'
            );
            return;
          }

          const picked = await vscode.window.showQuickPick(
            report.findings.map((f, idx) => ({
              label: `#${idx + 1} [${f.severity}] ${f.ruleId} — ${f.title}`,
              description: `${f.filePath}:${f.line}`,
              detail: f.gated ? 'Locked on Free tier — upgrade to unlock' : 'Ready to copy',
              finding: f
            })),
            { placeHolder: 'Select a ShipFuse finding to copy its Cursor/Claude Fix Prompt' }
          );
          if (!picked) return;
          targetFinding = picked.finding;
        }

        if (!hasUnlimitedFixPrompts(tier) && targetFinding.gated) {
          await promptUpgradeNotification(
            `Unlimited AI Fix Prompts (finding ${targetFinding.ruleId})`
          );
          return;
        }

        const stack = argStack ?? report?.detectedStack ?? [];
        const promptText = buildFixPrompt({ ...targetFinding, gated: false }, stack);
        await vscode.env.clipboard.writeText(promptText);
        vscode.window.showInformationMessage(
          `ShipFuse: Copied AI Fix Prompt for ${targetFinding.ruleId} (${targetFinding.filePath}:${targetFinding.line}) to clipboard.`
        );
      }
    )
  );

  // Command 4: Generate .cursor/rules/shipfuse.mdc & CLAUDE.md
  context.subscriptions.push(
    vscode.commands.registerCommand('shipfuse.generateCursorRules', async () => {
      const folder = getPrimaryWorkspaceFolder();
      if (!folder) {
        vscode.window.showWarningMessage('ShipFuse: Open a workspace folder first.');
        return;
      }

      const report = latestReport ?? (await runLocalWorkspaceScan());
      const tier = report?.tierApplied ?? (await getCachedTier(context.secrets));
      if (!hasCursorRulesGenerator(tier)) {
        await promptUpgradeNotification('.cursor/rules/shipfuse.mdc & CLAUDE.md generation');
        return;
      }

      const rules = generateCursorRules(report ?? []);
      const cursorDir = path.join(folder.uri.fsPath, '.cursor', 'rules');
      const mdcPath = path.join(cursorDir, 'shipfuse.mdc');
      const claudePath = path.join(folder.uri.fsPath, 'CLAUDE.md');

      fs.mkdirSync(cursorDir, { recursive: true });
      fs.writeFileSync(mdcPath, rules.cursorMdc, 'utf8');
      fs.writeFileSync(claudePath, rules.claudeMd, 'utf8');

      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(mdcPath));
      await vscode.window.showTextDocument(doc);
      vscode.window.showInformationMessage(
        'ShipFuse: Generated .cursor/rules/shipfuse.mdc and CLAUDE.md.'
      );
    })
  );

  // Command 5: Activate Polar License Key (explicit user action -> outbound POST)
  context.subscriptions.push(
    vscode.commands.registerCommand('shipfuse.activateLicense', async () => {
      const keyInput = await vscode.window.showInputBox({
        prompt: 'Enter your JLJ ShipFuse Polar license key',
        placeHolder: `${PRODUCT_CONFIG.polar.launchPass.keyPrefix}-... or ${PRODUCT_CONFIG.polar.proAgency.keyPrefix}-...`,
        password: true,
        ignoreFocusOut: true
      });
      if (!keyInput || !keyInput.trim()) return;

      const result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'ShipFuse: Verifying Polar license key...',
          cancellable: false
        },
        () => activatePolarKey(context.secrets, keyInput)
      );

      if (result.valid) {
        await runLocalWorkspaceScan();
        const planName =
          result.tier === 'pro_agency'
            ? PRODUCT_CONFIG.pricing.proAgency.name
            : PRODUCT_CONFIG.pricing.launchPass.name;
        vscode.window.showInformationMessage(
          `ShipFuse: License activated (${result.productName ?? planName}). All Fix Prompts & Dossier exports unlocked.`
        );
      } else {
        vscode.window.showErrorMessage(
          `ShipFuse: License verification failed (status: ${result.status}).`
        );
      }
    })
  );

  // Command 6: Clear Stored License Key
  context.subscriptions.push(
    vscode.commands.registerCommand('shipfuse.clearLicense', async () => {
      await clearLicense(context.secrets);
      await runLocalWorkspaceScan();
      vscode.window.showInformationMessage(
        `ShipFuse: Stored license removed. Active tier reset to ${PRODUCT_CONFIG.pricing.free.name}.`
      );
    })
  );

  // Command 7: Scan Deployed Live URL (explicit user action -> outbound POST)
  context.subscriptions.push(
    vscode.commands.registerCommand('shipfuse.scanLiveUrl', async () => {
      const targetUrl = await vscode.window.showInputBox({
        prompt: 'Enter your deployed HTTPS URL for passive Black-Box security scan',
        placeHolder: 'https://your-app.com',
        ignoreFocusOut: true,
        validateInput: (value) => {
          const trimmed = value.trim();
          if (!trimmed) return 'Please enter an https:// URL.';
          try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== 'https:') {
              return 'Only public https:// URLs are supported.';
            }
            return undefined;
          } catch {
            return 'Enter a valid https:// URL.';
          }
        }
      });

      if (!targetUrl || !targetUrl.trim()) return;
      const cleanUrl = targetUrl.trim();

      const stored = await getStoredLicense(context.secrets);
      const endpoint = getScanUrlApiEndpoint();

      let responseData: ScanReport | null = null;
      try {
        responseData = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `ShipFuse: Scanning ${cleanUrl}...`,
            cancellable: false
          },
          async () => {
            const headers: Record<string, string> = {
              'Content-Type': 'application/json'
            };
            if (stored?.key) {
              headers.Authorization = `Bearer ${stored.key}`;
            }
            const res = await fetch(endpoint, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                url: cleanUrl
              })
            });

            const json = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              error?: string;
              report?: ScanReport;
            } & Partial<ScanReport>;

            if (!res.ok) {
              throw new Error(json.error || `Live scan failed with HTTP ${res.status}`);
            }
            return json.report ?? (json as ScanReport);
          }
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`ShipFuse Live Scan Error: ${message}`);
        return;
      }

      if (!responseData || !Array.isArray(responseData.findings)) return;

      const hostname = new URL(cleanUrl).hostname;
      openReceiptWebview(context, responseData, `Live Scan: ${hostname}`, vscode);
      vscode.window.showInformationMessage(
        `ShipFuse Live Scan (${hostname}): ${responseData.verdict.replace('_', '-')} (${responseData.score}/100) · ${responseData.findings.length} finding(s).`
      );
    })
  );

  // Offline scan-on-save listener (debounced, 0 network calls)
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.uri.scheme !== 'file') return;
      const { scanOnSave } = getScanConfig();
      if (!scanOnSave) return;

      if (latestWorkspaceRoot && !doc.uri.fsPath.startsWith(latestWorkspaceRoot)) {
        return;
      }

      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer);
      }
      saveDebounceTimer = setTimeout(() => {
        void runLocalWorkspaceScan();
      }, 350);
    })
  );

  // Initial local offline scan on startup (0 network calls)
  await runLocalWorkspaceScan();
}

export function deactivate(): void {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = undefined;
  }
}
