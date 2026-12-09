# Product Instructions — `shipfuse` (**JLJ Lab**)

- **Product:** **JLJ ShipFuse** (`EXP-103`) — Pre-Launch Circuit Breaker for AI-Built Apps (Supabase RLS, Stripe/Polar Billing, Secrets & AI Bill-Shock Guard).
- **Brand:** **JLJ Lab** (`jlj-lab`).
- **Frozen Spec:** `../../ops/specs/EXP103_SHIPFUSE_ARCHITECTURE.md`.
- **Single Source of Truth (`SSoT`):**
  - All prices (`$12` Indie Launch Pass, `$9/mo` Pro / Agency), Polar checkout URLs, free quotas (`1` free Fix Prompt, `2` Live URL checks/day), portal origin, and rule scoring weights live exclusively in `packages/core/src/config/product.ts`.
  - All LLM/Media token rate tables live exclusively in `packages/core/src/config/pricing-models.ts`.
  - `packages/cli`, `packages/github-action`, `packages/vscode-ext`, and `packages/worker` MUST import from `@jlj-lab/shipfuse-core` (zero hardcoded prices, URLs, or duplicated detection rules).
- **Zero External Runtime Deps in Core:** `packages/core` is pure ES2022 TypeScript (no Node `fs`, no DOM APIs, no external dependencies).
- **Hard Security Invariants:**
  1. All finding snippets MUST be redacted via `redactSnippet()`.
  2. Zero silent telemetry in CLI or VS Code Extension (network only on explicit user action: Polar license activation or Live URL scan).
  3. Worker `/api/v1/scan-url` strictly enforces HTTPS-only public hostnames + SSRF blocklist + max 3 redirects + max 1.5 MB body + 8s timeout.
  4. Never write literal `ghp_`, `npm_`, or `polar_oat_` long strings into fixtures/tests (construct test tokens via string concatenation like `'polar_oat_' + 'fake_123456789012345'`) so studio `privacy-scan` stays 100% green.
- **Windows Shell:** Always invoke `npm.cmd` and `npx.cmd`.
- **Cloudflare Workers:** Always use `cf` CLI + `cloudflare.config.ts` + `@cloudflare/build-output-utils` v1.
