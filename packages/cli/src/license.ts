import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getLicenseVerifyUrl,
  type LicenseTier,
  type LicenseVerifyResponse
} from '@jlj-lab/shipfuse-core';

export interface StoredLicense {
  key?: string;
  tier: LicenseTier;
  verifiedAt?: string;
  productName?: string;
}

const VALID_TIERS = new Set<LicenseTier>(['free', 'launch_pass', 'pro_agency']);

export function getLicenseFilePath(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.SHIPFUSE_LICENSE_FILE?.trim();
  if (override) {
    return path.resolve(override);
  }
  return path.join(os.homedir(), '.shipfuse', 'license.json');
}

/**
 * Reads stored license state from `~/.shipfuse/license.json` (or `SHIPFUSE_LICENSE_FILE`).
 * Guaranteed ZERO network calls.
 */
export function readStoredLicense(env: NodeJS.ProcessEnv = process.env): StoredLicense {
  const filePath = getLicenseFilePath(env);
  if (!fs.existsSync(filePath)) {
    return { tier: 'free' };
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredLicense>;
    const tier: LicenseTier =
      parsed.tier && VALID_TIERS.has(parsed.tier) ? parsed.tier : 'free';
    return {
      key: typeof parsed.key === 'string' && parsed.key.trim() ? parsed.key.trim() : undefined,
      tier,
      verifiedAt: typeof parsed.verifiedAt === 'string' ? parsed.verifiedAt : undefined,
      productName: typeof parsed.productName === 'string' ? parsed.productName : undefined
    };
  } catch {
    return { tier: 'free' };
  }
}

export function writeStoredLicense(
  license: StoredLicense,
  env: NodeJS.ProcessEnv = process.env
): void {
  const filePath = getLicenseFilePath(env);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(license, null, 2), { encoding: 'utf8', mode: 0o600 });
}

/**
 * Explicitly verifies a license key against `getLicenseVerifyUrl()` and persists locally when valid.
 * Only called when the user runs `shipfuse login <key>` or passes `--verify-license`.
 */
export async function activateLicense(
  key: string,
  fetchImpl: typeof fetch = fetch,
  env: NodeJS.ProcessEnv = process.env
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
    body: JSON.stringify({ key: trimmedKey })
  });

  if (!response.ok) {
    return { ok: false, valid: false, status: 'invalid', tier: 'free' };
  }

  const data = (await response.json()) as Partial<LicenseVerifyResponse>;
  const tier: LicenseTier =
    data.tier && VALID_TIERS.has(data.tier) ? data.tier : 'free';

  const result: LicenseVerifyResponse = {
    ok: Boolean(data.ok ?? true),
    valid: Boolean(data.valid),
    status: data.status === 'granted' || data.status === 'revoked' ? data.status : 'invalid',
    tier: data.valid ? tier : 'free',
    productName: typeof data.productName === 'string' ? data.productName : undefined
  };

  if (result.valid) {
    writeStoredLicense(
      {
        key: trimmedKey,
        tier: result.tier,
        verifiedAt: new Date().toISOString(),
        productName: result.productName
      },
      env
    );
  }

  return result;
}

/**
 * Removes the local license file (`shipfuse logout`).
 */
export function clearStoredLicense(env: NodeJS.ProcessEnv = process.env): boolean {
  const filePath = getLicenseFilePath(env);
  if (!fs.existsSync(filePath)) {
    return false;
  }
  fs.unlinkSync(filePath);
  return true;
}
