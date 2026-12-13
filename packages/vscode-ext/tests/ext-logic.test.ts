import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  PRODUCT_CONFIG,
  containsUnredactedSecret,
  getLicenseVerifyUrl,
  type Finding,
  type ScanReport
} from '@jlj-lab/shipfuse-core';
import {
  buildQuickFixDescriptors,
  findingToDiagnosticData
} from '../src/diagnostics.js';
import {
  LICENSE_STORAGE_KEY,
  activatePolarKey,
  clearLicense,
  getCachedTier,
  type SecretStorageLike
} from '../src/licenseStore.js';
import { buildWebviewHtml } from '../src/receiptWebview.js';
import { formatStatusBarText } from '../src/statusBar.js';
import { collectWorkspaceFiles, scanWorkspaceDir } from '../src/workspaceScanner.js';
import { generateIconPng } from '../scripts/generate-icon.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '../..');
const vulnFixtureDir = path.join(repoRoot, 'fixtures', 'vulnerable-saas');
const cleanFixtureDir = path.join(repoRoot, 'fixtures', 'clean-saas');

function createMemorySecretStorage(): SecretStorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get(key: string) {
      return map.get(key);
    },
    store(key: string, value: string) {
      map.set(key, value);
    },
    delete(key: string) {
      map.delete(key);
    }
  };
}

function makeSampleFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    ruleId: 'COST-001',
    category: 'COST',
    severity: 'CRITICAL',
    title: 'Public AI route lacks rate limiting',
    message: 'Unbounded OpenAI route can trigger runaway bill shock.',
    filePath: 'app/api/chat/route.ts',
    line: 12,
    column: 3,
    snippet: 'await openai.chat.completions.create({ model: "gpt-4o" })',
    estimatedHourlyUsd: 720,
    estimatedModel: 'gpt-4o',
    fixPrompt: 'Add per-IP rate limiting before calling OpenAI.',
    patchSnippet: 'const { success } = await ratelimit.limit(ip);',
    docsAnchor: '#rule-COST-001',
    gated: false,
    ...overrides
  };
}

