/**
 * JLJ ShipFuse — Deterministic Scoring, Verdict, Blast-Radius & Option-B Tier Gating
 *
 * Implements the frozen formulas from EXP103_SHIPFUSE_ARCHITECTURE.md Section 3.
 */

import { PRODUCT_CONFIG, hasUnlimitedFixPrompts } from './config/product.js';
import type {
  BlastRadiusDriver,
  BlastRadiusEstimate,
  CategorySummary,
  Finding,
  LicenseTier,
  RuleCategory,
  Severity,
  Verdict
} from './types.js';

const ALL_CATEGORIES: readonly RuleCategory[] = ['COST', 'SUPA', 'PAY', 'APP', 'LIVE'];

const SEVERITY_ORDER: Record<Severity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3
};

/**
 * Deterministic sorting: CRITICAL -> HIGH -> MEDIUM -> LOW, then filePath, line, ruleId.
 */
export function sortFindings(findings: readonly Finding[]): Finding[] {
  return [...findings].sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const pathDiff = a.filePath.localeCompare(b.filePath);
    if (pathDiff !== 0) return pathDiff;
    if (a.line !== b.line) return a.line - b.line;
    return a.ruleId.localeCompare(b.ruleId);
  });
}

/**
 * Frozen Score Formula (0..100):
 * Start at 100. Per unique ruleId:
 *   first hit subtracts CRITICAL:25, HIGH:12, MEDIUM:5, LOW:2
 *   each additional hit of same ruleId subtracts CRITICAL:5 (max -40), HIGH:3 (max -21), MEDIUM:1 (max -8), LOW:0 (max -2)
 * Floor at 0.
 */
export function computeScore(findings: readonly Finding[]): number {
  const countsByRule = new Map<string, { severity: Severity; count: number }>();

  for (const f of findings) {
    const existing = countsByRule.get(f.ruleId);
    if (!existing) {
      countsByRule.set(f.ruleId, { severity: f.severity, count: 1 });
    } else {
      // Keep the highest severity if a rule ever emits mixed severities
      const worstSeverity =
        SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[existing.severity]
          ? f.severity
          : existing.severity;
      countsByRule.set(f.ruleId, { severity: worstSeverity, count: existing.count + 1 });
    }
  }

  let totalPenalty = 0;
  for (const { severity, count } of countsByRule.values()) {
    const weights = PRODUCT_CONFIG.scoring.penalties[severity];
    const rawPenalty = weights.first + Math.max(0, count - 1) * weights.repeat;
    totalPenalty += Math.min(weights.maxPerRule, rawPenalty);
  }

  return Math.max(PRODUCT_CONFIG.scoring.minScore, PRODUCT_CONFIG.scoring.baseScore - totalPenalty);
}

/**
 * Frozen Verdict Formula:
 *   NO_GO if criticalCount > 0 || score < 60
 *   WARN if score < 85
 *   SHIP_READY if criticalCount === 0 && score >= 85
 */
export function computeVerdict(score: number, findings: readonly Finding[]): Verdict {
  const criticalCount = findings.filter((f) => f.severity === 'CRITICAL').length;
  if (criticalCount > 0 || score < PRODUCT_CONFIG.scoring.verdictThresholds.noGoScoreBelow) {
    return 'NO_GO';
  }
  if (score < PRODUCT_CONFIG.scoring.verdictThresholds.shipReadyScoreAtLeast) {
    return 'WARN';
  }
  return 'SHIP_READY';
}

export function computeCategorySummaries(findings: readonly Finding[]): Record<RuleCategory, CategorySummary> {
  const summaries = {} as Record<RuleCategory, CategorySummary>;
  for (const cat of ALL_CATEGORIES) {
    summaries[cat] = {
      category: cat,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      status: 'SAFE'
    };
  }

  for (const f of findings) {
    const bucket = summaries[f.category];
    if (!bucket) continue;
    if (f.severity === 'CRITICAL') bucket.critical += 1;
    else if (f.severity === 'HIGH') bucket.high += 1;
    else if (f.severity === 'MEDIUM') bucket.medium += 1;
    else bucket.low += 1;
  }

  for (const cat of ALL_CATEGORIES) {
    const bucket = summaries[cat];
    if (bucket.critical > 0) bucket.status = 'BLOWN';
    else if (bucket.high > 0 || bucket.medium > 0) bucket.status = 'WARN';
    else bucket.status = 'SAFE';
  }

  return summaries;
}

