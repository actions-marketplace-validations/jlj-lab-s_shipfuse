/**
 * JLJ ShipFuse — Pack 2: Supabase & Postgres RLS Fuses (SUPA-001..SUPA-010)
 *
 * Pure ES2022 TypeScript. Zero external runtime dependencies.
 * Every snippet is passed through redactSnippet() before leaving any rule.
 */

import { redactSnippet } from '../redaction.js';
import type { Finding, RuleContext, RuleDefinition, ScanFileInput } from '../types.js';

interface SqlStatement {
  text: string;
  startIndex: number;
}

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

/**
 * Strips SQL comments (-- and /* ... * /) while preserving exact newline positions
 * and character indices so line numbers remain 100% accurate.
 */
function stripSqlCommentsPreservingOffsets(sql: string): string {
  const chars = sql.split('');
  const len = chars.length;
  let i = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let dollarTag: string | null = null;

  while (i < len) {
    if (dollarTag) {
      if (sql.startsWith(dollarTag, i)) {
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      i++;
      continue;
    }
    if (inSingleQuote) {
      if (chars[i] === "'" && chars[i + 1] === "'") {
        i += 2;
        continue;
      }
      if (chars[i] === "'") inSingleQuote = false;
      i++;
      continue;
    }
    if (inDoubleQuote) {
      if (chars[i] === '"' && chars[i + 1] === '"') {
        i += 2;
        continue;
      }
      if (chars[i] === '"') inDoubleQuote = false;
      i++;
      continue;
    }

    if (chars[i] === "'") {
      inSingleQuote = true;
      i++;
      continue;
    }
    if (chars[i] === '"') {
      inDoubleQuote = true;
      i++;
      continue;
    }
    if (chars[i] === '$') {
      const m = /^\$[A-Za-z_0-9]*\$/.exec(sql.slice(i));
      if (m) {
        dollarTag = m[0];
        i += dollarTag.length;
        continue;
      }
    }
    if (chars[i] === '-' && chars[i + 1] === '-') {
      while (i < len && chars[i] !== '\n') {
        chars[i] = ' ';
        i++;
      }
      continue;
    }
    if (chars[i] === '/' && chars[i + 1] === '*') {
      chars[i] = ' ';
      chars[i + 1] = ' ';
      i += 2;
      while (i < len && !(chars[i] === '*' && chars[i + 1] === '/')) {
        if (chars[i] !== '\n') chars[i] = ' ';
        i++;
      }
      if (i + 1 < len) {
        chars[i] = ' ';
        chars[i + 1] = ' ';
        i += 2;
      }
      continue;
    }
    i++;
  }

  return chars.join('');
}

/**
 * Splits SQL into individual statements on ';' while respecting quotes and $$...$$ blocks.
 */
function splitSqlStatements(strippedSql: string): SqlStatement[] {
  const statements: SqlStatement[] = [];
  const len = strippedSql.length;
  let start = 0;
  let i = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let dollarTag: string | null = null;

  while (i < len) {
    const ch = strippedSql[i];
    if (dollarTag) {
      if (strippedSql.startsWith(dollarTag, i)) {
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      i++;
      continue;
    }
    if (inSingleQuote) {
      if (ch === "'" && strippedSql[i + 1] === "'") {
        i += 2;
        continue;
      }
      if (ch === "'") inSingleQuote = false;
      i++;
      continue;
    }
    if (inDoubleQuote) {
      if (ch === '"' && strippedSql[i + 1] === '"') {
        i += 2;
        continue;
      }
      if (ch === '"') inDoubleQuote = false;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      i++;
      continue;
    }
    if (ch === '"') {
      inDoubleQuote = true;
      i++;
      continue;
    }
    if (ch === '$') {
      const m = /^\$[A-Za-z_0-9]*\$/.exec(strippedSql.slice(i));
      if (m) {
        dollarTag = m[0];
        i += dollarTag.length;
        continue;
      }
    }
    if (ch === ';') {
      const slice = strippedSql.slice(start, i);
      const trimmedLead = slice.length - slice.trimStart().length;
      if (slice.trim().length > 0) {
        statements.push({
          text: slice.trim(),
          startIndex: start + trimmedLead
        });
      }
      start = i + 1;
    }
    i++;
  }

  const tail = strippedSql.slice(start);
  if (tail.trim().length > 0) {
    const trimmedLead = tail.length - tail.trimStart().length;
    statements.push({
      text: tail.trim(),
      startIndex: start + trimmedLead
    });
  }

  return statements;
}

function unquoteIdent(ident: string | undefined): string {
  if (!ident) return '';
  return ident.replace(/^"|"$/g, '').trim().toLowerCase();
}

function normalizeTableKey(schema: string | undefined, table: string): string {
  const s = unquoteIdent(schema) || 'public';
  const t = unquoteIdent(table);
  return `${s}.${t}`;
}

function isSqlFile(file: ScanFileInput): boolean {
  return file.path.toLowerCase().endsWith('.sql');
}

function isTsJsFile(file: ScanFileInput): boolean {
  return /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i.test(file.path);
}

function isTestFile(path: string): boolean {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path);
}

function isClientFile(file: ScanFileInput): boolean {
  const p = file.path.toLowerCase();
  const hasUseClient = /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use client['"]\s*;?/m.test(file.content);
  const hasUseServer = /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use server['"]\s*;?/m.test(file.content);
  if (hasUseServer) return false;
  if (hasUseClient) return true;
  return /(?:^|\/)(?:src\/)?components\//.test(p);
}

function isSupabaseConfigToml(file: ScanFileInput): boolean {
  const p = file.path.toLowerCase();
  return p === 'supabase/config.toml' || p.endsWith('/supabase/config.toml');
}

function parsePolicyHeader(stmtText: string): {
  policyName: string;
  schema: string;
  table: string;
  tableRef: string;
  command: 'ALL' | 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
} | null {
  const m = /^CREATE\s+POLICY\s+("[^"]+"|[^\s]+)\s+ON\s+(?:("[^"]+"|[a-zA-Z_][\w$]*)\.)?("[^"]+"|[a-zA-Z_][\w$]*)/i.exec(
    stmtText
  );
  if (!m) return null;

  const policyName = unquoteIdent(m[1]);
  const rawSchema = m[2];
  const rawTable = m[3];
  const schema = unquoteIdent(rawSchema) || 'public';
  const table = unquoteIdent(rawTable);
  const tableRef = rawSchema ? `${rawSchema}.${rawTable}` : rawTable;

  const cmdMatch = /\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i.exec(stmtText);
  const command = (cmdMatch ? cmdMatch[1].toUpperCase() : 'ALL') as
    | 'ALL'
    | 'SELECT'
    | 'INSERT'
    | 'UPDATE'
    | 'DELETE';

  return { policyName, schema, table, tableRef, command };
}

function stripFunctionBody(stmtText: string): string {
  // Remove dollar-quoted and single-quoted function bodies so search_path checks inspect declaration clauses.
  return stmtText
    .replace(/\$[A-Za-z_0-9]*\$[\s\S]*?\$[A-Za-z_0-9]*\$/g, '$$BODY$$')
    .replace(/'(?:''|[^'])*'/g, "''");
}

