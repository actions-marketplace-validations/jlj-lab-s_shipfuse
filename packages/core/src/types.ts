/**
 * JLJ ShipFuse — Frozen Core TypeScript Contracts (SSoT)
 * Zero external runtime dependencies. Runs identically in Node.js, Cloudflare Workers, and browsers.
 */

export type RuleCategory = 'COST' | 'SUPA' | 'PAY' | 'APP' | 'LIVE';
export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type LicenseTier = 'free' | 'launch_pass' | 'pro_agency';
export type Verdict = 'NO_GO' | 'WARN' | 'SHIP_READY';

export interface ScanFileInput {
  /** POSIX-normalized workspace-relative path (e.g. "app/api/chat/route.ts") */
  path: string;
  /** UTF-8 text content (max 512 KB per file) */
  content: string;
}

export interface Finding {
  /** Exact ID from Frozen 45-Rule Catalog (e.g. "COST-001", "SUPA-002") */
  ruleId: string;
  category: RuleCategory;
  severity: Severity;
  title: string;
  /** Plain-English founder explanation (zero cryptic CVE jargon) */
  message: string;
  filePath: string;
  /** 1-based line number */
  line: number;
  /** 1-based column number */
  column?: number;
  /** ALWAYS passed through redactSnippet() before returning */
  snippet: string;
  /** Populated for COST-* rules when bill-shock applies */
  estimatedHourlyUsd?: number;
  /** Optional detected LLM/media model identifier for blast radius breakdown */
  estimatedModel?: string;
  /** Context-aware Cursor/Claude/Lovable remediation prompt */
  fixPrompt: string;
  /** Deterministic code/SQL fix snippet */
  patchSnippet?: string;
  /** e.g. "#rule-SUPA-002" */
  docsAnchor: string;
  /** True when full fixPrompt/patchSnippet was gated on free tier */
  gated?: boolean;
}

export interface CategorySummary {
  category: RuleCategory;
  critical: number;
  high: number;
  medium: number;
  low: number;
  /** BLOWN if critical>0, WARN if high/medium>0, else SAFE */
  status: 'BLOWN' | 'WARN' | 'SAFE';
}

export interface BlastRadiusDriver {
  ruleId: string;
  filePath: string;
  model: string;
  hourlyUsd: number;
}

export interface BlastRadiusEstimate {
  /** Sum of unique COST-* worst-case $/hr estimates (at default DDoS RPM) */
  hourlyUsd: number;
  /** hourlyUsd * 24 */
  dailyUsd: number;
  drivers: BlastRadiusDriver[];
}

export interface ScanReport {
  schemaVersion: '1.0.0';
  toolVersion: string;
  /** ISO 8601 timestamp */
  scannedAt: string;
  filesScanned: number;
  /** Deterministic 0..100 */
  score: number;
  verdict: Verdict;
  blastRadius: BlastRadiusEstimate;
  categories: Record<RuleCategory, CategorySummary>;
  /** Sorted CRITICAL -> HIGH -> MEDIUM -> LOW, then filePath, line */
  findings: Finding[];
  /** e.g. ["nextjs", "supabase", "stripe", "openai"] */
  detectedStack: string[];
  tierApplied: LicenseTier;
}

export interface LicenseVerifyResponse {
  ok: boolean;
  valid: boolean;
  status: 'granted' | 'revoked' | 'invalid';
  tier: LicenseTier;
  productName?: string;
}

export interface RuleContext {
  files: ScanFileInput[];
  fileMap: Map<string, ScanFileInput>;
  detectedStack: string[];
}

export interface RuleDefinition {
  id: string;
  category: RuleCategory;
  severity: Severity;
  title: string;
  docsAnchor: string;
  evaluate: (ctx: RuleContext) => Finding[];
}

export interface ScanOptions {
  tier?: LicenseTier;
  scannedAt?: string;
  /** Optional additional findings (e.g. LIVE-001..LIVE-008 from worker liveScanner) */
  extraFindings?: Finding[];
  /** Optional custom rule set override (defaults to ALL_LOCAL_RULES) */
  rules?: RuleDefinition[];
}

export interface CursorRulesOutput {
  cursorMdc: string;
  claudeMd: string;
  detectedStack: string[];
}

export interface TieredCursorRulesOutput extends CursorRulesOutput {
  gated: boolean;
  lockedRulesCount: number;
  upgradeMessage?: string;
}

export interface WhiteLabelBrand {
  brandName: string;
  brandColor?: string;
  footerNote?: string;
}

export interface HtmlReceiptOptions {
  projectName?: string;
  whiteLabel?: WhiteLabelBrand;
  includeUpgradeBanner?: boolean;
}

export interface MarkdownReceiptOptions {
  projectName?: string;
  includeBadge?: boolean;
  repoSlug?: string;
}

export interface TerminalReceiptOptions {
  color?: boolean;
  projectName?: string;
  maxFindings?: number;
}
