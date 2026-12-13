// src/main.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { pathToFileURL } from "node:url";

// ../core/dist/config/product.js
var PRODUCT_CONFIG = {
  studio: {
    name: "JLJ Lab",
    slug: "jlj-lab",
    githubOrg: "jlj-lab-s",
    supportUrl: "https://github.com/jlj-lab-s/shipfuse/issues"
  },
  product: {
    id: "EXP-103",
    name: "JLJ ShipFuse",
    shortName: "ShipFuse",
    slug: "shipfuse",
    tagline: "Pre-Launch Circuit Breaker for AI-Built Apps \u2014 Catch Supabase RLS, Stripe Webhook, Secret & AI Bill-Shock Bugs Before You Ship.",
    version: "0.2.1",
    schemaVersion: "1.0.0",
    extensionId: "jlj-lab.shipfuse",
    npmPackage: "shipfuse",
    corePackage: "@jlj-lab/shipfuse-core"
  },
  /** Change ONLY this origin when migrating from *.workers.dev to a custom domain (e.g. https://shipfuse.dev) */
  portalOrigin: "https://shipfuse.specgrid-api.workers.dev",
  polar: {
    organizationId: "3b3e67e8-139e-4725-b8ca-f55d99b4f525",
    validateEndpoint: "https://api.polar.sh/v1/customer-portal/license-keys/validate",
    launchPass: {
      productId: "cd591715-2b1f-4707-b59c-0389b9e76bd9",
      benefitId: "309a0196-d3c6-4074-82c4-69b4bd4b99f8",
      keyPrefix: "SFPASS",
      checkoutUrl: "https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV"
    },
    proAgency: {
      productId: "41b44148-3861-42e2-b52d-1918299fb8ef",
      benefitId: "4fe83559-da6a-4e9b-8d1f-2ad017b26ee1",
      keyPrefix: "SFPRO",
      checkoutUrl: "https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D"
    }
  },
  pricing: {
    currency: "USD",
    currencySymbol: "$",
    free: {
      tier: "free",
      name: "Free Local Guard",
      priceUsd: 0,
      billingLabel: "Free forever",
      freeFixPrompts: 1,
      freeCursorRulesPreviewRules: 3,
      dailyLiveUrlChecks: 2
    },
    launchPass: {
      tier: "launch_pass",
      name: "Indie Launch Pass",
      priceUsd: 12,
      priceCents: 1200,
      billingLabel: "$12 one-time",
      checkoutUrl: "https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV"
    },
    proAgency: {
      tier: "pro_agency",
      name: "Pro / Agency",
      priceUsd: 9,
      priceCents: 900,
      billingLabel: "$9/mo",
      checkoutUrl: "https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D"
    }
  },
  quotas: {
    maxFileSizeBytes: 512 * 1024,
    defaultDdosRpm: 100,
    ssrf: {
      maxRedirects: 3,
      maxBodyBytes: 15e5,
      timeoutMs: 8e3,
      maxScriptChunks: 6
    }
  },
  scoring: {
    baseScore: 100,
    minScore: 0,
    verdictThresholds: {
      noGoScoreBelow: 60,
      shipReadyScoreAtLeast: 85
    },
    penalties: {
      CRITICAL: { first: 25, repeat: 5, maxPerRule: 40 },
      HIGH: { first: 12, repeat: 3, maxPerRule: 21 },
      MEDIUM: { first: 5, repeat: 1, maxPerRule: 8 },
      LOW: { first: 2, repeat: 0, maxPerRule: 2 }
    }
  },
  marketplace: {
    openVsxUrl: "https://open-vsx.org/extension/jlj-lab/shipfuse",
    vsCodeUrl: "https://marketplace.visualstudio.com/items?itemName=jlj-lab.shipfuse",
    npmUrl: "https://www.npmjs.com/package/shipfuse",
    githubUrl: "https://github.com/jlj-lab-s/shipfuse"
  }
};
function getPortalUrl(path3 = "/") {
  const base = PRODUCT_CONFIG.portalOrigin.replace(/\/+$/, "");
  const cleanPath = path3.startsWith("/") ? path3 : `/${path3}`;
  return `${base}${cleanPath}`;
}
function getLicenseVerifyUrl() {
  return getPortalUrl("/api/v1/license/verify");
}
function getRuleDocsUrl(docsAnchor) {
  const anchor = docsAnchor.startsWith("#") ? docsAnchor : `#${docsAnchor}`;
  return `${getPortalUrl("/rules/")}${anchor}`;
}
function hasUnlimitedFixPrompts(tier) {
  return tier === "launch_pass" || tier === "pro_agency";
}
function hasPrivateCiGate(tier) {
  return tier === "pro_agency";
}