function findCodeLinesWithoutComments(content: string): Array<{ line: number; text: string }> {
  const lines = content.split(/\r?\n/);
  const result: Array<{ line: number; text: string }> = [];
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (inBlockComment) {
      if (trimmed.includes('*/')) {
        inBlockComment = false;
      }
      continue;
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) {
        inBlockComment = true;
      }
      continue;
    }
    if (trimmed.startsWith('//')) continue;
    result.push({ line: i + 1, text: raw });
  }
  return result;
}

function getMigrationScope(filePath: string): string {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  const supaIdx = norm.indexOf('/supabase/');
  if (supaIdx >= 0) return norm.slice(0, supaIdx);
  if (norm.startsWith('supabase/')) return '';
  const lastSlash = norm.lastIndexOf('/');
  return lastSlash >= 0 ? norm.slice(0, lastSlash) : '';
}

const SUPA_001: RuleDefinition = {
  id: 'SUPA-001',
  category: 'SUPA',
  severity: 'CRITICAL',
  title: 'Table Created Without Row Level Security (RLS)',
  docsAnchor: '#rule-SUPA-001',
  evaluate(ctx: RuleContext): Finding[] {
    const sqlFiles = ctx.files.filter(isSqlFile);
    const rlsEnabled = new Set<string>();
    const parsedFiles: Array<{ file: ScanFileInput; scope: string; statements: SqlStatement[] }> = [];

    for (const file of sqlFiles) {
      const scope = getMigrationScope(file.path);
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);
      parsedFiles.push({ file, scope, statements });

      for (const stmt of statements) {
        const alterRegex =
          /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:("[^"]+"|[a-zA-Z_][\w$]*)\.)?("[^"]+"|[a-zA-Z_][\w$]*)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\b/gi;
        let m: RegExpExecArray | null;
        while ((m = alterRegex.exec(stmt.text)) !== null) {
          rlsEnabled.add(`${scope}::${normalizeTableKey(m[1], m[2])}`);
        }
      }
    }

    const findings: Finding[] = [];
    for (const { file, scope, statements } of parsedFiles) {
      for (const stmt of statements) {
        const createMatch =
          /^CREATE\s+(?:(TEMP|TEMPORARY)\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:("[^"]+"|[a-zA-Z_][\w$]*)\.)?("[^"]+"|[a-zA-Z_][\w$]*)/i.exec(
            stmt.text
          );
        if (!createMatch) continue;
        if (createMatch[1]) continue; // Skip TEMP / TEMPORARY tables

        const schema = unquoteIdent(createMatch[2]) || 'public';
        if (schema === 'pg_catalog' || schema === 'pg_temp' || schema === 'information_schema') {
          continue;
        }
        const tableKey = `${scope}::${normalizeTableKey(createMatch[2], createMatch[3])}`;
        if (rlsEnabled.has(tableKey)) continue;

        const tableRef = createMatch[2] ? `${createMatch[2]}.${createMatch[3]}` : createMatch[3];
        const bareTable = unquoteIdent(createMatch[3]);
        const line = getLineNumber(file.content, stmt.startIndex);

        findings.push({
          ruleId: 'SUPA-001',
          category: 'SUPA',
          severity: 'CRITICAL',
          title: 'Table Created Without Row Level Security (RLS)',
          message: `Table "${tableRef}" in ${file.path} does not enable Row Level Security. Anyone with your public Supabase anon key can read or modify every row via the REST API.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 2),
          fixPrompt: `Enable Row Level Security on table "${tableRef}" in ${file.path} and add restrictive auth.uid() policies for SELECT, INSERT, UPDATE, and DELETE so users can only access their own rows.`,
          patchSnippet: [
            `ALTER TABLE ${tableRef} ENABLE ROW LEVEL SECURITY;`,
            `CREATE POLICY "users_manage_own_${bareTable}" ON ${tableRef}`,
            `  FOR ALL TO authenticated`,
            `  USING (auth.uid() = user_id)`,
            `  WITH CHECK (auth.uid() = user_id);`
          ].join('\n'),
          docsAnchor: '#rule-SUPA-001'
        });
      }
    }

    return findings;
  }
};

const SUPA_002: RuleDefinition = {
  id: 'SUPA-002',
  category: 'SUPA',
  severity: 'CRITICAL',
  title: 'Overly Permissive USING (true) RLS Policy',
  docsAnchor: '#rule-SUPA-002',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file)) continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);

      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header) continue;
        if (header.command === 'INSERT') continue;
        if (header.table.startsWith('public_')) continue;
        if (header.schema === 'storage' && header.table === 'objects') continue;
        if (!/\bUSING\s*\(\s*\(?\s*true\s*\)?\s*\)/i.test(stmt.text)) continue;

        const line = getLineNumber(file.content, stmt.startIndex);
        findings.push({
          ruleId: 'SUPA-002',
          category: 'SUPA',
          severity: 'CRITICAL',
          title: 'Overly Permissive USING (true) RLS Policy',
          message: `Policy "${header.policyName}" on "${header.tableRef}" uses USING (true) for ${header.command}, exposing every user's rows publicly to anyone with the anon key.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 2),
          fixPrompt: `Replace USING (true) in policy "${header.policyName}" on ${header.tableRef} (${file.path}) with an ownership check such as USING (auth.uid() = user_id) (or rename intentionally public read-only catalog tables to public_*).`,
          patchSnippet: [
            `DROP POLICY IF EXISTS "${header.policyName}" ON ${header.tableRef};`,
            `CREATE POLICY "${header.policyName}" ON ${header.tableRef}`,
            `  FOR ${header.command} TO authenticated`,
            `  USING (auth.uid() = user_id);`
          ].join('\n'),
          docsAnchor: '#rule-SUPA-002'
        });
      }
    }
    return findings;
  }
};

