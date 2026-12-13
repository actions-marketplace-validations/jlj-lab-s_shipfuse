import { bindings, defineConfig, defineWorker } from 'cf/config';

export default defineConfig({
  accountId: '882fdc61dbabd6307fd047009bec125d',
  worker: defineWorker({
    name: 'shipfuse',
    compatibilityDate: '2026-12-09',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: './src/worker.ts',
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
      ASSETS: bindings.assets(),
      POLAR_ORGANIZATION_ID: bindings.text('3b3e67e8-139e-4725-b8ca-f55d99b4f525'),
      TELEMETRY_KV: bindings.kv('2fc73040cacd4243b7c366cdfe313076')
    }
  })
});
