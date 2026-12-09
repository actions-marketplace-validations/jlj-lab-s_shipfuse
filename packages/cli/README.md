# JLJ ShipFuse CLI (`shipfuse`)

Pre-Launch Circuit Breaker for AI-built apps. Catch **Supabase RLS gaps**, **Stripe/Polar webhook & pricing bypasses**, **leaked secrets / MCP misconfigurations**, and **AI bill-shock / DDoS exposure (`$/hr`)** locally in seconds before you ship.

## Quickstart

```bash
# Scan the current repository (no install required)
npx shipfuse scan .

# Machine-readable JSON report (schemaVersion 1.0.0)
npx shipfuse scan . --json

# Print copy-ready Cursor / Claude / Lovable Fix Prompts
npx shipfuse fix-prompts .

# Install a pre-commit circuit breaker hook
npx shipfuse init-hook .

# Generate stack-aware .cursor/rules/shipfuse.mdc & CLAUDE.md
npx shipfuse generate-rules .

# Export standalone macOS Light/Dark HTML/PDF Audit Dossier
npx shipfuse report . --out=shipfuse-dossier.html
```

## Commands

| Command | Description |
| :--- | :--- |
| `scan [dir]` | Scan directory (`--json`, `--format=terminal\|markdown\|html`, `--out=<path>`, `--no-color`, `--fail-on=critical\|high\|medium\|none`, `--brand=<name>`) |
| `fix-prompts [dir]` | Output context-aware Cursor / Claude / Lovable remediation prompts |
| `init-hook [dir]` | Install `.git/hooks/pre-commit` guard (`--force` to overwrite) |
| `generate-rules [dir]` | Write `.cursor/rules/shipfuse.mdc` & `CLAUDE.md` (`--preview` on Free tier) |
| `report [dir]` | Export standalone HTML/PDF Launch-Ready Audit Dossier |
| `login <license-key>` | Activate Indie Launch Pass or Pro / Agency license key |
| `logout` | Remove local license key (`~/.shipfuse/license.json`) |

## Zero-Telemetry Guarantee

`shipfuse` runs **100% locally and offline** during `scan`, `fix-prompts`, `init-hook`, `generate-rules`, and `report`. No source code or secrets ever leave your machine, and all findings pass through mandatory secret redaction before printing. Outbound network calls occur **only** when you explicitly run `shipfuse login <license-key>`.

## Plans

- **Free Local Guard — Free forever:** Full 37-rule local static detection, `$/hr` Blast-Radius Receipt, and 1 full Fix Prompt per scan.
- **Indie Launch Pass — $12 one-time:** Unlimited local Fix Prompts, deterministic SQL/Stripe/Rate-Limit patches, `.cursor/rules/shipfuse.mdc` & `CLAUDE.md` generator, and HTML/PDF Audit Dossier export.
- **Pro / Agency — $9/mo:** Everything in Indie Launch Pass plus GitHub PR Ship-Gate CI and white-label agency dossiers (`--brand`).