const SUPA_003: RuleDefinition = {
  id: 'SUPA-003',
  category: 'SUPA',
  severity: 'CRITICAL',
  title: 'Cross-Tenant BOLA Policy Without auth.uid() Ownership Check',
  docsAnchor: '#rule-SUPA-003',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file)) continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);

      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header) continue;
        if (header.table.startsWith('public_')) continue;

        const hasAuthUid = /\bauth\.uid\s*\(\s*\)/i.test(stmt.text);
        if (hasAuthUid) continue;

        const hasAuthRoleCheck = /\bauth\.role\s*\(\s*\)\s*=\s*'authenticated'/i.test(stmt.text);
        const hasToAuthenticatedUsingTrue =
          /\bTO\s+authenticated\b/i.test(stmt.text) && /\bUSING\s*\(\s*\(?\s*true\s*\)?\s*\)/i.test(stmt.text);

        if (!hasAuthRoleCheck && !hasToAuthenticatedUsingTrue) continue;

        const line = getLineNumber(file.content, stmt.startIndex);
        findings.push({
          ruleId: 'SUPA-003',
          category: 'SUPA',
          severity: 'CRITICAL',
          title: 'Cross-Tenant BOLA Policy Without auth.uid() Ownership Check',
          message: `Policy "${header.policyName}" on "${header.tableRef}" grants access to any logged-in user without verifying auth.uid(), allowing any signed-up user to read or tamper with other customers' data.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 2),
          fixPrompt: `Tighten policy "${header.policyName}" on ${header.tableRef} in ${file.path} so it requires auth.uid() = user_id instead of just checking that the caller is authenticated.`,
          patchSnippet: [
            `DROP POLICY IF EXISTS "${header.policyName}" ON ${header.tableRef};`,
            `CREATE POLICY "${header.policyName}" ON ${header.tableRef}`,
            `  FOR ${header.command} TO authenticated`,
            `  USING (auth.uid() = user_id)`,
            `  WITH CHECK (auth.uid() = user_id);`
          ].join('\n'),
          docsAnchor: '#rule-SUPA-003'
        });
      }
    }
    return findings;
  }
};

const SUPA_004: RuleDefinition = {
  id: 'SUPA-004',
  category: 'SUPA',
  severity: 'HIGH',
  title: 'INSERT/UPDATE RLS Policy Missing Explicit WITH CHECK Clause',
  docsAnchor: '#rule-SUPA-004',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file)) continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);

      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header) continue;
        if (header.command !== 'INSERT' && header.command !== 'UPDATE') continue;
        if (/\bWITH\s+CHECK\s*\(/i.test(stmt.text)) continue;

        const line = getLineNumber(file.content, stmt.startIndex);
        findings.push({
          ruleId: 'SUPA-004',
          category: 'SUPA',
          severity: 'HIGH',
          title: 'INSERT/UPDATE RLS Policy Missing Explicit WITH CHECK Clause',
          message: `${header.command} policy "${header.policyName}" on "${header.tableRef}" omits WITH CHECK (...), allowing callers to insert or reassign rows with someone else's user_id.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 2),
          fixPrompt: `Add an explicit WITH CHECK (auth.uid() = user_id) clause to policy "${header.policyName}" on ${header.tableRef} in ${file.path}.`,
          patchSnippet:
            header.command === 'INSERT'
              ? `CREATE POLICY "${header.policyName}" ON ${header.tableRef}\n  FOR INSERT TO authenticated\n  WITH CHECK (auth.uid() = user_id);`
              : `CREATE POLICY "${header.policyName}" ON ${header.tableRef}\n  FOR UPDATE TO authenticated\n  USING (auth.uid() = user_id)\n  WITH CHECK (auth.uid() = user_id);`,
          docsAnchor: '#rule-SUPA-004'
        });
      }
    }
    return findings;
  }
};

