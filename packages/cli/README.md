# JLJ ShipFuse CLI & Local MCP Server (`shipfuse`)

Pre-Launch Circuit Breaker for AI-built apps. Catch **Supabase RLS gaps**, **Stripe/Polar webhook & pricing bypasses**, **leaked secrets / MCP misconfigurations**, and **AI bill-shock / DDoS exposure (`$/hr`)** locally in seconds before you ship — **0 runtime dependencies, 0 silent telemetry**.

![JLJ ShipFuse CLI Scan](https://raw.githubusercontent.com/jlj-lab-s/shipfuse/main/docs/images/preview-cli.png)

## Quickstart

```bash
# Scan the current repository (no install required)
npx shipfuse scan .

# Run as a local stdio MCP server for Cursor / Windsurf / Claude Code / Antigravity
npx shipfuse mcp

# Generate a prioritized multi-file pre-launch fix plan
npx shipfuse fix-plan . --out=shipfuse-fix-plan.md

# Print copy-ready Cursor / Claude / Lovable Fix Prompts
npx shipfuse fix-prompts .

# Install a pre-commit circuit breaker hook
npx shipfuse init-hook .

# Generate stack-aware .cursor/rules/shipfuse.mdc & CLAUDE.md
npx shipfuse generate-rules .

# Export signed macOS Light/Dark HTML/PDF Audit Dossier
npx shipfuse report . --out=shipfuse-dossier.html
```

## MCP Configuration (`.mcp.json`)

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

## Commands

| Command | Description |
| :--- | :--- |
| `scan [dir]` | Scan directory (`--json`, `--format=terminal\|markdown\|html`, `--out=<path>`, `--no-color`, `--fail-on=critical\|high\|medium\|none`, `--brand=<name>`) |
| `mcp` | Start zero-dependency local `stdio` MCP server (`shipfuse_scan_workspace`, `shipfuse_scan_snippet`, `shipfuse_scan_live_url`) |
| `fix-plan [dir]` | Generate prioritized multi-file remediation checklist & patches (`--out=<path>`) |
| `fix-prompts [dir]` | Output context-aware Cursor / Claude / Lovable remediation prompts |
| `init-hook [dir]` | Install `.git/hooks/pre-commit` guard (`--force` to overwrite) |
| `generate-rules [dir]` | Write `.cursor/rules/shipfuse.mdc` & `CLAUDE.md` (`--preview` truncated on Free tier) |
| `report [dir]` | Export signed standalone HTML/PDF Launch-Ready Audit Dossier with Integrity Stamp |
| `login <license-key>` | Activate Indie Launch Pass or Pro / Agency license key |
| `logout` | Remove local license key (`~/.shipfuse/license.json`) |

## Zero-Telemetry Guarantee

`shipfuse` runs **100% locally and offline** during `scan`, `mcp` (local tools), `fix-plan`, `fix-prompts`, `init-hook`, `generate-rules`, and `report`. No source code or secrets ever leave your machine, and all findings pass through mandatory secret redaction before printing. Outbound network calls occur **only** when you explicitly run `shipfuse login <license-key>` or call `shipfuse_scan_live_url`.

## Plans

- **Free Local Guard — Free forever:** All 37 local rules offline, `$/hr` Blast-Radius Receipt, and 1 full Fix Prompt per scan.
- **Indie Launch Pass — $12 one-time:** Unlimited local Fix Prompts, prioritized `fix-plan`, deterministic SQL/Stripe/Rate-Limit patches, full `.cursor/rules/shipfuse.mdc` & `CLAUDE.md` export, and signed HTML/PDF Audit Dossier → https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV
- **Pro / Agency — $9/mo:** Everything in Indie Launch Pass plus private-repo GitHub PR Ship-Gate CI enforcement, unlimited Live URL checks, and white-label agency dossiers (`--brand`) → https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D
