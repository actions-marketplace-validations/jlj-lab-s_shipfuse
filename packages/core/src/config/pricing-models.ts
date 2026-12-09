/**
 * JLJ ShipFuse — Single Source of Truth (SSoT) LLM & Media Cost Table
 *
 * Edit ONLY this file to update token/generation pricing for AI Bill-Shock ($/hr) calculations
 * across CLI, IDE Extension, GitHub Action, and Web Bill-Shock Calculator.
 */

import { PRODUCT_CONFIG } from './product.js';

export type PricingUnit = 'per_1m_tokens' | 'per_request';

export interface ModelPricingEntry {
  id: string;
  provider: 'OpenAI' | 'Anthropic' | 'Google Gemini' | 'Replicate' | 'fal.ai' | 'ElevenLabs';
  displayName: string;
  aliases: string[];
  unit: PricingUnit;
  /** USD per 1M input tokens (for LLM models) */
  inputPer1mUsd?: number;
  /** USD per 1M output tokens (for LLM models) */
  outputPer1mUsd?: number;
  /** USD per media generation call (for image/video/audio models) */
  perRequestUsd?: number;
  /** Default input tokens per abusive bot prompt */
  avgAttackInputTokens?: number;
  /** Default output tokens per abusive bot response */
  avgAttackOutputTokens?: number;
  isFlagshipExpensive?: boolean;
  isMediaHighCost?: boolean;
}

