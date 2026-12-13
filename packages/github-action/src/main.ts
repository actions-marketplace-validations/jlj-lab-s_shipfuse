import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PR_COMMENT_MARKER,
  PRODUCT_CONFIG,
  getLicenseVerifyUrl,
  hasPrivateCiGate,
  renderReceiptMarkdown,
  scanFiles,
  type Finding,
  type LicenseTier,
  type LicenseVerifyResponse,
  type Severity
} from '@jlj-lab/shipfuse-core';
import { walkWorkspaceFiles } from './fsWalker.js';

export type FailOnThreshold = 'critical' | 'high' | 'medium' | 'none';

export interface ActionIo {
  stdout?: (msg: string) => void;
  stderr?: (msg: string) => void;
}

const VALID_TIERS = new Set<LicenseTier>(['free', 'launch_pass', 'pro_agency']);
const VALID_FAIL_ON = new Set<FailOnThreshold>(['critical', 'high', 'medium', 'none']);

function readInput(env: Record<string, string | undefined>, kebabName: string): string {
  const hyphenKey = `INPUT_${kebabName.toUpperCase()}`;
  const underscoreKey = `INPUT_${kebabName.replace(/-/g, '_').toUpperCase()}`;
  return (env[hyphenKey] ?? env[underscoreKey] ?? '').trim();
}

function shouldFailThreshold(findings: readonly Finding[], failOn: FailOnThreshold): boolean {
  if (failOn === 'none') return false;
  const failing = new Set<Severity>(
    failOn === 'critical'
      ? ['CRITICAL']
      : failOn === 'high'
        ? ['CRITICAL', 'HIGH']
        : ['CRITICAL', 'HIGH', 'MEDIUM']
  );
  return findings.some((f) => failing.has(f.severity));
}

async function resolveLicenseTier(
  licenseKey: string,
  fetchImpl: typeof fetch,
  stderr: (msg: string) => void
): Promise<LicenseTier> {
  if (!licenseKey) {
    return 'free';
  }

  try {
    const res = await fetchImpl(getLicenseVerifyUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: licenseKey })
    });
    if (!res.ok) {
      stderr(`Warning: License verification returned HTTP ${res.status}; falling back to free tier.`);
      return 'free';
    }
    const data = (await res.json()) as Partial<LicenseVerifyResponse>;
    if (data.valid && data.tier && VALID_TIERS.has(data.tier)) {
      return data.tier;
    }
    stderr('Warning: Provided license key is invalid or revoked; falling back to free tier.');
    return 'free';
  } catch (err) {
    stderr(
      `Warning: Unable to verify license key (${err instanceof Error ? err.message : String(err)}); falling back to free tier.`
    );
    return 'free';
  }
}

function writeGithubOutputs(
  outputFile: string | undefined,
  values: Record<string, string | number>
): void {
  if (!outputFile?.trim()) return;
  const lines = Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.appendFileSync(outputFile, `${lines}\n`, 'utf8');
}

interface GithubEventMeta {
  prNumber: number | null;
  isPrivateRepo: boolean;
}

function readGithubEventMeta(eventPath: string | undefined): GithubEventMeta {
  if (!eventPath?.trim() || !fs.existsSync(eventPath)) {
    return { prNumber: null, isPrivateRepo: false };
  }
  try {
    const raw = fs.readFileSync(eventPath, 'utf8');
    const payload = JSON.parse(raw) as {
      pull_request?: { number?: unknown };
      repository?: { private?: unknown };
    };
    const num = payload.pull_request?.number;
    const prNumber = typeof num === 'number' && Number.isInteger(num) && num > 0 ? num : null;
    const isPrivateRepo = payload.repository?.private === true;
    return { prNumber, isPrivateRepo };
  } catch {
    return { prNumber: null, isPrivateRepo: false };
  }
}

interface GitHubIssueComment {
  id: number;
  body?: string;
}