// ../core/dist/config/pricing-models.js
var MODEL_PRICING_TABLE = [
  {
    id: "gpt-4o",
    provider: "OpenAI",
    displayName: "OpenAI GPT-4o",
    aliases: ["gpt-4o", "gpt-4o-2024", "gpt-4.1", "gpt-4-turbo", "gpt-4"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 2.5,
    outputPer1mUsd: 10,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2e3,
    isFlagshipExpensive: true
  },
  {
    id: "gpt-4o-mini",
    provider: "OpenAI",
    displayName: "OpenAI GPT-4o mini",
    aliases: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-3.5-turbo"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 0.15,
    outputPer1mUsd: 0.6,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2e3
  },
  {
    id: "o1",
    provider: "OpenAI",
    displayName: "OpenAI o1 / o3 Reasoning",
    aliases: ["o1", "o1-preview", "o1-pro", "o3", "o3-mini"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 15,
    outputPer1mUsd: 60,
    avgAttackInputTokens: 2e3,
    avgAttackOutputTokens: 4e3,
    isFlagshipExpensive: true
  },
  {
    id: "claude-3-opus",
    provider: "Anthropic",
    displayName: "Anthropic Claude Opus",
    aliases: ["claude-3-opus", "claude-opus", "claude-opus-4"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 15,
    outputPer1mUsd: 75,
    avgAttackInputTokens: 2e3,
    avgAttackOutputTokens: 2500,
    isFlagshipExpensive: true
  },
  {
    id: "claude-3-5-sonnet",
    provider: "Anthropic",
    displayName: "Anthropic Claude Sonnet",
    aliases: ["claude-3-5-sonnet", "claude-3-7-sonnet", "claude-sonnet", "claude-sonnet-4"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 3,
    outputPer1mUsd: 15,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2e3
  },
  {
    id: "claude-3-5-haiku",
    provider: "Anthropic",
    displayName: "Anthropic Claude Haiku",
    aliases: ["claude-3-5-haiku", "claude-3-haiku", "claude-haiku"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 0.8,
    outputPer1mUsd: 4,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2e3
  },
  {
    id: "gemini-2.5-pro",
    provider: "Google Gemini",
    displayName: "Google Gemini Pro",
    aliases: ["gemini-2.5-pro", "gemini-1.5-pro", "gemini-pro"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 1.25,
    outputPer1mUsd: 10,
    avgAttackInputTokens: 2e3,
    avgAttackOutputTokens: 2e3
  },
  {
    id: "gemini-2.5-flash",
    provider: "Google Gemini",
    displayName: "Google Gemini Flash",
    aliases: ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash", "gemini-flash"],
    unit: "per_1m_tokens",
    inputPer1mUsd: 0.3,
    outputPer1mUsd: 2.5,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2e3
  },
  {
    id: "openai-images",
    provider: "OpenAI",
    displayName: "OpenAI Image Generation (DALL-E / gpt-image)",
    aliases: ["dall-e-3", "dall-e-2", "gpt-image-1", "images.generate"],
    unit: "per_request",
    perRequestUsd: 0.08,
    isMediaHighCost: true
  },
  {
    id: "replicate-media",
    provider: "Replicate",
    displayName: "Replicate GPU / Flux / Video",
    aliases: ["replicate.run", "flux-pro", "flux-dev", "replicate"],
    unit: "per_request",
    perRequestUsd: 0.12,
    isMediaHighCost: true
  },
  {
    id: "fal-media",
    provider: "fal.ai",
    displayName: "fal.ai Image / Video Generation",
    aliases: ["fal.subscribe", "fal-ai", "kling", "minimax", "sora", "video"],
    unit: "per_request",
    perRequestUsd: 0.35,
    isMediaHighCost: true
  },
  {
    id: "elevenlabs-tts",
    provider: "ElevenLabs",
    displayName: "ElevenLabs Voice Synthesis",
    aliases: ["elevenlabs", "eleven_multilingual", "eleven_turbo"],
    unit: "per_request",
    perRequestUsd: 0.15,
    isMediaHighCost: true
  }
];
var DEFAULT_LLM_MODEL_ID = "gpt-4o";
function resolveModelPricing(modelHint) {
  const normalized = (modelHint || "").toLowerCase().trim();
  if (normalized) {
    let best = null;
    for (const entry of MODEL_PRICING_TABLE) {
      for (const alias of entry.aliases) {
        const a = alias.toLowerCase();
        if (normalized.includes(a) && (!best || a.length > best.matchLen)) {
          best = { entry, matchLen: a.length };
        }
      }
    }
    if (best)
      return best.entry;
  }
  return MODEL_PRICING_TABLE[0];
}
function calculateBillShock(modelHint, options = {}) {
  const model = resolveModelPricing(modelHint);
  const rpm = Math.max(1, options.requestsPerMinute ?? PRODUCT_CONFIG.quotas.defaultDdosRpm);
  const requestsPerHour = rpm * 60;
  const multiplier = Math.max(0.1, options.multiplier ?? 1);
  let costPerRequestUsd = 0;
  if (model.unit === "per_request") {
    costPerRequestUsd = (model.perRequestUsd ?? 0.1) * multiplier;
  } else {
    const inTok = Math.max(1, options.inputTokens ?? model.avgAttackInputTokens ?? 1500);
    const outTok = Math.max(1, options.outputTokens ?? model.avgAttackOutputTokens ?? 2e3);
    const inCost = inTok / 1e6 * (model.inputPer1mUsd ?? 2.5);
    const outCost = outTok / 1e6 * (model.outputPer1mUsd ?? 10);
    costPerRequestUsd = (inCost + outCost) * multiplier;
  }
  const hourlyUsd = Math.round(costPerRequestUsd * requestsPerHour * 100) / 100;
  const dailyUsd = Math.round(hourlyUsd * 24 * 100) / 100;
  return {
    model,
    requestsPerMinute: rpm,
    requestsPerHour,
    costPerRequestUsd: Math.round(costPerRequestUsd * 1e5) / 1e5,
    hourlyUsd,
    dailyUsd
  };
}
function detectModelHintFromCode(content) {
  const explicitModelMatch = content.match(/model\s*[:=]\s*['"`]([a-zA-Z0-9._:/-]+)['"`]/i);
  if (explicitModelMatch?.[1]) {
    return explicitModelMatch[1];
  }
  const lowered = content.toLowerCase();
  const knownHints = [
    "claude-3-opus",
    "claude-opus",
    "claude-3-7-sonnet",
    "claude-3-5-sonnet",
    "claude-sonnet",
    "claude-3-5-haiku",
    "gpt-4o-mini",
    "gpt-4o",
    "o3-mini",
    "o1-preview",
    "o1-pro",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
    "gemini-1.5-pro",
    "gemini-1.5-flash",
    "dall-e-3",
    "gpt-image-1",
    "images.generate",
    "fal.subscribe",
    "replicate.run",
    "elevenlabs"
  ];
  for (const hint of knownHints) {
    if (lowered.includes(hint))
      return hint;
  }
  if (lowered.includes("anthropic"))
    return "claude-3-5-sonnet";
  if (lowered.includes("googlegenerativeai") || lowered.includes("generativelanguage"))
    return "gemini-2.5-pro";
  return DEFAULT_LLM_MODEL_ID;
}

// ../core/dist/redaction.js
var MASK_BULLETS = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
function maskPreservingPrefix(token, prefixLen) {
  if (token.length <= prefixLen + 4) {
    return "[REDACTED]";
  }
  const prefix = token.slice(0, prefixLen);
  const suffix = token.slice(-4);
  return `${prefix}${MASK_BULLETS}${suffix}`;
}
var SECRET_PATTERNS = [
  // Stripe live/test/restricted & webhook secrets
  {
    name: "stripe_key",
    regex: /\b(sk_live_|sk_test_|rk_live_|rk_test_|whsec_)([A-Za-z0-9_-]{12,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // OpenAI project / standard keys
  {
    name: "openai_key",
    regex: /\b(sk-proj-|sk-svcacct-|sk-live-|sk-)([A-Za-z0-9_-]{16,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // Anthropic API keys
  {
    name: "anthropic_key",
    regex: /\b(sk-ant-[A-Za-z0-9_-]*?)([A-Za-z0-9_-]{14,})\b/g,
    replace: (match) => maskPreservingPrefix(match, 7)
  },
  // Polar access tokens
  {
    name: "polar_token",
    regex: /\b(polar_oat_|polar_pat_)([A-Za-z0-9_-]{8,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // GitHub PATs
  {
    name: "github_token",
    regex: /\b(ghp_|gho_|ghu_|ghs_|github_pat_)([A-Za-z0-9_]{8,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // Google API keys (Gemini / Firebase)
  {
    name: "google_api_key",
    regex: /\b(AIza)([A-Za-z0-9_-]{24,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // Resend / Supabase / npm / Replicate / Slack tokens
  {
    name: "provider_token",
    regex: /\b(re_|sbp_|npm_|r8_|xoxb-|xoxp-|xapp-|hf_)([A-Za-z0-9_-]{8,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // JWTs (including Supabase service_role & anon tokens >= 40 chars)
  {
    name: "jwt",
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replace: (match) => maskPreservingPrefix(match, 6)
  },
  // Database connection strings with embedded credentials (postgres://, postgresql://, mongodb+srv://, mysql://, redis://)
  {
    name: "db_uri_creds",
    regex: /\b((?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|rediss?):\/\/)([^:\s'"`/@]+):([^@\s'"`/]+)@/gi,
    replace: (_match, scheme, user) => `${scheme}${user}:[REDACTED]@`
  },
  // Generic Authorization: Bearer <long_secret>
  {
    name: "bearer_token",
    regex: /(Bearer\s+)([A-Za-z0-9._~+/-]{20,}=*)/gi,
    replace: (_match, prefix, token) => `${prefix}${maskPreservingPrefix(token, Math.min(4, token.length))}`
  },
  // Quoted sensitive key/value assignments (JSON .mcp.json, JS/TS objects, TOML)
  {
    name: "env_assignment_quoted",
    regex: /(["']?\b[A-Z0-9_]*(?:SECRET|SERVICE_ROLE_KEY|PRIVATE_KEY|API_KEY|ACCESS_TOKEN|WEBHOOK_SECRET|PASSWORD)[A-Z0-9_]*["']?\s*[:=]\s*)(['"`])([^'"`\r\n]{10,})\2/gi,
    replace: (match, lhs, quote, val) => {
      if (val.includes(MASK_BULLETS) || val === "[REDACTED]" || /^(?:process\.env|import\.meta|Deno\.env|YOUR_|REPLACE_|changeme|example|<|\$\{)/i.test(val)) {
        return match;
      }
      return `${lhs}${quote}${maskPreservingPrefix(val, Math.min(4, val.length))}${quote}`;
    }
  },
  // Unquoted sensitive env variable assignments (SERVICE_ROLE_KEY=..., SECRET=..., API_KEY=..., PASSWORD=...)
  {
    name: "env_assignment",
    regex: /(\b[A-Z0-9_]*(?:SECRET|SERVICE_ROLE_KEY|PRIVATE_KEY|API_KEY|ACCESS_TOKEN|WEBHOOK_SECRET|PASSWORD)[A-Z0-9_]*\s*[:=]\s*)([A-Za-z0-9_.~+/@!$%^&*-]{12,})/gi,
    replace: (match, lhs, val) => {
      if (val.includes(MASK_BULLETS) || val === "[REDACTED]" || /^(?:process\.env|import\.meta|Deno\.env|YOUR_|REPLACE_|changeme|example|<|\$\{)/i.test(val)) {
        return match;
      }
      return `${lhs}${maskPreservingPrefix(val, Math.min(4, val.length))}`;
    }
  }
];
function redactSnippet(input, maxLength = 240) {
  if (!input)
    return "";
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    out = out.replace(pattern.regex, pattern.replace);
  }
  const normalized = out.replace(/\r\n/g, "\n").trim();
  if (normalized.length > maxLength) {
    return `${normalized.slice(0, maxLength - 1)}\u2026`;
  }
  return normalized;
}
function redactText(input) {
  if (!input)
    return "";
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    out = out.replace(pattern.regex, pattern.replace);
  }
  return out;
}

// ../core/dist/scoring.js
var ALL_CATEGORIES = ["COST", "SUPA", "PAY", "APP", "LIVE"];
var SEVERITY_ORDER = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3
};
function sortFindings(findings) {
  return [...findings].sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0)
      return sevDiff;
    const pathDiff = a.filePath.localeCompare(b.filePath);
    if (pathDiff !== 0)
      return pathDiff;
    if (a.line !== b.line)
      return a.line - b.line;
    return a.ruleId.localeCompare(b.ruleId);
  });
}
function computeScore(findings) {
  const countsByRule = /* @__PURE__ */ new Map();
  for (const f of findings) {
    const existing = countsByRule.get(f.ruleId);
    if (!existing) {
      countsByRule.set(f.ruleId, { severity: f.severity, count: 1 });
    } else {
      const worstSeverity = SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[existing.severity] ? f.severity : existing.severity;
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
function computeVerdict(score, findings) {
  const criticalCount = findings.filter((f) => f.severity === "CRITICAL").length;
  if (criticalCount > 0 || score < PRODUCT_CONFIG.scoring.verdictThresholds.noGoScoreBelow) {
    return "NO_GO";
  }
  if (score < PRODUCT_CONFIG.scoring.verdictThresholds.shipReadyScoreAtLeast) {
    return "WARN";
  }
  return "SHIP_READY";
}
function computeCategorySummaries(findings) {
  const summaries = {};
  for (const cat of ALL_CATEGORIES) {
    summaries[cat] = {
      category: cat,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      status: "SAFE"
    };
  }
  for (const f of findings) {
    const bucket = summaries[f.category];
    if (!bucket)
      continue;
    if (f.severity === "CRITICAL")
      bucket.critical += 1;
    else if (f.severity === "HIGH")
      bucket.high += 1;
    else if (f.severity === "MEDIUM")
      bucket.medium += 1;
    else
      bucket.low += 1;
  }
  for (const cat of ALL_CATEGORIES) {
    const bucket = summaries[cat];
    if (bucket.critical > 0)
      bucket.status = "BLOWN";
    else if (bucket.high > 0 || bucket.medium > 0)
      bucket.status = "WARN";
    else
      bucket.status = "SAFE";
  }
  return summaries;
}
function computeBlastRadius(findings) {
  const seenKey = /* @__PURE__ */ new Map();
  for (const f of findings) {
    if (f.category !== "COST" || typeof f.estimatedHourlyUsd !== "number" || f.estimatedHourlyUsd <= 0) {
      continue;
    }
    const dedupeKey = `${f.filePath}::${f.ruleId}`;
    const current = seenKey.get(dedupeKey);
    const hourlyUsd2 = Math.round(f.estimatedHourlyUsd * 100) / 100;
    if (!current || hourlyUsd2 > current.hourlyUsd) {
      seenKey.set(dedupeKey, {
        ruleId: f.ruleId,
        filePath: f.filePath,
        model: f.estimatedModel || "LLM / Media API",
        hourlyUsd: hourlyUsd2
      });
    }
  }
  const bestByFile = /* @__PURE__ */ new Map();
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
function buildUpgradeMessage(ruleId) {
  const { launchPass, proAgency } = PRODUCT_CONFIG.pricing;
  return [
    `[ShipFuse Free Tier \u2014 1st Fix Prompt unlocked above; ${ruleId} fix locked]`,
    `Unlock unlimited AI Fix Prompts, deterministic SQL/Stripe/Rate-Limit patches, .cursor/rules/shipfuse.mdc, and HTML/PDF Launch-Ready Dossiers:`,
    `- ${launchPass.name} (${launchPass.billingLabel}): ${launchPass.checkoutUrl}`,
    `- ${proAgency.name} (${proAgency.billingLabel}): ${proAgency.checkoutUrl}`
  ].join("\n");
}
function applyTierGating(findings, tier) {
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
      patchSnippet: void 0,
      gated: true
    };
  });
}

// ../core/dist/rules/cost.js
var JS_TS_EXT_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/i;
var DOC_OR_SQL_EXT_RE = /\.(?:md|mdx|txt|sql)$/i;
var RATE_LIMIT_GUARD_RE = /\b(?:ratelimit|Ratelimit|rateLimiter|checkRateLimit|rateLimit|throttle|upstash|slidingWindow|fixedWindow|tokenBucket)\b|\.limit\s*\(|status\s*[:=]\s*429\b|,\s*429\s*\)/;
var AUTH_GUARD_RE = /\b(?:getUser|requireUser|currentUser|getAuth|auth\s*\(|getServerSession|getSession|verifyJwt|verifyToken|jwtVerify|requireAuth|authenticate|withAuth|validateSession)\b|headers(?:\.get)?\s*\(\s*['"`](?:authorization|x-api-key|x-auth-token)['"`]\s*\)|\bAuthorization\b|\bx-api-key\b|status\s*[:=]\s*401\b|,\s*401\s*\)/i;
var LLM_CALL_RE = /\b(?:chat\.completions\.create|completions\.create|responses\.create|messages\.create|generateText|streamText|generateObject|streamObject|generateContent|generateContentStream)\s*\(|fetch\s*\(\s*['"`][^'"`]*?(?:api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com)/;
var MEDIA_CALL_RE = /\b(?:replicate\.run|replicate\.predictions\.create|fal\.subscribe|fal\.run|images\.generate|images\.edit|textToSpeech|generateAudio|video\.generate)\s*\(|api\.elevenlabs\.io|\belevenlabs\.(?:generate|textToSpeech|stream)\s*\(|\bnew\s+ElevenLabsClient\b|\bsora-(?:\d|turbo)\b/i;
var MAX_TOKENS_CAP_RE = /\b(?:max_tokens|maxOutputTokens|maxCompletionTokens|maxTokens|max_output_tokens)\b/;
var QUOTA_CREDIT_GUARD_RE = /\b(?:credit|credits|quota|balance|allowance|usage|decrementCredits|consumeCredit|checkQuota|checkUserQuota|remainingCredits|hasCredits)\b/i;
var STREAMING_AI_RE = /\b(?:streamText|streamObject|generateContentStream|StreamingTextResponse|toDataStreamResponse|toTextStreamResponse)\b|\bstream\s*:\s*true\b/;
var READABLE_STREAM_RE = /\bnew\s+ReadableStream\b/;
var STREAM_TIMEOUT_GUARD_RE = /\b(?:maxDuration|AbortSignal\.timeout|AbortController|req\.signal|request\.signal|signal\s*:)\b/;
var FLAGSHIP_MODEL_RE = /['"`](gpt-4o(?!-mini)(?:-[a-z0-9._-]+)?|gpt-4\.1(?!-mini)|gpt-4-turbo|o1(?:-(?:preview|pro))?|o3(?!-mini)|claude-(?:3-)?opus(?:-[a-z0-9._-]+)?)['"`]/i;
var PROXY_HOST_RE = /https?:\/\/(?:api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com)/i;
var PROXY_ALLOWLIST_OR_QUOTA_RE = /\b(?:ALLOWED_MODELS|allowedModels|allowlist|whitelist|ratelimit|Ratelimit|rateLimiter|checkRateLimit|quota|credits|z\.enum)\b|\.limit\s*\(/i;
function isTestFile(path3) {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path3);
}
function isCodeFile(path3) {
  if (DOC_OR_SQL_EXT_RE.test(path3))
    return false;
  if (isTestFile(path3))
    return false;
  return JS_TS_EXT_RE.test(path3);
}
function stripCommentsPreservingLines(code) {
  const withoutBlock = code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return withoutBlock.replace(/(^|[\s;{}(),])(\/\/[^\n]*)/g, (_m, lead, comment) => lead + " ".repeat(comment.length));
}
function getLineNumber(content, index) {
  if (index <= 0)
    return 1;
  let line = 1;
  for (let i = 0; i < index && i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10)
      line += 1;
  }
  return line;
}
function getLineSnippet(content, line) {
  const lines = content.split(/\r?\n/);
  const target = lines[Math.max(0, line - 1)] ?? "";
  return redactSnippet(target.trim() || lines.slice(Math.max(0, line - 1), line + 2).join(" ").trim());
}
function isApiRouteFile(path3, stripped) {
  const p = path3.toLowerCase();
  if (/(?:^|\/)app\/api\/.*\/route\.[tj]sx?$/.test(p) || /(?:^|\/)pages\/api\/.*\.[tj]sx?$/.test(p) || /(?:^|\/)(?:api|routes|handlers|endpoints)\/.*\.[tj]sx?$/.test(p)) {
    return true;
  }
  if (/^\s*(?:app|router)\.(?:post|put|patch|get|all)\s*\(/m.test(stripped) || /^\s*export\s+(?:async\s+)?function\s+(?:POST|PUT|PATCH|GET|onRequest)\s*\(/m.test(stripped) || /^\s*export\s+default\s*\{[\s\S]*?\bfetch\s*\(/m.test(stripped)) {
    return true;
  }
  return false;
}
function isServerActionFile(stripped) {
  return /['"]use server['"]/.test(stripped);
}
function detectMediaModelHint(stripped) {
  const lower = stripped.toLowerCase();
  if (lower.includes("fal.subscribe") || lower.includes("fal.run") || lower.includes("sora") || lower.includes("kling")) {
    return "fal.subscribe";
  }
  if (lower.includes("elevenlabs") || lower.includes("texttospeech") || lower.includes("eleven_")) {
    return "elevenlabs";
  }
  if (lower.includes("replicate.run") || lower.includes("replicate") || lower.includes("flux-")) {
    return "replicate.run";
  }
  if (lower.includes("images.generate") || lower.includes("dall-e") || lower.includes("gpt-image")) {
    return "images.generate";
  }
  return detectModelHintFromCode(stripped);
}
function extractBalancedParenArgs(code, openParenIdx) {
  if (code[openParenIdx] !== "(")
    return null;
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let quote = null;
  let escaped = false;
  const args = [];
  let argStart = openParenIdx + 1;
  for (let i = openParenIdx; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")") {
      parenDepth -= 1;
      if (parenDepth === 0) {
        const lastArg = code.slice(argStart, i).trim();
        if (lastArg.length > 0 || args.length > 0) {
          args.push(lastArg);
        }
        return { fullEnd: i, args };
      }
    } else if (ch === "{") {
      braceDepth += 1;
    } else if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === "," && parenDepth === 1 && braceDepth === 0 && bracketDepth === 0) {
      args.push(code.slice(argStart, i).trim());
      argStart = i + 1;
    }
  }
  return null;
}
function extractBalancedBraceBlock(code, openBraceIdx) {
  if (code[openBraceIdx] !== "{")
    return null;
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = openBraceIdx; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      if (escaped)
        escaped = false;
      else if (ch === "\\")
        escaped = true;
      else if (ch === quote)
        quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{")
      depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return code.slice(openBraceIdx, i + 1);
      }
    }
  }
  return null;
}
function buildCostFinding(params) {
  return {
    ruleId: params.ruleId,
    category: "COST",
    severity: params.severity,
    title: params.title,
    message: params.message,
    filePath: params.file.path,
    line: params.line,
    snippet: getLineSnippet(params.file.content, params.line),
    estimatedHourlyUsd: params.estimatedHourlyUsd,
    estimatedModel: params.estimatedModel,
    fixPrompt: params.fixPrompt,
    patchSnippet: params.patchSnippet,
    docsAnchor: `#rule-${params.ruleId}`
  };
}
function evaluateCost001(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped))
      continue;
    const llmMatch = LLM_CALL_RE.exec(stripped);
    if (!llmMatch)
      continue;
    if (RATE_LIMIT_GUARD_RE.test(stripped))
      continue;
    const hint = detectModelHintFromCode(stripped);
    const calc = calculateBillShock(hint);
    const line = getLineNumber(file.content, llmMatch.index);
    findings.push(buildCostFinding({
      ruleId: "COST-001",
      severity: "CRITICAL",
      title: "Unthrottled Public AI Route (No Rate Limit)",
      message: `Public route ${file.path} invokes ${calc.model.displayName} with no rate-limit guard. An automated script at 100 req/min could burn ~$${calc.hourlyUsd.toFixed(2)}/hr.`,
      file,
      line,
      estimatedHourlyUsd: calc.hourlyUsd,
      estimatedModel: calc.model.id,
      fixPrompt: `Add sliding-window rate limiting (e.g. Upstash @upstash/ratelimit or Cloudflare Rate Limiting) at the top of ${file.path} before invoking ${calc.model.id}, returning HTTP 429 when exceeded.`,
      patchSnippet: `const { success } = await ratelimit.limit(userId ?? ip);
if (!success) return Response.json({ error: 'Rate limit exceeded' }, { status: 429 });`
    }));
  }
  return findings;
}
function evaluateCost002(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped) && !isServerActionFile(stripped))
      continue;
    const aiMatch = LLM_CALL_RE.exec(stripped) ?? MEDIA_CALL_RE.exec(stripped);
    if (!aiMatch)
      continue;
    if (AUTH_GUARD_RE.test(stripped))
      continue;
    const hint = MEDIA_CALL_RE.test(stripped) && !LLM_CALL_RE.test(stripped) ? detectMediaModelHint(stripped) : detectModelHintFromCode(stripped);
    const calc = calculateBillShock(hint);
    const line = getLineNumber(file.content, aiMatch.index);
    findings.push(buildCostFinding({
      ruleId: "COST-002",
      severity: "CRITICAL",
      title: "Unauthenticated AI Endpoint or Server Action",
      message: `${file.path} calls ${calc.model.displayName} without verifying user identity or session. Anonymous bots can invoke paid AI calls directly (~$${calc.hourlyUsd.toFixed(2)}/hr at 100 req/min).`,
      file,
      line,
      estimatedHourlyUsd: calc.hourlyUsd,
      estimatedModel: calc.model.id,
      fixPrompt: `Verify an authenticated user/session (e.g. supabase.auth.getUser() or getServerSession()) at the top of ${file.path} and return 401 Unauthorized before any AI call.`,
      patchSnippet: `const user = await requireUser(req);
if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });`
    }));
  }
  return findings;
}
function evaluateCost003(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    const llmMatch = LLM_CALL_RE.exec(stripped);
    if (!llmMatch)
      continue;
    if (MAX_TOKENS_CAP_RE.test(stripped))
      continue;
    const hint = detectModelHintFromCode(stripped);
    const calc = calculateBillShock(hint, { multiplier: 1.5 });
    const line = getLineNumber(file.content, llmMatch.index);
    findings.push(buildCostFinding({
      ruleId: "COST-003",
      severity: "HIGH",
      title: "Missing max_tokens / maxOutputTokens Output Cap",
      message: `${file.path} invokes ${calc.model.displayName} without a max_tokens / maxOutputTokens limit, letting prompt-injection or verbose completions run up to +50% higher token spend (~$${calc.hourlyUsd.toFixed(2)}/hr).`,
      file,
      line,
      estimatedHourlyUsd: calc.hourlyUsd,
      estimatedModel: calc.model.id,
      fixPrompt: `Set an explicit output token ceiling (max_tokens / maxOutputTokens, e.g. 600\u20131024) and truncate oversized user prompts in ${file.path}.`,
      patchSnippet: `max_tokens: 600, // or maxOutputTokens: 600 for Vercel AI SDK / Gemini`
    }));
  }
  return findings;
}
function evaluateCost004(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped) && !isServerActionFile(stripped))
      continue;
    const mediaMatch = MEDIA_CALL_RE.exec(stripped);
    if (!mediaMatch)
      continue;
    const hasRateLimit = RATE_LIMIT_GUARD_RE.test(stripped);
    const hasQuota = QUOTA_CREDIT_GUARD_RE.test(stripped);
    if (hasRateLimit && hasQuota)
      continue;
    const hint = detectMediaModelHint(stripped);
    const calc = calculateBillShock(hint);
    const line = getLineNumber(file.content, mediaMatch.index);
    findings.push(buildCostFinding({
      ruleId: "COST-004",
      severity: "CRITICAL",
      title: "Unprotected High-Cost Media Generation Route",
      message: `${file.path} invokes ${calc.model.displayName} without both rate limiting and a user credit/quota check. GPU image/video/audio abuse can spike to ~$${calc.hourlyUsd.toFixed(2)}/hr.`,
      file,
      line,
      estimatedHourlyUsd: calc.hourlyUsd,
      estimatedModel: calc.model.id,
      fixPrompt: `Gate ${file.path} behind authenticated user verification, a sliding-window rate limit, and an atomic user credit/quota deduction before calling ${calc.model.provider}.`,
      patchSnippet: `const rl = await ratelimit.limit(user.id);
if (!rl.success) return Response.json({ error: 'Too many requests' }, { status: 429 });
const allowed = await consumeUserCredit(user.id);
if (!allowed) return Response.json({ error: 'Quota exceeded' }, { status: 402 });`
    }));
  }
  return findings;
}
function evaluateCost005(ctx) {
  const findings = [];
  const effectRe = /\b(?:React\.)?useEffect\s*\(/g;
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!stripped.includes("useEffect"))
      continue;
    const actionImportMatch = stripped.match(/import\s*\{([^}]+)\}\s*from\s*['"][^'"]*actions?[^'"]*['"]/i);
    const importedActions = actionImportMatch ? actionImportMatch[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean) : [];
    effectRe.lastIndex = 0;
    let m;
    while ((m = effectRe.exec(stripped)) !== null) {
      const openParenIdx = stripped.indexOf("(", m.index);
      const extracted = extractBalancedParenArgs(stripped, openParenIdx);
      if (!extracted)
        continue;
      if (extracted.args.length >= 2)
        continue;
      const effectBody = extracted.args[0] ?? "";
      const callsFetchOrAction = /\bfetch\s*\(|axios\.(?:get|post|put|patch|delete)\s*\(/.test(effectBody) || importedActions.some((fnName) => new RegExp(`\\b${fnName}\\s*\\(`).test(effectBody));
      if (!callsFetchOrAction)
        continue;
      const line = getLineNumber(file.content, m.index);
      findings.push(buildCostFinding({
        ruleId: "COST-005",
        severity: "HIGH",
        title: "React useEffect Infinite Fetch Loop (Missing Dependency Array)",
        message: `useEffect in ${file.path} invokes fetch/action without a dependency array. Every state update re-triggers the API request in an infinite loop, multiplying backend and AI spend.`,
        file,
        line,
        fixPrompt: `Add an explicit dependency array (e.g. [] for mount-only or [userId]) to the useEffect call on line ${line} of ${file.path}, or move the request to an event handler / React Query.`,
        patchSnippet: `useEffect(() => {
  // existing effect body
}, []); // <- explicit dependency array prevents infinite re-renders`
      }));
      break;
    }
  }
  return findings;
}
function hasLowAttemptCap(loopHeaderAndBody) {
  const capMatch = loopHeaderAndBody.match(/\b(?:attempt|attempts|retry|retries|tryCount|count|i|n|maxRetries|maxAttempts)\s*(?:<=?|<|>=?)\s*(\d+)\b|\b(?:maxRetries|maxAttempts|MAX_RETRIES|MAX_ATTEMPTS)\s*[:=]\s*(\d+)\b/i);
  if (!capMatch)
    return false;
  const num = Number(capMatch[1] ?? capMatch[2]);
  return Number.isFinite(num) && num >= 0 && num <= 3;
}
function evaluateCost006(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!LLM_CALL_RE.test(stripped) && !/\bnew\s+(?:OpenAI|Anthropic)\b/.test(stripped))
      continue;
    const highRetryConfig = stripped.match(/\b(?:maxRetries|retries|maxAttempts)\s*[:=]\s*(\d+)\b/);
    if (highRetryConfig && Number(highRetryConfig[1]) > 3) {
      const line = getLineNumber(file.content, highRetryConfig.index ?? 0);
      findings.push(buildCostFinding({
        ruleId: "COST-006",
        severity: "MEDIUM",
        title: "High or Uncapped LLM Retry Limit",
        message: `${file.path} configures ${highRetryConfig[0]} (> 3 attempts). Retrying failed or slow LLM requests amplifies token spend and upstream rate-limit cascades.`,
        file,
        line,
        fixPrompt: `Cap LLM client/wrapper retries in ${file.path} to <= 2 or 3 attempts with exponential backoff and abort on 4xx errors.`,
        patchSnippet: `maxRetries: 2`
      }));
      continue;
    }
    const loopRe = /\b(?:while|for)\s*\(([^)]*)\)\s*\{/g;
    let foundLine = null;
    let m;
    while ((m = loopRe.exec(stripped)) !== null) {
      const braceIdx = stripped.indexOf("{", m.index);
      const block = extractBalancedBraceBlock(stripped, braceIdx);
      if (!block)
        continue;
      if (!LLM_CALL_RE.test(block))
        continue;
      const combined = `${m[1]} ${block}`;
      if (!hasLowAttemptCap(combined)) {
        foundLine = getLineNumber(file.content, m.index);
        break;
      }
    }
    if (foundLine === null) {
      const retryHelperRe = /\b(?:pRetry|asyncRetry|withRetry|retry)\s*\(/g;
      while ((m = retryHelperRe.exec(stripped)) !== null) {
        const parenIdx = stripped.indexOf("(", m.index);
        const extracted = extractBalancedParenArgs(stripped, parenIdx);
        if (!extracted)
          continue;
        const callText = extracted.args.join(", ");
        if (LLM_CALL_RE.test(callText) && !hasLowAttemptCap(callText)) {
          foundLine = getLineNumber(file.content, m.index);
          break;
        }
      }
    }
    if (foundLine !== null) {
      findings.push(buildCostFinding({
        ruleId: "COST-006",
        severity: "MEDIUM",
        title: "Uncapped Retry Loop Around LLM Call",
        message: `${file.path} wraps an LLM SDK call in a retry loop without an explicit low attempt ceiling (<= 3). Transient errors can trigger runaway token charges.`,
        file,
        line: foundLine,
        fixPrompt: `Add an explicit low retry cap (maxAttempts <= 3) and bail immediately on non-retryable 4xx responses in ${file.path}.`,
        patchSnippet: `const MAX_RETRIES = 2;
for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) { /* LLM call */ }`
      }));
    }
  }
  return findings;
}
function evaluateCost007(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped))
      continue;
    const streamMatch = STREAMING_AI_RE.exec(stripped) ?? (LLM_CALL_RE.test(stripped) ? READABLE_STREAM_RE.exec(stripped) : null);
    if (!streamMatch)
      continue;
    if (STREAM_TIMEOUT_GUARD_RE.test(stripped))
      continue;
    const line = getLineNumber(file.content, streamMatch.index);
    findings.push(buildCostFinding({
      ruleId: "COST-007",
      severity: "MEDIUM",
      title: "Streaming AI Route Missing Timeout or Abort Signal",
      message: `Streaming AI route ${file.path} has no maxDuration export or AbortSignal.timeout / req.signal cancellation, leaving long-lived streams billing if the client disconnects.`,
      file,
      line,
      fixPrompt: `Export \`maxDuration\` (e.g. 30) and forward \`AbortSignal.any([req.signal, AbortSignal.timeout(25000)])\` into the AI SDK call in ${file.path}.`,
      patchSnippet: `export const maxDuration = 30;
// Pass { abortSignal: req.signal } or { signal: AbortSignal.timeout(25000) } to the AI call`
    }));
  }
  return findings;
}
function evaluateCost008(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped))
      continue;
    if (AUTH_GUARD_RE.test(stripped))
      continue;
    const modelMatch = FLAGSHIP_MODEL_RE.exec(stripped);
    if (!modelMatch)
      continue;
    const flagshipModel = modelMatch[1];
    const calc = calculateBillShock(flagshipModel);
    const line = getLineNumber(file.content, modelMatch.index);
    findings.push(buildCostFinding({
      ruleId: "COST-008",
      severity: "HIGH",
      title: "Flagship Expensive Model Exposed on Unauthenticated Route",
      message: `Unauthenticated public route ${file.path} invokes flagship model "${flagshipModel}" (~$${calc.hourlyUsd.toFixed(2)}/hr at 100 req/min). Require authentication or downgrade public tiers to a mini/flash model.`,
      file,
      line,
      estimatedHourlyUsd: calc.hourlyUsd,
      estimatedModel: calc.model.id,
      fixPrompt: `Require authenticated Pro/paid user verification before routing to ${flagshipModel} in ${file.path}, or default unauthenticated/free callers to a lower-cost model like gpt-4o-mini or gemini-2.5-flash.`,
      patchSnippet: `const model = user?.isPro ? '${flagshipModel}' : 'gpt-4o-mini';`
    }));
  }
  return findings;
}
function evaluateCost009(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile(file.path))
      continue;
    const stripped = stripCommentsPreservingLines(file.content);
    if (!isApiRouteFile(file.path, stripped) && !isServerActionFile(stripped))
      continue;
    const hostMatch = PROXY_HOST_RE.exec(stripped);
    if (!hostMatch)
      continue;
    const forwardsClientBody = /\b(?:req|request)\.body\b|body\s*:\s*(?:await\s+(?:req|request)\.(?:text|json)\(\)|JSON\.stringify\s*\(\s*(?:body|payload|await\s+(?:req|request)\.json\(\))\s*\)|rawBody)/.test(stripped);
    if (!forwardsClientBody)
      continue;
    if (PROXY_ALLOWLIST_OR_QUOTA_RE.test(stripped))
      continue;
    const calc = calculateBillShock(detectModelHintFromCode(stripped));
    const line = getLineNumber(file.content, hostMatch.index);
    findings.push(buildCostFinding({
      ruleId: "COST-009",
      severity: "HIGH",
      title: "Open LLM Proxy Forwarding Raw Client Body",
      message: `${file.path} forwards client request payloads directly to ${hostMatch[0]} without a model allowlist or quota check. Attackers can supply arbitrary models (e.g. o1/opus) and max_tokens.`,
      file,
      line,
      estimatedHourlyUsd: calc.hourlyUsd,
      estimatedModel: calc.model.id,
      fixPrompt: `Replace raw req.body passthrough in ${file.path} with strict schema validation (zod), an explicit ALLOWED_MODELS whitelist, capped max_tokens, and per-user rate/quota enforcement.`,
      patchSnippet: `const ALLOWED_MODELS = new Set(['gpt-4o-mini']);
if (!ALLOWED_MODELS.has(body.model)) return Response.json({ error: 'Model not allowed' }, { status: 400 });`
    }));
  }
  return findings;
}
var COST_RULES = [
  {
    id: "COST-001",
    category: "COST",
    severity: "CRITICAL",
    title: "Unthrottled Public AI Route (No Rate Limit)",
    docsAnchor: "#rule-COST-001",
    evaluate: evaluateCost001
  },
  {
    id: "COST-002",
    category: "COST",
    severity: "CRITICAL",
    title: "Unauthenticated AI Endpoint or Server Action",
    docsAnchor: "#rule-COST-002",
    evaluate: evaluateCost002
  },
  {
    id: "COST-003",
    category: "COST",
    severity: "HIGH",
    title: "Missing max_tokens / maxOutputTokens Output Cap",
    docsAnchor: "#rule-COST-003",
    evaluate: evaluateCost003
  },
  {
    id: "COST-004",
    category: "COST",
    severity: "CRITICAL",
    title: "Unprotected High-Cost Media Generation Route",
    docsAnchor: "#rule-COST-004",
    evaluate: evaluateCost004
  },
  {
    id: "COST-005",
    category: "COST",
    severity: "HIGH",
    title: "React useEffect Infinite Fetch Loop (Missing Dependency Array)",
    docsAnchor: "#rule-COST-005",
    evaluate: evaluateCost005
  },
  {
    id: "COST-006",
    category: "COST",
    severity: "MEDIUM",
    title: "Uncapped Retry Loop Around LLM Call",
    docsAnchor: "#rule-COST-006",
    evaluate: evaluateCost006
  },
  {
    id: "COST-007",
    category: "COST",
    severity: "MEDIUM",
    title: "Streaming AI Route Missing Timeout or Abort Signal",
    docsAnchor: "#rule-COST-007",
    evaluate: evaluateCost007
  },
  {
    id: "COST-008",
    category: "COST",
    severity: "HIGH",
    title: "Flagship Expensive Model Exposed on Unauthenticated Route",
    docsAnchor: "#rule-COST-008",
    evaluate: evaluateCost008
  },
  {
    id: "COST-009",
    category: "COST",
    severity: "HIGH",
    title: "Open LLM Proxy Forwarding Raw Client Body",
    docsAnchor: "#rule-COST-009",
    evaluate: evaluateCost009
  }
];

// ../core/dist/rules/supabase.js
function getLineNumber2(content, index) {
  if (index <= 0)
    return 1;
  let line = 1;
  const limit = Math.min(index, content.length);
  for (let i = 0; i < limit; i++) {
    if (content.charCodeAt(i) === 10)
      line++;
  }
  return line;
}
function getSnippetAtLine(content, line, spanLines = 1) {
  const lines = content.split(/\r?\n/);
  const start = Math.max(0, line - 1);
  const end = Math.min(lines.length, start + spanLines);
  return redactSnippet(lines.slice(start, end).join("\n"));
}
function stripSqlCommentsPreservingOffsets(sql) {
  const chars = sql.split("");
  const len = chars.length;
  let i = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let dollarTag = null;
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
      if (chars[i] === "'")
        inSingleQuote = false;
      i++;
      continue;
    }
    if (inDoubleQuote) {
      if (chars[i] === '"' && chars[i + 1] === '"') {
        i += 2;
        continue;
      }
      if (chars[i] === '"')
        inDoubleQuote = false;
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
    if (chars[i] === "$") {
      const m = /^\$[A-Za-z_0-9]*\$/.exec(sql.slice(i));
      if (m) {
        dollarTag = m[0];
        i += dollarTag.length;
        continue;
      }
    }
    if (chars[i] === "-" && chars[i + 1] === "-") {
      while (i < len && chars[i] !== "\n") {
        chars[i] = " ";
        i++;
      }
      continue;
    }
    if (chars[i] === "/" && chars[i + 1] === "*") {
      chars[i] = " ";
      chars[i + 1] = " ";
      i += 2;
      while (i < len && !(chars[i] === "*" && chars[i + 1] === "/")) {
        if (chars[i] !== "\n")
          chars[i] = " ";
        i++;
      }
      if (i + 1 < len) {
        chars[i] = " ";
        chars[i + 1] = " ";
        i += 2;
      }
      continue;
    }
    i++;
  }
  return chars.join("");
}
function splitSqlStatements(strippedSql) {
  const statements = [];
  const len = strippedSql.length;
  let start = 0;
  let i = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let dollarTag = null;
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
      if (ch === "'")
        inSingleQuote = false;
      i++;
      continue;
    }
    if (inDoubleQuote) {
      if (ch === '"' && strippedSql[i + 1] === '"') {
        i += 2;
        continue;
      }
      if (ch === '"')
        inDoubleQuote = false;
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
    if (ch === "$") {
      const m = /^\$[A-Za-z_0-9]*\$/.exec(strippedSql.slice(i));
      if (m) {
        dollarTag = m[0];
        i += dollarTag.length;
        continue;
      }
    }
    if (ch === ";") {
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
function unquoteIdent(ident) {
  if (!ident)
    return "";
  return ident.replace(/^"|"$/g, "").trim().toLowerCase();
}
function normalizeTableKey(schema, table) {
  const s = unquoteIdent(schema) || "public";
  const t = unquoteIdent(table);
  return `${s}.${t}`;
}
function isSqlFile(file) {
  return file.path.toLowerCase().endsWith(".sql");
}
function isTsJsFile(file) {
  return /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i.test(file.path);
}
function isTestFile2(path3) {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path3);
}
function isClientFile(file) {
  const p = file.path.toLowerCase();
  const hasUseClient = /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use client['"]\s*;?/m.test(file.content);
  const hasUseServer = /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use server['"]\s*;?/m.test(file.content);
  if (hasUseServer)
    return false;
  if (hasUseClient)
    return true;
  return /(?:^|\/)(?:src\/)?components\//.test(p);
}
function isSupabaseConfigToml(file) {
  const p = file.path.toLowerCase();
  return p === "supabase/config.toml" || p.endsWith("/supabase/config.toml");
}
function parsePolicyHeader(stmtText) {
  const m = /^CREATE\s+POLICY\s+("[^"]+"|[^\s]+)\s+ON\s+(?:("[^"]+"|[a-zA-Z_][\w$]*)\.)?("[^"]+"|[a-zA-Z_][\w$]*)/i.exec(stmtText);
  if (!m)
    return null;
  const policyName = unquoteIdent(m[1]);
  const rawSchema = m[2];
  const rawTable = m[3];
  const schema = unquoteIdent(rawSchema) || "public";
  const table = unquoteIdent(rawTable);
  const tableRef = rawSchema ? `${rawSchema}.${rawTable}` : rawTable;
  const cmdMatch = /\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i.exec(stmtText);
  const command = cmdMatch ? cmdMatch[1].toUpperCase() : "ALL";
  return { policyName, schema, table, tableRef, command };
}
function stripFunctionBody(stmtText) {
  return stmtText.replace(/\$[A-Za-z_0-9]*\$[\s\S]*?\$[A-Za-z_0-9]*\$/g, "$$BODY$$").replace(/'(?:''|[^'])*'/g, "''");
}
function findCodeLinesWithoutComments(content) {
  const lines = content.split(/\r?\n/);
  const result = [];
  let inBlockComment = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (inBlockComment) {
      if (trimmed.includes("*/")) {
        inBlockComment = false;
      }
      continue;
    }
    if (trimmed.startsWith("/*")) {
      if (!trimmed.includes("*/")) {
        inBlockComment = true;
      }
      continue;
    }
    if (trimmed.startsWith("//"))
      continue;
    result.push({ line: i + 1, text: raw });
  }
  return result;
}
function getMigrationScope(filePath) {
  const norm = filePath.replace(/\\/g, "/").toLowerCase();
  const supaIdx = norm.indexOf("/supabase/");
  if (supaIdx >= 0)
    return norm.slice(0, supaIdx);
  if (norm.startsWith("supabase/"))
    return "";
  const lastSlash = norm.lastIndexOf("/");
  return lastSlash >= 0 ? norm.slice(0, lastSlash) : "";
}
var SUPA_001 = {
  id: "SUPA-001",
  category: "SUPA",
  severity: "CRITICAL",
  title: "Table Created Without Row Level Security (RLS)",
  docsAnchor: "#rule-SUPA-001",
  evaluate(ctx) {
    const sqlFiles = ctx.files.filter(isSqlFile);
    const rlsEnabled = /* @__PURE__ */ new Set();
    const parsedFiles = [];
    for (const file of sqlFiles) {
      const scope = getMigrationScope(file.path);
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);
      parsedFiles.push({ file, scope, statements });
      for (const stmt of statements) {
        const alterRegex = /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:("[^"]+"|[a-zA-Z_][\w$]*)\.)?("[^"]+"|[a-zA-Z_][\w$]*)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\b/gi;
        let m;
        while ((m = alterRegex.exec(stmt.text)) !== null) {
          rlsEnabled.add(`${scope}::${normalizeTableKey(m[1], m[2])}`);
        }
      }
    }
    const findings = [];
    for (const { file, scope, statements } of parsedFiles) {
      for (const stmt of statements) {
        const createMatch = /^CREATE\s+(?:(TEMP|TEMPORARY)\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:("[^"]+"|[a-zA-Z_][\w$]*)\.)?("[^"]+"|[a-zA-Z_][\w$]*)/i.exec(stmt.text);
        if (!createMatch)
          continue;
        if (createMatch[1])
          continue;
        const schema = unquoteIdent(createMatch[2]) || "public";
        if (schema === "pg_catalog" || schema === "pg_temp" || schema === "information_schema") {
          continue;
        }
        const tableKey = `${scope}::${normalizeTableKey(createMatch[2], createMatch[3])}`;
        if (rlsEnabled.has(tableKey))
          continue;
        const tableRef = createMatch[2] ? `${createMatch[2]}.${createMatch[3]}` : createMatch[3];
        const bareTable = unquoteIdent(createMatch[3]);
        const line = getLineNumber2(file.content, stmt.startIndex);
        findings.push({
          ruleId: "SUPA-001",
          category: "SUPA",
          severity: "CRITICAL",
          title: "Table Created Without Row Level Security (RLS)",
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
          ].join("\n"),
          docsAnchor: "#rule-SUPA-001"
        });
      }
    }
    return findings;
  }
};
var SUPA_002 = {
  id: "SUPA-002",
  category: "SUPA",
  severity: "CRITICAL",
  title: "Overly Permissive USING (true) RLS Policy",
  docsAnchor: "#rule-SUPA-002",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file))
        continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);
      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header)
          continue;
        if (header.command === "INSERT")
          continue;
        if (header.table.startsWith("public_"))
          continue;
        if (header.schema === "storage" && header.table === "objects")
          continue;
        if (!/\bUSING\s*\(\s*\(?\s*true\s*\)?\s*\)/i.test(stmt.text))
          continue;
        const line = getLineNumber2(file.content, stmt.startIndex);
        findings.push({
          ruleId: "SUPA-002",
          category: "SUPA",
          severity: "CRITICAL",
          title: "Overly Permissive USING (true) RLS Policy",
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
          ].join("\n"),
          docsAnchor: "#rule-SUPA-002"
        });
      }
    }
    return findings;
  }
};
var SUPA_003 = {
  id: "SUPA-003",
  category: "SUPA",
  severity: "CRITICAL",
  title: "Cross-Tenant BOLA Policy Without auth.uid() Ownership Check",
  docsAnchor: "#rule-SUPA-003",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file))
        continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);
      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header)
          continue;
        if (header.table.startsWith("public_"))
          continue;
        const hasAuthUid = /\bauth\.uid\s*\(\s*\)/i.test(stmt.text);
        if (hasAuthUid)
          continue;
        const hasAuthRoleCheck = /\bauth\.role\s*\(\s*\)\s*=\s*'authenticated'/i.test(stmt.text);
        const hasToAuthenticatedUsingTrue = /\bTO\s+authenticated\b/i.test(stmt.text) && /\bUSING\s*\(\s*\(?\s*true\s*\)?\s*\)/i.test(stmt.text);
        if (!hasAuthRoleCheck && !hasToAuthenticatedUsingTrue)
          continue;
        const line = getLineNumber2(file.content, stmt.startIndex);
        findings.push({
          ruleId: "SUPA-003",
          category: "SUPA",
          severity: "CRITICAL",
          title: "Cross-Tenant BOLA Policy Without auth.uid() Ownership Check",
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
          ].join("\n"),
          docsAnchor: "#rule-SUPA-003"
        });
      }
    }
    return findings;
  }
};
var SUPA_004 = {
  id: "SUPA-004",
  category: "SUPA",
  severity: "HIGH",
  title: "INSERT/UPDATE RLS Policy Missing Explicit WITH CHECK Clause",
  docsAnchor: "#rule-SUPA-004",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file))
        continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);
      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header)
          continue;
        if (header.command !== "INSERT" && header.command !== "UPDATE")
          continue;
        if (/\bWITH\s+CHECK\s*\(/i.test(stmt.text))
          continue;
        const line = getLineNumber2(file.content, stmt.startIndex);
        findings.push({
          ruleId: "SUPA-004",
          category: "SUPA",
          severity: "HIGH",
          title: "INSERT/UPDATE RLS Policy Missing Explicit WITH CHECK Clause",
          message: `${header.command} policy "${header.policyName}" on "${header.tableRef}" omits WITH CHECK (...), allowing callers to insert or reassign rows with someone else's user_id.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 2),
          fixPrompt: `Add an explicit WITH CHECK (auth.uid() = user_id) clause to policy "${header.policyName}" on ${header.tableRef} in ${file.path}.`,
          patchSnippet: header.command === "INSERT" ? `CREATE POLICY "${header.policyName}" ON ${header.tableRef}
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);` : `CREATE POLICY "${header.policyName}" ON ${header.tableRef}
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);`,
          docsAnchor: "#rule-SUPA-004"
        });
      }
    }
    return findings;
  }
};
var SUPA_005 = {
  id: "SUPA-005",
  category: "SUPA",
  severity: "CRITICAL",
  title: "Supabase Service Role Key Exposed to Client Context",
  docsAnchor: "#rule-SUPA-005",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      if (isTestFile2(file.path))
        continue;
      const publicEnvRegex = /\b(?:NEXT_PUBLIC|VITE|PUBLIC)_[A-Z0-9_]*SERVICE_ROLE_KEY\b/g;
      const clientSide = isClientFile(file);
      const lines = file.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        const trimmed = lineText.trim();
        if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("#"))
          continue;
        publicEnvRegex.lastIndex = 0;
        const hasPublicServiceRole = publicEnvRegex.test(lineText);
        const hasServiceRoleInClient = clientSide && /\bSUPABASE_SERVICE_ROLE_KEY\b/.test(lineText);
        if (!hasPublicServiceRole && !hasServiceRoleInClient)
          continue;
        findings.push({
          ruleId: "SUPA-005",
          category: "SUPA",
          severity: "CRITICAL",
          title: "Supabase Service Role Key Exposed to Client Context",
          message: `${file.path} references a Supabase service_role key in client-bundled code or a NEXT_PUBLIC_/VITE_ variable. This key bypasses all RLS policies and gives attackers full database admin access.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lineText),
          fixPrompt: `Remove the service_role key reference from ${file.path} immediately, rotate your Supabase service_role key, and move privileged database operations into a server-only API route or Server Action using process.env.SUPABASE_SERVICE_ROLE_KEY.`,
          patchSnippet: `// Client code must only use the public anon key:
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);`,
          docsAnchor: "#rule-SUPA-005"
        });
      }
    }
    return findings;
  }
};
var SUPA_006 = {
  id: "SUPA-006",
  category: "SUPA",
  severity: "HIGH",
  title: "Edge Function Disables JWT Verification Without HMAC Check",
  docsAnchor: "#rule-SUPA-006",
  evaluate(ctx) {
    const findings = [];
    const hmacPattern = /\b(constructEvent|constructEventAsync|createHmac|subtle\.verify|validateEvent)\b/i;
    for (const file of ctx.files) {
      if (!isSupabaseConfigToml(file))
        continue;
      const lines = file.content.split(/\r?\n/);
      let currentFunction = null;
      for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const noComment = raw.replace(/#.*$/, "").trim();
        if (!noComment)
          continue;
        const sectionMatch = /^\[([^\]]+)\]$/.exec(noComment);
        if (sectionMatch) {
          const fnMatch = /^functions\.([A-Za-z0-9_-]+|"[^"]+")$/.exec(sectionMatch[1].trim());
          currentFunction = fnMatch ? fnMatch[1].replace(/^"|"$/g, "") : null;
          continue;
        }
        if (!currentFunction)
          continue;
        if (!/^verify_jwt\s*=\s*false\b/i.test(noComment))
          continue;
        const handlerFiles = ctx.files.filter((f) => {
          const p = f.path.toLowerCase();
          return p.includes(`supabase/functions/${currentFunction.toLowerCase()}/`) && /\.(ts|js|mts|mjs)$/i.test(p);
        });
        const hasHmac = handlerFiles.some((hf) => hmacPattern.test(hf.content));
        if (hasHmac)
          continue;
        findings.push({
          ruleId: "SUPA-006",
          category: "SUPA",
          severity: "HIGH",
          title: "Edge Function Disables JWT Verification Without HMAC Check",
          message: `Function "${currentFunction}" sets verify_jwt = false in ${file.path}, but no webhook HMAC signature verification (constructEvent / createHmac / subtle.verify / validateEvent) was found in its handler.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(raw),
          fixPrompt: `Either re-enable verify_jwt = true for "${currentFunction}" in ${file.path} or verify webhook signatures using crypto.subtle.verify / stripe.webhooks.constructEvent inside supabase/functions/${currentFunction}/index.ts.`,
          patchSnippet: `// In supabase/functions/${currentFunction}/index.ts:
const isValid = await crypto.subtle.verify('HMAC', key, signatureBytes, rawBodyBytes);
if (!isValid) return new Response('Invalid signature', { status: 401 });`,
          docsAnchor: "#rule-SUPA-006"
        });
      }
    }
    return findings;
  }
};
var SUPA_007 = {
  id: "SUPA-007",
  category: "SUPA",
  severity: "CRITICAL",
  title: "Unauthenticated Storage Bucket Write Policy",
  docsAnchor: "#rule-SUPA-007",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file))
        continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);
      for (const stmt of statements) {
        const header = parsePolicyHeader(stmt.text);
        if (!header)
          continue;
        if (header.schema !== "storage" || header.table !== "objects")
          continue;
        if (header.command === "SELECT")
          continue;
        if (/\bauth\.uid\s*\(\s*\)/i.test(stmt.text))
          continue;
        const line = getLineNumber2(file.content, stmt.startIndex);
        findings.push({
          ruleId: "SUPA-007",
          category: "SUPA",
          severity: "CRITICAL",
          title: "Unauthenticated Storage Bucket Write Policy",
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
          ].join("\n"),
          docsAnchor: "#rule-SUPA-007"
        });
      }
    }
    return findings;
  }
};
var SUPA_008 = {
  id: "SUPA-008",
  category: "SUPA",
  severity: "HIGH",
  title: "SECURITY DEFINER Function Missing Fixed search_path",
  docsAnchor: "#rule-SUPA-008",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      if (!isSqlFile(file))
        continue;
      const stripped = stripSqlCommentsPreservingOffsets(file.content);
      const statements = splitSqlStatements(stripped);
      for (const stmt of statements) {
        const fnMatch = /^CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([^\s(]+)/i.exec(stmt.text);
        if (!fnMatch)
          continue;
        const decl = stripFunctionBody(stmt.text);
        if (!/\bSECURITY\s+DEFINER\b/i.test(decl))
          continue;
        if (/\bSET\s+search_path\s*(?:=|TO)\s*(?:''|""|'public'|"?public"?|pg_catalog|pg_temp)/i.test(decl)) {
          continue;
        }
        const fnName = fnMatch[1];
        const line = getLineNumber2(file.content, stmt.startIndex);
        findings.push({
          ruleId: "SUPA-008",
          category: "SUPA",
          severity: "HIGH",
          title: "SECURITY DEFINER Function Missing Fixed search_path",
          message: `Function "${fnName}" runs as SECURITY DEFINER without "SET search_path = public" (or ''), leaving it vulnerable to schema-hijacking privilege escalation.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine(file.content, line, 4),
          fixPrompt: `Add "SET search_path = public" (or "SET search_path = ''") to the SECURITY DEFINER function "${fnName}" in ${file.path}.`,
          patchSnippet: `ALTER FUNCTION ${fnName} SET search_path = public;`,
          docsAnchor: "#rule-SUPA-008"
        });
      }
    }
    return findings;
  }
};
var SUPA_009 = {
  id: "SUPA-009",
  category: "SUPA",
  severity: "HIGH",
  title: "Server Code Uses Spoofable supabase.auth.getSession()",
  docsAnchor: "#rule-SUPA-009",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      if (!isTsJsFile(file) || isTestFile2(file.path) || isClientFile(file))
        continue;
      const codeLines = findCodeLinesWithoutComments(file.content);
      for (const { line, text } of codeLines) {
        if (!/\.auth\.getSession\s*\(/.test(text))
          continue;
        findings.push({
          ruleId: "SUPA-009",
          category: "SUPA",
          severity: "HIGH",
          title: "Server Code Uses Spoofable supabase.auth.getSession()",
          message: `${file.path} calls .auth.getSession() on the server. Session cookies are not cryptographically re-verified by Supabase Auth; always use .auth.getUser() on the server.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Replace .auth.getSession() with await supabase.auth.getUser() in ${file.path} and verify data.user before performing any privileged action.`,
          patchSnippet: `const { data: { user }, error } = await supabase.auth.getUser();
if (error || !user) return Response.json({ error: 'Unauthorized' }, { status: 401 });`,
          docsAnchor: "#rule-SUPA-009"
        });
      }
    }
    return findings;
  }
};
var SUPA_010 = {
  id: "SUPA-010",
  category: "SUPA",
  severity: "MEDIUM",
  title: "Supabase site_url Points to Localhost Alongside Production Config",
  docsAnchor: "#rule-SUPA-010",
  evaluate(ctx) {
    const hasProdDeployConfig = ctx.files.some((f) => {
      const base = f.path.split("/").pop()?.toLowerCase() ?? "";
      return base === "vercel.json" || base === "fly.toml" || base === "netlify.toml" || base === "dockerfile" || /^cloudflare\.config\./.test(base) || /^wrangler\./.test(base) || /^next\.config\./.test(base);
    });
    if (!hasProdDeployConfig)
      return [];
    const findings = [];
    for (const file of ctx.files) {
      if (!isSupabaseConfigToml(file))
        continue;
      const lines = file.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const noComment = lines[i].replace(/#.*$/, "").trim();
        if (!noComment)
          continue;
        if (!/^site_url\s*=\s*["']http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^"']*["']/i.test(noComment)) {
          continue;
        }
        findings.push({
          ruleId: "SUPA-010",
          category: "SUPA",
          severity: "MEDIUM",
          title: "Supabase site_url Points to Localhost Alongside Production Config",
          message: `${file.path} sets site_url to a localhost URL even though production deployment config exists. Magic links and OAuth callbacks in production can redirect users to localhost.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lines[i]),
          fixPrompt: `Update site_url in ${file.path} to your production HTTPS origin (or configure the production Site URL in Supabase Auth settings).`,
          patchSnippet: `site_url = "https://your-production-domain.com"`,
          docsAnchor: "#rule-SUPA-010"
        });
      }
    }
    return findings;
  }
};
var SUPABASE_RULES = [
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

// ../core/dist/rules/payments.js
var JS_TS_EXT_RE2 = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/i;
var DOC_OR_SQL_EXT_RE2 = /\.(?:md|mdx|txt|sql)$/i;
var PAY_SECRET_FILE_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|json|toml|ya?ml)$|(?:^|\/)\.env(?:\.[^/]+)?$/i;
var STRIPE_WEBHOOK_SIGNAL_RE = /\b(?:checkout\.session\.completed|customer\.subscription\.(?:created|updated|deleted)|invoice\.(?:paid|payment_succeeded|payment_failed)|payment_intent\.succeeded|stripe-signature)\b|stripe\.webhooks/i;
var POLAR_LS_SIGNAL_RE = /@polar-sh|api\.polar\.sh|\b(?:polar|lemonsqueezy|lemon-squeezy|order\.paid|order\.created|order_created|subscription_created|benefit_grant|x-signature|webhook-signature)\b/i;
var STRIPE_CONSTRUCT_EVENT_RE = /\bconstructEvent(?:Async)?\s*\(/;
var POLAR_LS_VERIFY_RE = /\b(?:validateEvent|createHmac|timingSafeEqual|verifySignature|verifyWebhookSignature)\b|subtle\.verify\s*\(/;
var ANY_HMAC_OR_VERIFY_RE = /\b(?:constructEvent(?:Async)?|validateEvent|createHmac|timingSafeEqual|verifySignature|verifyWebhookSignature)\b|subtle\.verify\s*\(/;
var REQ_JSON_CALL_RE = /\b(?:req|request|ctx\.req)\s*\.\s*json\s*\(/;
var IDEMPOTENCY_RE = /\b(?:event\.id|eventId|processedEvents|processed_events|webhook_events|webhookEvents|idempotenc\w*|dedup\w*|alreadyProcessed|hasProcessed)\b|\.upsert\s*\(|onConflict/i;
var CLIENT_PRICE_DESTRUCTURE_RE = /(?:const|let|var)\s*\{[^}]*\b(price|amount|unit_amount|unitAmount|credits|isPro|planPrice|totalAmount)\b[^}]*\}\s*=\s*(?:await\s+)?(?:req|request|ctx\.req)\s*\.\s*(?:json\s*\(\)|body)|(?:const|let|var)\s*\{[^}]*\b(price|amount|unit_amount|unitAmount|credits|isPro|planPrice|totalAmount)\b[^}]*\}\s*=\s*(?:body|payload)\b|\b(?:req|request)\s*\.\s*body\s*\.\s*(price|amount|unit_amount|unitAmount|credits|isPro|planPrice|totalAmount)\b/;
var QUERY_SUCCESS_PARAM_RE = /(?:searchParams|params|url\.searchParams)\s*\.\s*get\s*\(\s*['"`](?:success|paid|checkout_success|payment_status|session_id|checkout_id)['"`]\s*\)|(?:query|searchParams)\s*\.\s*(?:success|paid|session_id)\b/;
var CLIENT_TIER_MUTATION_RE = /\b(?:setStatus|setIsPro|setPro|setTier|setPlan|grantPro|upgradeUser|activatePro)\s*\(|\bisPro\s*:\s*true\b|localStorage\.setItem\s*\(|\.update\s*\(\s*\{[^}]*\b(?:is_pro|isPro|plan|tier|status)\b/;
var LIVE_PAY_SECRET_RE = /\b(?:sk_live_|rk_live_|whsec_|polar_oat_)[A-Za-z0-9_-]{12,}\b/g;
var CUSTOMER_ID_INPUT_RE = /(?:const|let|var)\s*\{[^}]*\b(customerId|customer_id|stripeCustomerId)\b[^}]*\}\s*=\s*(?:await\s+)?(?:req|request|ctx\.req)\s*\.\s*(?:json\s*\(\)|body)|\b(?:req|request)\s*\.\s*(?:body|query)\s*\.\s*(customerId|customer_id|stripeCustomerId)\b|(?:searchParams|params)\s*\.\s*get\s*\(\s*['"`](customerId|customer_id|stripeCustomerId)['"`]\s*\)/;
var AUTH_GUARD_RE2 = /\b(?:getUser|requireUser|currentUser|getAuth|auth\s*\(|getServerSession|getSession|verifyJwt|verifyToken|jwtVerify|requireAuth|authenticate)\b|status\s*[:=]\s*401\b/i;
var OWNER_CHECK_RE = /\b(?:user\.id|session\.user\.id|userId)\b[\s\S]{0,200}\b(?:customerId|stripe_customer_id|stripeCustomerId|customer)\b|\b(?:eq\s*\(\s*['"`]user_id['"`]|where\s*:\s*\{[^}]*userId|stripeCustomerId\s*===|===?\s*customerId)\b/;
function isTestFile3(path3) {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path3);
}
function isCodeFile2(path3) {
  if (DOC_OR_SQL_EXT_RE2.test(path3))
    return false;
  if (isTestFile3(path3))
    return false;
  return JS_TS_EXT_RE2.test(path3);
}
function stripCommentsPreservingLines2(code) {
  const withoutBlock = code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return withoutBlock.replace(/(^|[\s;{}(),])(\/\/[^\n]*)/g, (_m, lead, comment) => lead + " ".repeat(comment.length));
}
function getLineNumber3(content, index) {
  if (index <= 0)
    return 1;
  let line = 1;
  for (let i = 0; i < index && i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10)
      line += 1;
  }
  return line;
}
function getLineSnippet2(content, line) {
  const lines = content.split(/\r?\n/);
  const target = lines[Math.max(0, line - 1)] ?? "";
  return redactSnippet(target.trim() || lines.slice(Math.max(0, line - 1), line + 2).join(" ").trim());
}
function isPolarOrLsWebhook(path3, stripped) {
  const inWebhookPath = /webhook/i.test(path3);
  const hasPolarOrLs = POLAR_LS_SIGNAL_RE.test(stripped);
  const hasStripe = /\bstripe\b/i.test(stripped) && STRIPE_WEBHOOK_SIGNAL_RE.test(stripped);
  return hasPolarOrLs && !hasStripe && (inWebhookPath || /\b(?:order\.paid|order\.created|subscription\.created|benefit_grant|validateEvent)\b/.test(stripped));
}
function isStripeWebhook(path3, stripped) {
  if (isPolarOrLsWebhook(path3, stripped))
    return false;
  if (STRIPE_WEBHOOK_SIGNAL_RE.test(stripped))
    return true;
  return /webhook/i.test(path3) && /\bstripe\b/i.test(stripped);
}
function isBillingWebhook(path3, stripped) {
  return isStripeWebhook(path3, stripped) || isPolarOrLsWebhook(path3, stripped);
}
function buildPayFinding(params) {
  return {
    ruleId: params.ruleId,
    category: "PAY",
    severity: params.severity,
    title: params.title,
    message: params.message,
    filePath: params.file.path,
    line: params.line,
    snippet: getLineSnippet2(params.file.content, params.line),
    fixPrompt: params.fixPrompt,
    patchSnippet: params.patchSnippet,
    docsAnchor: `#rule-${params.ruleId}`
  };
}
function evaluatePay001(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile2(file.path))
      continue;
    const stripped = stripCommentsPreservingLines2(file.content);
    if (!isStripeWebhook(file.path, stripped))
      continue;
    if (STRIPE_CONSTRUCT_EVENT_RE.test(stripped))
      continue;
    const match = STRIPE_WEBHOOK_SIGNAL_RE.exec(stripped) ?? /export\s+(?:async\s+)?function\s+POST/.exec(stripped);
    const line = getLineNumber3(file.content, match?.index ?? 0);
    findings.push(buildPayFinding({
      ruleId: "PAY-001",
      severity: "CRITICAL",
      title: "Stripe Webhook Missing Signature Verification",
      message: `${file.path} handles Stripe webhook events without calling stripe.webhooks.constructEvent(). Anyone can POST forged checkout.session.completed payloads to upgrade accounts for free.`,
      file,
      line,
      fixPrompt: `Read the raw request text with \`await req.text()\`, read \`stripe-signature\`, and verify every webhook payload using \`stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET!)\` in ${file.path}.`,
      patchSnippet: `const rawBody = await req.text();
const sig = req.headers.get('stripe-signature') ?? '';
const event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET!);`
    }));
  }
  return findings;
}
function evaluatePay002(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile2(file.path))
      continue;
    const stripped = stripCommentsPreservingLines2(file.content);
    if (!isBillingWebhook(file.path, stripped))
      continue;
    const jsonMatch = REQ_JSON_CALL_RE.exec(stripped);
    if (!jsonMatch)
      continue;
    const verifyMatch = ANY_HMAC_OR_VERIFY_RE.exec(stripped);
    if (!verifyMatch || jsonMatch.index < verifyMatch.index) {
      const line = getLineNumber3(file.content, jsonMatch.index);
      findings.push(buildPayFinding({
        ruleId: "PAY-002",
        severity: "CRITICAL",
        title: "Webhook Parses req.json() Before Raw-Body Verification",
        message: `${file.path} calls req.json() before verifying the webhook HMAC signature. Parsing JSON alters byte formatting and breaks cryptographic signature verification.`,
        file,
        line,
        fixPrompt: `Replace \`await req.json()\` in ${file.path} with \`await req.text()\` and verify the signature against the raw string before parsing JSON.`,
        patchSnippet: `const rawBody = await req.text();
// Verify HMAC / constructEvent(rawBody, sig, secret) BEFORE parsing JSON`
      }));
    }
  }
  return findings;
}
function evaluatePay003(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile2(file.path))
      continue;
    const stripped = stripCommentsPreservingLines2(file.content);
    if (!isPolarOrLsWebhook(file.path, stripped))
      continue;
    if (POLAR_LS_VERIFY_RE.test(stripped))
      continue;
    const match = POLAR_LS_SIGNAL_RE.exec(stripped);
    const line = getLineNumber3(file.content, match?.index ?? 0);
    findings.push(buildPayFinding({
      ruleId: "PAY-003",
      severity: "CRITICAL",
      title: "Polar / LemonSqueezy Webhook Missing HMAC Verification",
      message: `${file.path} processes Polar or LemonSqueezy billing events without cryptographic verification (validateEvent or crypto.createHmac + timingSafeEqual). Attackers can spoof paid order events.`,
      file,
      line,
      fixPrompt: `Verify Polar webhooks with \`validateEvent(rawBody, headers, process.env.POLAR_WEBHOOK_SECRET!)\` (or HMAC SHA-256 + \`timingSafeEqual\` for LemonSqueezy) in ${file.path}.`,
      patchSnippet: `import { validateEvent } from '@polar-sh/sdk/webhooks';
const rawBody = await req.text();
const event = validateEvent(rawBody, Object.fromEntries(req.headers), process.env.POLAR_WEBHOOK_SECRET!);`
    }));
  }
  return findings;
}
function evaluatePay004(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile2(file.path))
      continue;
    const stripped = stripCommentsPreservingLines2(file.content);
    if (isBillingWebhook(file.path, stripped) || /webhook/i.test(file.path))
      continue;
    const isCheckoutOrBillingRoute = /\b(?:checkout|order|subscription|billing|payment|upgrade|credits)\b/i.test(file.path) || /\b(?:stripe\.checkout|polar\.checkouts|unit_amount|isPro)\b/.test(stripped);
    if (!isCheckoutOrBillingRoute)
      continue;
    const match = CLIENT_PRICE_DESTRUCTURE_RE.exec(stripped);
    if (!match)
      continue;
    const line = getLineNumber3(file.content, match.index);
    findings.push(buildPayFinding({
      ruleId: "PAY-004",
      severity: "CRITICAL",
      title: "Client-Controlled Price, Credits, or Pro Flag Accepted by Server",
      message: `${file.path} reads billing values (price, amount, credits, or isPro) directly from the client request body. A user can edit the payload to pay $0 or grant themselves Pro access.`,
      file,
      line,
      fixPrompt: `Never trust client-supplied price, amount, credits, or isPro flags in ${file.path}. Accept only a server-known \`planId\` or \`priceId\`, look up the canonical price on the server, and update entitlements strictly from verified webhooks.`,
      patchSnippet: `const { planId } = await req.json();
const canonicalPriceId = SERVER_PRICE_MAP[planId];
if (!canonicalPriceId) return Response.json({ error: 'Invalid plan' }, { status: 400 });`
    }));
  }
  return findings;
}
function evaluatePay005(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile2(file.path))
      continue;
    const stripped = stripCommentsPreservingLines2(file.content);
    const isClientContext = /['"]use client['"]/.test(stripped) || /\.(?:tsx|jsx)$/i.test(file.path) || /window\.location|useSearchParams|URLSearchParams/.test(stripped);
    if (!isClientContext)
      continue;
    const paramMatch = QUERY_SUCCESS_PARAM_RE.exec(stripped);
    if (!paramMatch)
      continue;
    if (!CLIENT_TIER_MUTATION_RE.test(stripped))
      continue;
    const line = getLineNumber3(file.content, paramMatch.index);
    findings.push(buildPayFinding({
      ruleId: "PAY-005",
      severity: "HIGH",
      title: "Client Grants Pro Access From URL Query Parameter",
      message: `${file.path} inspects URL query params (?success=true / ?paid=1 / session_id) on the client to grant Pro status. Anyone can append ?success=true to the URL to bypass payment.`,
      file,
      line,
      fixPrompt: `Remove client-side Pro/tier mutations driven by URL query params in ${file.path}. Use the query param only for UI confirmation and fetch verified subscription status from your server/database populated by webhooks.`,
      patchSnippet: `// Re-fetch authoritative entitlement from server instead of trusting ?success=true
const { tier } = await fetch('/api/me/entitlement').then((r) => r.json());`
    }));
  }
  return findings;
}
function evaluatePay006(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile2(file.path))
      continue;
    const stripped = stripCommentsPreservingLines2(file.content);
    if (!isBillingWebhook(file.path, stripped))
      continue;
    if (IDEMPOTENCY_RE.test(stripped))
      continue;
    const match = STRIPE_CONSTRUCT_EVENT_RE.exec(stripped) ?? POLAR_LS_VERIFY_RE.exec(stripped) ?? STRIPE_WEBHOOK_SIGNAL_RE.exec(stripped) ?? POLAR_LS_SIGNAL_RE.exec(stripped);
    const line = getLineNumber3(file.content, match?.index ?? 0);
    findings.push(buildPayFinding({
      ruleId: "PAY-006",
      severity: "MEDIUM",
      title: "Billing Webhook Lacks Idempotency / Event Deduplication",
      message: `${file.path} does not track processed webhook event IDs. Stripe and Polar retry webhooks on timeouts, which can double-grant credits or duplicate invoices.`,
      file,
      line,
      fixPrompt: `Persist \`event.id\` in a unique \`processed_events\` table (or idempotent \`upsert\`) inside ${file.path} and return HTTP 200 early when an event has already been processed.`,
      patchSnippet: `const { error } = await db.from('processed_events').insert({ id: event.id });
if (error?.code === '23505') return Response.json({ received: true, deduplicated: true });`
    }));
  }
  return findings;
}
function evaluatePay007(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (DOC_OR_SQL_EXT_RE2.test(file.path))
      continue;
    if (!PAY_SECRET_FILE_RE.test(file.path))
      continue;
    const isEnvOrConfig = /(?:^|\/)\.env(?:\.[^/]+)?$|\.(?:toml|ya?ml)$/i.test(file.path);
    const lines = file.content.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const lineText = lines[idx];
      if (isEnvOrConfig && /^\s*#/.test(lineText))
        continue;
      LIVE_PAY_SECRET_RE.lastIndex = 0;
      const m = LIVE_PAY_SECRET_RE.exec(lineText);
      if (!m)
        continue;
      if (/^(?:sk_live_|rk_live_|whsec_|polar_oat_)(?:xxx+|placeholder|your_|example|replace)/i.test(m[0])) {
        continue;
      }
      const line = idx + 1;
      findings.push(buildPayFinding({
        ruleId: "PAY-007",
        severity: "CRITICAL",
        title: "Hardcoded Live Payment Secret in Source or Config",
        message: `${file.path} contains a hardcoded live payment credential (${m[0].slice(0, 8)}\u2026). Anyone with repo or bundle access can charge, refund, or forge billing webhooks.`,
        file,
        line,
        fixPrompt: `Rotate the leaked payment key immediately in Stripe/Polar, remove it from ${file.path}, and load it solely from server environment variables (\`process.env.*\`).`,
        patchSnippet: `const paymentSecret = process.env.STRIPE_SECRET_KEY!; // Rotate leaked key immediately`
      }));
      break;
    }
  }
  return findings;
}
function evaluatePay008(ctx) {
  const findings = [];
  for (const file of ctx.files) {
    if (!isCodeFile2(file.path))
      continue;
    const stripped = stripCommentsPreservingLines2(file.content);
    const isPortalOrCancelRoute = /\b(?:portal|billingPortal|billing\/portal|cancel[-_]?subscription|cancelSubscription|subscriptions\.cancel|billingPortal\.sessions\.create)\b/i.test(`${file.path} ${stripped}`);
    if (!isPortalOrCancelRoute)
      continue;
    const match = CUSTOMER_ID_INPUT_RE.exec(stripped);
    if (!match)
      continue;
    const hasAuth = AUTH_GUARD_RE2.test(stripped);
    const hasOwnerCheck = OWNER_CHECK_RE.test(stripped);
    if (hasAuth && hasOwnerCheck)
      continue;
    const line = getLineNumber3(file.content, match.index);
    findings.push(buildPayFinding({
      ruleId: "PAY-008",
      severity: "HIGH",
      title: "Billing Portal / Cancel Route Trusts Client customerId (IDOR)",
      message: `${file.path} accepts a customerId from the request body or query string without verifying authenticated ownership. Any user could open or cancel another customer's billing subscription.`,
      file,
      line,
      fixPrompt: `Authenticate the caller in ${file.path} and look up their \`stripeCustomerId\` directly from your database using \`user.id\` instead of accepting \`customerId\` from the request.`,
      patchSnippet: `const user = await requireUser(req);
if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
const customerId = await getVerifiedCustomerIdForUser(user.id);`
    }));
  }
  return findings;
}
var PAYMENT_RULES = [
  {
    id: "PAY-001",
    category: "PAY",
    severity: "CRITICAL",
    title: "Stripe Webhook Missing Signature Verification",
    docsAnchor: "#rule-PAY-001",
    evaluate: evaluatePay001
  },
  {
    id: "PAY-002",
    category: "PAY",
    severity: "CRITICAL",
    title: "Webhook Parses req.json() Before Raw-Body Verification",
    docsAnchor: "#rule-PAY-002",
    evaluate: evaluatePay002
  },
  {
    id: "PAY-003",
    category: "PAY",
    severity: "CRITICAL",
    title: "Polar / LemonSqueezy Webhook Missing HMAC Verification",
    docsAnchor: "#rule-PAY-003",
    evaluate: evaluatePay003
  },
  {
    id: "PAY-004",
    category: "PAY",
    severity: "CRITICAL",
    title: "Client-Controlled Price, Credits, or Pro Flag Accepted by Server",
    docsAnchor: "#rule-PAY-004",
    evaluate: evaluatePay004
  },
  {
    id: "PAY-005",
    category: "PAY",
    severity: "HIGH",
    title: "Client Grants Pro Access From URL Query Parameter",
    docsAnchor: "#rule-PAY-005",
    evaluate: evaluatePay005
  },
  {
    id: "PAY-006",
    category: "PAY",
    severity: "MEDIUM",
    title: "Billing Webhook Lacks Idempotency / Event Deduplication",
    docsAnchor: "#rule-PAY-006",
    evaluate: evaluatePay006
  },
  {
    id: "PAY-007",
    category: "PAY",
    severity: "CRITICAL",
    title: "Hardcoded Live Payment Secret in Source or Config",
    docsAnchor: "#rule-PAY-007",
    evaluate: evaluatePay007
  },
  {
    id: "PAY-008",
    category: "PAY",
    severity: "HIGH",
    title: "Billing Portal / Cancel Route Trusts Client customerId (IDOR)",
    docsAnchor: "#rule-PAY-008",
    evaluate: evaluatePay008
  }
];

