/**
 * JLJ ShipFuse — Polar.sh License Verifier with Tier Mapping & TTL Cache
 * SSoT: All benefit IDs, prefixes, org ID, and endpoints come from PRODUCT_CONFIG.
 */

import {
  PRODUCT_CONFIG,
  type LicenseTier,
  type LicenseVerifyResponse
} from '@jlj-lab/shipfuse-core';

interface CacheEntry {
  response: LicenseVerifyResponse;
  expiresAt: number;
}

const VALID_REVOKED_TTL_MS = 5 * 60 * 1000;
const INVALID_TTL_MS = 60 * 1000;
const licenseCache = new Map<string, CacheEntry>();

export function clearPolarCache(): void {
  licenseCache.clear();
}

function resolveShipFuseTier(key: string, benefitId?: string): LicenseTier | null {
  const cleanBenefit = benefitId?.trim();
  if (cleanBenefit) {
    if (cleanBenefit === PRODUCT_CONFIG.polar.proAgency.benefitId) {
      return 'pro_agency';
    }
    if (cleanBenefit === PRODUCT_CONFIG.polar.launchPass.benefitId) {
      return 'launch_pass';
    }
    // Reject valid Polar keys belonging to other JLJ Lab products in the same org
    return null;
  }

  const upperKey = key.trim().toUpperCase();
  if (upperKey.startsWith(PRODUCT_CONFIG.polar.proAgency.keyPrefix)) {
    return 'pro_agency';
  }
  if (upperKey.startsWith(PRODUCT_CONFIG.polar.launchPass.keyPrefix)) {
    return 'launch_pass';
  }
  return null;
}

export async function verifyPolarLicense(
  key: string,
  orgId?: string,
  fetchImpl: typeof fetch = fetch
): Promise<LicenseVerifyResponse> {
  const trimmedKey = (key || '').trim();
  if (!trimmedKey) {
    return {
      ok: true,
      valid: false,
      status: 'invalid',
      tier: 'free'
    };
  }

  const effectiveOrgId = (orgId || PRODUCT_CONFIG.polar.organizationId).trim();
  const cacheKey = `${effectiveOrgId}:${trimmedKey}`;
  const now = Date.now();
  const cached = licenseCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.response;
  }

  try {
    const resp = await fetchImpl(PRODUCT_CONFIG.polar.validateEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        key: trimmedKey,
        organization_id: effectiveOrgId
      }),
      signal: AbortSignal.timeout(PRODUCT_CONFIG.quotas.ssrf.timeoutMs)
    });

    if (!resp.ok) {
      const invalidRes: LicenseVerifyResponse = {
        ok: true,
        valid: false,
        status: 'invalid',
        tier: 'free'
      };
      licenseCache.set(cacheKey, {
        response: invalidRes,
        expiresAt: now + INVALID_TTL_MS
      });
      return invalidRes;
    }

    const data = (await resp.json()) as {
      status?: string;
      benefit_id?: string;
      license_key?: { status?: string; benefit_id?: string };
      benefit?: { id?: string };
      product?: { name?: string };
    };

    const rawStatus = (data.status ?? data.license_key?.status ?? '').toLowerCase();
    const benefitId = data.benefit_id ?? data.license_key?.benefit_id ?? data.benefit?.id;

    if (rawStatus === 'granted') {
      const tier = resolveShipFuseTier(trimmedKey, benefitId);
      if (!tier) {
        const wrongProductRes: LicenseVerifyResponse = {
          ok: true,
          valid: false,
          status: 'invalid',
          tier: 'free'
        };
        licenseCache.set(cacheKey, {
          response: wrongProductRes,
          expiresAt: now + INVALID_TTL_MS
        });
        return wrongProductRes;
      }
      const productName =
        data.product?.name ||
        (tier === 'pro_agency'
          ? PRODUCT_CONFIG.pricing.proAgency.name
          : PRODUCT_CONFIG.pricing.launchPass.name);
      const grantedRes: LicenseVerifyResponse = {
        ok: true,
        valid: true,
        status: 'granted',
        tier,
        productName
      };
      licenseCache.set(cacheKey, {
        response: grantedRes,
        expiresAt: now + VALID_REVOKED_TTL_MS
      });
      return grantedRes;
    }

    const revokedRes: LicenseVerifyResponse = {
      ok: true,
      valid: false,
      status: 'revoked',
      tier: 'free'
    };
    licenseCache.set(cacheKey, {
      response: revokedRes,
      expiresAt: now + VALID_REVOKED_TTL_MS
    });
    return revokedRes;
  } catch {
    return {
      ok: false,
      valid: false,
      status: 'invalid',
      tier: 'free'
    };
  }
}
