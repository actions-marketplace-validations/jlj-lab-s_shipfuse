/**
 * JLJ ShipFuse — License SecretStorage Store & Explicit Polar Verification
 *
 * ZERO SILENT TELEMETRY INVARIANT:
 * - `getCachedTier()` and `getStoredLicense()` ONLY read local SecretStorage (0 network calls).
 * - Outbound `fetch` ONLY runs inside `activatePolarKey()` when the user explicitly enters a key.
 */

import {
  getLicenseVerifyUrl,
  type LicenseTier,
  type LicenseVerifyResponse
} from '@jlj-lab/shipfuse-core';

export const LICENSE_STORAGE_KEY = 'shipfuse.polarLicense';

export interface SecretStorageLike {
  get(key: string): PromiseLike<string | undefined> | string | undefined;
  store(key: string, value: string): PromiseLike<void> | void;
  delete(key: string): PromiseLike<void> | void;
}

export interface StoredLicenseRecord {
  key: string;
  tier: LicenseTier;
  productName?: string;
  verifiedAt: string;
}

function isValidPaidTier(tier: unknown): tier is 'launch_pass' | 'pro_agency' {
  return tier === 'launch_pass' || tier === 'pro_agency';
}

/**
 * Reads the locally cached license record without making any network calls.
 */
export async function getStoredLicense(
  storage: SecretStorageLike
): Promise<StoredLicenseRecord | null> {
  const raw = await storage.get(LICENSE_STORAGE_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredLicenseRecord>;
    if (!parsed || typeof parsed.key !== 'string' || !isValidPaidTier(parsed.tier)) {
      return null;
    }
    return {
      key: parsed.key,
      tier: parsed.tier,
      productName: typeof parsed.productName === 'string' ? parsed.productName : undefined,
      verifiedAt: typeof parsed.verifiedAt === 'string' ? parsed.verifiedAt : ''
    };
  } catch {
    return null;
  }
}

/**
 * Returns the cached LicenseTier from local SecretStorage ONLY (zero network calls).
 */
export async function getCachedTier(storage: SecretStorageLike): Promise<LicenseTier> {
  const record = await getStoredLicense(storage);
  return record ? record.tier : 'free';
}

/**
 * Verifies a user-provided Polar license key against SSoT `getLicenseVerifyUrl()`
 * and persists the verified tier in SecretStorage.
 */
export async function activatePolarKey(
  storage: SecretStorageLike,
  key: string,
  fetchImpl: typeof fetch = fetch
): Promise<LicenseVerifyResponse> {
  const trimmedKey = key.trim();
  if (!trimmedKey) {
    return { ok: false, valid: false, status: 'invalid', tier: 'free' };
  }

  const endpoint = getLicenseVerifyUrl();
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      key: trimmedKey,
      licenseKey: trimmedKey
    })
  });

  let payload: Partial<LicenseVerifyResponse> | null = null;
  try {
    payload = (await response.json()) as Partial<LicenseVerifyResponse>;
  } catch {
    payload = null;
  }

  if (response.ok && payload?.valid === true && isValidPaidTier(payload.tier)) {
    const record: StoredLicenseRecord = {
      key: trimmedKey,
      tier: payload.tier,
      productName: payload.productName,
      verifiedAt: new Date().toISOString()
    };
    await storage.store(LICENSE_STORAGE_KEY, JSON.stringify(record));
    return {
      ok: true,
      valid: true,
      status: payload.status ?? 'granted',
      tier: payload.tier,
      productName: payload.productName
    };
  }

  return {
    ok: false,
    valid: false,
    status: payload?.status === 'revoked' ? 'revoked' : 'invalid',
    tier: 'free',
    productName: payload?.productName
  };
}

/**
 * Removes any locally stored Polar license key from SecretStorage.
 */
export async function clearLicense(storage: SecretStorageLike): Promise<void> {
  await storage.delete(LICENSE_STORAGE_KEY);
}
