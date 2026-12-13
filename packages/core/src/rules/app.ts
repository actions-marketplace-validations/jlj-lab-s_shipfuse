/**
 * JLJ ShipFuse — Pack 4: App Auth, Client Bundles & Agent Config Fuses (APP-001..APP-010)
 *
 * Pure ES2022 TypeScript. Zero external runtime dependencies.
 * Every snippet is passed through redactSnippet() before leaving any rule.
 */

import { redactSnippet } from '../redaction.js';
import type { Finding, RuleContext, RuleDefinition, ScanFileInput } from '../types.js';

function getLineNumber(content: string, index: number): number {
  if (index <= 0) return 1;
  let line = 1;
  const limit = Math.min(index, content.length);
  for (let i = 0; i < limit; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function getSnippetAtLine(content: string, line: number, spanLines = 1): string {
  const lines = content.split(/\r?\n/);
  const start = Math.max(0, line - 1);
  const end = Math.min(lines.length, start + spanLines);
  return redactSnippet(lines.slice(start, end).join('\n'));
}

function isTsJsFile(file: ScanFileInput): boolean {
  return /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i.test(file.path);
}

function isTestFile(path: string): boolean {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path);
}

function isAgentConfigFile(path: string): boolean {
  const p = path.toLowerCase();
  const base = p.split('/').pop() ?? '';
  return (
    base === '.cursorrules' ||
    base === 'claude.md' ||
    base === 'agents.md' ||
    base === '.mcp.json' ||
    base === 'mcp.json' ||
    p.includes('.cursor/rules/')
  );
}

function isMcpConfigFile(path: string): boolean {
  const base = (path.split('/').pop() ?? '').toLowerCase();
  return base === '.mcp.json' || base === 'mcp.json';
}

function findCodeLinesWithoutComments(content: string): Array<{ line: number; text: string }> {
  const lines = content.split(/\r?\n/);
  const result: Array<{ line: number; text: string }> = [];
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (inBlockComment) {
      if (trimmed.includes('*/')) inBlockComment = false;
      continue;
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlockComment = true;
      continue;
    }
    if (trimmed.startsWith('//')) continue;
    result.push({ line: i + 1, text: raw });
  }
  return result;
}

function decodeBase64Url(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  if (typeof atob === 'function') {
    try {
      return atob(padded);
    } catch {
      return '';
    }
  }
  // Pure ES2022 fallback if atob is unavailable
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let bits = 0;
  let bitCount = 0;
  let out = '';
  for (let i = 0; i < padded.length; i++) {
    const ch = padded[i];
    if (ch === '=') break;
    const val = alphabet.indexOf(ch);
    if (val < 0) continue;
    bits = (bits << 6) | val;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      out += String.fromCharCode((bits >> bitCount) & 0xff);
    }
  }
  return out;
}

function isServiceRoleJwt(jwt: string): boolean {
  const parts = jwt.split('.');
  if (parts.length !== 3) return false;
  const decoded = decodeBase64Url(parts[1]);
  return /"role"\s*:\s*"service_role"|service_role/i.test(decoded);
}