/**
 * Sums unique worst-case COST-* $/hr exposure per (filePath, ruleId) so duplicate hits on the
 * same file+rule do not double-count, while distinct vulnerable routes add cumulatively.
 */
export function computeBlastRadius(findings: readonly Finding[]): BlastRadiusEstimate {
  const seenKey = new Map<string, BlastRadiusDriver>();

  for (const f of findings) {
    if (f.category !== 'COST' || typeof f.estimatedHourlyUsd !== 'number' || f.estimatedHourlyUsd <= 0) {
      continue;
    }
    const dedupeKey = `${f.filePath}::${f.ruleId}`;
    const current = seenKey.get(dedupeKey);
    const hourlyUsd = Math.round(f.estimatedHourlyUsd * 100) / 100;
    if (!current || hourlyUsd > current.hourlyUsd) {
      seenKey.set(dedupeKey, {
        ruleId: f.ruleId,
        filePath: f.filePath,
        model: f.estimatedModel || 'LLM / Media API',
        hourlyUsd
      });
    }
  }

  // Per file, cap combined drivers intelligently: avoid stacking COST-001 + COST-002 + COST-008
  // full base cost on the exact same route; keep the worst single driver per filePath!
  const bestByFile = new Map<string, BlastRadiusDriver>();
  for (const driver of seenKey.values()) {
    const prev = bestByFile.get(driver.filePath);
    if (!prev || driver.hourlyUsd > prev.hourlyUsd) {
      bestByFile.set(driver.filePath, driver);
    }
  }

  const drivers = [...bestByFile.values()].sort((a, b) => b.hourlyUsd - a.hourlyUsd);
  const hourlyUsd = Math.round(drivers.reduce((sum, d) => sum + d.hourlyUsd, 0) * 100) / 100;
  const dailyUsd = Math.round(hourlyUsd * 24 * 100) / 100;

  return { hourlyUsd, dailyUsd, drivers };
}

export function buildUpgradeMessage(ruleId: string): string {
  const { launchPass, proAgency } = PRODUCT_CONFIG.pricing;
  return [
    `[ShipFuse Free Tier — 1st Fix Prompt unlocked above; ${ruleId} fix locked]`,
    `Unlock unlimited AI Fix Prompts, deterministic SQL/Stripe/Rate-Limit patches, .cursor/rules/shipfuse.mdc, and HTML/PDF Launch-Ready Dossiers:`,
    `- ${launchPass.name} (${launchPass.billingLabel}): ${launchPass.checkoutUrl}`,
    `- ${proAgency.name} (${proAgency.billingLabel}): ${proAgency.checkoutUrl}`
  ].join('\n');
}

/**
 * Option B Gating:
 * - free: Finding #1 (highest severity after sorting) exposes full fixPrompt & patchSnippet.
 *         Remaining findings show clean upgrade instructions sourced from PRODUCT_CONFIG.
 * - launch_pass / pro_agency: All findings expose full fixPrompt & patchSnippet.
 */
export function applyTierGating(findings: readonly Finding[], tier: LicenseTier): Finding[] {
  const sorted = sortFindings(findings);
  if (hasUnlimitedFixPrompts(tier)) {
    return sorted.map((f) => ({ ...f, gated: false }));
  }

  const freeLimit = PRODUCT_CONFIG.pricing.free.freeFixPrompts;
  return sorted.map((f, index) => {
    if (index < freeLimit) {
      return { ...f, gated: false };
    }
    return {
      ...f,
      fixPrompt: buildUpgradeMessage(f.ruleId),
      patchSnippet: undefined,
      gated: true
    };
  });
}