const SUPA_005: RuleDefinition = {
  id: 'SUPA-005',
  category: 'SUPA',
  severity: 'CRITICAL',
  title: 'Supabase Service Role Key Exposed to Client Context',
  docsAnchor: '#rule-SUPA-005',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (isTestFile(file.path)) continue;
      const publicEnvRegex = /\b(?:NEXT_PUBLIC|VITE|PUBLIC)_[A-Z0-9_]*SERVICE_ROLE_KEY\b/g;
      const clientSide = isClientFile(file);
      const lines = file.content.split(/\r?\n/);

      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        const trimmed = lineText.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('#')) continue;

        publicEnvRegex.lastIndex = 0;
        const hasPublicServiceRole = publicEnvRegex.test(lineText);
        const hasServiceRoleInClient = clientSide && /\bSUPABASE_SERVICE_ROLE_KEY\b/.test(lineText);

        if (!hasPublicServiceRole && !hasServiceRoleInClient) continue;

        findings.push({
          ruleId: 'SUPA-005',
          category: 'SUPA',
          severity: 'CRITICAL',
          title: 'Supabase Service Role Key Exposed to Client Context',
          message: `${file.path} references a Supabase service_role key in client-bundled code or a NEXT_PUBLIC_/VITE_ variable. This key bypasses all RLS policies and gives attackers full database admin access.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lineText),
          fixPrompt: `Remove the service_role key reference from ${file.path} immediately, rotate your Supabase service_role key, and move privileged database operations into a server-only API route or Server Action using process.env.SUPABASE_SERVICE_ROLE_KEY.`,
          patchSnippet: `// Client code must only use the public anon key:\nconst supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);`,
          docsAnchor: '#rule-SUPA-005'
        });
      }
    }
    return findings;
  }
};

