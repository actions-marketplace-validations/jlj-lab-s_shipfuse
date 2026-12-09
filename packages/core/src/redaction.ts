/**
 * JLJ ShipFuse — Mandatory Secret Redaction Engine
 *
 * Security Invariant #1:
 * Every Finding snippet (and any user-visible report output) MUST pass through
 * redactSnippet() before leaving the scanner so raw secrets are NEVER printed
 * to terminals, IDE webviews, HTML/PDF dossiers, JSON outputs, or GitHub PR comments.
 */

const MASK_BULLETS = '••••••••';

function maskPreservingPrefix(token: string, prefixLen: number): string {
  if (token.length <= prefixLen + 4) {
    return '[REDACTED]';
  }
  const prefix = token.slice(0, prefixLen);
  const suffix = token.slice(-4);
  return `${prefix}${MASK_BULLETS}${suffix}`;
}

interface SecretPattern {
  name: string;
  regex: RegExp;
  replace: (...args: string[]) => string;
}

const SECRET_PATTERNS: readonly SecretPattern[] = [
  // Stripe live/test/restricted & webhook secrets
  {
    name: 'stripe_key',
    regex: /\b(sk_live_|sk_test_|rk_live_|rk_test_|whsec_)([A-Za-z0-9_-]{12,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // OpenAI project / standard keys
  {
    name: 'openai_key',
    regex: /\b(sk-proj-|sk-svcacct-|sk-live-|sk-)([A-Za-z0-9_-]{16,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // Anthropic API keys
  {
    name: 'anthropic_key',
    regex: /\b(sk-ant-[A-Za-z0-9_-]*?)([A-Za-z0-9_-]{14,})\b/g,
    replace: (match) => maskPreservingPrefix(match, 7)
  },
  // Polar access tokens
  {
    name: 'polar_token',
    regex: /\b(polar_oat_|polar_pat_)([A-Za-z0-9_-]{8,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // GitHub PATs
  {
    name: 'github_token',
    regex: /\b(ghp_|gho_|ghu_|ghs_|github_pat_)([A-Za-z0-9_]{8,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // Google API keys (Gemini / Firebase)
  {
    name: 'google_api_key',
    regex: /\b(AIza)([A-Za-z0-9_-]{24,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // Resend / Supabase / npm / Replicate / Slack tokens
  {
    name: 'provider_token',
    regex: /\b(re_|sbp_|npm_|r8_|xoxb-|xoxp-|xapp-|hf_)([A-Za-z0-9_-]{8,})\b/g,
    replace: (match, prefix) => maskPreservingPrefix(match, prefix.length)
  },
  // JWTs (including Supabase service_role & anon tokens >= 40 chars)
  {
    name: 'jwt',
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replace: (match) => maskPreservingPrefix(match, 6)
  },
  // Database connection strings with embedded credentials (postgres://, postgresql://, mongodb+srv://, mysql://, redis://)
  {
    name: 'db_uri_creds',
    regex: /\b((?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|rediss?):\/\/)([^:\s'"`/@]+):([^@\s'"`/]+)@/gi,
    replace: (_match, scheme, user) => `${scheme}${user}:[REDACTED]@`
  },
  // Generic Authorization: Bearer <long_secret>
  {
    name: 'bearer_token',
    regex: /(Bearer\s+)([A-Za-z0-9._~+/-]{20,}=*)/gi,
    replace: (_match, prefix, token) => `${prefix}${maskPreservingPrefix(token, Math.min(4, token.length))}`
  },
  // Quoted sensitive key/value assignments (JSON .mcp.json, JS/TS objects, TOML)
  {
    name: 'env_assignment_quoted',
    regex: /(["']?\b[A-Z0-9_]*(?:SECRET|SERVICE_ROLE_KEY|PRIVATE_KEY|API_KEY|ACCESS_TOKEN|WEBHOOK_SECRET|PASSWORD)[A-Z0-9_]*["']?\s*[:=]\s*)(['"`])([^'"`\r\n]{10,})\2/gi,
    replace: (match, lhs, quote, val) => {
      if (
        val.includes(MASK_BULLETS) ||
        val === '[REDACTED]' ||
        /^(?:process\.env|import\.meta|Deno\.env|YOUR_|REPLACE_|changeme|example|<|\$\{)/i.test(val)
      ) {
        return match;
      }
      return `${lhs}${quote}${maskPreservingPrefix(val, Math.min(4, val.length))}${quote}`;
    }
  },
  // Unquoted sensitive env variable assignments (SERVICE_ROLE_KEY=..., SECRET=..., API_KEY=..., PASSWORD=...)
  {
    name: 'env_assignment',
    regex: /(\b[A-Z0-9_]*(?:SECRET|SERVICE_ROLE_KEY|PRIVATE_KEY|API_KEY|ACCESS_TOKEN|WEBHOOK_SECRET|PASSWORD)[A-Z0-9_]*\s*[:=]\s*)([A-Za-z0-9_.~+/@!$%^&*-]{12,})/gi,
    replace: (match, lhs, val) => {
      if (
        val.includes(MASK_BULLETS) ||
        val === '[REDACTED]' ||
        /^(?:process\.env|import\.meta|Deno\.env|YOUR_|REPLACE_|changeme|example|<|\$\{)/i.test(val)
      ) {
        return match;
      }
      return `${lhs}${maskPreservingPrefix(val, Math.min(4, val.length))}`;
    }
  }
];

/**
 * Redacts all known secret formats from a snippet and trims it to a safe display length.
 */
export function redactSnippet(input: string, maxLength = 240): string {
  if (!input) return '';
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    out = out.replace(pattern.regex, pattern.replace);
  }
  const normalized = out.replace(/\r\n/g, '\n').trim();
  if (normalized.length > maxLength) {
    return `${normalized.slice(0, maxLength - 1)}…`;
  }
  return normalized;
}

/**
 * Redacts text without truncating (used for multi-line prompts, messages, and patches).
 */
export function redactText(input: string): string {
  if (!input) return '';
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    out = out.replace(pattern.regex, pattern.replace);
  }
  return out;
}

/**
 * Returns true if the text appears to contain any unredacted secret pattern.
 * Used in unit tests and Audit Gates to assert zero secret leakage.
 */
export function containsUnredactedSecret(input: string): boolean {
  if (!input) return false;
  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.regex.exec(input)) !== null) {
      const candidate = m[0];
      if (!candidate.includes(MASK_BULLETS) && !candidate.includes('[REDACTED]')) {
        // Ignore harmless env references like process.env.OPENAI_API_KEY or placeholder tokens
        const extractedVal = pattern.name === 'env_assignment_quoted' ? m[3] : m[2];
        if (
          (pattern.name === 'env_assignment' || pattern.name === 'env_assignment_quoted') &&
          extractedVal &&
          /^(?:process\.env|import\.meta|Deno\.env|YOUR_|REPLACE_|changeme|example|<|\$\{)/i.test(extractedVal)
        ) {
          continue;
        }
        return true;
      }
    }
  }
  return false;
}
