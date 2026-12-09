# JLJ ShipFuse — Pre-Launch Circuit Breaker for AI-Built Apps

**Catch Supabase RLS leaks, unverified Stripe/Polar webhooks, exposed secrets, and runaway OpenAI/Anthropic bill-shock bugs before you ship.**

Operated by **JLJ Lab** · 100% deterministic TypeScript engine (`0` external runtime dependencies) · **Zero silent telemetry** · **Zero secret printing**.

- **Live Portal & 6 Free Micro-Tools:** https://shipfuse.specgrid-api.workers.dev
- **45-Rule Catalog:** https://shipfuse.specgrid-api.workers.dev/rules/
- **OpenAPI 3.0 Spec:** https://shipfuse.specgrid-api.workers.dev/openapi.json

---

## Quickstart (10 Seconds, Offline)

### 1. CLI (`npx shipfuse`)
```bash
npx shipfuse scan .
```
- Exits `1` on `NO_GO` (CI & pre-commit ready) and `0` on `SHIP_READY`.
- Masks every secret token (`sk_live_••••••••a9f2`) before rendering terminal, JSON, Markdown, or HTML outputs.
- Install a local pre-commit hook:
  ```bash
  npx shipfuse init-hook
  ```

### 2. GitHub PR Ship-Gate Action
Add `.github/workflows/shipfuse.yml` to block PRs with blown fuses and post an automatic Blast-Radius Receipt comment:

```yaml
name: ShipFuse Pre-Launch Gate
on: [pull_request]

permissions:
  contents: read
  pull-requests: write

jobs:
  shipfuse:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: jlj-lab-s/shipfuse@v0
        with:
          path: '.'
          fail-on: 'critical'
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

### 3. IDE Extension (Cursor · Windsurf · Antigravity · VS Code)
Install directly from [VS Code Marketplace (`jlj-lab.shipfuse`)](https://marketplace.visualstudio.com/items?itemName=jlj-lab.shipfuse), [Open VSX (`jlj-lab/shipfuse`)](https://open-vsx.org/extension/jlj-lab/shipfuse), or download `shipfuse-0.1.0.vsix` from [GitHub Releases](https://github.com/jlj-lab-s/shipfuse/releases):
- Live inline diagnostics & Quick Fix AI prompts
- Activity Bar 4-Fuse Circuit Breaker tree view (`COST`, `SUPA`, `PAY`, `APP`)
- Live Status Bar fuse score & `$/hr` blast-radius meter
- Strict CSP Webview Blast-Radius Receipt (`0` background HTTP calls)

---

## 5 Deterministic Rule Packs (45 Rules)

| Pack | Rules | What It Catches |
| :--- | :---: | :--- |
| **AI Bill-Shock & DDoS (`COST`)** | `COST-001..009` | Unthrottled/unauthenticated OpenAI, Anthropic, Gemini, Replicate & fal.ai routes, missing `max_tokens`, infinite `useEffect` fetch loops, open LLM proxies + deterministic `$/hr` math |
| **Supabase & Postgres RLS (`SUPA`)** | `SUPA-001..010` | Tables without `ENABLE ROW LEVEL SECURITY`, `USING (true)`, cross-tenant BOLA, missing `WITH CHECK`, client `service_role`, `verify_jwt = false`, public `storage.objects`, `SECURITY DEFINER`, server `getSession()` |
| **Stripe & Polar Billing (`PAY`)** | `PAY-001..008` | Missing `constructEvent` / HMAC check, `req.json()` breaking raw-body signature verification, client-controlled `price`/`isPro`, `?success=true` upgrades, missing idempotency, hardcoded live keys |
| **App Auth, Secrets & MCP (`APP`)** | `APP-001..010` | Unauthenticated Next.js `'use server'` mutations, secrets in `NEXT_PUBLIC_`/`VITE_`/`.mcp.json`/`.cursorrules`, unignored `.env`, unpinned `npx -y` MCP servers, unsafe CORS `*` + credentials, SQLi/XSS |
| **Live URL Black-Box (`LIVE`)** | `LIVE-001..008` | SSRF-protected passive HTTPS check on deployed apps: `/.env`, `/.git/HEAD`, leaked JS bundle keys, anonymously readable Supabase REST tables, `.js.map` source maps, HSTS/CSP/XFO/nosniff |

---

## Free Interactive Web Micro-Tools (Zero Payload Retention)

1. [Live URL Black-Box Scanner](https://shipfuse.specgrid-api.workers.dev/)
2. [Supabase RLS Migration Auditor](https://shipfuse.specgrid-api.workers.dev/tools/supabase-rls-auditor/)
3. [AI Bill-Shock Calculator](https://shipfuse.specgrid-api.workers.dev/tools/ai-bill-shock-calculator/)
4. [Stripe & Polar Webhook Checker](https://shipfuse.specgrid-api.workers.dev/tools/stripe-webhook-checker/)
5. [Secret Leak Redactor](https://shipfuse.specgrid-api.workers.dev/tools/secret-leak-redactor/)
6. [Cursor Rules & CLAUDE.md Generator](https://shipfuse.specgrid-api.workers.dev/tools/cursor-rules-generator/)
7. [Next.js Server Action & Route Auditor](https://shipfuse.specgrid-api.workers.dev/tools/nextjs-action-auditor/)

---

## Pricing (Option B — Zero Fixed Burn)

- **Free Local Guard (`$0` forever):** All 37 local rules offline in CLI & IDE, Blast-Radius Receipt, `1` full AI Fix Prompt per scan, `2` Live URL checks/day.
- **Indie Launch Pass (`$12` one-time):** Unlimited AI Fix Prompts & deterministic patches, `.cursor/rules/shipfuse.mdc` + `CLAUDE.md` generator, signed Launch-Ready HTML/PDF Audit Dossier → [Get Indie Launch Pass](https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV)
- **Pro / Agency (`$9/mo`):** Everything in Launch Pass + unlimited Live URL checks, white-label agency HTML/PDF Audit Dossiers, and team PR Ship-Gate → [Subscribe Pro / Agency](https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D)

---

## Architecture (`Single Source of Truth`)

```text
products/shipfuse/
├── packages/core/           # @jlj-lab/shipfuse-core (pure ES2022, 0 runtime deps)
├── packages/cli/            # shipfuse (`npx shipfuse`)
├── packages/github-action/  # PR Ship-Gate (`uses: jlj-lab-s/shipfuse@v0`)
├── packages/vscode-ext/     # Open VSX + VS Code extension (`jlj-lab.shipfuse`)
└── packages/worker/         # Cloudflare Workers Portal + Live URL Scanner
```

## License

MIT © 2026 [JLJ Lab](https://shipfuse.specgrid-api.workers.dev)