const SUPA_006: RuleDefinition = {
  id: 'SUPA-006',
  category: 'SUPA',
  severity: 'HIGH',
  title: 'Edge Function Disables JWT Verification Without HMAC Check',
  docsAnchor: '#rule-SUPA-006',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const hmacPattern = /\b(constructEvent|constructEventAsync|createHmac|subtle\.verify|validateEvent)\b/i;

    for (const file of ctx.files) {
      if (!isSupabaseConfigToml(file)) continue;
      const lines = file.content.split(/\r?\n/);
      let currentFunction: string | null = null;

      for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const noComment = raw.replace(/#.*$/, '').trim();
        if (!noComment) continue;

        const sectionMatch = /^\[([^\]]+)\]$/.exec(noComment);
        if (sectionMatch) {
          const fnMatch = /^functions\.([A-Za-z0-9_-]+|"[^"]+")$/.exec(sectionMatch[1].trim());
          currentFunction = fnMatch ? fnMatch[1].replace(/^"|"$/g, '') : null;
          continue;
        }

        if (!currentFunction) continue;
        if (!/^verify_jwt\s*=\s*false\b/i.test(noComment)) continue;

        const handlerFiles = ctx.files.filter((f) => {
          const p = f.path.toLowerCase();
          return (
            p.includes(`supabase/functions/${currentFunction!.toLowerCase()}/`) &&
            /\.(ts|js|mts|mjs)$/i.test(p)
          );
        });

        const hasHmac = handlerFiles.some((hf) => hmacPattern.test(hf.content));
        if (hasHmac) continue;

        findings.push({
          ruleId: 'SUPA-006',
          category: 'SUPA',
          severity: 'HIGH',
          title: 'Edge Function Disables JWT Verification Without HMAC Check',
          message: `Function "${currentFunction}" sets verify_jwt = false in ${file.path}, but no webhook HMAC signature verification (constructEvent / createHmac / subtle.verify / validateEvent) was found in its handler.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(raw),
          fixPrompt: `Either re-enable verify_jwt = true for "${currentFunction}" in ${file.path} or verify webhook signatures using crypto.subtle.verify / stripe.webhooks.constructEvent inside supabase/functions/${currentFunction}/index.ts.`,
          patchSnippet: `// In supabase/functions/${currentFunction}/index.ts:\nconst isValid = await crypto.subtle.verify('HMAC', key, signatureBytes, rawBodyBytes);\nif (!isValid) return new Response('Invalid signature', { status: 401 });`,
          docsAnchor: '#rule-SUPA-006'
        });
      }
    }
    return findings;
  }
};

