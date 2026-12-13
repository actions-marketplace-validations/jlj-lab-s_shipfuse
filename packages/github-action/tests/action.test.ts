import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PR_COMMENT_MARKER,
  PRODUCT_CONFIG,
  containsUnredactedSecret
} from '@jlj-lab/shipfuse-core';
import { runAction } from '../src/main.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const actionPkgRoot = path.resolve(__dirname, '..');
const monorepoRoot = path.resolve(actionPkgRoot, '../..');
const vulnFixture = path.join(monorepoRoot, 'fixtures', 'vulnerable-saas');
const cleanFixture = path.join(monorepoRoot, 'fixtures', 'clean-saas');

const tempDirs: string[] = [];

function makeTempDir(prefix = 'shipfuse-action-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function parseGithubOutputs(filePath: string): Record<string, string> {
  const content = fs.readFileSync(filePath, 'utf8');
  const map: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const eq = line.indexOf('=');
    if (eq > 0) {
      map[line.slice(0, eq)] = line.slice(eq + 1);
    }
  }
  return map;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('packages/github-action — PR Ship-Gate', () => {
  it('scans fixtures/vulnerable-saas -> exits 1, writes outputs with NO_GO, and creates PR comment with PR_COMMENT_MARKER', async () => {
    const tmp = makeTempDir();
    const outputFile = path.join(tmp, 'github_output.txt');
    const eventFile = path.join(tmp, 'event.json');
    fs.writeFileSync(eventFile, JSON.stringify({ pull_request: { number: 42 } }), 'utf8');

    const requests: Array<{ url: string; method: string; body?: string }> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? 'GET';
      requests.push({
        url: u,
        method,
        body: typeof init?.body === 'string' ? init.body : undefined
      });

      if (method === 'GET' && u.endsWith('/issues/42/comments?per_page=100')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (method === 'POST' && u.endsWith('/issues/42/comments')) {
        return new Response(JSON.stringify({ id: 9001 }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response('Not found', { status: 404 });
    });

    const out: string[] = [];
    const code = await runAction(
      {
        GITHUB_WORKSPACE: monorepoRoot,
        GITHUB_REPOSITORY: 'acme/shipfuse-demo',
        GITHUB_OUTPUT: outputFile,
        GITHUB_EVENT_PATH: eventFile,
        INPUT_PATH: 'fixtures/vulnerable-saas',
        'INPUT_FAIL-ON': 'critical',
        'INPUT_GITHUB-TOKEN': 'token-placeholder-for-test',
        'INPUT_COMMENT-PR': 'true'
      },
      fetchMock as unknown as typeof fetch,
      { stdout: (s) => out.push(s) }
    );

    expect(code).toBe(1);

    const outputs = parseGithubOutputs(outputFile);
    expect(outputs.verdict).toBe('NO_GO');
    expect(Number(outputs.score)).toBeLessThan(60);
    expect(Number(outputs['hourly-blast-usd'])).toBeGreaterThan(0);
    expect(Number(outputs['findings-count'])).toBeGreaterThan(0);

    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET https://api.github.com/repos/acme/shipfuse-demo/issues/42/comments?per_page=100',
      'POST https://api.github.com/repos/acme/shipfuse-demo/issues/42/comments'
    ]);

    const posted = JSON.parse(requests[1].body!) as { body: string };
    expect(posted.body).toContain(PR_COMMENT_MARKER);
    expect(posted.body).toContain('NO_GO');
    expect(containsUnredactedSecret(posted.body)).toBe(false);
    expect(containsUnredactedSecret(out.join('\n'))).toBe(false);
  });

  it('updates (PATCH) an existing PR comment containing PR_COMMENT_MARKER instead of duplicating', async () => {
    const tmp = makeTempDir();
    const outputFile = path.join(tmp, 'github_output.txt');
    const eventFile = path.join(tmp, 'event.json');
    fs.writeFileSync(eventFile, JSON.stringify({ pull_request: { number: 7 } }), 'utf8');

    const requests: Array<{ url: string; method: string; body?: string }> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? 'GET';
      requests.push({
        url: u,
        method,
        body: typeof init?.body === 'string' ? init.body : undefined
      });

      if (method === 'GET') {
        return new Response(
          JSON.stringify([
            { id: 100, body: 'unrelated comment' },
            { id: 777, body: `${PR_COMMENT_MARKER}\nold report` }
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (method === 'PATCH' && u.endsWith('/issues/comments/777')) {
        return new Response(JSON.stringify({ id: 777 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response('Unexpected', { status: 500 });
    });

    const code = await runAction(
      {
        GITHUB_WORKSPACE: cleanFixture,
        GITHUB_REPOSITORY: 'acme/clean-app',
        GITHUB_OUTPUT: outputFile,
        GITHUB_EVENT_PATH: eventFile,
        INPUT_PATH: '.',
        'INPUT_GITHUB-TOKEN': 'token-placeholder-for-test'
      },
      fetchMock as unknown as typeof fetch,
      { stdout: () => {} }
    );

    expect(code).toBe(0);
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET https://api.github.com/repos/acme/clean-app/issues/7/comments?per_page=100',
      'PATCH https://api.github.com/repos/acme/clean-app/issues/comments/777'
    ]);

    const patched = JSON.parse(requests[1].body!) as { body: string };
    expect(patched.body).toContain(PR_COMMENT_MARKER);
    expect(patched.body).toContain('SHIP_READY');
  });

  it('scans fixtures/clean-saas -> exits 0 with SHIP_READY and makes zero network calls when no token or license key', async () => {
    const tmp = makeTempDir();
    const outputFile = path.join(tmp, 'github_output.txt');
    const fetchSpy = vi.fn();
    const out: string[] = [];

    const code = await runAction(
      {
        GITHUB_WORKSPACE: cleanFixture,
        GITHUB_OUTPUT: outputFile,
        INPUT_PATH: '.',
        'INPUT_FAIL-ON': 'critical'
      },
      fetchSpy as unknown as typeof fetch,
      { stdout: (s) => out.push(s) }
    );

    expect(code).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    const outputs = parseGithubOutputs(outputFile);
    expect(outputs.verdict).toBe('SHIP_READY');
    expect(Number(outputs.score)).toBeGreaterThanOrEqual(85);
    expect(Number(outputs['hourly-blast-usd'])).toBe(0);
    expect(out.join('\n')).toContain('SHIP_READY');
  });

  it('verifies INPUT_LICENSE-KEY against getLicenseVerifyUrl() only when non-empty and unlocks pro_agency report', async () => {
    const tmp = makeTempDir();
    const outputFile = path.join(tmp, 'github_output.txt');
    const out: string[] = [];

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(`${PRODUCT_CONFIG.portalOrigin}/api/v1/license/verify`);
      expect(init?.method).toBe('POST');
      return new Response(
        JSON.stringify({
          ok: true,
          valid: true,
          status: 'granted',
          tier: 'pro_agency'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const code = await runAction(
      {
        GITHUB_WORKSPACE: vulnFixture,
        GITHUB_OUTPUT: outputFile,
        INPUT_PATH: '.',
        'INPUT_FAIL-ON': 'none',
        'INPUT_LICENSE-KEY': 'SFPRO-ACTION-TEST-1234'
      },
      fetchMock as unknown as typeof fetch,
      { stdout: (s) => out.push(s) }
    );

    expect(code).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const md = out.join('\n');
    expect(md).not.toContain('additional fix prompt(s) locked');
    expect(containsUnredactedSecret(md)).toBe(false);
  });

  it('skips PR commenting when INPUT_COMMENT-PR is false even if token and PR event exist', async () => {
    const tmp = makeTempDir();
    const eventFile = path.join(tmp, 'event.json');
    fs.writeFileSync(eventFile, JSON.stringify({ pull_request: { number: 11 } }), 'utf8');
    const fetchSpy = vi.fn();

    const code = await runAction(
      {
        GITHUB_WORKSPACE: cleanFixture,
        GITHUB_REPOSITORY: 'acme/clean-app',
        GITHUB_EVENT_PATH: eventFile,
        'INPUT_GITHUB-TOKEN': 'token-placeholder-for-test',
        'INPUT_COMMENT-PR': 'false'
      },
      fetchSpy as unknown as typeof fetch,
      { stdout: () => {} }
    );

    expect(code).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns exit code 2 when target scan path does not exist', async () => {
    const err: string[] = [];
    const code = await runAction(
      {
        GITHUB_WORKSPACE: monorepoRoot,
        INPUT_PATH: 'fixtures/does-not-exist-xyz'
      },
      vi.fn() as unknown as typeof fetch,
      { stderr: (s) => err.push(s) }
    );

    expect(code).toBe(2);
    expect(err.join('\n')).toContain('does not exist');
  });

  it('runs private repositories in non-blocking advisory mode without pro_agency license and enforces blocking with pro_agency', async () => {
    const tmp = makeTempDir();
    const outputFile = path.join(tmp, 'github_output.txt');
    const eventFile = path.join(tmp, 'private_event.json');
    fs.writeFileSync(
      eventFile,
      JSON.stringify({ pull_request: { number: 99 }, repository: { private: true } }),
      'utf8'
    );

    const outFree: string[] = [];
    const errFree: string[] = [];
    const freeCode = await runAction(
      {
        GITHUB_WORKSPACE: monorepoRoot,
        GITHUB_REPOSITORY: 'acme/private-saas',
        GITHUB_OUTPUT: outputFile,
        GITHUB_EVENT_PATH: eventFile,
        INPUT_PATH: 'fixtures/vulnerable-saas',
        'INPUT_FAIL-ON': 'critical'
      },
      vi.fn() as unknown as typeof fetch,
      { stdout: (s) => outFree.push(s), stderr: (s) => errFree.push(s) }
    );

    expect(freeCode).toBe(0);
    expect(outFree.join('\n')).toContain('Private Repository Advisory Mode');
    expect(parseGithubOutputs(outputFile).mode).toBe('advisory');

    const outputPro = path.join(tmp, 'github_output_pro.txt');
    const proFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ ok: true, valid: true, status: 'granted', tier: 'pro_agency' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const proCode = await runAction(
      {
        GITHUB_WORKSPACE: monorepoRoot,
        GITHUB_REPOSITORY: 'acme/private-saas',
        GITHUB_OUTPUT: outputPro,
        GITHUB_EVENT_PATH: eventFile,
        INPUT_PATH: 'fixtures/vulnerable-saas',
        'INPUT_FAIL-ON': 'critical',
        'INPUT_LICENSE-KEY': 'SFPRO-VALID-TEAM-KEY'
      },
      proFetch as unknown as typeof fetch,
      { stdout: () => {} }
    );
    expect(proCode).toBe(1);
    expect(parseGithubOutputs(outputPro).mode).toBe('enforced');
  });
});