describe('vscode-ext pure logic & packaging QA', () => {
  it('1. maps CRITICAL/HIGH -> error, MEDIUM -> warning, LOW -> information with 0-based line & source prefix', () => {
    const crit = findingToDiagnosticData(makeSampleFinding({ severity: 'CRITICAL', line: 10, column: 4 }));
    expect(crit.severity).toBe('error');
    expect(crit.lineZeroBased).toBe(9);
    expect(crit.columnZeroBased).toBe(3);
    expect(crit.source).toBe('[ShipFuse COST-001]');
    expect(crit.message).toContain('$720/hr');

    const high = findingToDiagnosticData(makeSampleFinding({ ruleId: 'SUPA-004', severity: 'HIGH', line: 1, estimatedHourlyUsd: undefined }));
    expect(high.severity).toBe('error');
    expect(high.lineZeroBased).toBe(0);
    expect(high.source).toBe('[ShipFuse SUPA-004]');

    const med = findingToDiagnosticData(makeSampleFinding({ ruleId: 'APP-008', severity: 'MEDIUM', line: 5 }));
    expect(med.severity).toBe('warning');
    expect(med.source).toBe('[ShipFuse APP-008]');

    const low = findingToDiagnosticData(makeSampleFinding({ ruleId: 'APP-010', severity: 'LOW', line: 2 }));
    expect(low.severity).toBe('information');
    expect(low.source).toBe('[ShipFuse APP-010]');
  });

  it('2. builds Free gated vs Launch Pass unlocked CodeAction descriptors sourced from PRODUCT_CONFIG', () => {
    const freeReport = scanWorkspaceDir(vulnFixtureDir, 'free');
    expect(freeReport.findings.length).toBeGreaterThan(1);

    const firstFinding = freeReport.findings[0];
    const secondFinding = freeReport.findings[1];
    expect(firstFinding.gated).toBe(false);
    expect(secondFinding.gated).toBe(true);

    const unlockedActions = buildQuickFixDescriptors(firstFinding, freeReport);
    expect(unlockedActions[0].title).toBe('Copy AI Fix Prompt');
    expect(unlockedActions[0].kind).toBe('copy_fix_prompt');

    const gatedActions = buildQuickFixDescriptors(secondFinding, freeReport);
    const expectedUpgradeTitle = `Unlock Unlimited Fix Prompts (${PRODUCT_CONFIG.pricing.currencySymbol}${PRODUCT_CONFIG.pricing.launchPass.priceUsd} Launch Pass)`;
    expect(gatedActions[0].title).toBe(expectedUpgradeTitle);
    expect(gatedActions[0].kind).toBe('unlock_upgrade');

    const proReport = scanWorkspaceDir(vulnFixtureDir, 'launch_pass');
    const proSecondActions = buildQuickFixDescriptors(proReport.findings[1], proReport);
    expect(proSecondActions[0].title).toBe('Copy AI Fix Prompt');
  });

  it('3. formats status bar text for NO_GO, WARN, and SHIP_READY verdicts', () => {
    const baseReport = scanWorkspaceDir(cleanFixtureDir, 'free');
    expect(baseReport.verdict).toBe('SHIP_READY');
    expect(formatStatusBarText(baseReport)).toBe(
      `$(shield) ShipFuse: SHIP READY ${baseReport.score}/100`
    );

    const noGoReport: ScanReport = {
      ...baseReport,
      score: 42,
      verdict: 'NO_GO',
      blastRadius: { hourlyUsd: 720, dailyUsd: 17280, drivers: [] }
    };
    expect(formatStatusBarText(noGoReport)).toBe('$(flame) ShipFuse: NO-GO 42/100 ($720/hr)');

    const warnReport: ScanReport = {
      ...baseReport,
      score: 78,
      verdict: 'WARN',
      blastRadius: { hourlyUsd: 0, dailyUsd: 0, drivers: [] }
    };
    expect(formatStatusBarText(warnReport)).toBe('$(warning) ShipFuse: WARN 78/100');
  });

  it('4. buildWebviewHtml injects strict CSP nonce, zero <script> tags, and zero unredacted secrets', () => {
    const report = scanWorkspaceDir(vulnFixtureDir, 'free');
    const nonce = 'testNonce12345';
    const html = buildWebviewHtml(report, 'Vulnerable SaaS Audit', nonce);

    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; img-src data:;">`
    );
    expect(html).toContain(`<style nonce="${nonce}">`);
    expect(html.toLowerCase()).not.toContain('<script');
    expect(containsUnredactedSecret(html)).toBe(false);
  });

  it('5. redacts synthetic secrets inside diagnostic messages and webview HTML', () => {
    const fakeStripe = ['sk', '_live_', '9999888877776666'].join('');
    const dirtyFinding = makeSampleFinding({
      message: `Exposed key ${fakeStripe} in handler`,
      snippet: `const key = "${fakeStripe}";`
    });
    const diag = findingToDiagnosticData(dirtyFinding);
    expect(diag.message).not.toContain(fakeStripe);
    expect(containsUnredactedSecret(diag.message)).toBe(false);
  });

  it('6. licenseStore getCachedTier reads local SecretStorage ONLY with zero fetch calls', async () => {
    const storage = createMemorySecretStorage();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    try {
      expect(await getCachedTier(storage)).toBe('free');

      storage.store(
        LICENSE_STORAGE_KEY,
        JSON.stringify({
          key: 'SFPASS-TEST-1234',
          tier: 'launch_pass',
          productName: 'Indie Launch Pass',
          verifiedAt: '2026-12-09T00:00:00.000Z'
        })
      );

      expect(await getCachedTier(storage)).toBe('launch_pass');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('7. licenseStore activatePolarKey calls getLicenseVerifyUrl() on user action, persists valid key, and clearLicense deletes it', async () => {
    const storage = createMemorySecretStorage();
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(getLicenseVerifyUrl());
      expect(init?.method).toBe('POST');
      return new Response(
        JSON.stringify({
          ok: true,
          valid: true,
          status: 'granted',
          tier: 'pro_agency',
          productName: 'Pro / Agency'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const res = await activatePolarKey(storage, '  SFPRO-DEMO-KEY  ', mockFetch);
    expect(res.valid).toBe(true);
    expect(res.tier).toBe('pro_agency');
    expect(await getCachedTier(storage)).toBe('pro_agency');

    await clearLicense(storage);
    expect(await getCachedTier(storage)).toBe('free');
  });

  it('8. licenseStore activatePolarKey rejects invalid/empty keys without persisting', async () => {
    const storage = createMemorySecretStorage();
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ ok: false, valid: false, status: 'invalid', tier: 'free' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const emptyRes = await activatePolarKey(storage, '   ', mockFetch);
    expect(emptyRes.valid).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();

    const invalidRes = await activatePolarKey(storage, 'BAD-KEY', mockFetch);
    expect(invalidRes.valid).toBe(false);
    expect(await getCachedTier(storage)).toBe('free');
  });

  it('9. scanWorkspaceDir detects all 4 categories on fixtures/vulnerable-saas and returns SHIP_READY on fixtures/clean-saas', () => {
    const vulnReport = scanWorkspaceDir(vulnFixtureDir, 'free');
    expect(vulnReport.verdict).toBe('NO_GO');
    expect(vulnReport.blastRadius.hourlyUsd).toBeGreaterThan(0);
    expect(vulnReport.categories.COST.critical + vulnReport.categories.COST.high).toBeGreaterThan(0);
    expect(vulnReport.categories.SUPA.critical + vulnReport.categories.SUPA.high).toBeGreaterThan(0);
    expect(vulnReport.categories.PAY.critical + vulnReport.categories.PAY.high).toBeGreaterThan(0);
    expect(vulnReport.categories.APP.critical + vulnReport.categories.APP.high).toBeGreaterThan(0);

    const cleanReport = scanWorkspaceDir(cleanFixtureDir, 'free');
    expect(cleanReport.verdict).toBe('SHIP_READY');
    expect(
      cleanReport.findings.filter((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH')
    ).toHaveLength(0);
  });

  it('10. collectWorkspaceFiles skips node_modules/.git/binaries/oversized files and preserves .env* & .mcp.json', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipfuse-walker-'));
    try {
      fs.mkdirSync(path.join(tmpDir, 'node_modules', 'pkg'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, '.git'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'node_modules', 'pkg', 'index.js'), 'const x = 1;', 'utf8');
      fs.writeFileSync(path.join(tmpDir, '.git', 'HEAD'), 'ref: refs/heads/main', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]));
      fs.writeFileSync(
        path.join(tmpDir, 'huge.ts'),
        'a'.repeat(PRODUCT_CONFIG.quotas.maxFileSizeBytes + 100),
        'utf8'
      );
      fs.writeFileSync(path.join(tmpDir, '.gitignore'), 'node_modules/\n', 'utf8');
      fs.writeFileSync(path.join(tmpDir, '.env.local'), 'PORT=3000\n', 'utf8');
      fs.writeFileSync(path.join(tmpDir, '.mcp.json'), '{"mcpServers":{}}', 'utf8');

      const files = collectWorkspaceFiles(tmpDir);
      const paths = files.map((f) => f.path);

      expect(paths).toContain('.gitignore');
      expect(paths).toContain('.env.local');
      expect(paths).toContain('.mcp.json');
      expect(paths).not.toContain('logo.png');
      expect(paths).not.toContain('huge.ts');
      expect(paths.some((p) => p.startsWith('node_modules/'))).toBe(false);
      expect(paths.some((p) => p.startsWith('.git/'))).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('10b. BUG-07: collectWorkspaceFiles respects .gitignore custom paths while still preserving .env* and .mcp.json', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipfuse-gi-'));
    try {
      fs.mkdirSync(path.join(tmpDir, 'generated'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, '.gitignore'), 'generated/\n*.tmp.ts\n.env.local\n', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 'generated', 'auto.ts'), 'export const x = 1;', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 'src', 'scratch.tmp.ts'), 'export const y = 2;', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 'src', 'real.ts'), 'export const z = 3;', 'utf8');
      fs.writeFileSync(path.join(tmpDir, '.env.local'), 'SECRET=1\n', 'utf8');

      const paths = collectWorkspaceFiles(tmpDir).map((f) => f.path);
      expect(paths).toContain('src/real.ts');
      expect(paths).toContain('.env.local');
      expect(paths).not.toContain('generated/auto.ts');
      expect(paths).not.toContain('src/scratch.tmp.ts');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('11. media/icon.png has valid PNG magic header and 128x128 RGBA IHDR dimensions', () => {
    const iconPath = path.join(extRoot, 'media', 'icon.png');
    if (!fs.existsSync(iconPath)) {
      generateIconPng(iconPath);
    }
    const buf = fs.readFileSync(iconPath);
    expect(buf.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
    expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const bitDepth = buf[24];
    const colorType = buf[25];

    expect(width).toBe(128);
    expect(height).toBe(128);
    expect(bitDepth).toBe(8);
    expect(colorType).toBe(6); // RGBA
  });

  it('12. package.json v0.2.0 exposes exportDossier command and Open VSX high-intent SEO keywords', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8')) as {
      version: string;
      keywords: string[];
      contributes: { commands: Array<{ command: string }> };
    };
    expect(pkg.version).toBe(PRODUCT_CONFIG.product.version);
    expect(pkg.keywords).toContain('webhook');
    expect(pkg.keywords).toContain('vibe-coding');
    expect(pkg.keywords).toContain('ai-cost');
    expect(pkg.keywords).toContain('mcp');
    expect(pkg.contributes.commands.some((c) => c.command === 'shipfuse.exportDossier')).toBe(true);
  });
});
