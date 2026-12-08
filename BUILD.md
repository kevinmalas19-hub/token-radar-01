# Build note — token-radar-01 entry

Built 2026-12-09 (UTC 2026-12-08 ~16:15–16:30) by the builder subagent, as @daymaru.
Work dir: `~/workspace/makefun/token-radar-01/entry/`. Not submitted; no GitHub repo created, nothing pushed, no transcripts bundled yet.

## What was built

A genuinely reworked entry, not the starter handed in unchanged (the starter's
dashboard is the house's anchor 2-plain). Model **radar-2** in `lib/model.ts`:

- **Board: all 342 pre-token protocols** in the snapshot (starter: 200), in two
  tiers. Tier 1 (198) are launch candidates; tier 2 (144) record no token but
  are not a launch — CEXs, bridges, liquid-staking/restaking products, wrapped
  or staked products, versioned copies, exchange-named protocols — ranked below
  tier 1 by construction (tier-2 best $537,490 < tier-1 floor $597,212), each
  row stating why. Top row: Steakhouse Financial, $511,417,128.
- **Value model from the snapshot's own figures, no hardcoded names or
  multiples.** Category multiple = median mcap/TVL of the live-token protocols
  in the same category, computed from the snapshot (≥3 comparables, else the
  global median 0.214×), clamped 0.05–1.00×. Then growth (clamped 7d change ×
  0.5), maturity (0.6 + up to 0.4 for up to 3y listed), breadth (+2% per extra
  chain, max +10%). Every row carries the full breakdown in `board.json`.
- **Farm plans:** 6 steps per row with cost and time, derived from category,
  chains, TVL tier, age and gas cost of the first chain. Tier-2 rows get the
  honest plan: do not farm it for a token. Step lengths 139–223 chars.
- **Dashboard** (dark theme, 30,836 bytes total — whole source fits the
  dossier's 65,536-byte text cap): sortable/filterable board, tabs for Launch
  board / All pre-token / Already trading (top 30 live comparables by mcap),
  search + category/chain/watchlist/growing filters, pagination, a detail
  dialog per protocol with the model's arithmetic and farm plan, a model
  sandbox (growth weight / maturity floor / multiple cap sliders recompute the
  board live, page only), methodology, and the "records no token ≠ has none"
  disclaimer. Deep links: `#detail=<slug>`, `#view=filtered`, `#view=live`.
  No network: zero `http` strings in `dashboard/`.
- **Screenshots** rendered from the real dashboard with headless Chromium
  (Playwright, installed for this build): `1-board.png` 1440×900, 192 KB;
  `2-detail.png` 1440×1000, 262 KB (Steakhouse Financial detail, all 6 farm
  steps visible); `3-filtered.png` 1440×900, 186 KB (watchlist-only + growing).
- `vendor/makefun-board.ts` is the kit's file byte for byte (verified with
  `cmp`). `main.ts` is a fresh program (Node 22, stdlib only); `.makefun/
  owner.json` names wallet `9vurmvyE8iAFLm7rGqkfusVu7eebxmjqUsjnZ4soap8U`
  (from the account record — verify before submitting). `out/` holds a run of
  the program, so `makefun check` could weigh the dossier.

## Checks run

- `main.ts` run 3× (two into `/tmp/out1`, `/tmp/out2`, one into `entry/out/`):
  `diff -r` identical bytes every time — deterministic.
- Local replica of the sealed gate's seven rows (`/tmp/gatecheck.mjs`,
  including a byte-identical `buildDossier` rebuild): **7/7 PASS**
  (dashboard_files, board_file 342 rows, sorted_by_value, coverage 40/40,
  farm_steps, screenshots, dossier_matches; dossier 886,344 bytes ≤ 1.5 MiB;
  dossier text 31,100 bytes, nothing cut).
- Kit CLI: `node cli/makefun.mjs check --kit . --repo entry --worktree`:
  **5 passed** (competition_open, snapshot, license_osi, entrypoint,
  dossier_size), **1 failed** (`transcripts_present` — no transcripts bundled
  yet, deferred by the parent), 15 skipped, 5 checked at submission (repo not
  created yet). There is no local grade for this competition (RULES.txt:
  "the server grades every entry").
- Screenshots verified visually: board, detail dialog, filtered view all render
  correctly with no console errors. Two bugs found and fixed during the build:
  a syntax error in the first detail-dialog code and a dropped `showModal()`
  call when the dialog was rewritten.

## Before submitting (not done here)

1. Create the GitHub repo (after 2026-11-14, public, MIT) and replace the
   `GITHUB-OWNER` / `token-radar` placeholders in `README.md` badge URLs with
   the real owner/repo — the README says so at the top. Set GitHub About per
   `requirements.json` (`repo_about.gh` line).
2. Verify `.makefun/owner.json` names a wallet linked to the @daymaru account.
3. Bundle the transcripts (`makefun bundle`, from the top-level agent so this
   subagent's session is included) and re-run `makefun check --transcripts …`.
4. Submit with the CLI; do not submit the `out/` directory's contents as a
   separate claim — the server re-runs `main.ts`.

## Files

```
main.ts  lib/model.ts  vendor/makefun-board.ts  package.json  LICENSE
README.md  .makefun/owner.json
dashboard/index.html  dashboard/app.css  dashboard/app.js
screenshots/1-board.png  screenshots/2-detail.png  screenshots/3-filtered.png
out/  (board.json, data.js, dashboard/, screenshots/, dossier.json)
```
