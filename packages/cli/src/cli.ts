import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PRODUCT_CONFIG,
  buildUpgradeMessage,
  formatCursorRulesForTier,
  formatFixPlanMarkdown,
  formatFixPromptsBundle,
  generateCursorRules,
  getPortalUrl,
  hasAgencyFeatures,
  hasCursorRulesGenerator,
  hasDossierExport,
  renderReceiptHtml,
  renderReceiptMarkdown,
  renderReceiptTerminal,
  scanFiles,
  type Finding,
  type LicenseTier,
  type ScanReport,
  type Severity
} from '@jlj-lab/shipfuse-core';
import { walkWorkspaceFiles } from './fsWalker.js';
import { activateLicense, clearStoredLicense, readStoredLicense } from './license.js';
import { startStdioMcpServer } from './mcpServer.js';

export type FailOnThreshold = 'critical' | 'high' | 'medium' | 'none';
export type OutputFormat = 'terminal' | 'markdown' | 'html' | 'json';

export interface CliDeps {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  stdout?: (msg: string) => void;
  stderr?: (msg: string) => void;
}

const KNOWN_COMMANDS = new Set([
  'scan',
  'fix-prompts',
  'fix-plan',
  'mcp',
  'init-hook',
  'generate-rules',
  'report',
  'login',
  'logout',
  'help',
  'version'
]);

const VALID_TIERS = new Set<LicenseTier>(['free', 'launch_pass', 'pro_agency']);
const VALID_FAIL_ON = new Set<FailOnThreshold>(['critical', 'high', 'medium', 'none']);
const VALID_FORMATS = new Set<OutputFormat>(['terminal', 'markdown', 'html', 'json']);

const TIER_RANK: Record<LicenseTier, number> = {
  free: 0,
  launch_pass: 1,
  pro_agency: 2
};

interface ParsedArgs {
  command: string;
  positional: string[];
  json: boolean;
  format: OutputFormat;
  formatExplicit: boolean;
  out?: string;
  noColor: boolean;
  failOn: FailOnThreshold;
  requestedTier?: LicenseTier;
  brand?: string;
  force: boolean;
  preview: boolean;
  verifyLicense: boolean;
  help: boolean;
  version: boolean;
  error?: string;
}

function parseArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = {
    command: 'scan',
    positional: [],
    json: false,
    format: 'terminal',
    formatExplicit: false,
    noColor: false,
    failOn: 'critical',
    force: false,
    preview: false,
    verifyLicense: false,
    help: false,
    version: false
  };

  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
      continue;
    }
    if (arg === '--version' || arg === '-v') {
      parsed.version = true;
      continue;
    }
    if (arg === '--json') {
      parsed.json = true;
      parsed.format = 'json';
      parsed.formatExplicit = true;
      continue;
    }
    if (arg === '--no-color') {
      parsed.noColor = true;
      continue;
    }
    if (arg === '--force') {
      parsed.force = true;
      continue;
    }
    if (arg === '--preview') {
      parsed.preview = true;
      continue;
    }
    if (arg === '--verify-license') {
      parsed.verifyLicense = true;
      continue;
    }

    const readValue = (prefix: string): string | undefined => {
      if (arg.startsWith(`${prefix}=`)) {
        return arg.slice(prefix.length + 1);
      }
      if (arg === prefix) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('-')) {
          parsed.error = `Missing value for ${prefix}`;
          return undefined;
        }
        i += 1;
        return next;
      }
      return undefined;
    };

    if (arg === '--format' || arg.startsWith('--format=')) {
      const val = readValue('--format')?.toLowerCase() as OutputFormat | undefined;
      if (val && VALID_FORMATS.has(val)) {
        parsed.format = val;
        parsed.formatExplicit = true;
        if (val === 'json') parsed.json = true;
      } else if (!parsed.error) {
        parsed.error = `Invalid --format value. Expected terminal|markdown|html|json.`;
      }
      continue;
    }

    if (arg === '--out' || arg.startsWith('--out=')) {
      const val = readValue('--out');
      if (val !== undefined) {
        parsed.out = val;
      }
      continue;
    }

    if (arg === '--fail-on' || arg.startsWith('--fail-on=')) {
      const val = readValue('--fail-on')?.toLowerCase() as FailOnThreshold | undefined;
      if (val && VALID_FAIL_ON.has(val)) {
        parsed.failOn = val;
      } else if (!parsed.error) {
        parsed.error = `Invalid --fail-on value. Expected critical|high|medium|none.`;
      }
      continue;
    }

    if (arg === '--tier' || arg.startsWith('--tier=')) {
      const val = readValue('--tier')?.toLowerCase() as LicenseTier | undefined;
      if (val && VALID_TIERS.has(val)) {
        parsed.requestedTier = val;
      } else if (!parsed.error) {
        parsed.error = `Invalid --tier value. Expected free|launch_pass|pro_agency.`;
      }
      continue;
    }

    if (arg === '--brand' || arg.startsWith('--brand=')) {
      const val = readValue('--brand');
      if (val !== undefined) {
        parsed.brand = val;
      }
      continue;
    }

    if (arg.startsWith('-')) {
      parsed.error = `Unknown option: ${arg}`;
      continue;
    }

    positionals.push(arg);
  }

  if (positionals.length > 0 && KNOWN_COMMANDS.has(positionals[0])) {
    parsed.command = positionals[0];
    parsed.positional = positionals.slice(1);
  } else {
    parsed.command = 'scan';
    parsed.positional = positionals;
  }

  return parsed;
}