const SUPA_007: RuleDefinition = {
  id: 'SUPA-007',
  category: 'SUPA',
  severity: 'CRITICAL',
  title: 'Unauthenticated Storage Bucket Write Policy',
  docsAnchor: '#rule-SUPA-007',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file)) continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);

      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header) continue;
        if (header.schema !== 'storage' || header.table !== 'objects') continue;
        if (header.command === 'SELECT') continue;
        if (/\bauth\.uid\s*\(\s*\)/i.test(stmt.text)) continue;

        const line = getLineNumber(file.content, stmt.startIndex);
        findings.push({
          ruleId: 'SUPA-007',
          category: 'SUPA',
          severity: 'CRITICAL',
          title: 'Unauthenticated Storage Bucket Write Policy',
          message: `Storage policy "${header.policyName}" on storage.objects permits ${header.command} without checking auth.uid(), allowing strangers to upload, overwrite, or delete files in your bucket.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 2),
          fixPrompt: `Restrict storage.objects policy "${header.policyName}" in ${file.path} to authenticated users and enforce folder/owner ownership with auth.uid()::text = (storage.foldername(name))[1].`,
          patchSnippet: [
            `DROP POLICY IF EXISTS "${header.policyName}" ON storage.objects;`,
            `CREATE POLICY "${header.policyName}" ON storage.objects`,
            `  FOR ${header.command} TO authenticated`,
            `  WITH CHECK (auth.uid()::text = (storage.foldername(name))[1]);`
          ].join('\n'),
          docsAnchor: '#rule-SUPA-007'
        });
      }
    }
    return findings;
  }
};

const SUPA_008: RuleDefinition = {
  id: 'SUPA-008',
  category: 'SUPA',
  severity: 'HIGH',
  title: 'SECURITY DEFINER Function Missing Fixed search_path',
  docsAnchor: '#rule-SUPA-008',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file)) continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);

      for (const stmt of statements) {
        const fnMatch = /^CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([^\s(]+)/i.exec(stmt.text);
        if (!fnMatch) continue;

        const decl = stripFunctionBody(stmt.text);
        if (!/\bSECURITY\s+DEFINER\b/i.test(decl)) continue;
        if (/\bSET\s+search_path\s*(?:=|TO)\s*(?:''|""|'public'|"?public"?|pg_catalog|pg_temp)/i.test(decl)) {
          continue;
        }

        const fnName = fnMatch[1];
        const line = getLineNumber(file.content, stmt.startIndex);
        findings.push({
          ruleId: 'SUPA-008',
          category: 'SUPA',
          severity: 'HIGH',
          title: 'SECURITY DEFINER Function Missing Fixed search_path',
          message: `Function "${fnName}" runs as SECURITY DEFINER without "SET search_path = public" (or ''), leaving it vulnerable to schema-hijacking privilege escalation.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 4),
          fixPrompt: `Add "SET search_path = public" (or "SET search_path = ''") to the SECURITY DEFINER function "${fnName}" in ${file.path}.`,
          patchSnippet: `ALTER FUNCTION ${fnName} SET search_path = public;`,
          docsAnchor: '#rule-SUPA-008'
        });
      }
    }
    return findings;
  }
};

