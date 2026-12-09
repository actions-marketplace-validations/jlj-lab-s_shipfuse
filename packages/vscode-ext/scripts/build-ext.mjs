/**
 * JLJ ShipFuse — Extension Bundler & VSIX Packager
 *
 * Step 1: Generates `media/icon.png` (128x128 RGBA PNG) via `scripts/generate-icon.mjs`.
 * Step 2: Bundles `src/extension.ts` -> `dist/extension.js` with `esbuild` (CJS, Node 20, external: vscode).
 * Step 3: When `--package` is passed, runs `npx.cmd vsce package --no-dependencies --out shipfuse-0.1.0.vsix`
 *         and verifies the output `.vsix` file exists and is non-empty.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { generateIconPng } from './generate-icon.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const coreDistEntry = path.resolve(extRoot, '../core/dist/index.js');
const iconPath = path.join(extRoot, 'media', 'icon.png');
const outfile = path.join(extRoot, 'dist', 'extension.js');

async function main() {
  // Step 1: Ensure deterministic 128x128 PNG icon exists
  const pngBuf = generateIconPng(iconPath);
  console.log(`[build-ext] Icon ready: ${iconPath} (${pngBuf.length} bytes)`);

  if (!fs.existsSync(coreDistEntry)) {
    throw new Error(`Missing @jlj-lab/shipfuse-core build output at ${coreDistEntry}`);
  }

  // Step 2: Bundle extension with esbuild
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  await esbuild.build({
    entryPoints: [path.join(extRoot, 'src', 'extension.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node20',
    outfile,
    external: ['vscode'],
    sourcemap: false,
    minify: false,
    alias: {
      '@jlj-lab/shipfuse-core': coreDistEntry
    },
    logLevel: 'info'
  });

  const bundledStat = fs.statSync(outfile);
  console.log(`[build-ext] Bundled: ${outfile} (${bundledStat.size} bytes)`);

  // Step 3: Package .vsix when --package flag is passed
  if (process.argv.includes('--package')) {
    const pkgJson = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));
    const vsixName = `${pkgJson.name}-${pkgJson.version}.vsix`;
    const vsixPath = path.join(extRoot, vsixName);

    const result =
      process.platform === 'win32'
        ? spawnSync(
            'cmd.exe',
            ['/d', '/s', '/c', 'npx.cmd', 'vsce', 'package', '--no-dependencies', '--out', vsixName],
            { cwd: extRoot, stdio: 'inherit' }
          )
        : spawnSync('npx', ['vsce', 'package', '--no-dependencies', '--out', vsixName], {
            cwd: extRoot,
            stdio: 'inherit'
          });

    if (result.error) {
      throw result.error;
    }
    if (result.status !== 0) {
      throw new Error(`vsce package exited with code ${result.status}`);
    }
    if (!fs.existsSync(vsixPath)) {
      throw new Error(`Expected VSIX not found at ${vsixPath}`);
    }

    const vsixStat = fs.statSync(vsixPath);
    if (vsixStat.size <= 0) {
      throw new Error(`VSIX file at ${vsixPath} is empty`);
    }

    console.log(`[build-ext] Packaged VSIX: ${vsixPath} (${vsixStat.size} bytes)`);
  }
}

main().catch((err) => {
  console.error('[build-ext] Build failed:', err);
  process.exit(1);
});