function buildHelpText(): string {
  const { name, version, npmPackage } = PRODUCT_CONFIG.product;
  const { free, launchPass, proAgency } = PRODUCT_CONFIG.pricing;
  return [
    `${name} v${version} — Pre-Launch Circuit Breaker for AI-Built Apps`,
    '',
    'Usage:',
    `  npx ${npmPackage} [scan] [dir] [options]`,
    `  npx ${npmPackage} fix-prompts [dir] [--out=<path>]`,
    `  npx ${npmPackage} fix-plan [dir] [--out=shipfuse-fix-plan.md]`,
    `  npx ${npmPackage} mcp`,
    `  npx ${npmPackage} init-hook [dir] [--force]`,
    `  npx ${npmPackage} generate-rules [dir] [--preview] [--force]`,
    `  npx ${npmPackage} report [dir] [--out=shipfuse-dossier.html] [--brand=<name>]`,
    `  npx ${npmPackage} login <license-key>`,
    `  npx ${npmPackage} logout`,
    '',
    'Scan Options:',
    '  --json                               Emit ScanReport JSON (schemaVersion 1.0.0)',
    '  --format=terminal|markdown|html      Output format (default: terminal)',
    '  --out=<path>                         Write output to file',
    '  --no-color                           Disable ANSI colors',
    '  --fail-on=critical|high|medium|none  Exit 1 threshold (default: critical)',
    '  --brand=<name>                       White-label agency brand (Pro / Agency tier)',
    '  -h, --help                           Show this help message',
    '  -v, --version                        Print CLI version',
    '',
    'Plans & Zero-Telemetry Guarantee:',
    `  • ${free.name}: ${free.billingLabel} (100% offline local scan, ${free.freeFixPrompts} free Fix Prompt)`,
    `  • ${launchPass.name}: ${launchPass.billingLabel} -> ${launchPass.checkoutUrl}`,
    `  • ${proAgency.name}: ${proAgency.billingLabel} -> ${proAgency.checkoutUrl}`,
    `  • Portal: ${getPortalUrl('/')}`
  ].join('\n');
}

function buildFeatureUpgradeText(featureName: string): string {
  const { launchPass, proAgency, free } = PRODUCT_CONFIG.pricing;
  return [
    `[${PRODUCT_CONFIG.product.name} — ${featureName} requires ${launchPass.name} or ${proAgency.name}]`,
    `Currently on: ${free.name} (${free.billingLabel}).`,
    `Upgrade to unlock unlimited Fix Prompts, .cursor/rules/shipfuse.mdc, CLAUDE.md, and HTML/PDF Launch-Ready Dossiers:`,
    `- ${launchPass.name} (${launchPass.billingLabel}): ${launchPass.checkoutUrl}`,
    `- ${proAgency.name} (${proAgency.billingLabel}): ${proAgency.checkoutUrl}`,
    `Already have a key? Run: npx ${PRODUCT_CONFIG.product.npmPackage} login <license-key>`
  ].join('\n');
}

function resolveEffectiveTier(
  parsed: ParsedArgs,
  env: NodeJS.ProcessEnv,
  stderr: (msg: string) => void
): LicenseTier {
  const testTierRaw = env.SHIPFUSE_TEST_TIER?.trim() as LicenseTier | undefined;
  const testTier = testTierRaw && VALID_TIERS.has(testTierRaw) ? testTierRaw : undefined;

  if (testTier) {
    return parsed.requestedTier ?? testTier;
  }

  const stored = readStoredLicense(env);
  if (!parsed.requestedTier) {
    return stored.tier;
  }

  if (TIER_RANK[parsed.requestedTier] <= TIER_RANK[stored.tier]) {
    return parsed.requestedTier;
  }

  stderr(
    `Ignoring --tier=${parsed.requestedTier} without an active license. Run \`shipfuse login <key>\` first.`
  );
  return stored.tier;
}

