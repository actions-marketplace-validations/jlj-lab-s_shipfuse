import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import {
  cleanBuildOutputDir,
  getWorkerBundleDir,
  writeAssets,
  writeRootConfig,
  writeWorkerConfig
} from '@cloudflare/build-output-utils';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.resolve(rootDir, 'dist');

async function main() {
  await cleanBuildOutputDir(rootDir);

  const bundleDir = getWorkerBundleDir(rootDir);
  fs.mkdirSync(bundleDir, { recursive: true });

  const bundle = esbuild.buildSync({
    entryPoints: [path.join(rootDir, 'src', 'worker.ts')],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    conditions: ['workerd', 'worker', 'browser', 'module'],
    target: 'es2022',
    external: ['node:crypto', 'node:buffer'],
    outfile: path.join(bundleDir, 'worker.mjs')
  });

  if (bundle.errors.length > 0) {
    console.error(bundle.errors);
    process.exit(1);
  }

  await writeAssets({
    root: rootDir,
    sourceDirectory: distDir
  });

  await writeRootConfig({
    root: rootDir,
    settings: {
      accountId: '882fdc61dbabd6307fd047009bec125d'
    },
    buildContext: {
      isPreview: false,
      mode: 'production'
    },
    producer: {
      name: 'jlj-lab-esbuild',
      version: '2.0.0'
    }
  });

  await writeWorkerConfig({
    root: rootDir,
    config: {
      name: 'shipfuse',
      compatibilityDate: '2026-12-09',
      compatibilityFlags: ['nodejs_compat'],
      workersDev: true,
      previewUrls: false,
      observability: {
        enabled: true,
        traces: {
          enabled: true
        }
      },
      assets: {
        htmlHandling: 'auto-trailing-slash',
        notFoundHandling: 'none',
        runWorkerFirst: [
          '/',
          '/api/*',
          '/mcp',
          '/.well-known/*',
          '/openapi.json',
          '/llms.txt',
          '/tools/*',
          '/rules/*',
          '/terms/*',
          '/privacy/*'
        ]
      },
      env: {
        ASSETS: { type: 'assets' },
        POLAR_ORGANIZATION_ID: {
          type: 'text',
          value: '3b3e67e8-139e-4725-b8ca-f55d99b4f525'
        },
        TELEMETRY_KV: {
          type: 'kv',
          id: '2fc73040cacd4243b7c366cdfe313076'
        }
      }
    },
    manifest: {
      type: 'complete',
      mainModule: 'worker.mjs',
      modules: {
        'worker.mjs': { type: 'esm' }
      }
    }
  });

  const workerSize = fs.statSync(path.join(bundleDir, 'worker.mjs')).size;
  console.log(`[OK] Official Cloudflare Build Output v1 written (.cloudflare/output/v1): worker=${workerSize} bytes`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
