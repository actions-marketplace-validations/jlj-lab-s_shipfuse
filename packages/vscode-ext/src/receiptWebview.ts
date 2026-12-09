/**
 * JLJ ShipFuse — CSP-Hardened Blast-Radius Receipt Webview
 *
 * Wraps `renderReceiptHtml` from @jlj-lab/shipfuse-core and enforces a strict
 * Webview Content-Security-Policy with nonce-locked styles, zero <script> tags,
 * and zero external resource requests.
 */

import { randomBytes } from 'node:crypto';
import type * as vscode from 'vscode';
import { renderReceiptHtml, type ScanReport } from '@jlj-lab/shipfuse-core';

function getVscode(injected?: typeof vscode): typeof vscode {
  if (injected) return injected;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('vscode') as typeof vscode;
}

function sanitizeNonce(nonce: string): string {
  const cleaned = nonce.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned : 'shipfuseNonce';
}

/**
 * Builds strict-CSP Webview HTML wrapping SSoT `renderReceiptHtml()`.
 * Enforces `default-src 'none'; style-src 'nonce-...'; img-src data:;` with ZERO `<script>` tags.
 */
export function buildWebviewHtml(
  report: ScanReport,
  projectName: string,
  nonce: string
): string {
  const safeNonce = sanitizeNonce(nonce);
  const rawHtml = renderReceiptHtml(report, {
    projectName,
    styleNonce: safeNonce
  });

  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${safeNonce}'; img-src data:;">`;

  // Defense-in-depth: guarantee zero <script> elements ever exist in webview HTML
  const withoutScripts = rawHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

  if (withoutScripts.includes('<meta charset="utf-8" />')) {
    return withoutScripts.replace(
      '<meta charset="utf-8" />',
      `<meta charset="utf-8" />\n  ${cspMeta}`
    );
  }

  return withoutScripts.replace('<head>', `<head>\n  ${cspMeta}`);
}

let activePanel: vscode.WebviewPanel | undefined;

export function openReceiptWebview(
  _context: vscode.ExtensionContext,
  report: ScanReport,
  projectName: string,
  vscodeApi?: typeof vscode
): vscode.WebviewPanel {
  const vs = getVscode(vscodeApi);
  const nonce = randomBytes(16).toString('hex');
  const html = buildWebviewHtml(report, projectName, nonce);

  if (activePanel) {
    activePanel.title = `${projectName} — ShipFuse Receipt`;
    activePanel.webview.html = html;
    activePanel.reveal(vs.ViewColumn.One);
    return activePanel;
  }

  const panel = vs.window.createWebviewPanel(
    'shipfuse.receipt',
    `${projectName} — ShipFuse Receipt`,
    vs.ViewColumn.One,
    {
      enableScripts: false,
      localResourceRoots: []
    }
  );

  panel.webview.html = html;
  panel.onDidDispose(() => {
    if (activePanel === panel) {
      activePanel = undefined;
    }
  });
  activePanel = panel;
  return panel;
}
