/**
 * JLJ ShipFuse — Offline Workspace File Walker & Scanner
 *
 * Pure Node `fs` walker with ZERO network calls.
 * Respects `.gitignore` (100% parity with CLI & GitHub Action), size limits from SSoT
 * `PRODUCT_CONFIG.quotas.maxFileSizeBytes`, skips build artifacts and binary files,
 * and preserves dot-config files (.gitignore, .env*, .mcp.json, .cursorrules, .cursor/rules/*).
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  PRODUCT_CONFIG,
  normalizePosixPath,
  scanFiles,
  type LicenseTier,
  type ScanFileInput,
  type ScanReport
} from '@jlj-lab/shipfuse-core';

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.next',
  '.nuxt',
  '.cloudflare',
  '.turbo',
  '.vercel',
  '.svelte-kit',
  'build',
  'coverage',
  '.cache',
  '.venv',
  '__pycache__',
  'out'
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.tiff',
  '.avif',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.tgz',
  '.7z',
  '.rar',
  '.vsix',
  '.wasm',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.dat',
  '.db',
  '.sqlite',
  '.sqlite3',
  '.mp3',
  '.mp4',
  '.wav',
  '.ogg',
  '.webm',
  '.mov',
  '.avi',
  '.pyc',
  '.class',
  '.jar',
  '.o',
  '.a',
  '.lock'
]);

const ALWAYS_INCLUDE_FILES = new Set([
  '.gitignore',
  '.env',
  '.env.local',
  '.mcp.json',
  'mcp.json',
  '.cursorrules',
  'claude.md',
  'agents.md'
]);

interface GitIgnoreRule {
  dirOnly: boolean;
  regex: RegExp;
}

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function globToRegex(glob: string, anchored: boolean): RegExp {
  let pattern = '';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        pattern += '.*';
        i += 1;
      } else {
        pattern += '[^/]*';
      }
    } else if (ch === '?') {
      pattern += '[^/]';
    } else {
      pattern += escapeRegex(ch);
    }
  }
  const prefix = anchored ? '^' : '(?:^|/)';
  return new RegExp(`${prefix}${pattern}$`);
}

function parseGitIgnore(rootDir: string): GitIgnoreRule[] {
  const gitignorePath = path.join(rootDir, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return [];
  let raw = '';
  try {
    raw = fs.readFileSync(gitignorePath, 'utf8');
  } catch {
    return [];
  }
  const rules: GitIgnoreRule[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const dirOnly = trimmed.endsWith('/');
    let clean = dirOnly ? trimmed.slice(0, -1) : trimmed;
    const anchored = clean.startsWith('/');
    if (anchored) clean = clean.slice(1);
    if (!clean) continue;
    const hasSlash = clean.includes('/');
    rules.push({ dirOnly, regex: globToRegex(clean, anchored || hasSlash) });
  }
  return rules;
}

function isAlwaysIncluded(posixRelPath: string): boolean {
  const base = path.posix.basename(posixRelPath).toLowerCase();
  if (ALWAYS_INCLUDE_FILES.has(base) || base.startsWith('.env')) return true;
  return posixRelPath.startsWith('.cursor/rules/') || posixRelPath.includes('/.cursor/rules/');
}

function isAlwaysTraversedDir(posixRelDir: string): boolean {
  return (
    posixRelDir === '.cursor' ||
    posixRelDir === '.cursor/rules' ||
    posixRelDir.endsWith('/.cursor') ||
    posixRelDir.endsWith('/.cursor/rules')
  );
}

function isIgnoredByGitIgnore(posixRelPath: string, isDir: boolean, rules: readonly GitIgnoreRule[]): boolean {
  for (const rule of rules) {
    if (rule.dirOnly && !isDir) continue;
    if (rule.regex.test(posixRelPath)) return true;
  }
  return false;
}

function isBinaryBuffer(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 8192);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function shouldSkipBinaryExtension(fileName: string): boolean {
  const ext = path.extname(fileName.toLowerCase());
  return BINARY_EXTENSIONS.has(ext);
}

/**
 * Recursively collects workspace source/config files up to `maxFiles`.
 * Respects `.gitignore` while preserving .gitignore, .env*, .mcp.json, .cursorrules, and .cursor/rules/*.
 */
export function collectWorkspaceFiles(rootDir: string, maxFiles = 500): ScanFileInput[] {
  const absRoot = path.resolve(rootDir);
  if (!fs.existsSync(absRoot)) {
    return [];
  }

  const gitIgnoreRules = parseGitIgnore(absRoot);
  const maxBytes = PRODUCT_CONFIG.quotas.maxFileSizeBytes;
  const results: ScanFileInput[] = [];
  const queue: string[] = [absRoot];

  while (queue.length > 0 && results.length < maxFiles) {
    const currentDir = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      continue;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (results.length >= maxFiles) break;

      const fullPath = path.join(currentDir, entry.name);
      if (entry.isSymbolicLink()) continue;

      const relPosix = normalizePosixPath(path.relative(absRoot, fullPath));

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        if (!isAlwaysTraversedDir(relPosix) && isIgnoredByGitIgnore(relPosix, true, gitIgnoreRules)) {
          continue;
        }
        queue.push(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;

      const forceInclude = isAlwaysIncluded(relPosix);
      if (!forceInclude) {
        if (shouldSkipBinaryExtension(entry.name)) continue;
        if (isIgnoredByGitIgnore(relPosix, false, gitIgnoreRules)) continue;
      }

      let stat: fs.Stats;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }

      if (stat.size > maxBytes) continue;

      let raw: Buffer;
      try {
        raw = fs.readFileSync(fullPath);
      } catch {
        continue;
      }

      if (isBinaryBuffer(raw)) continue;

      results.push({
        path: relPosix,
        content: raw.toString('utf8')
      });
    }
  }

  return results.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Runs a 100% offline workspace scan against @jlj-lab/shipfuse-core.
 */
export function scanWorkspaceDir(
  rootDir: string,
  tier: LicenseTier = 'free',
  maxFiles = 500
): ScanReport {
  const files = collectWorkspaceFiles(rootDir, maxFiles);
  return scanFiles(files, { tier });
}