// ../core/dist/rules/app.js
function getLineNumber4(content, index) {
  if (index <= 0)
    return 1;
  let line = 1;
  const limit = Math.min(index, content.length);
  for (let i = 0; i < limit; i++) {
    if (content.charCodeAt(i) === 10)
      line++;
  }
  return line;
}
function getSnippetAtLine2(content, line, spanLines = 1) {
  const lines = content.split(/\r?\n/);
  const start = Math.max(0, line - 1);
  const end = Math.min(lines.length, start + spanLines);
  return redactSnippet(lines.slice(start, end).join("\n"));
}
function isTsJsFile2(file) {
  return /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i.test(file.path);
}
function isTestFile4(path3) {
  return /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[a-z]+$/i.test(path3);
}
function isAgentConfigFile(path3) {
  const p = path3.toLowerCase();
  const base = p.split("/").pop() ?? "";
  return base === ".cursorrules" || base === "claude.md" || base === "agents.md" || base === ".mcp.json" || base === "mcp.json" || p.includes(".cursor/rules/");
}
function isMcpConfigFile(path3) {
  const base = (path3.split("/").pop() ?? "").toLowerCase();
  return base === ".mcp.json" || base === "mcp.json";
}
function findCodeLinesWithoutComments2(content) {
  const lines = content.split(/\r?\n/);
  const result = [];
  let inBlockComment = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (inBlockComment) {
      if (trimmed.includes("*/"))
        inBlockComment = false;
      continue;
    }
    if (trimmed.startsWith("/*")) {
      if (!trimmed.includes("*/"))
        inBlockComment = true;
      continue;
    }
    if (trimmed.startsWith("//"))
      continue;
    result.push({ line: i + 1, text: raw });
  }
  return result;
}
function decodeBase64Url(segment) {
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  if (typeof atob === "function") {
    try {
      return atob(padded);
    } catch {
      return "";
    }
  }
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let bits = 0;
  let bitCount = 0;
  let out = "";
  for (let i = 0; i < padded.length; i++) {
    const ch = padded[i];
    if (ch === "=")
      break;
    const val = alphabet.indexOf(ch);
    if (val < 0)
      continue;
    bits = bits << 6 | val;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      out += String.fromCharCode(bits >> bitCount & 255);
    }
  }
  return out;
}
function isServiceRoleJwt(jwt) {
  const parts = jwt.split(".");
  if (parts.length !== 3)
    return false;
  const decoded = decodeBase64Url(parts[1]);
  return /"role"\s*:\s*"service_role"|service_role/i.test(decoded);
}
var APP_001 = {
  id: "APP-001",
  category: "APP",
  severity: "CRITICAL",
  title: "Unauthenticated Next.js Server Action Mutation",
  docsAnchor: "#rule-APP-001",
  evaluate(ctx) {
    const findings = [];
    const mutationRegex = /(\.(?:insert|update|delete|upsert)\s*\(|\bprisma\.[A-Za-z0-9_]+\.(?:create|createMany|update|updateMany|delete|deleteMany|upsert|\$executeRaw)|\bstripe\.[A-Za-z0-9_.]+\.(?:create|update|del|cancel)\s*\()/;
    const authCheckRegex = /\b(getUser|auth\s*\(|getServerSession|currentUser|requireUser|verifyJwt|requireAuth|getSessionUser)\b/;
    for (const file of ctx.files) {
      if (!isTsJsFile2(file) || isTestFile4(file.path))
        continue;
      if (!/['"]use server['"]/.test(file.content))
        continue;
      if (authCheckRegex.test(file.content))
        continue;
      const codeLines = findCodeLinesWithoutComments2(file.content);
      for (const { line, text } of codeLines) {
        if (!mutationRegex.test(text))
          continue;
        findings.push({
          ruleId: "APP-001",
          category: "APP",
          severity: "CRITICAL",
          title: "Unauthenticated Next.js Server Action Mutation",
          message: `Server Action in ${file.path} performs a database or billing mutation without checking the caller's session or identity. Anyone can invoke the Server Action endpoint directly.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Add an authentication and ownership check (e.g. await supabase.auth.getUser() or await auth()) at the start of the Server Action in ${file.path} before running any DB or Stripe mutation.`,
          patchSnippet: [
            `const { data: { user } } = await supabase.auth.getUser();`,
            `if (!user) throw new Error('Unauthorized');`
          ].join("\n"),
          docsAnchor: "#rule-APP-001"
        });
        break;
      }
    }
    return findings;
  }
};
var APP_002 = {
  id: "APP-002",
  category: "APP",
  severity: "CRITICAL",
  title: "Hardcoded Secret Token or Privileged Credential in Source/Env",
  docsAnchor: "#rule-APP-002",
  evaluate(ctx) {
    const findings = [];
    const directSecretPatterns = [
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
      if (isAgentConfigFile(file.path) || isTestFile4(file.path))
        continue;
      const lines = file.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        const trimmed = lineText.trim();
        if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#"))
          continue;
        let matched = directSecretPatterns.some((rx) => rx.test(lineText));
        if (!matched) {
          const dbMatch = dbUriRegex.exec(lineText);
          if (dbMatch) {
            const pass = dbMatch[2];
            const host = (dbMatch[3] || "").toLowerCase();
            const isEnvFile = /(?:^|\/)\.env(?:\.[^/]+)?$/i.test(file.path);
            const isLocalHost = host === "localhost" || host === "127.0.0.1";
            const isDocHost = !isEnvFile && (host === "example.com" || host.endsWith(".example.com") || host === "example.org" || host.endsWith(".example.org"));
            if (!isLocalHost && !isDocHost && !/^(?:\$\{|<|YOUR_|REPLACE_|changeme|example)/i.test(pass)) {
              matched = true;
            }
          }
        }
        if (!matched) {
          jwtRegex.lastIndex = 0;
          let jm;
          while ((jm = jwtRegex.exec(lineText)) !== null) {
            if (isServiceRoleJwt(jm[0])) {
              matched = true;
              break;
            }
          }
        }
        if (!matched)
          continue;
        const isPublicEnvVar = /\b(?:NEXT_PUBLIC|VITE|PUBLIC)_[A-Z0-9_]+/.test(lineText);
        findings.push({
          ruleId: "APP-002",
          category: "APP",
          severity: "CRITICAL",
          title: isPublicEnvVar ? "Secret Credential Exposed in Public Client Env Variable" : "Hardcoded Secret Token or Privileged Credential",
          message: isPublicEnvVar ? `${file.path} stores a live secret inside a NEXT_PUBLIC_/VITE_/PUBLIC_ variable, shipping it in plaintext into the browser JS bundle.` : `${file.path} contains a hardcoded live API key, database credential, or service_role JWT.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lineText),
          fixPrompt: `Remove the hardcoded secret from ${file.path}, rotate the exposed credential immediately, and load it exclusively from server-side environment variables without NEXT_PUBLIC_/VITE_/PUBLIC_ prefixes.`,
          patchSnippet: `// Read secret server-side only (never NEXT_PUBLIC_* / VITE_*):
const apiKey = process.env.SECRET_API_KEY!;`,
          docsAnchor: "#rule-APP-002"
        });
      }
    }
    return findings;
  }
};
var APP_003 = {
  id: "APP-003",
  category: "APP",
  severity: "HIGH",
  title: ".env / .env.local Not Ignored by .gitignore",
  docsAnchor: "#rule-APP-003",
  evaluate(ctx) {
    const envFiles = ctx.files.filter((f) => {
      const base = (f.path.split("/").pop() ?? "").toLowerCase();
      return base === ".env" || base === ".env.local";
    });
    if (envFiles.length === 0)
      return [];
    const gitignore = ctx.files.find((f) => f.path.toLowerCase() === ".gitignore") ?? ctx.files.find((f) => f.path.toLowerCase().endsWith("/.gitignore"));
    const rules = gitignore ? gitignore.content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith("#") && !l.startsWith("!")) : [];
    const isIgnored = (envName) => {
      for (const r of rules) {
        const clean = r.replace(/^\//, "").replace(/^\*\*\//, "");
        if (clean === ".env*" || clean === "*.env*" || clean === ".env.*")
          return true;
        if (envName === ".env" && clean === ".env")
          return true;
        if (envName === ".env.local" && (clean === ".env.local" || clean === ".env*.local"))
          return true;
      }
      return false;
    };
    const unignored = envFiles.filter((f) => {
      const base = (f.path.split("/").pop() ?? "").toLowerCase();
      return !isIgnored(base);
    });
    if (unignored.length === 0)
      return [];
    const names = [...new Set(unignored.map((f) => f.path))].join(", ");
    const targetPath = gitignore ? gitignore.path : unignored[0].path;
    const snippet = gitignore ? redactSnippet(gitignore.content) : redactSnippet(unignored[0].content);
    return [
      {
        ruleId: "APP-003",
        category: "APP",
        severity: "HIGH",
        title: ".env / .env.local Not Ignored by .gitignore",
        message: `Workspace contains ${names}, which is not covered by .gitignore. Running git add . can leak all your secrets into commit history.`,
        filePath: targetPath,
        line: 1,
        snippet,
        fixPrompt: `Add .env, .env.local, and .env*.local to .gitignore and untrack any committed env files with git rm --cached.`,
        patchSnippet: `.env
.env.local
.env*.local`,
        docsAnchor: "#rule-APP-003"
      }
    ];
  }
};
var APP_004 = {
  id: "APP-004",
  category: "APP",
  severity: "CRITICAL",
  title: "Hardcoded Secret Inside AI Agent / MCP Configuration",
  docsAnchor: "#rule-APP-004",
  evaluate(ctx) {
    const findings = [];
    const secretTokenRegex = /\b(sk_live_|sk_test_|rk_live_|whsec_|sk-proj-|sk-ant-|polar_oat_|polar_pat_|ghp_|github_pat_|AIza[A-Za-z0-9_-]{20}|sbp_|npm_|r8_|xoxb-|hf_)[A-Za-z0-9_-]{8,}|\b(?:postgres(?:ql)?|mongodb(?:\+srv)?):\/\/[^:\s'"`/@]+:[^@\s'"`/]+@|\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/i;
    const envSecretAssignRegex = /["']?[A-Z0-9_]*(?:API_KEY|SECRET|ACCESS_TOKEN|SERVICE_ROLE_KEY|PRIVATE_KEY|PASSWORD)[A-Z0-9_]*["']?\s*[:=]\s*["']([^"'\s]{12,})["']/i;
    for (const file of ctx.files) {
      if (!isAgentConfigFile(file.path))
        continue;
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
        if (!matched)
          continue;
        findings.push({
          ruleId: "APP-004",
          category: "APP",
          severity: "CRITICAL",
          title: "Hardcoded Secret Inside AI Agent / MCP Configuration",
          message: `Agent/MCP config file ${file.path} contains a hardcoded API key or token. These files are routinely committed to Git and shared across workspaces.`,
          filePath: file.path,
          line: i + 1,
          snippet: redactSnippet(lineText),
          fixPrompt: `Remove the hardcoded credential from ${file.path}, rotate the key immediately, and reference an environment variable placeholder instead (e.g. "\${OPENAI_API_KEY}").`,
          patchSnippet: `"env": {
  "OPENAI_API_KEY": "\${OPENAI_API_KEY}"
}`,
          docsAnchor: "#rule-APP-004"
        });
      }
    }
    return findings;
  }
};
var APP_005 = {
  id: "APP-005",
  category: "APP",
  severity: "HIGH",
  title: "Unpinned MCP npx Package or Insecure HTTP Remote MCP URL",
  docsAnchor: "#rule-APP-005",
  evaluate(ctx) {
    const findings = [];
    const pinnedVersionRegex = /@\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/;
    const insecureHttpRegex = /http:\/\/(?!(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$|"|'|\s))[^\s"']+/i;
    for (const file of ctx.files) {
      if (!isMcpConfigFile(file.path))
        continue;
      const lines = file.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (insecureHttpRegex.test(lines[i])) {
          findings.push({
            ruleId: "APP-005",
            category: "APP",
            severity: "HIGH",
            title: "Insecure HTTP Remote URL in MCP Configuration",
            message: `${file.path} connects to a remote MCP server over unencrypted http://, exposing tool calls and tokens to network tampering.`,
            filePath: file.path,
            line: i + 1,
            snippet: redactSnippet(lines[i]),
            fixPrompt: `Switch the remote MCP server URL in ${file.path} from http:// to https://.`,
            patchSnippet: `"url": "https://your-mcp-server.example.com/mcp"`,
            docsAnchor: "#rule-APP-005"
          });
        }
      }
      let foundViaJson = false;
      try {
        const parsed = JSON.parse(file.content);
        if (parsed && parsed.mcpServers && typeof parsed.mcpServers === "object") {
          for (const [serverName, cfg] of Object.entries(parsed.mcpServers)) {
            if (!cfg || typeof cfg !== "object")
              continue;
            const cmd = typeof cfg.command === "string" ? cfg.command.trim() : "";
            const args = Array.isArray(cfg.args) ? cfg.args.filter((a) => typeof a === "string") : [];
            const isNpx = /(?:^|\/)npx(?:\.cmd)?$/i.test(cmd);
            const yIdx = args.findIndex((a) => a === "-y" || a === "--yes");
            if (isNpx && yIdx >= 0) {
              const pkg = args.slice(yIdx + 1).find((a) => !a.startsWith("-"));
              if (pkg && !pinnedVersionRegex.test(pkg)) {
                foundViaJson = true;
                const pkgIdx = file.content.indexOf(pkg);
                const line = pkgIdx >= 0 ? getLineNumber4(file.content, pkgIdx) : 1;
                findings.push({
                  ruleId: "APP-005",
                  category: "APP",
                  severity: "HIGH",
                  title: "Unpinned npx Package in MCP Configuration",
                  message: `MCP server "${serverName}" in ${file.path} executes "npx -y ${pkg}" without an exact @x.y.z version pin, risking supply-chain execution on future npm updates.`,
                  filePath: file.path,
                  line,
                  snippet: getSnippetAtLine2(file.content, line),
                  fixPrompt: `Pin "${pkg}" in ${file.path} to a verified exact @x.y.z version (for example "${pkg}@0.5.4").`,
                  patchSnippet: `"args": ["-y", "${pkg}@0.5.4"]`,
                  docsAnchor: "#rule-APP-005"
                });
              }
            }
          }
        }
      } catch {
      }
      if (!foundViaJson) {
        const rawNpxMatch = /\bnpx\s+(?:-y|--yes)\s+([^\s"']+)/i.exec(file.content);
        if (rawNpxMatch && !pinnedVersionRegex.test(rawNpxMatch[1])) {
          const line = getLineNumber4(file.content, rawNpxMatch.index);
          findings.push({
            ruleId: "APP-005",
            category: "APP",
            severity: "HIGH",
            title: "Unpinned npx Package in MCP Configuration",
            message: `${file.path} runs "npx -y ${rawNpxMatch[1]}" without an exact @x.y.z version pin.`,
            filePath: file.path,
            line,
            snippet: getSnippetAtLine2(file.content, line),
            fixPrompt: `Pin "${rawNpxMatch[1]}" in ${file.path} to an exact @x.y.z version.`,
            patchSnippet: `"args": ["-y", "${rawNpxMatch[1]}@0.5.4"]`,
            docsAnchor: "#rule-APP-005"
          });
        }
      }
    }
    return findings;
  }
};
var APP_006 = {
  id: "APP-006",
  category: "APP",
  severity: "HIGH",
  title: "Insecure CORS Wildcard Combined With Credentials",
  docsAnchor: "#rule-APP-006",
  evaluate(ctx) {
    const findings = [];
    const originWildcardRegex = /Access-Control-Allow-Origin['"`]?\s*(?::|=|,)\s*(?:value\s*:\s*)?['"`]\*['"`]/i;
    const credsTrueRegex = /Access-Control-Allow-Credentials['"`]?\s*(?::|=|,)\s*(?:value\s*:\s*)?['"`]?true['"`]?/i;
    const keyValueOriginRegex = /key\s*:\s*['"`]Access-Control-Allow-Origin['"`]\s*,\s*value\s*:\s*['"`]\*['"`]/i;
    const keyValueCredsRegex = /key\s*:\s*['"`]Access-Control-Allow-Credentials['"`]\s*,\s*value\s*:\s*['"`]?true['"`]?/i;
    for (const file of ctx.files) {
      if (isTestFile4(file.path))
        continue;
      const originMatch = originWildcardRegex.exec(file.content) ?? keyValueOriginRegex.exec(file.content);
      const credsMatch = credsTrueRegex.exec(file.content) ?? keyValueCredsRegex.exec(file.content);
      if (!originMatch || !credsMatch)
        continue;
      const line = getLineNumber4(file.content, originMatch.index);
      findings.push({
        ruleId: "APP-006",
        category: "APP",
        severity: "HIGH",
        title: "Insecure CORS Wildcard Combined With Credentials",
        message: `${file.path} combines Access-Control-Allow-Origin: * with Access-Control-Allow-Credentials: true, an invalid/dangerous CORS configuration that reflects overly broad trust.`,
        filePath: file.path,
        line,
        snippet: getSnippetAtLine2(file.content, line, 2),
        fixPrompt: `Replace Access-Control-Allow-Origin: * in ${file.path} with a strict allowlist of trusted HTTPS origins before setting Access-Control-Allow-Credentials: true.`,
        patchSnippet: [
          `const allowedOrigins = new Set(['https://app.example.com']);`,
          `const origin = req.headers.get('origin') ?? '';`,
          `if (allowedOrigins.has(origin)) headers.set('Access-Control-Allow-Origin', origin);`
        ].join("\n"),
        docsAnchor: "#rule-APP-006"
      });
    }
    return findings;
  }
};
var APP_007 = {
  id: "APP-007",
  category: "APP",
  severity: "HIGH",
  title: "SQL Template Interpolation or Unsanitized dangerouslySetInnerHTML",
  docsAnchor: "#rule-APP-007",
  evaluate(ctx) {
    const findings = [];
    const sqlTplRegex = /`(\s*(?:SELECT|DELETE|UPDATE|INSERT)\b[^`]*\$\{[^`]+)`/gi;
    const dangerousHtmlRegex = /dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:\s*([\s\S]*?)\}\s*\}/g;
    for (const file of ctx.files) {
      if (!isTsJsFile2(file) || isTestFile4(file.path))
        continue;
      sqlTplRegex.lastIndex = 0;
      let sm;
      while ((sm = sqlTplRegex.exec(file.content)) !== null) {
        const prefix = file.content.slice(Math.max(0, sm.index - 20), sm.index);
        if (/(?:^|[^\w$])(?:sql|Prisma\.sql|Prisma\.raw)\s*$/i.test(prefix))
          continue;
        const line = getLineNumber4(file.content, sm.index);
        findings.push({
          ruleId: "APP-007",
          category: "APP",
          severity: "HIGH",
          title: "Raw SQL Template Literal Interpolation (SQL Injection Risk)",
          message: `${file.path} interpolates variables directly into a raw SQL template string, creating a SQL injection vulnerability.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine2(file.content, line),
          fixPrompt: `Replace the raw SQL template interpolation in ${file.path} with parameterized queries ($1, $2) or a query builder.`,
          patchSnippet: `await db.query('SELECT * FROM items WHERE id = $1', [itemId]);`,
          docsAnchor: "#rule-APP-007"
        });
      }
      dangerousHtmlRegex.lastIndex = 0;
      let dm;
      while ((dm = dangerousHtmlRegex.exec(file.content)) !== null) {
        const expr = dm[1].trim();
        const isStaticLiteral = /^['"][^'"]*['"]$/.test(expr) || /^`[^`$]*`$/.test(expr);
        const isSanitized = /\b(?:DOMPurify\.sanitize|sanitizeHtml|sanitize)\s*\(/i.test(expr);
        if (isStaticLiteral || isSanitized)
          continue;
        const line = getLineNumber4(file.content, dm.index);
        findings.push({
          ruleId: "APP-007",
          category: "APP",
          severity: "HIGH",
          title: "Unsanitized dangerouslySetInnerHTML (XSS Risk)",
          message: `${file.path} passes an unsanitized expression into dangerouslySetInnerHTML, enabling Cross-Site Scripting (XSS) attacks.`,
          filePath: file.path,
          line,
          snippet: getSnippetAtLine2(file.content, line),
          fixPrompt: `Sanitize the HTML string in ${file.path} with DOMPurify.sanitize(...) or sanitizeHtml(...) before passing it to dangerouslySetInnerHTML.`,
          patchSnippet: `dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(htmlContent) }}`,
          docsAnchor: "#rule-APP-007"
        });
      }
    }
    return findings;
  }
};
var APP_008 = {
  id: "APP-008",
  category: "APP",
  severity: "MEDIUM",
  title: "Production Source Maps Enabled in Build Config",
  docsAnchor: "#rule-APP-008",
  evaluate(ctx) {
    const findings = [];
    for (const file of ctx.files) {
      const p = file.path.toLowerCase();
      const isNextConfig = /(?:^|\/)next\.config\.(?:js|mjs|cjs|ts|mts)$/i.test(p);
      const isViteConfig = /(?:^|\/)vite\.config\.(?:js|mjs|cjs|ts|mts)$/i.test(p);
      if (!isNextConfig && !isViteConfig)
        continue;
      const codeLines = findCodeLinesWithoutComments2(file.content);
      for (const { line, text } of codeLines) {
        const matchedNext = isNextConfig && /\bproductionBrowserSourceMaps\s*:\s*true\b/.test(text);
        const matchedVite = isViteConfig && /\bsourcemap\s*:\s*true\b/.test(text);
        if (!matchedNext && !matchedVite)
          continue;
        findings.push({
          ruleId: "APP-008",
          category: "APP",
          severity: "MEDIUM",
          title: "Production Source Maps Enabled in Build Config",
          message: `${file.path} enables public production source maps, exposing your full readable TypeScript/React source code in browser DevTools.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Disable public browser source maps in ${file.path} (set ${isNextConfig ? "productionBrowserSourceMaps: false" : "sourcemap: false"} or 'hidden' for private error tracking).`,
          patchSnippet: isNextConfig ? `productionBrowserSourceMaps: false` : `build: { sourcemap: false }`,
          docsAnchor: "#rule-APP-008"
        });
      }
    }
    return findings;
  }
};
var APP_009 = {
  id: "APP-009",
  category: "APP",
  severity: "MEDIUM",
  title: "Auth / OTP / Password-Reset Route Missing Rate Limiting",
  docsAnchor: "#rule-APP-009",
  evaluate(ctx) {
    const findings = [];
    const authRouteRegex = /(?:^|[/_-])(auth|login|otp|magic[-_]?link|reset[-_]?password|forgot[-_]?password)(?:[/_.-]|$)/i;
    const isRouteFile = (p) => /(?:\/api\/|^api\/|\/route\.[jt]sx?$|supabase\/functions\/)/i.test(p);
    const rateLimitRegex = /\b(ratelimit|rate_limit|throttle|429)\b/i;
    for (const file of ctx.files) {
      if (!isTsJsFile2(file) || isTestFile4(file.path))
        continue;
      if (!isRouteFile(file.path))
        continue;
      if (!authRouteRegex.test(file.path))
        continue;
      if (rateLimitRegex.test(file.content))
        continue;
      findings.push({
        ruleId: "APP-009",
        category: "APP",
        severity: "MEDIUM",
        title: "Auth / OTP / Password-Reset Route Missing Rate Limiting",
        message: `${file.path} handles authentication, OTP, or password-reset requests without a rate limit, enabling brute-force or email-bombing abuse.`,
        filePath: file.path,
        line: 1,
        snippet: getSnippetAtLine2(file.content, 1, 3),
        fixPrompt: `Add IP/email rate limiting (returning HTTP 429 on bursts) to ${file.path} before issuing OTPs, magic links, or password resets.`,
        patchSnippet: [
          `const { success } = await ratelimit.limit(clientIp);`,
          `if (!success) return Response.json({ error: 'Too many requests' }, { status: 429 });`
        ].join("\n"),
        docsAnchor: "#rule-APP-009"
      });
    }
    return findings;
  }
};
var APP_010 = {
  id: "APP-010",
  category: "APP",
  severity: "LOW",
  title: "Sensitive Env or Credential Logged via console.log",
  docsAnchor: "#rule-APP-010",
  evaluate(ctx) {
    const findings = [];
    const sensitiveIdentRegex = /\b(process\.env|headers\.authorization|authorization|token|secret|apiKey|api_key)\b/i;
    for (const file of ctx.files) {
      if (!isTsJsFile2(file) || isTestFile4(file.path))
        continue;
      const codeLines = findCodeLinesWithoutComments2(file.content);
      for (const { line, text } of codeLines) {
        const logMatch = /\bconsole\.log\s*\(([^;]+)\)/.exec(text);
        if (!logMatch)
          continue;
        const rawArgs = logMatch[1];
        const hasHeaderGetAuth = /\.headers\.get\s*\(\s*['"]authorization['"]\s*\)/i.test(rawArgs);
        const argsWithoutPlainStrings = rawArgs.replace(/'(?:\\.|[^'\\])*'/g, "").replace(/"(?:\\.|[^"\\])*"/g, "");
        if (!hasHeaderGetAuth && !sensitiveIdentRegex.test(argsWithoutPlainStrings))
          continue;
        findings.push({
          ruleId: "APP-010",
          category: "APP",
          severity: "LOW",
          title: "Sensitive Env or Credential Logged via console.log",
          message: `${file.path} logs sensitive environment variables, tokens, or authorization headers via console.log, leaking credentials into cloud log aggregators.`,
          filePath: file.path,
          line,
          snippet: redactSnippet(text),
          fixPrompt: `Remove the sensitive console.log statement in ${file.path} or log only non-sensitive metadata (such as userId or boolean presence).`,
          patchSnippet: `// Never log raw secrets or process.env; log safe metadata only:
console.log('Auth check complete', { authenticated: Boolean(user) });`,
          docsAnchor: "#rule-APP-010"
        });
      }
    }
    return findings;
  }
};
var APP_RULES = [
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

// ../core/dist/rules/registry.js
var ALL_LOCAL_RULES = [
  ...COST_RULES,
  ...SUPABASE_RULES,
  ...PAYMENT_RULES,
  ...APP_RULES
];

// ../core/dist/scanner.js
function normalizePosixPath(filePath) {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}
function detectStack(files) {
  const stack = /* @__PURE__ */ new Set();
  for (const file of files) {
    const p = file.path.toLowerCase();
    const c = file.content;
    if (p.includes("next.config.") || p.startsWith("app/") || p.includes("/app/api/") || p.includes("/pages/api/") || /['"]next['"]|'use server'|'use client'/.test(c)) {
      stack.add("nextjs");
    }
    if (p.includes("vite.config.") || /VITE_[A-Z0-9_]+|import\.meta\.env/.test(c)) {
      stack.add("vite");
    }
    if (p.includes("supabase") || p.endsWith(".sql") && /\bENABLE ROW LEVEL SECURITY\b|\bCREATE POLICY\b|auth\.uid\(\)/i.test(c) || /@supabase\/supabase-js|SUPABASE_SERVICE_ROLE_KEY|NEXT_PUBLIC_SUPABASE_URL/.test(c)) {
      stack.add("supabase");
    }
    if (/\bstripe\b|stripe\.webhooks\.constructEvent|sk_live_|whsec_/i.test(c)) {
      stack.add("stripe");
    }
    if (/@polar-sh\/|api\.polar\.sh|polar_oat_|webhook-signature/i.test(c)) {
      stack.add("polar");
    }
    if (/from\s+['"]openai['"]|api\.openai\.com|chat\.completions\.create|gpt-4o|dall-e/i.test(c)) {
      stack.add("openai");
    }
    if (/from\s+['"]@anthropic-ai\/sdk['"]|api\.anthropic\.com|claude-/i.test(c)) {
      stack.add("anthropic");
    }
    if (/@google\/generative-ai|@google\/genai|generativelanguage\.googleapis\.com|gemini-/i.test(c)) {
      stack.add("gemini");
    }
    if (/from\s+['"]ai['"]|streamText|generateText/.test(c)) {
      stack.add("vercel-ai-sdk");
    }
    if (/from\s+['"]hono['"]|cloudflare\.config\.|wrangler\./i.test(c) || p.includes("cloudflare.config.")) {
      stack.add("cloudflare-workers");
    }
    if (p.endsWith(".mcp.json") || p.endsWith("/mcp.json") || p === "mcp.json") {
      stack.add("mcp");
    }
    if (/react|useEffect\s*\(/i.test(c) && /\.(tsx|jsx)$/.test(p)) {
      stack.add("react");
    }
  }
  return [...stack].sort();
}
function sanitizeFinding(finding) {
  return {
    ...finding,
    filePath: normalizePosixPath(finding.filePath),
    line: Math.max(1, Math.floor(finding.line || 1)),
    snippet: redactSnippet(finding.snippet),
    message: redactText(finding.message),
    fixPrompt: redactText(finding.fixPrompt),
    patchSnippet: finding.patchSnippet ? redactText(finding.patchSnippet) : void 0
  };
}
function buildReportFromFindings(params) {
  const tier = params.tier ?? "free";
  const sanitized = params.findings.map(sanitizeFinding);
  const gatedFindings = applyTierGating(sanitized, tier);
  const score = computeScore(gatedFindings);
  const verdict = computeVerdict(score, gatedFindings);
  const categories = computeCategorySummaries(gatedFindings);
  const blastRadius = computeBlastRadius(gatedFindings);
  return {
    schemaVersion: PRODUCT_CONFIG.product.schemaVersion,
    toolVersion: PRODUCT_CONFIG.product.version,
    scannedAt: params.scannedAt ?? (/* @__PURE__ */ new Date()).toISOString(),
    filesScanned: params.filesScanned,
    score,
    verdict,
    blastRadius,
    categories,
    findings: gatedFindings,
    detectedStack: [...params.detectedStack ?? []].sort(),
    tierApplied: tier
  };
}
var IGNORE_FILE_RE = /(?:\/\/|--|#|\/\*)\s*shipfuse-ignore-file\b/i;
var IGNORE_NEXT_RE = /(?:\/\/|--|#|\/\*)\s*shipfuse-ignore-next-line\b([^\r\n*]*)/i;
var IGNORE_INLINE_RE = /(?:\/\/|--|#|\/\*)\s*shipfuse-ignore\b(?![-\w])([^\r\n*]*)/i;
var RULE_ID_TOKEN_RE = /\b(?:COST|SUPA|PAY|APP|LIVE)-\d{3}\b/gi;
function directiveMatchesRule(rest, ruleId) {
  const tokens = rest.match(RULE_ID_TOKEN_RE);
  if (!tokens || tokens.length === 0)
    return true;
  const upperRule = ruleId.toUpperCase();
  return tokens.some((t) => t.toUpperCase() === upperRule);
}
function isSuppressedFinding(file, finding) {
  if (!file)
    return false;
  const lines = file.content.split(/\r?\n/);
  const headLimit = Math.min(5, lines.length);
  for (let i = 0; i < headLimit; i += 1) {
    if (IGNORE_FILE_RE.test(lines[i]))
      return true;
  }
  const lineIdx = Math.max(0, Math.floor(finding.line || 1) - 1);
  const currentLine = lines[lineIdx] ?? "";
  const inlineMatch = IGNORE_INLINE_RE.exec(currentLine);
  if (inlineMatch && directiveMatchesRule(inlineMatch[1] ?? "", finding.ruleId)) {
    return true;
  }
  if (lineIdx > 0) {
    const prevLine = lines[lineIdx - 1] ?? "";
    const nextMatch = IGNORE_NEXT_RE.exec(prevLine);
    if (nextMatch && directiveMatchesRule(nextMatch[1] ?? "", finding.ruleId)) {
      return true;
    }
  }
  return false;
}
function scanFiles(rawFiles, options = {}) {
  const maxBytes = PRODUCT_CONFIG.quotas.maxFileSizeBytes;
  const normalizedFiles = [];
  const fileMap = /* @__PURE__ */ new Map();
  for (const file of rawFiles) {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string")
      continue;
    const normPath = normalizePosixPath(file.path);
    const content = file.content.length > maxBytes ? file.content.slice(0, maxBytes) : file.content;
    const entry = { path: normPath, content };
    normalizedFiles.push(entry);
    fileMap.set(normPath, entry);
  }
  const detectedStack = detectStack(normalizedFiles);
  const ctx = {
    files: normalizedFiles,
    fileMap,
    detectedStack
  };
  const rules = options.rules ?? ALL_LOCAL_RULES;
  const collected = [];
  for (const rule of rules) {
    const hits = rule.evaluate(ctx);
    for (const hit of hits) {
      const targetFile = fileMap.get(normalizePosixPath(hit.filePath));
      if (isSuppressedFinding(targetFile, hit))
        continue;
      collected.push(hit);
    }
  }
  if (options.extraFindings?.length) {
    collected.push(...options.extraFindings);
  }
  return buildReportFromFindings({
    findings: collected,
    filesScanned: normalizedFiles.length,
    detectedStack,
    tier: options.tier ?? "free",
    scannedAt: options.scannedAt
  });
}

// ../core/dist/renderers/receiptMarkdown.js
var PR_COMMENT_MARKER = "<!-- jlj-shipfuse-pr-gate -->";
var ALL_CATEGORIES2 = ["COST", "SUPA", "PAY", "APP", "LIVE"];
function escapeCell(text) {
  return redactText(text).replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}
function formatUsd(amount) {
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function renderTrustBadgeMarkdown(report, options = {}) {
  const label = encodeURIComponent(PRODUCT_CONFIG.product.shortName);
  const verdictText = report.verdict === "SHIP_READY" ? `SHIP_READY ${report.score}/100` : report.verdict === "WARN" ? `WARN ${report.score}/100` : `NO_GO ${report.score}/100`;
  const message = encodeURIComponent(verdictText);
  const color = report.verdict === "SHIP_READY" ? "brightgreen" : report.verdict === "WARN" ? "orange" : "red";
  const badgeUrl = `https://img.shields.io/badge/${label}-${message}-${color}?style=flat-square`;
  const targetUrl = getPortalUrl("/");
  const titlePrefix = options.projectName ? `${options.projectName} \xB7 ` : "";
  return `[![${titlePrefix}${PRODUCT_CONFIG.product.name}: ${report.verdict} (${report.score}/100)](${badgeUrl})](${targetUrl})`;
}
function renderReceiptMarkdown(report, options = {}) {
  const { launchPass, proAgency } = PRODUCT_CONFIG.pricing;
  const projectLabel = options.projectName || options.repoSlug || "Repository Scan";
  const verdictEmoji = report.verdict === "SHIP_READY" ? "\u{1F7E2}" : report.verdict === "WARN" ? "\u{1F7E1}" : "\u{1F534}";
  const lines = [
    PR_COMMENT_MARKER,
    `## ${verdictEmoji} ${PRODUCT_CONFIG.product.name} Gate \u2014 \`${report.verdict}\` (${report.score}/100)`,
    "",
    `**Target:** ${escapeCell(projectLabel)} \xB7 **Files Scanned:** ${report.filesScanned} \xB7 **Blast Radius:** ${formatUsd(report.blastRadius.hourlyUsd)}/hr (${formatUsd(report.blastRadius.dailyUsd)}/day)`,
    `**Detected Stack:** ${report.detectedStack.length > 0 ? report.detectedStack.map((s) => `\`${s}\``).join(", ") : "_none_"}`
  ];
  if (options.includeBadge) {
    lines.push("", renderTrustBadgeMarkdown(report, options));
  }
  lines.push("", "### 5-Fuse Circuit Breaker", "| Fuse | Status | Critical | High | Medium | Low |", "| :--- | :---: | :---: | :---: | :---: | :---: |");
  for (const cat of ALL_CATEGORIES2) {
    const s = report.categories[cat];
    const icon = s.status === "BLOWN" ? "\u{1F534} BLOWN" : s.status === "WARN" ? "\u{1F7E1} WARN" : "\u{1F7E2} SAFE";
    lines.push(`| **${cat}** | ${icon} | ${s.critical} | ${s.high} | ${s.medium} | ${s.low} |`);
  }
  if (report.findings.length === 0) {
    lines.push("", "\u2705 **All 5 fuses SAFE \u2014 0 findings detected. Ready to ship.**");
  } else {
    lines.push("", `### Findings Summary (${report.findings.length})`, "| Severity | Rule | Location | Plain-English Summary | Exposure |", "| :--- | :--- | :--- | :--- | :---: |");
    const visibleFindings = report.findings.slice(0, 20);
    for (const f of visibleFindings) {
      const docsUrl = getRuleDocsUrl(f.docsAnchor || `#rule-${f.ruleId}`);
      const exposure = typeof f.estimatedHourlyUsd === "number" && f.estimatedHourlyUsd > 0 ? `${formatUsd(f.estimatedHourlyUsd)}/hr` : "\u2014";
      lines.push(`| **${f.severity}** | [${f.ruleId}](${docsUrl}) | \`${escapeCell(f.filePath)}:${f.line}\` | ${escapeCell(f.message)} | ${exposure} |`);
    }
    if (report.findings.length > visibleFindings.length) {
      lines.push("", `_\u2026and ${report.findings.length - visibleFindings.length} more finding(s)._`);
    }
    const first = report.findings[0];
    if (first && !first.gated) {
      const safeSnippet = redactSnippet(first.snippet);
      lines.push("", `<details><summary>Top Fix Prompt (#1 \xB7 ${first.ruleId} in ${escapeCell(first.filePath)}:${first.line})</summary>`, "", safeSnippet ? `\`\`\`
${safeSnippet}
\`\`\`` : "", "", redactText(first.fixPrompt), "", "</details>");
    }
    if (!hasUnlimitedFixPrompts(report.tierApplied) && report.findings.length > 1) {
      lines.push("", `> \u{1F512} **${report.findings.length - 1} additional fix prompt(s) locked on ${PRODUCT_CONFIG.pricing.free.name}.** Upgrade via [${launchPass.name} (${launchPass.billingLabel})](${launchPass.checkoutUrl}) or [${proAgency.name} (${proAgency.billingLabel})](${proAgency.checkoutUrl}).`);
    }
  }
  lines.push("", `<sub>Powered by [${PRODUCT_CONFIG.product.name}](${getPortalUrl("/")}) \xB7 ${PRODUCT_CONFIG.studio.name}</sub>`);
  return redactText(lines.join("\n"));
}

// src/fsWalker.ts
import fs from "node:fs";
import path from "node:path";
var SKIP_DIRECTORIES = /* @__PURE__ */ new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".cloudflare",
  "coverage",
  ".venv",
  "__pycache__"
]);
var BINARY_EXTENSIONS = /* @__PURE__ */ new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".pdf",
  ".zip",
  ".vsix",
  ".wasm",
  ".woff",
  ".woff2",
  ".mp4",
  ".mp3",
  ".lock"
]);
var ALWAYS_INCLUDE_FILENAMES = /* @__PURE__ */ new Set([
  ".gitignore",
  ".env",
  ".env.local",
  ".mcp.json",
  "mcp.json",
  ".cursorrules",
  "CLAUDE.md",
  "AGENTS.md"
]);
function escapeRegex(literal) {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function globToRegex(glob, anchored) {
  let pattern = "";
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        pattern += ".*";
        i += 1;
      } else {
        pattern += "[^/]*";
      }
    } else if (ch === "?") {
      pattern += "[^/]";
    } else {
      pattern += escapeRegex(ch);
    }
  }
  const prefix = anchored ? "^" : "(?:^|/)";
  return new RegExp(`${prefix}${pattern}$`);
}
function parseGitIgnore(rootDir) {
  const gitignorePath = path.join(rootDir, ".gitignore");
  if (!fs.existsSync(gitignorePath)) {
    return [];
  }
  let raw = "";
  try {
    raw = fs.readFileSync(gitignorePath, "utf8");
  } catch {
    return [];
  }
  const rules = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("!")) {
      continue;
    }
    const dirOnly = trimmed.endsWith("/");
    let clean = dirOnly ? trimmed.slice(0, -1) : trimmed;
    const anchored = clean.startsWith("/");
    if (anchored) clean = clean.slice(1);
    if (!clean) continue;
    const hasSlash = clean.includes("/");
    rules.push({
      dirOnly,
      anchored: anchored || hasSlash,
      regex: globToRegex(clean, anchored || hasSlash)
    });
  }
  return rules;
}
function isAlwaysIncludedFile(posixRelPath) {
  const base = path.posix.basename(posixRelPath);
  if (ALWAYS_INCLUDE_FILENAMES.has(base)) return true;
  return posixRelPath.startsWith(".cursor/rules/") || posixRelPath.includes("/.cursor/rules/");
}
function isAlwaysTraversedDir(posixRelDir) {
  return posixRelDir === ".cursor" || posixRelDir === ".cursor/rules" || posixRelDir.endsWith("/.cursor") || posixRelDir.endsWith("/.cursor/rules");
}
function isIgnoredByGitIgnore(posixRelPath, isDir, rules) {
  for (const rule of rules) {
    if (rule.dirOnly && !isDir) continue;
    if (rule.regex.test(posixRelPath)) return true;
  }
  return false;
}
function walkWorkspaceFiles(rootDir) {
  const absRoot = path.resolve(rootDir);
  const gitIgnoreRules = parseGitIgnore(absRoot);
  const maxBytes = PRODUCT_CONFIG.quotas.maxFileSizeBytes;
  const results = [];
  function visit(currentAbsDir, relPosixDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentAbsDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(currentAbsDir, entry.name);
      const relPosix = normalizePosixPath(relPosixDir ? `${relPosixDir}/${entry.name}` : entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name)) continue;
        if (!isAlwaysTraversedDir(relPosix) && isIgnoredByGitIgnore(relPosix, true, gitIgnoreRules)) {
          continue;
        }
        visit(fullPath, relPosix);
        continue;
      }
      if (!entry.isFile()) continue;
      const forceInclude = isAlwaysIncludedFile(relPosix);
      if (!forceInclude) {
        const ext = path.posix.extname(entry.name).toLowerCase();
        if (BINARY_EXTENSIONS.has(ext)) continue;
        if (isIgnoredByGitIgnore(relPosix, false, gitIgnoreRules)) continue;
      }
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size > maxBytes) continue;
        const content = fs.readFileSync(fullPath, "utf8");
        if (content.includes("\0")) continue;
        results.push({ path: relPosix, content });
      } catch {
        continue;
      }
    }
  }
  visit(absRoot, "");
  results.sort((a, b) => a.path.localeCompare(b.path));
  return results;
}

// src/main.ts
var VALID_TIERS = /* @__PURE__ */ new Set(["free", "launch_pass", "pro_agency"]);
var VALID_FAIL_ON = /* @__PURE__ */ new Set(["critical", "high", "medium", "none"]);
function readInput(env, kebabName) {
  const hyphenKey = `INPUT_${kebabName.toUpperCase()}`;
  const underscoreKey = `INPUT_${kebabName.replace(/-/g, "_").toUpperCase()}`;
  return (env[hyphenKey] ?? env[underscoreKey] ?? "").trim();
}
function shouldFailThreshold(findings, failOn) {
  if (failOn === "none") return false;
  const failing = new Set(
    failOn === "critical" ? ["CRITICAL"] : failOn === "high" ? ["CRITICAL", "HIGH"] : ["CRITICAL", "HIGH", "MEDIUM"]
  );
  return findings.some((f) => failing.has(f.severity));
}
async function resolveLicenseTier(licenseKey, fetchImpl, stderr) {
  if (!licenseKey) {
    return "free";
  }
  try {
    const res = await fetchImpl(getLicenseVerifyUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: licenseKey })
    });
    if (!res.ok) {
      stderr(`Warning: License verification returned HTTP ${res.status}; falling back to free tier.`);
      return "free";
    }
    const data = await res.json();
    if (data.valid && data.tier && VALID_TIERS.has(data.tier)) {
      return data.tier;
    }
    stderr("Warning: Provided license key is invalid or revoked; falling back to free tier.");
    return "free";
  } catch (err) {
    stderr(
      `Warning: Unable to verify license key (${err instanceof Error ? err.message : String(err)}); falling back to free tier.`
    );
    return "free";
  }
}
function writeGithubOutputs(outputFile, values) {
  if (!outputFile?.trim()) return;
  const lines = Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n");
  fs2.mkdirSync(path2.dirname(outputFile), { recursive: true });
  fs2.appendFileSync(outputFile, `${lines}
`, "utf8");
}
function readGithubEventMeta(eventPath) {
  if (!eventPath?.trim() || !fs2.existsSync(eventPath)) {
    return { prNumber: null, isPrivateRepo: false };
  }
  try {
    const raw = fs2.readFileSync(eventPath, "utf8");
    const payload = JSON.parse(raw);
    const num = payload.pull_request?.number;
    const prNumber = typeof num === "number" && Number.isInteger(num) && num > 0 ? num : null;
    const isPrivateRepo = payload.repository?.private === true;
    return { prNumber, isPrivateRepo };
  } catch {
    return { prNumber: null, isPrivateRepo: false };
  }
}
async function upsertPrComment(params) {
  const { apiBase, repoSlug, prNumber, token, body, fetchImpl } = params;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "jlj-shipfuse-action",
    "Content-Type": "application/json"
  };
  const listUrl = `${apiBase}/repos/${repoSlug}/issues/${prNumber}/comments?per_page=100`;
  const listRes = await fetchImpl(listUrl, { method: "GET", headers });
  if (!listRes.ok) {
    throw new Error(`Failed to list PR comments (HTTP ${listRes.status})`);
  }
  const comments = await listRes.json();
  const existing = Array.isArray(comments) ? comments.find((c) => typeof c.body === "string" && c.body.includes(PR_COMMENT_MARKER)) : void 0;
  if (existing && typeof existing.id === "number") {
    const patchUrl = `${apiBase}/repos/${repoSlug}/issues/comments/${existing.id}`;
    const patchRes = await fetchImpl(patchUrl, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ body })
    });
    if (!patchRes.ok) {
      throw new Error(`Failed to update PR comment ${existing.id} (HTTP ${patchRes.status})`);
    }
    return;
  }
  const createUrl = `${apiBase}/repos/${repoSlug}/issues/${prNumber}/comments`;
  const createRes = await fetchImpl(createUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({ body })
  });
  if (!createRes.ok) {
    throw new Error(`Failed to create PR comment (HTTP ${createRes.status})`);
  }
}
async function runAction(env = process.env, fetchImpl = fetch, io = {}) {
  const stdout = io.stdout ?? ((msg) => process.stdout.write(`${msg}
`));
  const stderr = io.stderr ?? ((msg) => process.stderr.write(`${msg}
`));
  const workspace = env.GITHUB_WORKSPACE || process.cwd();
  const rawInputPath = readInput(env, "path") || ".";
  const targetDir = path2.resolve(workspace, rawInputPath);
  if (!fs2.existsSync(targetDir) || !fs2.statSync(targetDir).isDirectory()) {
    stderr(`Error: Scan path does not exist or is not a directory: ${targetDir}`);
    return 2;
  }
  const failOnRaw = (readInput(env, "fail-on") || "critical").toLowerCase();
  if (!VALID_FAIL_ON.has(failOnRaw)) {
    stderr(`Error: Invalid fail-on value "${failOnRaw}". Expected critical|high|medium|none.`);
    return 2;
  }
  const licenseKey = readInput(env, "license-key");
  const tier = await resolveLicenseTier(licenseKey, fetchImpl, stderr);
  const eventMeta = readGithubEventMeta(env.GITHUB_EVENT_PATH);
  const privateAdvisoryMode = eventMeta.isPrivateRepo && !hasPrivateCiGate(tier);
  const files = walkWorkspaceFiles(targetDir);
  const report = scanFiles(files, { tier });
  const baseMarkdown = renderReceiptMarkdown(report, {
    includeBadge: true,
    repoSlug: env.GITHUB_REPOSITORY || path2.basename(targetDir)
  });
  const markdown = privateAdvisoryMode ? `${baseMarkdown}

> **Private Repository Advisory Mode:** Public open-source repositories remain free forever. Enforcing CI merge blocks (\`fail-on: ${failOnRaw}\`) on private repositories requires **${PRODUCT_CONFIG.pricing.proAgency.name} (${PRODUCT_CONFIG.pricing.proAgency.billingLabel})** \u2192 ${PRODUCT_CONFIG.pricing.proAgency.checkoutUrl}
` : baseMarkdown;
  writeGithubOutputs(env.GITHUB_OUTPUT, {
    score: report.score,
    verdict: report.verdict,
    "hourly-blast-usd": report.blastRadius.hourlyUsd,
    "findings-count": report.findings.length,
    mode: privateAdvisoryMode ? "advisory" : "enforced"
  });
  const commentPr = (readInput(env, "comment-pr") || "true").toLowerCase() !== "false";
  const githubToken = readInput(env, "github-token");
  const prNumber = eventMeta.prNumber;
  const repoSlug = env.GITHUB_REPOSITORY?.trim();
  if (commentPr && githubToken && prNumber !== null && repoSlug && repoSlug.includes("/")) {
    const apiBase = (env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
    try {
      await upsertPrComment({
        apiBase,
        repoSlug,
        prNumber,
        token: githubToken,
        body: markdown,
        fetchImpl
      });
    } catch (err) {
      stderr(
        `Warning: Unable to upsert PR comment: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
  stdout(markdown);
  if (privateAdvisoryMode) {
    stderr(
      `ShipFuse Private Repository Advisory Mode: add a ${PRODUCT_CONFIG.pricing.proAgency.name} (${PRODUCT_CONFIG.pricing.proAgency.billingLabel}) license-key to enforce blocking CI exits on private repos.`
    );
    return 0;
  }
  return shouldFailThreshold(report.findings, failOnRaw) ? 1 : 0;
}
var isDirectExecution = (() => {
  try {
    if (!process.argv[1]) return false;
    return pathToFileURL(fs2.realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
})();
if (isDirectExecution) {
  runAction(process.env).then((code) => {
    process.exitCode = code;
  }).catch((err) => {
    process.stderr.write(`Fatal error: ${err instanceof Error ? err.message : String(err)}
`);
    process.exitCode = 2;
  });
}
export {
  runAction
};