export const MODEL_PRICING_TABLE: readonly ModelPricingEntry[] = [
  {
    id: 'gpt-4o',
    provider: 'OpenAI',
    displayName: 'OpenAI GPT-4o',
    aliases: ['gpt-4o', 'gpt-4o-2024', 'gpt-4.1', 'gpt-4-turbo', 'gpt-4'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 2.5,
    outputPer1mUsd: 10.0,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2000,
    isFlagshipExpensive: true
  },
  {
    id: 'gpt-4o-mini',
    provider: 'OpenAI',
    displayName: 'OpenAI GPT-4o mini',
    aliases: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-3.5-turbo'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 0.15,
    outputPer1mUsd: 0.6,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2000
  },
  {
    id: 'o1',
    provider: 'OpenAI',
    displayName: 'OpenAI o1 / o3 Reasoning',
    aliases: ['o1', 'o1-preview', 'o1-pro', 'o3', 'o3-mini'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 15.0,
    outputPer1mUsd: 60.0,
    avgAttackInputTokens: 2000,
    avgAttackOutputTokens: 4000,
    isFlagshipExpensive: true
  },
  {
    id: 'claude-3-opus',
    provider: 'Anthropic',
    displayName: 'Anthropic Claude Opus',
    aliases: ['claude-3-opus', 'claude-opus', 'claude-opus-4'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 15.0,
    outputPer1mUsd: 75.0,
    avgAttackInputTokens: 2000,
    avgAttackOutputTokens: 2500,
    isFlagshipExpensive: true
  },
  {
    id: 'claude-3-5-sonnet',
    provider: 'Anthropic',
    displayName: 'Anthropic Claude Sonnet',
    aliases: ['claude-3-5-sonnet', 'claude-3-7-sonnet', 'claude-sonnet', 'claude-sonnet-4'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 3.0,
    outputPer1mUsd: 15.0,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2000
  },
  {
    id: 'claude-3-5-haiku',
    provider: 'Anthropic',
    displayName: 'Anthropic Claude Haiku',
    aliases: ['claude-3-5-haiku', 'claude-3-haiku', 'claude-haiku'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 0.8,
    outputPer1mUsd: 4.0,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2000
  },
  {
    id: 'gemini-2.5-pro',
    provider: 'Google Gemini',
    displayName: 'Google Gemini Pro',
    aliases: ['gemini-2.5-pro', 'gemini-1.5-pro', 'gemini-pro'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 1.25,
    outputPer1mUsd: 10.0,
    avgAttackInputTokens: 2000,
    avgAttackOutputTokens: 2000
  },
  {
    id: 'gemini-2.5-flash',
    provider: 'Google Gemini',
    displayName: 'Google Gemini Flash',
    aliases: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-flash'],
    unit: 'per_1m_tokens',
    inputPer1mUsd: 0.3,
    outputPer1mUsd: 2.5,
    avgAttackInputTokens: 1500,
    avgAttackOutputTokens: 2000
  },
  {
    id: 'openai-images',
    provider: 'OpenAI',
    displayName: 'OpenAI Image Generation (DALL-E / gpt-image)',
    aliases: ['dall-e-3', 'dall-e-2', 'gpt-image-1', 'images.generate'],
    unit: 'per_request',
    perRequestUsd: 0.08,
    isMediaHighCost: true
  },
  {
    id: 'replicate-media',
    provider: 'Replicate',
    displayName: 'Replicate GPU / Flux / Video',
    aliases: ['replicate.run', 'flux-pro', 'flux-dev', 'replicate'],
    unit: 'per_request',
    perRequestUsd: 0.12,
    isMediaHighCost: true
  },
  {
    id: 'fal-media',
    provider: 'fal.ai',
    displayName: 'fal.ai Image / Video Generation',
    aliases: ['fal.subscribe', 'fal-ai', 'kling', 'minimax', 'sora', 'video'],
    unit: 'per_request',
    perRequestUsd: 0.35,
    isMediaHighCost: true
  },
  {
    id: 'elevenlabs-tts',
    provider: 'ElevenLabs',
    displayName: 'ElevenLabs Voice Synthesis',
    aliases: ['elevenlabs', 'eleven_multilingual', 'eleven_turbo'],
    unit: 'per_request',
    perRequestUsd: 0.15,
    isMediaHighCost: true
  }
] as const;

export const DEFAULT_LLM_MODEL_ID = 'gpt-4o';

export function resolveModelPricing(modelHint?: string): ModelPricingEntry {
  const normalized = (modelHint || '').toLowerCase().trim();
  if (normalized) {
    // Prefer longest alias match so "gpt-4o-mini" wins over "gpt-4o"
    let best: { entry: ModelPricingEntry; matchLen: number } | null = null;
    for (const entry of MODEL_PRICING_TABLE) {
      for (const alias of entry.aliases) {
        const a = alias.toLowerCase();
        if (normalized.includes(a) && (!best || a.length > best.matchLen)) {
          best = { entry, matchLen: a.length };
        }
      }
    }
    if (best) return best.entry;
  }
  return MODEL_PRICING_TABLE[0];
}

export interface BillShockCalculationOptions {
  /** Requests per minute during an automated bot abuse spike (default 100 rpm) */
  requestsPerMinute?: number;
  /** Override input tokens per request */
  inputTokens?: number;
  /** Override output tokens per request */
  outputTokens?: number;
  /** Risk multiplier (e.g. 1.5 when max_tokens cap is absent) */
  multiplier?: number;
}

export interface BillShockCalculationResult {
  model: ModelPricingEntry;
  requestsPerMinute: number;
  requestsPerHour: number;
  costPerRequestUsd: number;
  hourlyUsd: number;
  dailyUsd: number;
}

/**
 * Deterministic worst-case AI bill-shock estimator shared by rules/cost.ts and Web Calculator.
 */
export function calculateBillShock(
  modelHint?: string,
  options: BillShockCalculationOptions = {}
): BillShockCalculationResult {
  const model = resolveModelPricing(modelHint);
  const rpm = Math.max(1, options.requestsPerMinute ?? PRODUCT_CONFIG.quotas.defaultDdosRpm);
  const requestsPerHour = rpm * 60;
  const multiplier = Math.max(0.1, options.multiplier ?? 1);

  let costPerRequestUsd = 0;
  if (model.unit === 'per_request') {
    costPerRequestUsd = (model.perRequestUsd ?? 0.1) * multiplier;
  } else {
    const inTok = Math.max(1, options.inputTokens ?? model.avgAttackInputTokens ?? 1500);
    const outTok = Math.max(1, options.outputTokens ?? model.avgAttackOutputTokens ?? 2000);
    const inCost = (inTok / 1_000_000) * (model.inputPer1mUsd ?? 2.5);
    const outCost = (outTok / 1_000_000) * (model.outputPer1mUsd ?? 10.0);
    costPerRequestUsd = (inCost + outCost) * multiplier;
  }

  const hourlyUsd = Math.round(costPerRequestUsd * requestsPerHour * 100) / 100;
  const dailyUsd = Math.round(hourlyUsd * 24 * 100) / 100;

  return {
    model,
    requestsPerMinute: rpm,
    requestsPerHour,
    costPerRequestUsd: Math.round(costPerRequestUsd * 100000) / 100000,
    hourlyUsd,
    dailyUsd
  };
}

/**
 * Extracts the most likely AI/media model name referenced in a source code snippet.
 */
export function detectModelHintFromCode(content: string): string {
  const explicitModelMatch = content.match(
    /model\s*[:=]\s*['"`]([a-zA-Z0-9._:/-]+)['"`]/i
  );
  if (explicitModelMatch?.[1]) {
    return explicitModelMatch[1];
  }
  const lowered = content.toLowerCase();
  const knownHints = [
    'claude-3-opus',
    'claude-opus',
    'claude-3-7-sonnet',
    'claude-3-5-sonnet',
    'claude-sonnet',
    'claude-3-5-haiku',
    'gpt-4o-mini',
    'gpt-4o',
    'o3-mini',
    'o1-preview',
    'o1-pro',
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-1.5-pro',
    'gemini-1.5-flash',
    'dall-e-3',
    'gpt-image-1',
    'images.generate',
    'fal.subscribe',
    'replicate.run',
    'elevenlabs'
  ];
  for (const hint of knownHints) {
    if (lowered.includes(hint)) return hint;
  }
  if (lowered.includes('anthropic')) return 'claude-3-5-sonnet';
  if (lowered.includes('googlegenerativeai') || lowered.includes('generativelanguage')) return 'gemini-2.5-pro';
  return DEFAULT_LLM_MODEL_ID;
}