const APP_001: RuleDefinition = {
  id: 'APP-001',
  category: 'APP',
  severity: 'CRITICAL',
  title: 'Unauthenticated Next.js Server Action Mutation',
  docsAnchor: '#rule-APP-001',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const mutationRegex =
      /(\.(?:insert|update|delete|upsert)\s*\(|\bprisma\.[A-Za-z0-9_]+\.(?:create|createMany|update|updateMany|delete|deleteMany|upsert|\$executeRaw)|\bstripe\.[A-Za-z0-9_.]+\.(?:create|update|del|cancel)\s*\()/;
    const authCheckRegex =
      /\b(getUser|auth\s*\(|getServerSession|currentUser|requireUser|verifyJwt|requireAuth|getSessionUser)\b/;

    for (const file of ctx.files) {
      if (!isTsJsFile(file) || isTestFile(file.path)) continue;
      if (!/['"]use server['"]/.test(file.content)) continue;
      if (authCheckRegex.test(file.content)) continue;

      const codeLines = findCodeLinesWithoutComments(file.content);
      for (const { line, text } of codeLines) {
        if (!mutationRegex.test(text)) continue;

        findings.push({
          ruleId: 'APP-001',
          category: 'APP',
          severity: 'CRITICAL',
          title: 'Unauthenticated Next.js Server Action Mutation',
          message: `Server Action in ${file.path} performs a database or billing mutation without checking the caller's session or identity. Anyone can invoke the Server Action endpoint directly.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Add an authentication and ownership check (e.g. await supabase.auth.getUser() or await auth()) at the start of the Server Action in ${file.path} before running any DB or Stripe mutation.`,
          patchSnippet: [
            `const { data: { user } } = await supabase.auth.getUser();`,
            `if (!user) throw new Error('Unauthorized');`
          ].join('\n'),
          docsAnchor: '#rule-APP-001'
        });
        break;
      }
    }
    return findings;
  }
};

const APP_002: RuleDefinition = {
  id: 'APP-002',
  category: 'APP',
  severity: 'CRITICAL',
  title: 'Hardcoded Secret Token or Privileged Credential in Source/Env',
  docsAnchor: '#rule-APP-002',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const directSecretPatterns: readonly RegExp[] = [
      /\bsk_live_[A-Za-z0-9]{12,}\b/,
      /\bsk-proj-[A-Za-z0-9_-]{16,}\b/,
      /\bsk-ant-[A-Za-z0-9_-]{16,}\b/,
      /\bAIza[A-Za-z0-9_-]{24,}\b/,
      /\bghp_[A-Za-z0-9_]{16,}\b/,
      /\bre_(?=[A-Za-z0-9_]*[A-Z0-9])[A-Za-z0-9_-]{16,}\b/
    ];
    const dbUriRegex = /\b(?:postgres(?:ql)?|mongodb\+srv):\/\/([^:\s'"`/@]+):([^@\s'"`/]+)@([^:/\s'"`]+)/i;
    const jwtRegex = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

    for (const file of ctx.files) {
      if (isAgentConfigFile(file.path) || isTestFile(file.path)) continue;
      const lines = file.content.split(/\r?\n/);

      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        const trimmed = lineText.trim();
        if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;

        let matched = directSecretPatterns.some((rx) => rx.test(lineText));

        if (!matched) {
          const dbMatch = dbUriRegex.exec(lineText);
          if (dbMatch) {
            const pass = dbMatch[2];
            const host = (dbMatch[3] || '').toLowerCase();
            const isEnvFile = /(?:^|\/)\.env(?:\.[^/]+)?$/i.test(file.path);
            const isLocalHost = host === 'localhost' || host === '127.0.0.1';
            const isDocHost =
              !isEnvFile &&
              (host === 'example.com' ||
                host.endsWith('.example.com') ||
                host === 'example.org' ||
                host.endsWith('.example.org'));
            if (!isLocalHost && !isDocHost && !/^(?:\$\{|<|YOUR_|REPLACE_|changeme|example)/i.test(pass)) {
              matched = true;
            }
          }
        }

        if (!matched) {
          jwtRegex.lastIndex = 0;
          let jm: RegExpExecArray | null;
          while ((jm = jwtRegex.exec(lineText)) !== null) {
            if (isServiceRoleJwt(jm[0])) {
              matched = true;
              break;
            }
          }
        }

        if (!matched) continue;

        const isPublicEnvVar = /\b(?:NEXT_PUBLIC|VITE|PUBLIC)_[A-Z0-9_]+/.test(lineText);
        findings.push({
          ruleId: 'APP-002',
          category: 'APP',
          severity: 'CRITICAL',
          title: isPublicEnvVar
            ? 'Secret Credential Exposed in Public Client Env Variable'
            : 'Hardcoded Secret Token or Privileged Credential',
          message: isPublicEnvVar
            ? `${file.path} stores a live secret inside a NEXT_PUBLIC_/VITE_/PUBLIC_ variable, shipping it in plaintext into the browser JS bundle.`
            : `${file.path} contains a hardcoded live API key, database credential, or service_role JWT.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lineText),
          fixPrompt: `Remove the hardcoded secret from ${file.path}, rotate the exposed credential immediately, and load it exclusively from server-side environment variables without NEXT_PUBLIC_/VITE_/PUBLIC_ prefixes.`,
          patchSnippet: `// Read secret server-side only (never NEXT_PUBLIC_* / VITE_*):\nconst apiKey = process.env.SECRET_API_KEY!;`,
          docsAnchor: '#rule-APP-002'
        });
      }
    }
    return findings;
  }
};