const SUPA_009: RuleDefinition = {
  id: 'SUPA-009',
  category: 'SUPA',
  severity: 'HIGH',
  title: 'Server Code Uses Spoofable supabase.auth.getSession()',
  docsAnchor: '#rule-SUPA-009',
  evaluate(ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!isTsJsFile(file) || isTestFile(file.path) || isClientFile(file)) continue;

      const codeLines = findCodeLinesWithoutComments(file.content);
      for (const { line, text } of codeLines) {
        if (!/\.auth\.getSession\s*\(/.test(text)) continue;

        findings.push({
          ruleId: 'SUPA-009',
          category: 'SUPA',
          severity: 'HIGH',
          title: 'Server Code Uses Spoofable supabase.auth.getSession()',
          message: `${file.path} calls .auth.getSession() on the server. Session cookies are not cryptographically re-verified by Supabase Auth; always use .auth.getUser() on the server.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Replace .auth.getSession() with await supabase.auth.getUser() in ${file.path} and verify data.user before performing any privileged action.`,
          patchSnippet: `const { data: { user }, error } = await supabase.auth.getUser();\nif (error || !user) return Response.json({ error: 'Unauthorized' }, { status: 401 });`,
          docsAnchor: '#rule-SUPA-009'
        });
      }
    }
    return findings;
  }
};

const SUPA_010: RuleDefinition = {
  id: 'SUPA-010',
  category: 'SUPA',
  severity: 'MEDIUM',
  title: 'Supabase site_url Points to Localhost Alongside Production Config',
  docsAnchor: '#rule-SUPA-010',
  evaluate(ctx: RuleContext): Finding[] {
    const hasProdDeployConfig = ctx.files.some((f) => {
      const base = f.path.split('/').pop()?.toLowerCase() ?? '';
      return (
        base === 'vercel.json' ||
        base === 'fly.toml' ||
        base === 'netlify.toml' ||
        base === 'dockerfile' ||
        /^cloudflare\.config\./.test(base) ||
        /^wrangler\./.test(base) ||
        /^next\.config\./.test(base)
      );
    });
    if (!hasProdDeployConfig) return [];

    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!isSupabaseConfigToml(file)) continue;
      const lines = file.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const noComment = lines[i].replace(/#.*$/, '').trim();
        if (!noComment) continue;
        if (!/^site_url\s*=\s*["']http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^"']*["']/i.test(noComment)) {
          continue;
        }

        findings.push({
          ruleId: 'SUPA-010',
          category: 'SUPA',
          severity: 'MEDIUM',
          title: 'Supabase site_url Points to Localhost Alongside Production Config',
          message: `${file.path} sets site_url to a localhost URL even though production deployment config exists. Magic links and OAuth callbacks in production can redirect users to localhost.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lines[i]),
          fixPrompt: `Update site_url in ${file.path} to your production HTTPS origin (or configure the production Site URL in Supabase Auth settings).`,
          patchSnippet: `site_url = "https://your-production-domain.com"`,
          docsAnchor: '#rule-SUPA-010'
        });
      }
    }
    return findings;
  }
};

export const SUPABASE_RULES: readonly RuleDefinition[] = [
  SUPA_001,
  SUPA_002,
  SUPA_003,
  SUPA_004,
  SUPA_005,
  SUPA_006,
  SUPA_007,
  SUPA_008,
  SUPA_009,
  SUPA_010
];
