import fs from 'node:fs';
import path from 'node:path';
import { PRODUCT_CONFIG, normalizePosixPath, type ScanFileInput } from '@jlj-lab/shipfuse-core';

const SKIP_DIRECTORIES = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.cloudflare',
  'coverage',
  '.venv',
  '__pycache__'
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.pdf',
  '.zip',
  '.vsix',
  '.wasm',
  '.woff',
  '.woff2',
  '.mp4',
  '.mp3',
  '.lock'
]);

const ALWAYS_INCLUDE_FILENAMES = new Set([
  '.gitignore',
  '.env',
  '.env.local',
  '.mcp.json',
  'mcp.json',
  '.cursorrules',
  'CLAUDE.md',
  'AGENTS.md'
]);

interface GitIgnoreRule {
  dirOnly: boolean;
  anchored: boolean;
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
  if (!fs.existsSync(gitignorePath)) {
    return [];
  }

  let raw = '';
  try {
    raw = fs.readFileSync(gitignorePath, 'utf8');
  } catch {
    return [];
  }

  const rules: GitIgnoreRule[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      continue;
    }

    const dirOnly = trimmed.endsWith('/');
    let clean = dirOnly ? trimmed.slice(0, -1) : trimmed;
    const anchored = clean.startsWith('/');
    if (anchored) {
      clean = clean.slice(1);
    }
    if (!clean) continue;

    const hasSlash = clean.includes('/');
    rules.push({
      dirOnly,
      anchored: anchored || hasSlash,
      regex: globToRegex(clean, anchored || hasSlash)
    });
  }

  return rules;
}

function isAlwaysIncludedFile(posixRelPath: string): boolean {
  const base = path.posix.basename(posixRelPath);
  if (ALWAYS_INCLUDE_FILENAMES.has(base)) {
    return true;
  }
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
    if (rule.dirOnly && !isDir) {
      continue;
    }
    if (rule.regex.test(posixRelPath)) {
      return true;
    }
  }
  return false;
}

function isBinaryExtension(fileName: string): boolean {
  const ext = path.posix.extname(fileName).toLowerCase();
  return BINARY_EXTENSIONS.has(ext);
}

/**
 * Recursively walks `rootDir` and returns deterministic POSIX-normalized `ScanFileInput[]`.
 * Always includes `.gitignore`, `.env`, `.env.local`, `.mcp.json`, `mcp.json`, `.cursorrules`,
 * `.cursor/rules/*`, `CLAUDE.md`, and `AGENTS.md` even if ignored in `.gitignore`.
 */
export function walkWorkspaceFiles(rootDir: string): ScanFileInput[] {
  const absRoot = path.resolve(rootDir);
  const gitIgnoreRules = parseGitIgnore(absRoot);
  const maxBytes = PRODUCT_CONFIG.quotas.maxFileSizeBytes;
  const results: ScanFileInput[] = [];

  function visit(currentAbsDir: string, relPosixDir: string): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentAbsDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }

      const fullPath = path.join(currentAbsDir, entry.name);
      const relPosix = normalizePosixPath(relPosixDir ? `${relPosixDir}/${entry.name}` : entry.name);

      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name)) {
          continue;
        }
        if (!isAlwaysTraversedDir(relPosix) && isIgnoredByGitIgnore(relPosix, true, gitIgnoreRules)) {
          continue;
        }
        visit(fullPath, relPosix);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const forceInclude = isAlwaysIncludedFile(relPosix);
      if (!forceInclude) {
        if (isBinaryExtension(entry.name)) {
          continue;
        }
        if (isIgnoredByGitIgnore(relPosix, false, gitIgnoreRules)) {
          continue;
        }
      }

      let stat: fs.Stats;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }

      if (stat.size > maxBytes) {
        continue;
      }

      let content: string;
      try {
        content = fs.readFileSync(fullPath, 'utf8');
      } catch {
        continue;
      }

      if (content.includes('\u0000')) {
        continue;
      }

      results.push({ path: relPosix, content });
    }
  }

  visit(absRoot, '');
  results.sort((a, b) => a.path.localeCompare(b.path));
  return results;
}