const APP_003: RuleDefinition = {
  id: 'APP-003',
  category: 'APP',
  severity: 'HIGH',
  title: '.env / .env.local Not Ignored by .gitignore',
  docsAnchor: '#rule-APP-003',
  evaluate(ctx: RuleContext): Finding[] {
    const envFiles = ctx.files.filter((f) => {
      const base = (f.path.split('/').pop() ?? '').toLowerCase();
      return base === '.env' || base === '.env.local';
    });
    if (envFiles.length === 0) return [];

    const gitignore = ctx.files.find((f) => f.path.toLowerCase() === '.gitignore') ??
      ctx.files.find((f) => f.path.toLowerCase().endsWith('/.gitignore'));

    const rules = gitignore
      ? gitignore.content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('!'))
      : [];

    const isIgnored = (envName: string): boolean => {
      for (const r of rules) {
        const clean = r.replace(/^\//, '').replace(/^\*\*\//, '');
        if (clean === '.env*' || clean === '*.env*' || clean === '.env.*') return true;
        if (envName === '.env' && clean === '.env') return true;
        if (envName === '.env.local' && (clean === '.env.local' || clean === '.env*.local')) return true;
      }
      return false;
    };

    const unignored = envFiles.filter((f) => {
      const base = (f.path.split('/').pop() ?? '').toLowerCase();
      return !isIgnored(base);
    });

    if (unignored.length === 0) return [];

    const names = [...new Set(unignored.map((f) => f.path))].join(', ');
    const targetPath = gitignore ? gitignore.path : unignored[0].path;
    const snippet = gitignore ? redactSnippet(gitignore.content) : redactSnippet(unignored[0].content);

    return [
      {
        ruleId: 'APP-003',
        category: 'APP',
        severity: 'HIGH',
        title: '.env / .env.local Not Ignored by .gitignore',
        message: `Workspace contains ${names}, which is not covered by .gitignore. Running git add . can leak all your secrets into commit history.`,
        filePath: targetPath,
        line: 1,
        snippet,
        fixPrompt: `Add .env, .env.local, and .env*.local to .gitignore and untrack any committed env files with git rm --cached.`,
        patchSnippet: `.env\n.env.local\n.env*.local`,
        docsAnchor: '#rule-APP-003'
      }
    ];
  }
};

