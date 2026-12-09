# JLJ ShipFuse — AI Security, Supabase RLS, Stripe & Bill-Shock Guard

**Pre-Launch Circuit Breaker for Cursor, Windsurf, Antigravity & VS Code.**

Catch **Supabase RLS leaks**, **Stripe & Polar webhook bypasses**, **exposed API keys**, **MCP config risks**, and **runaway OpenAI / Anthropic / Gemini bill-shock** directly inside your editor — **100% offline with zero silent telemetry**.

## Why JLJ ShipFuse?

AI coding assistants ship fast, but they routinely leave silent launch blockers behind:
- Public `/api/chat` routes calling OpenAI, Anthropic, Gemini, or Replicate with **no rate limit or auth** (`$600–$3,000/hr` DDoS bill-shock)
- Supabase SQL migrations missing `ENABLE ROW LEVEL SECURITY` or using permissive `USING (true)` policies
- Stripe & Polar webhook handlers calling `await req.json()` before signature validation or accepting `price` / `credits` from `req.body`
- Secrets leaked into `NEXT_PUBLIC_*`, `VITE_*`, `.cursorrules`, or `.mcp.json`

ShipFuse turns those failure modes into **37 deterministic local rules** across **4 Circuit Breakers** (`COST`, `SUPA`, `PAY`, `APP`) plus **8 passive Live URL Black-Box checks** (`LIVE`).

## Features

- **Real-Time Inline Squiggles & Quick Fixes:** Flags `CRITICAL`, `HIGH`, `MEDIUM`, and `LOW` issues on save with `[ShipFuse RULE-ID]` diagnostics and 1-click **Copy AI Fix Prompt** Quick Fixes tailored for Cursor, Claude Code, and Lovable.
- **Circuit Breakers Sidebar:** Inspect your Readiness Score (`0–100`), Verdict (`NO GO` / `WARN` / `SHIP READY`), worst-case `$/hr` Blast Radius, and jump directly to every finding across `COST`, `SUPA`, `PAY`, and `APP`.
- **Live Status Bar Meter:** Displays your live Fuse Score and `$/hr` exposure (`ShipFuse: NO-GO 42/100 ($720/hr)`). Click to open the full Blast-Radius Receipt.
- **Standalone HTML Audit Dossier:** Renders a CSP-hardened macOS Sequoia Light/Dark Blast-Radius Receipt inside VS Code with zero scripts and automatic secret redaction.
- **Cursor & Claude Guardrail Generator:** Generate stack-aware `.cursor/rules/shipfuse.mdc` and `CLAUDE.md` files (`Indie Launch Pass` / `Pro / Agency`).
- **On-Demand Live URL Black-Box Scanner:** Explicitly scan your deployed `https://` URL for exposed `.env`/`.git`, leaked JS bundle keys, open Supabase REST tables, source maps, and missing security headers.

## Zero-Telemetry Pledge

- **100% Offline Local Scanning:** Extension activation, workspace scans, and `onDidSaveTextDocument` make **zero** outbound HTTP requests.
- **Strict Redaction:** Every detected secret is masked (`sk_live_••••••••a9f2` / `[REDACTED]`) before reaching diagnostics, tooltips, tree items, prompts, or HTML dossiers.
- **Explicit Network Actions Only:** Outbound `fetch` occurs exclusively when you explicitly run:
  1. `ShipFuse: Activate Polar License Key` (verifies your Polar license key)
  2. `ShipFuse: Scan Deployed Live URL (Black-Box)` (scans the `https://` URL you type)

## Plans & Pricing

| Plan | Price | What's Included |
| :--- | :--- | :--- |
| **Free Local Guard** | Free forever | All 37 local rules, Readiness Score & `$/hr` Blast Radius, **1** full AI Fix Prompt, **2** Live URL checks/day |
| **Indie Launch Pass** | `$12 one-time` | Unlimited AI Fix Prompts, deterministic SQL/Stripe/Rate-Limit patches, `.cursor/rules/shipfuse.mdc` & `CLAUDE.md` generator, Launch-Ready Audit Dossier |
| **Pro / Agency** | `$9/mo` | Everything in Indie Launch Pass + GitHub PR Ship-Gate Action, white-label Agency Dossier branding, unlimited Live URL Black-Box checks |

- **Web Portal & Micro-Tools:** https://shipfuse.specgrid-api.workers.dev
- **Indie Launch Pass ($12 one-time):** https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV
- **Pro / Agency ($9/mo):** https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D
- **Source & Issues:** https://github.com/jlj-lab-s/shipfuse
- **Open VSX:** https://open-vsx.org/extension/jlj-lab/shipfuse
- **VS Code Marketplace:** https://marketplace.visualstudio.com/items?itemName=jlj-lab.shipfuse
