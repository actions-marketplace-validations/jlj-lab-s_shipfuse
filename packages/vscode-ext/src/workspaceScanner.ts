/**
 * JLJ ShipFuse — Offline Workspace File Walker & Scanner
 *
 * Pure Node `fs` walker with ZERO network calls.
 * Respects size limits from SSoT `PRODUCT_CONFIG.quotas.maxFileSizeBytes`, skips build artifacts
 * and binary files, and preserves dot-config files (.gitignore, .env*, .mcp.json, .cursorrules).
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
  '.cloudflare',
  '.turbo',
  '.vercel',
  '.svelte-kit',
  'build',
  'coverage',
  '.cache',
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
  '.a'
]);

function isBinaryBuffer(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 8192);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function shouldSkipFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (
    lower === '.gitignore' ||
    lower === '.mcp.json' ||
    lower === 'mcp.json' ||
    lower === '.cursorrules' ||
    lower.startsWith('.env')
  ) {
    return false;
  }
  const ext = path.extname(lower);
  if (BINARY_EXTENSIONS.has(ext)) {
    return true;
  }
  return false;
}

/**
 * Recursively collects workspace source/config files up to `maxFiles`.
 * Preserves .gitignore, .env*, .mcp.json, .cursorrules, and .cursor/rules/*.
 */
export function collectWorkspaceFiles(rootDir: string, maxFiles = 500): ScanFileInput[] {
  const absRoot = path.resolve(rootDir);
  if (!fs.existsSync(absRoot)) {
    return [];
  }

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

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        queue.push(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (shouldSkipFileName(entry.name)) continue;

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

      const relPath = normalizePosixPath(path.relative(absRoot, fullPath));
      results.push({
        path: relPath,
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
