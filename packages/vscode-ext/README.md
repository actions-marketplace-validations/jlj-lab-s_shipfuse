# JLJ ShipFuse — Supabase RLS, Stripe Webhook, AI Cost & Security Guard

**Pre-Launch Circuit Breaker for vibe coding in Cursor, Windsurf, Antigravity & VS Code.**

Catch **Supabase RLS leaks**, **unverified Stripe & Polar webhooks**, **exposed secrets**, **MCP config risks**, and **runaway OpenAI / Anthropic / Gemini AI bill-shock (`$/hr`)** directly inside your editor — **100% offline with zero silent telemetry**.

![JLJ ShipFuse Blast-Radius Receipt showing NO-GO score, hourly AI bill-shock exposure, and 5-fuse status](media/preview-receipt.png)

## Why JLJ ShipFuse?

AI coding assistants ship fast, but they routinely leave silent launch blockers behind:
- Public `/api/chat` or image routes calling OpenAI, Anthropic, Gemini, or Replicate with **no rate limit, auth, or `max_tokens`** (`$140–$3,000/hr` DDoS bill-shock)
- Supabase SQL migrations missing `ENABLE ROW LEVEL SECURITY` or using permissive `USING (true)` policies
- Stripe & Polar webhook handlers calling `await req.json()` before signature verification or accepting `price` / `credits` from `req.body`
- Secrets leaked into `NEXT_PUBLIC_*`, `VITE_*`, `.cursorrules`, or `.mcp.json`

ShipFuse turns those failure modes into **37 deterministic local rules** across **4 Circuit Breakers** (`COST`, `SUPA`, `PAY`, `APP`) plus **8 passive Live URL Black-Box checks** (`LIVE`).

![JLJ ShipFuse CLI terminal scan output with redacted secrets and blast radius](media/preview-cli.png)

## Key Features (v0.2.0)

- **Real-Time Inline Squiggles & Quick Fixes:** Flags `CRITICAL`, `HIGH`, `MEDIUM`, and `LOW` issues on save with `[ShipFuse RULE-ID]` diagnostics and 1-click **Copy AI Fix Prompt** Quick Fixes tailored for Cursor, Claude Code, and Lovable.
- **Circuit Breakers Sidebar & Live Status Bar Meter:** Inspect your Readiness Score (`0–100`), Verdict (`NO GO` / `WARN` / `SHIP READY`), and worst-case `$/hr` Blast Radius right in the status bar.
- **Signed Launch-Ready HTML/PDF Audit Dossier (`ShipFuse: Export Signed Launch-Ready Dossier`):** Generates a CSP-hardened macOS Sequoia Light/Dark dossier with deterministic Integrity Stamp (`SF-...`) and optional white-label agency branding.
- **Local & Remote MCP Server (`npx shipfuse mcp`):** Let Cursor, Windsurf, Claude Code, or Antigravity run `shipfuse_scan_workspace` and `shipfuse_scan_snippet` automatically before every deploy.
- **Cursor & Claude Guardrail Generator:** Generate stack-aware `.cursor/rules/shipfuse.mdc` and `CLAUDE.md` files (`Indie Launch Pass` / `Pro / Agency`).
- **On-Demand Live URL Black-Box Scanner:** Explicitly scan your deployed `https://` URL for exposed `/.env` & `/.git/HEAD`, leaked JS bundle keys, anonymously readable Supabase REST tables, `.js.map` source maps, and missing HSTS/CSP headers.

![JLJ ShipFuse Cloudflare Edge Portal with Live URL Black-Box Scanner and 6 Free Micro-Tools](media/preview-portal.png)

## Use With Cursor / Claude Code / Antigravity MCP

Add ShipFuse to `.mcp.json` so your AI coding agent audits before shipping:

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

## Zero-Telemetry Pledge

- **100% Offline Local Scanning:** Extension activation, workspace scans, and `onDidSaveTextDocument` make **zero** outbound HTTP requests.
- **Strict Secret Redaction:** Every detected secret is masked (`sk_live_••••••••a9f2` / `[REDACTED]`) before reaching diagnostics, tooltips, tree items, prompts, or HTML dossiers.
- **Explicit Network Actions Only:** Outbound `fetch` occurs exclusively when you explicitly run:
  1. `ShipFuse: Activate Polar License Key` (verifies your Polar license key)
  2. `ShipFuse: Scan Deployed Live URL (Black-Box)` (scans the `https://` URL you enter)

## Plans & Pricing

| Plan | Price | What's Included |
| :--- | :--- | :--- |
| **Free Local Guard** | Free forever | All 37 local rules offline, Readiness Score & `$/hr` Blast Radius, **1** full AI Fix Prompt per scan, **2** Live URL checks/day, public-repo GitHub PR Action |
| **Indie Launch Pass** | `$12 one-time` | Unlimited AI Fix Prompts, prioritized `fix-plan`, deterministic SQL/Stripe/Rate-Limit patches, full `.cursor/rules/shipfuse.mdc` & `CLAUDE.md` export, Signed Launch-Ready Audit Dossier |
| **Pro / Agency** | `$9/mo` | Everything in Indie Launch Pass + private-repo GitHub PR Ship-Gate CI enforcement, white-label Agency Dossier branding, unlimited Live URL Black-Box checks |

- **Web Portal & 6 Micro-Tools:** https://shipfuse.specgrid-api.workers.dev
- **Indie Launch Pass (`$12` one-time):** https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV
- **Pro / Agency (`$9/mo`):** https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D
- **Source & Issues:** https://github.com/jlj-lab-s/shipfuse
- **Open VSX:** https://open-vsx.org/extension/jlj-lab/shipfuse
- **VS Code Marketplace:** https://marketplace.visualstudio.com/items?itemName=jlj-lab.shipfuse
