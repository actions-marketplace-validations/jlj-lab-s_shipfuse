import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PRODUCT_CONFIG,
  containsUnredactedSecret,
  type ScanReport
} from '@jlj-lab/shipfuse-core';
import { runCli } from '../src/cli.js';
import { walkWorkspaceFiles } from '../src/fsWalker.js';
import { readStoredLicense } from '../src/license.js';
import { handleMcpJsonRpc } from '../src/mcpServer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliPkgRoot = path.resolve(__dirname, '..');
const monorepoRoot = path.resolve(cliPkgRoot, '../..');
const distCliPath = path.join(cliPkgRoot, 'dist', 'cli.js');
const vulnFixture = path.join(monorepoRoot, 'fixtures', 'vulnerable-saas');
const cleanFixture = path.join(monorepoRoot, 'fixtures', 'clean-saas');

const tempDirs: string[] = [];

function makeTempDir(prefix = 'shipfuse-cli-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('packages/cli — dist/cli.js subprocess & runCli', () => {
  it('scans fixtures/vulnerable-saas via built dist/cli.js, exits 1, prints NO_GO & $/hr with zero unredacted secrets', () => {
    const res = spawnSync(process.execPath, [distCliPath, 'scan', vulnFixture, '--no-color'], {
      encoding: 'utf8',
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: path.join(makeTempDir(), 'license.json') }
    });

    expect(res.status).toBe(1);
    expect(res.stdout).toContain('NO_GO');
    expect(res.stdout).toContain('/hr');
    expect(containsUnredactedSecret(res.stdout)).toBe(false);
    expect(containsUnredactedSecret(res.stderr)).toBe(false);
  });

  it('scans fixtures/clean-saas via built dist/cli.js and exits 0 with SHIP_READY', () => {
    const res = spawnSync(process.execPath, [distCliPath, 'scan', cleanFixture, '--no-color'], {
      encoding: 'utf8',
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: path.join(makeTempDir(), 'license.json') }
    });

    expect(res.status).toBe(0);
    expect(res.stdout).toContain('SHIP_READY');
    expect(containsUnredactedSecret(res.stdout)).toBe(false);
  });

  it('outputs valid ScanReport JSON (schemaVersion 1.0.0) with --json and zero unredacted secrets', () => {
    const res = spawnSync(process.execPath, [distCliPath, 'scan', vulnFixture, '--json'], {
      encoding: 'utf8',
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: path.join(makeTempDir(), 'license.json') }
    });

    expect(res.status).toBe(1);
    const parsed = JSON.parse(res.stdout) as ScanReport;
    expect(parsed.schemaVersion).toBe('1.0.0');
    expect(parsed.verdict).toBe('NO_GO');
    expect(parsed.blastRadius.hourlyUsd).toBeGreaterThan(0);
    expect(parsed.findings.length).toBeGreaterThan(0);
    expect(containsUnredactedSecret(res.stdout)).toBe(false);
  });

  it('exits 2 on nonexistent target path', () => {
    const missing = path.join(os.tmpdir(), 'shipfuse-nonexistent-path-xyz-999');
    const res = spawnSync(process.execPath, [distCliPath, 'scan', missing], {
      encoding: 'utf8'
    });

    expect(res.status).toBe(2);
    expect(res.stderr.toLowerCase()).toContain('does not exist');
  });

  it('makes zero network calls on scan, fix-prompts, --help, and --version', async () => {
    const fetchSpy = vi.fn();
    const out: string[] = [];
    const licenseFile = path.join(makeTempDir(), 'license.json');
    const env = { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile };

    expect(
      await runCli(['scan', cleanFixture, '--no-color'], {
        env,
        fetch: fetchSpy as unknown as typeof fetch,
        stdout: (s) => out.push(s)
      })
    ).toBe(0);
    expect(
      await runCli(['fix-prompts', vulnFixture], {
        env,
        fetch: fetchSpy as unknown as typeof fetch,
        stdout: (s) => out.push(s)
      })
    ).toBe(0);
    expect(
      await runCli(['--help'], {
        env,
        fetch: fetchSpy as unknown as typeof fetch,
        stdout: (s) => out.push(s)
      })
    ).toBe(0);
    expect(
      await runCli(['--version'], {
        env,
        fetch: fetchSpy as unknown as typeof fetch,
        stdout: (s) => out.push(s)
      })
    ).toBe(0);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(out.join('\n')).toContain(PRODUCT_CONFIG.product.version);
  });

  it('init-hook installs .git/hooks/pre-commit in temp dir and protects non-shipfuse hooks without --force', async () => {
    const dir = makeTempDir();
    const out: string[] = [];
    const err: string[] = [];

    const code1 = await runCli(['init-hook', dir], {
      stdout: (s) => out.push(s),
      stderr: (s) => err.push(s)
    });
    expect(code1).toBe(0);

    const hookPath = path.join(dir, '.git', 'hooks', 'pre-commit');
    expect(fs.existsSync(hookPath)).toBe(true);
    const hookContent = fs.readFileSync(hookPath, 'utf8');
    expect(hookContent).toContain('# jlj-shipfuse-hook');
    expect(hookContent).toContain('npx shipfuse scan . --fail-on=critical');

    // Replace with custom non-shipfuse hook
    fs.writeFileSync(hookPath, '#!/bin/sh\necho custom\n', 'utf8');
    const code2 = await runCli(['init-hook', dir], {
      stdout: (s) => out.push(s),
      stderr: (s) => err.push(s)
    });
    expect(code2).toBe(1);
    expect(fs.readFileSync(hookPath, 'utf8')).toContain('echo custom');

    // --force overwrites cleanly
    const code3 = await runCli(['init-hook', dir, '--force'], {
      stdout: (s) => out.push(s),
      stderr: (s) => err.push(s)
    });
    expect(code3).toBe(0);
    expect(fs.readFileSync(hookPath, 'utf8')).toContain('# jlj-shipfuse-hook');
  });

  it('generate-rules enforces free gating, supports --preview, and writes files when licensed', async () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'app.ts'), "import OpenAI from 'openai';\n", 'utf8');
    const licenseFile = path.join(makeTempDir(), 'license.json');
    const out: string[] = [];
    const err: string[] = [];

    // Free without --preview exits 1 and writes nothing
    const freeCode = await runCli(['generate-rules', dir], {
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile },
      stdout: (s) => out.push(s),
      stderr: (s) => err.push(s)
    });
    expect(freeCode).toBe(1);
    expect(err.join('\n')).toContain(PRODUCT_CONFIG.pricing.launchPass.checkoutUrl);
    expect(fs.existsSync(path.join(dir, '.cursor', 'rules', 'shipfuse.mdc'))).toBe(false);

    // Free with --preview exits 0 without writing files
    const previewOut: string[] = [];
    const previewCode = await runCli(['generate-rules', dir, '--preview'], {
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile },
      stdout: (s) => previewOut.push(s)
    });
    expect(previewCode).toBe(0);
    expect(previewOut.join('\n')).toContain('Pre-Launch Circuit Breaker Rules');
    expect(previewOut.join('\n')).toContain('locked on Free Local Guard');
    expect(fs.existsSync(path.join(dir, 'CLAUDE.md'))).toBe(false);

    // Licensed (launch_pass) writes both files and exits 0
    const licensedCode = await runCli(['generate-rules', dir], {
      env: {
        ...process.env,
        SHIPFUSE_LICENSE_FILE: licenseFile,
        SHIPFUSE_TEST_TIER: 'launch_pass'
      },
      stdout: (s) => out.push(s)
    });
    expect(licensedCode).toBe(0);
    expect(fs.existsSync(path.join(dir, '.cursor', 'rules', 'shipfuse.mdc'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'CLAUDE.md'))).toBe(true);
  });

  it('login verifies license key via mocked fetch, persists tier, and logout removes it', async () => {
    const licenseFile = path.join(makeTempDir(), 'license.json');
    const env = { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile };
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(`${PRODUCT_CONFIG.portalOrigin}/api/v1/license/verify`);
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
    });

    const out: string[] = [];
    const loginCode = await runCli(['login', 'SFPRO-TEST-KEY-1234'], {
      env,
      fetch: fetchMock as unknown as typeof fetch,
      stdout: (s) => out.push(s)
    });
    expect(loginCode).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const stored = readStoredLicense(env);
    expect(stored.tier).toBe('pro_agency');
    expect(stored.key).toBe('SFPRO-TEST-KEY-1234');

    // Subsequent scan uses persisted pro_agency tier with ZERO network calls
    const scanOut: string[] = [];
    const scanCode = await runCli(['scan', cleanFixture, '--json'], {
      env,
      fetch: fetchMock as unknown as typeof fetch,
      stdout: (s) => scanOut.push(s)
    });
    expect(scanCode).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const report = JSON.parse(scanOut.join('\n')) as ScanReport;
    expect(report.tierApplied).toBe('pro_agency');

    const logoutCode = await runCli(['logout'], { env, stdout: (s) => out.push(s) });
    expect(logoutCode).toBe(0);
    expect(fs.existsSync(licenseFile)).toBe(false);
    expect(readStoredLicense(env).tier).toBe('free');
  });

  it('report command gates free tier and exports white-labeled HTML dossier on pro_agency', async () => {
    const outDir = makeTempDir();
    const outFile = path.join(outDir, 'audit.html');
    const licenseFile = path.join(makeTempDir(), 'license.json');
    const err: string[] = [];

    const freeCode = await runCli(['report', vulnFixture, `--out=${outFile}`], {
      cwd: outDir,
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile },
      stderr: (s) => err.push(s)
    });
    expect(freeCode).toBe(1);
    expect(fs.existsSync(outFile)).toBe(false);

    const proCode = await runCli(
      ['report', vulnFixture, `--out=${outFile}`, '--brand=Acme Security'],
      {
        cwd: outDir,
        env: {
          ...process.env,
          SHIPFUSE_LICENSE_FILE: licenseFile,
          SHIPFUSE_TEST_TIER: 'pro_agency'
        }
      }
    );
    expect(proCode).toBe(0);
    expect(fs.existsSync(outFile)).toBe(true);
    const html = fs.readFileSync(outFile, 'utf8');
    expect(html).toContain('Acme Security');
    expect(containsUnredactedSecret(html)).toBe(false);
  });

  it('walkWorkspaceFiles always includes .env, .mcp.json, .cursor/rules/*, CLAUDE.md while skipping binaries, node_modules, out/, and oversized files', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, '.gitignore'), '.env\n.cursor/\nout/\n', 'utf8');
    fs.writeFileSync(path.join(dir, '.env'), 'TEST_VAL=hello\n', 'utf8');
    fs.writeFileSync(path.join(dir, '.env.local'), 'LOCAL_VAL=world\n', 'utf8');
    fs.writeFileSync(path.join(dir, '.mcp.json'), '{"mcpServers":{}}', 'utf8');
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Rules', 'utf8');
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# Agents', 'utf8');
    fs.mkdirSync(path.join(dir, '.cursor', 'rules'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.cursor', 'rules', 'test.mdc'), '# Cursor', 'utf8');
    fs.mkdirSync(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'index.js'), 'x', 'utf8');
    fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'out', 'bundle.js'), 'x', 'utf8');
    fs.writeFileSync(path.join(dir, 'logo.png'), 'pngdata', 'utf8');
    fs.writeFileSync(path.join(dir, 'yarn.lock'), 'lockdata', 'utf8');
    fs.writeFileSync(
      path.join(dir, 'huge.ts'),
      'a'.repeat(PRODUCT_CONFIG.quotas.maxFileSizeBytes + 100),
      'utf8'
    );
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'index.ts'), 'export const ok = 1;', 'utf8');

    const files = walkWorkspaceFiles(dir);
    const paths = files.map((f) => f.path);

    expect(paths).toContain('.gitignore');
    expect(paths).toContain('.env');
    expect(paths).toContain('.env.local');
    expect(paths).toContain('.mcp.json');
    expect(paths).toContain('CLAUDE.md');
    expect(paths).toContain('AGENTS.md');
    expect(paths).toContain('.cursor/rules/test.mdc');
    expect(paths).toContain('src/index.ts');

    expect(paths).not.toContain('node_modules/pkg/index.js');
    expect(paths).not.toContain('out/bundle.js');
    expect(paths).not.toContain('logo.png');
    expect(paths).not.toContain('yarn.lock');
    expect(paths).not.toContain('huge.ts');
  });

  it('fix-prompts unlocks 1 prompt on free tier and all prompts on launch_pass', async () => {
    const licenseFile = path.join(makeTempDir(), 'license.json');
    const freeOut: string[] = [];
    await runCli(['fix-prompts', vulnFixture], {
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile },
      stdout: (s) => freeOut.push(s)
    });
    const freeBundle = freeOut.join('\n');
    expect(freeBundle).toContain('additional fix prompt(s) locked');
    expect(containsUnredactedSecret(freeBundle)).toBe(false);

    const paidOut: string[] = [];
    await runCli(['fix-prompts', vulnFixture], {
      env: {
        ...process.env,
        SHIPFUSE_LICENSE_FILE: licenseFile,
        SHIPFUSE_TEST_TIER: 'launch_pass'
      },
      stdout: (s) => paidOut.push(s)
    });
    const paidBundle = paidOut.join('\n');
    expect(paidBundle).not.toContain('additional fix prompt(s) locked');
    expect(containsUnredactedSecret(paidBundle)).toBe(false);
  });

  it('fix-plan prioritizes findings and enforces free vs launch_pass gating', async () => {
    const licenseFile = path.join(makeTempDir(), 'license.json');
    const freeOut: string[] = [];
    const freeCode = await runCli(['fix-plan', vulnFixture], {
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile },
      stdout: (s) => freeOut.push(s)
    });
    expect(freeCode).toBe(0);
    expect(freeOut.join('\n')).toContain('Prioritized Pre-Launch Fix Plan');
    expect(freeOut.join('\n')).toContain('remediation step(s) locked');

    const paidOut: string[] = [];
    const paidCode = await runCli(['fix-plan', vulnFixture], {
      env: {
        ...process.env,
        SHIPFUSE_LICENSE_FILE: licenseFile,
        SHIPFUSE_TEST_TIER: 'launch_pass'
      },
      stdout: (s) => paidOut.push(s)
    });
    expect(paidCode).toBe(0);
    expect(paidOut.join('\n')).not.toContain('remediation step(s) locked');
  });

  it('local stdio MCP server handles initialize, tools/list, shipfuse_scan_workspace, and shipfuse_scan_snippet offline', async () => {
    const fetchSpy = vi.fn();
    const licenseFile = path.join(makeTempDir(), 'license.json');
    const deps = {
      cwd: monorepoRoot,
      env: { ...process.env, SHIPFUSE_LICENSE_FILE: licenseFile },
      fetch: fetchSpy as unknown as typeof fetch
    };

    const initRes = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, deps);
    expect((initRes?.result as { serverInfo?: { version?: string } })?.serverInfo?.version).toBe(
      PRODUCT_CONFIG.product.version
    );

    const listRes = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, deps);
    const tools = (listRes?.result as { tools?: Array<{ name: string }> })?.tools ?? [];
    expect(tools.map((t) => t.name)).toEqual([
      'shipfuse_scan_workspace',
      'shipfuse_scan_snippet',
      'shipfuse_scan_live_url'
    ]);

    const scanRes = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'shipfuse_scan_workspace', arguments: { path: 'fixtures/vulnerable-saas' } }
      },
      deps
    );
    const scanText = (scanRes?.result as { content?: Array<{ text: string }> })?.content?.[0]?.text ?? '';
    expect(scanText).toContain('NO_GO');
    expect(containsUnredactedSecret(scanText)).toBe(false);

    const snippetRes = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'shipfuse_scan_snippet',
          arguments: {
            files: [
              {
                path: 'supabase/migrations/001.sql',
                content: 'CREATE TABLE public.orders (id uuid primary key);\nCREATE POLICY "all" ON public.orders FOR SELECT USING (true);'
              }
            ]
          }
        }
      },
      deps
    );
    const snippetText = (snippetRes?.result as { content?: Array<{ text: string }> })?.content?.[0]?.text ?? '';
    expect(snippetText).toContain('SUPA-001');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

// Keep execFileSync imported cleanly if needed, or remove unused import
void execFileSync;