const APP_004: RuleDefinition = {
  id: 'APP-004',
  category: 'APP',
  severity: 'CRITICAL',
  title: 'Hardcoded Secret Inside AI Agent / MCP Configuration',
  docsAnchor: '#rule-APP-004',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const secretTokenRegex =
      /\b(sk_live_|sk_test_|rk_live_|whsec_|sk-proj-|sk-ant-|polar_oat_|polar_pat_|ghp_|github_pat_|AIza[A-Za-z0-9_-]{20}|sbp_|npm_|r8_|xoxb-|hf_)[A-Za-z0-9_-]{8,}|\b(?:postgres(?:ql)?|mongodb(?:\+srv)?):\/\/[^:\s'"`/@]+:[^@\s'"`/]+@|\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/i;
    const envSecretAssignRegex =
      /["']?[A-Z0-9_]*(?:API_KEY|SECRET|ACCESS_TOKEN|SERVICE_ROLE_KEY|PRIVATE_KEY|PASSWORD)[A-Z0-9_]*["']?\s*[:=]\s*["']([^"'\s]{12,})["']/i;

    for (const file of ctx.files) {
      if (!isAgentConfigFile(file.path)) continue;
      const lines = file.content.split(/\r?\n/);

      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        let matched = secretTokenRegex.test(lineText);

        if (!matched) {
          const m = envSecretAssignRegex.exec(lineText);
          if (m && m[1]) {
            const val = m[1];
            if (!/^(?:\$\{|process\.env|YOUR_|REPLACE_|changeme|example|<)/i.test(val)) {
              matched = true;
            }
          }
        }

        if (!matched) continue;

        findings.push({
          ruleId: 'APP-004',
          category: 'APP',
          severity: 'CRITICAL',
          title: 'Hardcoded Secret Inside AI Agent / MCP Configuration',
          message: `Agent/MCP config file ${file.path} contains a hardcoded API key or token. These files are routinely committed to Git and shared across workspaces.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lineText),
          fixPrompt: `Remove the hardcoded credential from ${file.path}, rotate the key immediately, and reference an environment variable placeholder instead (e.g. "\${OPENAI_API_KEY}").`,
          patchSnippet: `"env": {\n  "OPENAI_API_KEY": "\${OPENAI_API_KEY}"\n}`,
          docsAnchor: '#rule-APP-004'
        });
      }
    }
    return findings;
  }
};

const APP_005: RuleDefinition = {
  id: 'APP-005',
  category: 'APP',
  severity: 'HIGH',
  title: 'Unpinned MCP npx Package or Insecure HTTP Remote MCP URL',
  docsAnchor: '#rule-APP-005',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const pinnedVersionRegex = /@\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/;
    const insecureHttpRegex = /http:\/\/(?!(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$|"|'|\s))[^\s"']+/i;

    for (const file of ctx.files) {
      if (!isMcpConfigFile(file.path)) continue;
      const lines = file.content.split(/\r?\n/);

      // Check insecure http:// URLs line-by-line
      for (let i = 0; i < lines.length; i++) {
        if (insecureHttpRegex.test(lines[i])) {
          findings.push({
            ruleId: 'APP-005',
            category: 'APP',
            severity: 'HIGH',
            title: 'Insecure HTTP Remote URL in MCP Configuration',
            message: `${file.path} connects to a remote MCP server over unencrypted http://, exposing tool calls and tokens to network tampering.`,
            filePath: file.path,
            line: i + 1,
            snippet: redactSnippet(lines[i]),
            fixPrompt: `Switch the remote MCP server URL in ${file.path} from http:// to https://.`,
            patchSnippet: `"url": "https://your-mcp-server.example.com/mcp"`,
            docsAnchor: '#rule-APP-005'
          });
        }
      }

      // Check unpinned npx -y <pkg>
      let foundViaJson = false;
      try {
        const parsed = JSON.parse(file.content) as {
          mcpServers?: Record<string, { command?: unknown; args?: unknown }>;
        };
        if (parsed && parsed.mcpServers && typeof parsed.mcpServers === 'object') {
          for (const [serverName, cfg] of Object.entries(parsed.mcpServers)) {
            if (!cfg || typeof cfg !== 'object') continue;
            const cmd = typeof cfg.command === 'string' ? cfg.command.trim() : '';
            const args = Array.isArray(cfg.args) ? cfg.args.filter((a): a is string => typeof a === 'string') : [];
            const isNpx = /(?:^|\/)npx(?:\.cmd)?$/i.test(cmd);
            const yIdx = args.findIndex((a) => a === '-y' || a === '--yes');

            if (isNpx && yIdx >= 0) {
              const pkg = args.slice(yIdx + 1).find((a) => !a.startsWith('-'));
              if (pkg && !pinnedVersionRegex.test(pkg)) {
                foundViaJson = true;
                const pkgIdx = file.content.indexOf(pkg);
                const line = pkgIdx >= 0 ? getLineNumber(file.content, pkgIdx) : 1;
                findings.push({
                  ruleId: 'APP-005',
                  category: 'APP',
                  severity: 'HIGH',
                  title: 'Unpinned npx Package in MCP Configuration',
                  message: `MCP server "${serverName}" in ${file.path} executes "npx -y ${pkg}" without an exact @x.y.z version pin, risking supply-chain execution on future npm updates.`,
                  filePath: file.path,
                  line,
                  snippet: getSnippetAtLine(file.content, line),
                  fixPrompt: `Pin "${pkg}" in ${file.path} to a verified exact @x.y.z version (for example "${pkg}@0.5.4").`,
                  patchSnippet: `"args": ["-y", "${pkg}@0.5.4"]`,
                  docsAnchor: '#rule-APP-005'
                });
              }
            }
          }
        }
      } catch {
        // Fallback below for malformed JSON
      }

      if (!foundViaJson) {
        const rawNpxMatch = /\bnpx\s+(?:-y|--yes)\s+([^\s"']+)/i.exec(file.content);
        if (rawNpxMatch && !pinnedVersionRegex.test(rawNpxMatch[1])) {
          const line = getLineNumber(file.content, rawNpxMatch.index);
          findings.push({
            ruleId: 'APP-005',
            category: 'APP',
            severity: 'HIGH',
            title: 'Unpinned npx Package in MCP Configuration',
            message: `${file.path} runs "npx -y ${rawNpxMatch[1]}" without an exact @x.y.z version pin.`,
            filePath: file.path,
            line,
            snippet: getSnippetAtLine(file.content, line),
            fixPrompt: `Pin "${rawNpxMatch[1]}" in ${file.path} to an exact @x.y.z version.`,
            patchSnippet: `"args": ["-y", "${rawNpxMatch[1]}@0.5.4"]`,
            docsAnchor: '#rule-APP-005'
          });
        }
      }
    }
    return findings;
  }
};

const APP_006: RuleDefinition = {
  id: 'APP-006',
  category: 'APP',
  severity: 'HIGH',
  title: 'Insecure CORS Wildcard Combined With Credentials',
  docsAnchor: '#rule-APP-006',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const originWildcardRegex =
      /Access-Control-Allow-Origin['"`]?\s*(?::|=|,)\s*(?:value\s*:\s*)?['"`]\*['"`]/i;
    const credsTrueRegex =
      /Access-Control-Allow-Credentials['"`]?\s*(?::|=|,)\s*(?:value\s*:\s*)?['"`]?true['"`]?/i;
    const keyValueOriginRegex =
      /key\s*:\s*['"`]Access-Control-Allow-Origin['"`]\s*,\s*value\s*:\s*['"`]\*['"`]/i;
    const keyValueCredsRegex =
      /key\s*:\s*['"`]Access-Control-Allow-Credentials['"`]\s*,\s*value\s*:\s*['"`]?true['"`]?/i;

    for (const file of ctx.files) {
      if (isTestFile(file.path)) continue;
      const originMatch = originWildcardRegex.exec(file.content) ?? keyValueOriginRegex.exec(file.content);
      const credsMatch = credsTrueRegex.exec(file.content) ?? keyValueCredsRegex.exec(file.content);
      if (!originMatch || !credsMatch) continue;

      const line = getLineNumber(file.content, originMatch.index);
      findings.push({
        ruleId: 'APP-006',
        category: 'APP',
        severity: 'HIGH',
        title: 'Insecure CORS Wildcard Combined With Credentials',
        message: `${file.path} combines Access-Control-Allow-Origin: * with Access-Control-Allow-Credentials: true, an invalid/dangerous CORS configuration that reflects overly broad trust.`,
        filePath: file.path,
        line,
        snippet: getSnippetAtLine(file.content, line, 2),
        fixPrompt: `Replace Access-Control-Allow-Origin: * in ${file.path} with a strict allowlist of trusted HTTPS origins before setting Access-Control-Allow-Credentials: true.`,
        patchSnippet: [
          `const allowedOrigins = new Set(['https://app.example.com']);`,
          `const origin = req.headers.get('origin') ?? '';`,
          `if (allowedOrigins.has(origin)) headers.set('Access-Control-Allow-Origin', origin);`
        ].join('\n'),
        docsAnchor: '#rule-APP-006'
      });
    }
    return findings;
  }
};

const APP_007: RuleDefinition = {
  id: 'APP-007',
  category: 'APP',
  severity: 'HIGH',
  title: 'SQL Template Interpolation or Unsanitized dangerouslySetInnerHTML',
  docsAnchor: '#rule-APP-007',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const sqlTplRegex = /`(\s*(?:SELECT|DELETE|UPDATE|INSERT)\b[^`]*\$\{[^`]+)`/gi;
    const dangerousHtmlRegex = /dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:\s*([\s\S]*?)\}\s*\}/g;

    for (const file of ctx.files) {
      if (!isTsJsFile(file) || isTestFile(file.path)) continue;

      sqlTplRegex.lastIndex = 0;
      let sm: RegExpExecArray | null;
      while ((sm = sqlTplRegex.exec(file.content)) !== null) {
        // Skip tagged parameterized templates such as sql`...` or Prisma.sql`...`
        const prefix = file.content.slice(Math.max(0, sm.index - 20), sm.index);
        if (/(?:^|[^\w$])(?:sql|Prisma\.sql|Prisma\.raw)\s*$/i.test(prefix)) continue;

        const line = getLineNumber(file.content, sm.index);
        findings.push({
          ruleId: 'APP-007',
          category: 'APP',
          severity: 'HIGH',
          title: 'Raw SQL Template Literal Interpolation (SQL Injection Risk)',
          message: `${file.path} interpolates variables directly into a raw SQL template string, creating a SQL injection vulnerability.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line),
          fixPrompt: `Replace the raw SQL template interpolation in ${file.path} with parameterized queries ($1, $2) or a query builder.`,
          patchSnippet: `await db.query('SELECT * FROM items WHERE id = $1', [itemId]);`,
          docsAnchor: '#rule-APP-007'
        });
      }

      dangerousHtmlRegex.lastIndex = 0;
      let dm: RegExpExecArray | null;
      while ((dm = dangerousHtmlRegex.exec(file.content)) !== null) {
        const expr = dm[1].trim();
        const isStaticLiteral =
          (/^['"][^'"]*['"]$/.test(expr)) || (/^`[^`$]*`$/.test(expr));
        const isSanitized = /\b(?:DOMPurify\.sanitize|sanitizeHtml|sanitize)\s*\(/i.test(expr);
        if (isStaticLiteral || isSanitized) continue;

        const line = getLineNumber(file.content, dm.index);
        findings.push({
          ruleId: 'APP-007',
          category: 'APP',
          severity: 'HIGH',
          title: 'Unsanitized dangerouslySetInnerHTML (XSS Risk)',
          message: `${file.path} passes an unsanitized expression into dangerouslySetInnerHTML, enabling Cross-Site Scripting (XSS) attacks.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line),
          fixPrompt: `Sanitize the HTML string in ${file.path} with DOMPurify.sanitize(...) or sanitizeHtml(...) before passing it to dangerouslySetInnerHTML.`,
          patchSnippet: `dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(htmlContent) }}`,
          docsAnchor: '#rule-APP-007'
        });
      }
    }
    return findings;
  }
};

const APP_008: RuleDefinition = {
  id: 'APP-008',
  category: 'APP',
  severity: 'MEDIUM',
  title: 'Production Source Maps Enabled in Build Config',
  docsAnchor: '#rule-APP-008',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      const p = file.path.toLowerCase();
      const isNextConfig = /(?:^|\/)next\.config\.(?:js|mjs|cjs|ts|mts)$/i.test(p);
      const isViteConfig = /(?:^|\/)vite\.config\.(?:js|mjs|cjs|ts|mts)$/i.test(p);
      if (!isNextConfig && !isViteConfig) continue;

      const codeLines = findCodeLinesWithoutComments(file.content);
      for (const { line, text } of codeLines) {
        const matchedNext = isNextConfig && /\bproductionBrowserSourceMaps\s*:\s*true\b/.test(text);
        const matchedVite = isViteConfig && /\bsourcemap\s*:\s*true\b/.test(text);
        if (!matchedNext && !matchedVite) continue;

        findings.push({
          ruleId: 'APP-008',
          category: 'APP',
          severity: 'MEDIUM',
          title: 'Production Source Maps Enabled in Build Config',
          message: `${file.path} enables public production source maps, exposing your full readable TypeScript/React source code in browser DevTools.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Disable public browser source maps in ${file.path} (set ${isNextConfig ? 'productionBrowserSourceMaps: false' : 'sourcemap: false'} or 'hidden' for private error tracking).`,
          patchSnippet: isNextConfig ? `productionBrowserSourceMaps: false` : `build: { sourcemap: false }`,
          docsAnchor: '#rule-APP-008'
        });
      }
    }
    return findings;
  }
};

const APP_009: RuleDefinition = {
  id: 'APP-009',
  category: 'APP',
  severity: 'MEDIUM',
  title: 'Auth / OTP / Password-Reset Route Missing Rate Limiting',
  docsAnchor: '#rule-APP-009',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const authRouteRegex =
      /(?:^|[/_-])(auth|login|otp|magic[-_]?link|reset[-_]?password|forgot[-_]?password)(?:[/_.-]|$)/i;
    const isRouteFile = (p: string): boolean =>
      /(?:\/api\/|^api\/|\/route\.[jt]sx?$|supabase\/functions\/)/i.test(p);
    const rateLimitRegex = /\b(ratelimit|rate_limit|throttle|429)\b/i;

    for (const file of ctx.files) {
      if (!isTsJsFile(file) || isTestFile(file.path)) continue;
      if (!isRouteFile(file.path)) continue;
      if (!authRouteRegex.test(file.path)) continue;
      if (rateLimitRegex.test(file.content)) continue;

      findings.push({
        ruleId: 'APP-009',
        category: 'APP',
        severity: 'MEDIUM',
        title: 'Auth / OTP / Password-Reset Route Missing Rate Limiting',
        message: `${file.path} handles authentication, OTP, or password-reset requests without a rate limit, enabling brute-force or email-bombing abuse.`,
        filePath: file.path,
        line: 1,
        snippet: getSnippetAtLine(file.content, 1, 3),
        fixPrompt: `Add IP/email rate limiting (returning HTTP 429 on bursts) to ${file.path} before issuing OTPs, magic links, or password resets.`,
        patchSnippet: [
          `const { success } = await ratelimit.limit(clientIp);`,
          `if (!success) return Response.json({ error: 'Too many requests' }, { status: 429 });`
        ].join('\n'),
        docsAnchor: '#rule-APP-009'
      });
    }
    return findings;
  }
};

const APP_010: RuleDefinition = {
  id: 'APP-010',
  category: 'APP',
  severity: 'LOW',
  title: 'Sensitive Env or Credential Logged via console.log',
  docsAnchor: '#rule-APP-010',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const sensitiveIdentRegex =
      /\b(process\.env|headers\.authorization|authorization|token|secret|apiKey|api_key)\b/i;

    for (const file of ctx.files) {
      if (!isTsJsFile(file) || isTestFile(file.path)) continue;
      const codeLines = findCodeLinesWithoutComments(file.content);

      for (const { line, text } of codeLines) {
        const logMatch = /\bconsole\.log\s*\(([^;]+)\)/.exec(text);
        if (!logMatch) continue;

        const rawArgs = logMatch[1];
        const hasHeaderGetAuth = /\.headers\.get\s*\(\s*['"]authorization['"]\s*\)/i.test(rawArgs);
        // Strip quoted literal strings while keeping template literal ${...} expressions intact
        const argsWithoutPlainStrings = rawArgs
          .replace(/'(?:\\.|[^'\\])*'/g, '')
          .replace(/"(?:\\.|[^"\\])*"/g, '');
        if (!hasHeaderGetAuth && !sensitiveIdentRegex.test(argsWithoutPlainStrings)) continue;

        findings.push({
          ruleId: 'APP-010',
          category: 'APP',
          severity: 'LOW',
          title: 'Sensitive Env or Credential Logged via console.log',
          message: `${file.path} logs sensitive environment variables, tokens, or authorization headers via console.log, leaking credentials into cloud log aggregators.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Remove the sensitive console.log statement in ${file.path} or log only non-sensitive metadata (such as userId or boolean presence).`,
          patchSnippet: `// Never log raw secrets or process.env; log safe metadata only:\nconsole.log('Auth check complete', { authenticated: Boolean(user) });`,
          docsAnchor: '#rule-APP-010'
        });
      }
    }
    return findings;
  }
};

export const APP_RULES: readonly RuleDefinition[] = [
  APP_001,
  APP_002,
  APP_003,
  APP_004,
  APP_005,
  APP_006,
  APP_007,
  APP_008,
  APP_009,
  APP_010
];
