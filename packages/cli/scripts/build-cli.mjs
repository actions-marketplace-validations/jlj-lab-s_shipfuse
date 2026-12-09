import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const entry = path.join(pkgRoot, 'src', 'cli.ts');
const outfile = path.join(pkgRoot, 'dist', 'cli.js');

fs.mkdirSync(path.dirname(outfile), { recursive: true });

await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  minify: false,
  sourcemap: false,
  banner: {
    js: '#!/usr/bin/env node'
  },
  logLevel: 'info'
});

try {
  fs.chmodSync(outfile, 0o755);
} catch {
  // Windows ignores POSIX mode bits cleanly
}
