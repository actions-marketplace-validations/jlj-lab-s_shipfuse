# JLJ ShipFuse — Pre-Launch Circuit Breaker for AI-Built Apps

[![CI](https://github.com/jlj-lab-s/shipfuse/actions/workflows/ci.yml/badge.svg)](https://github.com/jlj-lab-s/shipfuse/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/shipfuse?color=0071e3)](https://www.npmjs.com/package/shipfuse)
[![Open VSX](https://img.shields.io/open-vsx/v/jlj-lab/shipfuse?label=Open%20VSX&color=28a745)](https://open-vsx.org/extension/jlj-lab/shipfuse)
[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/jlj-lab.shipfuse?label=VS%20Code)](https://marketplace.visualstudio.com/items?itemName=jlj-lab.shipfuse)

**Catch Supabase RLS leaks, unverified Stripe/Polar webhooks, exposed secrets, MCP risks, and runaway OpenAI/Anthropic AI bill-shock bugs before you ship.**

Operated by **JLJ Lab** · 100% deterministic TypeScript engine (`0` external runtime dependencies) · **Zero silent telemetry** · **Zero secret printing**.

- **Live Portal & 6 Interactive Micro-Tools:** https://shipfuse.specgrid-api.workers.dev
- **Remote MCP Endpoint:** `https://shipfuse.specgrid-api.workers.dev/mcp` ([Server Card](https://shipfuse.specgrid-api.workers.dev/.well-known/mcp/server-card.json))
- **45-Rule Catalog:** https://shipfuse.specgrid-api.workers.dev/rules/
- **OpenAPI 3.0 Spec:** https://shipfuse.specgrid-api.workers.dev/openapi.json

![JLJ ShipFuse Blast-Radius Receipt showing NO-GO score, hourly AI bill-shock exposure, and 5-fuse status](docs/images/preview-receipt.png)

---

## Quickstart (10 Seconds, Offline)

### 1. CLI (`npx shipfuse`)
```bash
# Run 37 local pre-launch rules offline
npx shipfuse scan .

# Generate a prioritized multi-file remediation plan
npx shipfuse fix-plan . --out=shipfuse-fix-plan.md

# Install a local pre-commit circuit breaker hook
npx shipfuse init-hook .
```
- Exits `1` on `NO_GO` (CI & pre-commit ready) and `0` on `SHIP_READY`.
- Masks every secret token (`sk_live_••••••••a9f2`) before rendering terminal, JSON, Markdown, or HTML outputs.

![JLJ ShipFuse CLI terminal scan output with redacted secrets and blast radius](docs/images/preview-cli.png)

### 2. Local & Remote MCP Server (Cursor · Windsurf · Claude Code · Antigravity)
Give your AI coding agent a deterministic pre-launch gate before every deploy (`0` runtime dependencies, `0` background telemetry):

```json
{
  "mcpServers": {
    "shipfuse": {
      "command": "npx",
      "args": ["-y", "shipfuse@0.2.1", "mcp"]
    }
  }
}
```
Exposes `shipfuse_scan_workspace`, `shipfuse_scan_snippet`, and explicit opt-in `shipfuse_scan_live_url`. A stateless Streamable HTTP MCP server is also live at `https://shipfuse.specgrid-api.workers.dev/mcp`.

### 3. IDE Extension (Cursor · Windsurf · Antigravity · VS Code)
Install directly from [Open VSX (`jlj-lab/shipfuse`)](https://open-vsx.org/extension/jlj-lab/shipfuse), [VS Code Marketplace (`jlj-lab.shipfuse`)](https://marketplace.visualstudio.com/items?itemName=jlj-lab.shipfuse), or download `shipfuse-0.2.0.vsix` from [GitHub Releases](https://github.com/jlj-lab-s/shipfuse/releases):
- Live inline diagnostics & Quick Fix AI prompts
- Activity Bar 4-Fuse Circuit Breaker tree view (`COST`, `SUPA`, `PAY`, `APP`)
- Live Status Bar fuse score & `$/hr` blast-radius meter
- Strict CSP Webview Blast-Radius Receipt & 1-click signed HTML/PDF Audit Dossier export (`0` background HTTP calls)

### 4. GitHub PR Ship-Gate Action
Add `.github/workflows/shipfuse.yml` to guard pull requests with an automatic Blast-Radius Receipt comment (free forever on public open-source repos; Pro / Agency unlocks blocking enforcement on private repos):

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
          # Optional for private repos & full remediation prompts:
          # license-key: ${{ secrets.SHIPFUSE_LICENSE_KEY }}
```

![JLJ ShipFuse Cloudflare Edge Portal with Live URL Black-Box Scanner and 6 Free Micro-Tools](docs/images/preview-portal.png)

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

## Interactive Web Micro-Tools (Zero Payload Retention)

1. [Live URL Black-Box Scanner + Inline Code Auditor](https://shipfuse.specgrid-api.workers.dev/)
2. [Supabase RLS Migration Auditor](https://shipfuse.specgrid-api.workers.dev/tools/supabase-rls-auditor/)
3. [AI Bill-Shock Calculator](https://shipfuse.specgrid-api.workers.dev/tools/ai-bill-shock-calculator/)
4. [Stripe & Polar Webhook Checker](https://shipfuse.specgrid-api.workers.dev/tools/stripe-webhook-checker/)
5. [Secret Leak Redactor](https://shipfuse.specgrid-api.workers.dev/tools/secret-leak-redactor/)
6. [Cursor Rules & CLAUDE.md Generator](https://shipfuse.specgrid-api.workers.dev/tools/cursor-rules-generator/)
7. [Next.js Server Action & Route Auditor](https://shipfuse.specgrid-api.workers.dev/tools/nextjs-action-auditor/)

---

## Pricing (Option B — Zero Fixed Burn)

- **Free Local Guard (`$0` forever):** All 37 local rules offline in CLI, MCP & IDE, Blast-Radius Receipt, `1` full AI Fix Prompt per scan, `2` Live URL checks/day, public-repo GitHub Action.
- **Indie Launch Pass (`$12` one-time):** Unlimited AI Fix Prompts, prioritized `fix-plan` & deterministic patches, full `.cursor/rules/shipfuse.mdc` + `CLAUDE.md` export, signed Launch-Ready HTML/PDF Audit Dossier with Integrity Stamp → [Get Indie Launch Pass](https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV)
- **Pro / Agency (`$9/mo`):** Everything in Launch Pass + unlimited Live URL checks, white-label agency HTML/PDF Audit Dossiers, and private-repo PR Ship-Gate enforcement → [Subscribe Pro / Agency](https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D)

---

## Architecture (`Single Source of Truth`)

```text
products/shipfuse/
├── packages/core/           # @jlj-lab/shipfuse-core (pure ES2022, 0 runtime deps)
├── packages/cli/            # shipfuse (`npx shipfuse` + `npx shipfuse mcp`)
├── packages/github-action/  # PR Ship-Gate (`uses: jlj-lab-s/shipfuse@v0`)
├── packages/vscode-ext/     # Open VSX + VS Code extension (`jlj-lab.shipfuse`)
└── packages/worker/         # Cloudflare Workers Portal + Remote MCP + Live URL Scanner
```

## License

MIT © 2026 [JLJ Lab](https://shipfuse.specgrid-api.workers.dev)
