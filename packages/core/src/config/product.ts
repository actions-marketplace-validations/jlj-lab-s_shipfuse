/**
 * JLJ ShipFuse — Single Source of Truth (SSoT) Product Configuration
 *
 * Edit ONLY this file to change pricing, Polar checkout links, free-tier quotas,
 * portal origin (e.g. switching *.workers.dev to shipfuse.dev), or scoring weights.
 * Every surface (CLI, VS Code/Open VSX Extension, GitHub Action, Cloudflare Worker)
 * imports directly from this file via @jlj-lab/shipfuse-core.
 */

import type { LicenseTier, Severity } from '../types.js';

export const PRODUCT_CONFIG = {
  studio: {
    name: 'JLJ Lab',
    slug: 'jlj-lab',
    githubOrg: 'jlj-lab-s',
    supportUrl: 'https://github.com/jlj-lab-s/shipfuse/issues'
  },
  product: {
    id: 'EXP-103',
    name: 'JLJ ShipFuse',
    shortName: 'ShipFuse',
    slug: 'shipfuse',
    tagline: 'Pre-Launch Circuit Breaker for AI-Built Apps — Catch Supabase RLS, Stripe Webhook, Secret & AI Bill-Shock Bugs Before You Ship.',
    version: '0.2.0',
    schemaVersion: '1.0.0' as const,
    extensionId: 'jlj-lab.shipfuse',
    npmPackage: 'shipfuse',
    corePackage: '@jlj-lab/shipfuse-core'
  },
  /** Change ONLY this origin when migrating from *.workers.dev to a custom domain (e.g. https://shipfuse.dev) */
  portalOrigin: 'https://shipfuse.specgrid-api.workers.dev',
  polar: {
    organizationId: '3b3e67e8-139e-4725-b8ca-f55d99b4f525',
    validateEndpoint: 'https://api.polar.sh/v1/customer-portal/license-keys/validate',
    launchPass: {
      productId: 'cd591715-2b1f-4707-b59c-0389b9e76bd9',
      benefitId: '309a0196-d3c6-4074-82c4-69b4bd4b99f8',
      keyPrefix: 'SFPASS',
      checkoutUrl: 'https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV'
    },
    proAgency: {
      productId: '41b44148-3861-42e2-b52d-1918299fb8ef',
      benefitId: '4fe83559-da6a-4e9b-8d1f-2ad017b26ee1',
      keyPrefix: 'SFPRO',
      checkoutUrl: 'https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D'
    }
  },
  pricing: {
    currency: 'USD' as const,
    currencySymbol: '$',
    free: {
      tier: 'free' as LicenseTier,
      name: 'Free Local Guard',
      priceUsd: 0,
      billingLabel: 'Free forever',
      freeFixPrompts: 1,
      freeCursorRulesPreviewRules: 3,
      dailyLiveUrlChecks: 2
    },
    launchPass: {
      tier: 'launch_pass' as LicenseTier,
      name: 'Indie Launch Pass',
      priceUsd: 12,
      priceCents: 1200,
      billingLabel: '$12 one-time',
      checkoutUrl: 'https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV'
    },
    proAgency: {
      tier: 'pro_agency' as LicenseTier,
      name: 'Pro / Agency',
      priceUsd: 9,
      priceCents: 900,
      billingLabel: '$9/mo',
      checkoutUrl: 'https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D'
    }
  },
  quotas: {
    maxFileSizeBytes: 512 * 1024,
    defaultDdosRpm: 100,
    ssrf: {
      maxRedirects: 3,
      maxBodyBytes: 1_500_000,
      timeoutMs: 8_000,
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
    } as Record<Severity, { first: number; repeat: number; maxPerRule: number }>
  },
  marketplace: {
    openVsxUrl: 'https://open-vsx.org/extension/jlj-lab/shipfuse',
    vsCodeUrl: 'https://marketplace.visualstudio.com/items?itemName=jlj-lab.shipfuse',
    npmUrl: 'https://www.npmjs.com/package/shipfuse',
    githubUrl: 'https://github.com/jlj-lab-s/shipfuse'
  }
} as const;

export function getPortalUrl(path = '/'): string {
  const base = PRODUCT_CONFIG.portalOrigin.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${cleanPath}`;
}

export function getLicenseVerifyUrl(): string {
  return getPortalUrl('/api/v1/license/verify');
}

export function getScanUrlApiEndpoint(): string {
  return getPortalUrl('/api/v1/scan-url');
}

export function getMcpEndpoint(): string {
  return getPortalUrl('/mcp');
}

export function getRuleDocsUrl(docsAnchor: string): string {
  const anchor = docsAnchor.startsWith('#') ? docsAnchor : `#${docsAnchor}`;
  return `${getPortalUrl('/rules/')}${anchor}`;
}

export function hasUnlimitedFixPrompts(tier: LicenseTier): boolean {
  return tier === 'launch_pass' || tier === 'pro_agency';
}

export function hasDossierExport(tier: LicenseTier): boolean {
  return tier === 'launch_pass' || tier === 'pro_agency';
}

export function hasCursorRulesGenerator(tier: LicenseTier): boolean {
  return tier === 'launch_pass' || tier === 'pro_agency';
}

export function hasAgencyFeatures(tier: LicenseTier): boolean {
  return tier === 'pro_agency';
}

export function hasPrivateCiGate(tier: LicenseTier): boolean {
  return tier === 'pro_agency';
}