async function upsertPrComment(params: {
  apiBase: string;
  repoSlug: string;
  prNumber: number;
  token: string;
  body: string;
  fetchImpl: typeof fetch;
}): Promise<void> {
  const { apiBase, repoSlug, prNumber, token, body, fetchImpl } = params;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'jlj-shipfuse-action',
    'Content-Type': 'application/json'
  };

  const listUrl = `${apiBase}/repos/${repoSlug}/issues/${prNumber}/comments?per_page=100`;
  const listRes = await fetchImpl(listUrl, { method: 'GET', headers });
  if (!listRes.ok) {
    throw new Error(`Failed to list PR comments (HTTP ${listRes.status})`);
  }

  const comments = (await listRes.json()) as GitHubIssueComment[];
  const existing = Array.isArray(comments)
    ? comments.find((c) => typeof c.body === 'string' && c.body.includes(PR_COMMENT_MARKER))
    : undefined;

  if (existing && typeof existing.id === 'number') {
    const patchUrl = `${apiBase}/repos/${repoSlug}/issues/comments/${existing.id}`;
    const patchRes = await fetchImpl(patchUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ body })
    });
    if (!patchRes.ok) {
      throw new Error(`Failed to update PR comment ${existing.id} (HTTP ${patchRes.status})`);
    }
    return;
  }

  const createUrl = `${apiBase}/repos/${repoSlug}/issues/${prNumber}/comments`;
  const createRes = await fetchImpl(createUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body })
  });
  if (!createRes.ok) {
    throw new Error(`Failed to create PR comment (HTTP ${createRes.status})`);
  }
}

export async function runAction(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  io: ActionIo = {}
): Promise<number> {
  const stdout = io.stdout ?? ((msg: string) => process.stdout.write(`${msg}\n`));
  const stderr = io.stderr ?? ((msg: string) => process.stderr.write(`${msg}\n`));

  const workspace = env.GITHUB_WORKSPACE || process.cwd();
  const rawInputPath = readInput(env, 'path') || '.';
  const targetDir = path.resolve(workspace, rawInputPath);

  if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
    stderr(`Error: Scan path does not exist or is not a directory: ${targetDir}`);
    return 2;
  }

  const failOnRaw = (readInput(env, 'fail-on') || 'critical').toLowerCase() as FailOnThreshold;
  if (!VALID_FAIL_ON.has(failOnRaw)) {
    stderr(`Error: Invalid fail-on value "${failOnRaw}". Expected critical|high|medium|none.`);
    return 2;
  }

  const licenseKey = readInput(env, 'license-key');
  const tier = await resolveLicenseTier(licenseKey, fetchImpl, stderr);
  const eventMeta = readGithubEventMeta(env.GITHUB_EVENT_PATH);
  const privateAdvisoryMode = eventMeta.isPrivateRepo && !hasPrivateCiGate(tier);

  const files = walkWorkspaceFiles(targetDir);
  const report = scanFiles(files, { tier });
  const baseMarkdown = renderReceiptMarkdown(report, {
    includeBadge: true,
    repoSlug: env.GITHUB_REPOSITORY || path.basename(targetDir)
  });

  const markdown = privateAdvisoryMode
    ? `${baseMarkdown}\n\n> **Private Repository Advisory Mode:** Public open-source repositories remain free forever. Enforcing CI merge blocks (\`fail-on: ${failOnRaw}\`) on private repositories requires **${PRODUCT_CONFIG.pricing.proAgency.name} (${PRODUCT_CONFIG.pricing.proAgency.billingLabel})** → ${PRODUCT_CONFIG.pricing.proAgency.checkoutUrl}\n`
    : baseMarkdown;

  writeGithubOutputs(env.GITHUB_OUTPUT, {
    score: report.score,
    verdict: report.verdict,
    'hourly-blast-usd': report.blastRadius.hourlyUsd,
    'findings-count': report.findings.length,
    mode: privateAdvisoryMode ? 'advisory' : 'enforced'
  });

  const commentPr = (readInput(env, 'comment-pr') || 'true').toLowerCase() !== 'false';
  const githubToken = readInput(env, 'github-token');
  const prNumber = eventMeta.prNumber;
  const repoSlug = env.GITHUB_REPOSITORY?.trim();

  if (commentPr && githubToken && prNumber !== null && repoSlug && repoSlug.includes('/')) {
    const apiBase = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
    try {
      await upsertPrComment({
        apiBase,
        repoSlug,
        prNumber,
        token: githubToken,
        body: markdown,
        fetchImpl
      });
    } catch (err) {
      stderr(
        `Warning: Unable to upsert PR comment: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  stdout(markdown);
  if (privateAdvisoryMode) {
    stderr(
      `ShipFuse Private Repository Advisory Mode: add a ${PRODUCT_CONFIG.pricing.proAgency.name} (${PRODUCT_CONFIG.pricing.proAgency.billingLabel}) license-key to enforce blocking CI exits on private repos.`
    );
    return 0;
  }
  return shouldFailThreshold(report.findings, failOnRaw) ? 1 : 0;
}

const isDirectExecution = (() => {
  try {
    if (!process.argv[1]) return false;
    return pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (isDirectExecution) {
  runAction(process.env)
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      process.stderr.write(`Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 2;
    });
}