function shouldFailThreshold(findings: readonly Finding[], failOn: FailOnThreshold): boolean {
  if (failOn === 'none') return false;
  const failingSeverities = new Set<Severity>(
    failOn === 'critical'
      ? ['CRITICAL']
      : failOn === 'high'
        ? ['CRITICAL', 'HIGH']
        : ['CRITICAL', 'HIGH', 'MEDIUM']
  );
  return findings.some((f) => failingSeverities.has(f.severity));
}

function resolveTargetDirectory(rawDir: string | undefined, cwd: string): string | null {
  const target = path.resolve(cwd, rawDir ?? '.');
  if (!fs.existsSync(target)) {
    return null;
  }
  try {
    if (!fs.statSync(target).isDirectory()) {
      return null;
    }
  } catch {
    return null;
  }
  return target;
}

function writeTextFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function runLocalScan(targetDir: string, tier: LicenseTier): ScanReport {
  const files = walkWorkspaceFiles(targetDir);
  return scanFiles(files, { tier });
}

export async function runCli(argv: string[], deps: CliDeps = {}): Promise<number> {
  const cwd = deps.cwd ?? process.cwd();
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetch ?? fetch;
  const stdout = deps.stdout ?? ((msg: string) => process.stdout.write(`${msg}\n`));
  const stderr = deps.stderr ?? ((msg: string) => process.stderr.write(`${msg}\n`));

  const parsed = parseArgs(argv);
  if (parsed.error) {
    stderr(`Error: ${parsed.error}`);
    return 2;
  }

  if (parsed.version || parsed.command === 'version') {
    stdout(`${PRODUCT_CONFIG.product.npmPackage} v${PRODUCT_CONFIG.product.version}`);
    return 0;
  }

  if (parsed.help || parsed.command === 'help') {
    stdout(buildHelpText());
    return 0;
  }

  if (parsed.command === 'login') {
    const key = parsed.positional[0]?.trim();
    if (!key) {
      stderr(`Usage: npx ${PRODUCT_CONFIG.product.npmPackage} login <license-key>`);
      return 2;
    }
    try {
      const res = await activateLicense(key, fetchImpl, env);
      if (res.valid) {
        stdout(
          `${PRODUCT_CONFIG.product.name} license activated (tier: ${res.tier}${res.productName ? ` · ${res.productName}` : ''}).`
        );
        return 0;
      }
      stderr(`License verification failed (status: ${res.status}).`);
      return 1;
    } catch (err) {
      stderr(`License verification request failed: ${err instanceof Error ? err.message : String(err)}`);
      return 1;
    }
  }

  if (parsed.command === 'logout') {
    const removed = clearStoredLicense(env);
    stdout(removed ? 'Local license removed. Reverted to free tier.' : 'No stored license found.');
    return 0;
  }

  if (parsed.command === 'mcp') {
    return startStdioMcpServer({ cwd, env, fetch: fetchImpl });
  }

  if (parsed.verifyLicense) {
    const stored = readStoredLicense(env);
    if (stored.key) {
      try {
        await activateLicense(stored.key, fetchImpl, env);
      } catch {
        // Best-effort re-verification when explicitly requested
      }
    }
  }

  const targetDir = resolveTargetDirectory(parsed.positional[0], cwd);
  if (!targetDir) {
    stderr(`Error: Target directory does not exist or is not a directory: ${parsed.positional[0] ?? '.'}`);
    return 2;
  }

  const tier = resolveEffectiveTier(parsed, env, stderr);
  const projectName = path.basename(targetDir) || PRODUCT_CONFIG.product.shortName;

  if (parsed.command === 'init-hook') {
    const hooksDir = path.join(targetDir, '.git', 'hooks');
    const hookPath = path.join(hooksDir, 'pre-commit');
    const marker = '# jlj-shipfuse-hook';

    if (fs.existsSync(hookPath)) {
      const existing = fs.readFileSync(hookPath, 'utf8');
      if (!existing.includes(marker) && !parsed.force) {
        stderr(`Refusing to overwrite existing pre-commit hook at ${hookPath} without --force.`);
        return 1;
      }
    }

    fs.mkdirSync(hooksDir, { recursive: true });
    const hookScript = [
      '#!/bin/sh',
      marker,
      `npx ${PRODUCT_CONFIG.product.npmPackage} scan . --fail-on=critical`,
      ''
    ].join('\n');
    fs.writeFileSync(hookPath, hookScript, { encoding: 'utf8', mode: 0o755 });
    stdout(`Installed ShipFuse pre-commit hook at ${hookPath}`);
    return 0;
  }

  if (parsed.command === 'generate-rules') {
    const report = runLocalScan(targetDir, tier);
    const rules = generateCursorRules(report);

    if (!hasCursorRulesGenerator(tier)) {
      if (parsed.preview) {
        const preview = formatCursorRulesForTier(rules, 'free');
        stdout('--- .cursor/rules/shipfuse.mdc (preview) ---');
        stdout(preview.cursorMdc);
        stdout('\n--- CLAUDE.md (preview) ---');
        stdout(preview.claudeMd);
        stdout(`\n${buildUpgradeMessage('CURSOR-RULES')}`);
        return 0;
      }
      stderr(buildFeatureUpgradeText('generate-rules'));
      return 1;
    }

    const cursorPath = path.join(targetDir, '.cursor', 'rules', 'shipfuse.mdc');
    const claudePath = path.join(targetDir, 'CLAUDE.md');

    for (const filePath of [cursorPath, claudePath]) {
      if (fs.existsSync(filePath) && !parsed.force) {
        const current = fs.readFileSync(filePath, 'utf8');
        if (!current.includes(PRODUCT_CONFIG.product.name)) {
          stderr(`Refusing to overwrite existing ${filePath} without --force.`);
          return 1;
        }
      }
    }

    writeTextFile(cursorPath, `${rules.cursorMdc}\n`);
    writeTextFile(claudePath, `${rules.claudeMd}\n`);
    stdout(`Generated ${cursorPath} and ${claudePath} (stack: ${rules.detectedStack.join(', ') || 'general'}).`);
    return 0;
  }

  if (parsed.command === 'report') {
    if (!hasDossierExport(tier)) {
      stderr(buildFeatureUpgradeText('HTML/PDF Audit Dossier'));
      return 1;
    }

    const report = runLocalScan(targetDir, tier);
    const whiteLabel =
      parsed.brand && hasAgencyFeatures(tier) ? { brandName: parsed.brand } : undefined;
    const html = renderReceiptHtml(report, { projectName, whiteLabel });
    const outPath = path.resolve(cwd, parsed.out ?? 'shipfuse-dossier.html');
    writeTextFile(outPath, html);
    stdout(`Wrote Launch-Ready Audit Dossier to ${outPath}`);
    return 0;
  }

  if (parsed.command === 'fix-prompts') {
    const report = runLocalScan(targetDir, tier);
    const bundle = formatFixPromptsBundle(report);
    if (parsed.out) {
      const outPath = path.resolve(cwd, parsed.out);
      writeTextFile(outPath, bundle);
      stdout(`Wrote Fix Prompts bundle to ${outPath}`);
    } else {
      stdout(bundle);
    }
    return 0;
  }

  if (parsed.command === 'fix-plan') {
    const report = runLocalScan(targetDir, tier);
    const plan = formatFixPlanMarkdown(report, projectName);
    if (parsed.out) {
      const outPath = path.resolve(cwd, parsed.out);
      writeTextFile(outPath, plan);
      stdout(`Wrote Prioritized Fix Plan to ${outPath}`);
    } else {
      stdout(plan);
    }
    return 0;
  }

  // Default: `scan`
  const report = runLocalScan(targetDir, tier);
  const effectiveFormat: OutputFormat = parsed.json ? 'json' : parsed.format;
  const whiteLabel =
    parsed.brand && hasAgencyFeatures(tier) ? { brandName: parsed.brand } : undefined;

  let output = '';
  if (effectiveFormat === 'json') {
    output = JSON.stringify(report, null, 2);
  } else if (effectiveFormat === 'markdown') {
    output = renderReceiptMarkdown(report, { projectName, includeBadge: true });
  } else if (effectiveFormat === 'html') {
    output = renderReceiptHtml(report, { projectName, whiteLabel });
  } else {
    output = renderReceiptTerminal(report, {
      color: !parsed.noColor && !env.NO_COLOR,
      projectName
    });
  }

  if (parsed.out) {
    const outPath = path.resolve(cwd, parsed.out);
    writeTextFile(outPath, output);
    stdout(`Wrote ${effectiveFormat} scan output to ${outPath}`);
  } else {
    stdout(output);
  }

  return shouldFailThreshold(report.findings, parsed.failOn) ? 1 : 0;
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
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      process.stderr.write(`Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 2;
    });
}
