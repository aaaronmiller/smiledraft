---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, standing, continuity, strata]
---

# Standing

## Where this is

SmileDraft is a complete specification pack in STRATA 2.1 form. Phase 1 build is underway on branch `phase-1` (master untouched per decision 0023): WP-00 feasibility is closed by owner waiver (decision 0022, SPEC-011), WP-03 colour math is merged (2026-10-13, SPEC-031/SPEC-070) and WP-01 app shell is merged (2026-10-13, SPEC-090/093/100/102/210/220/231/240/242/243). WP-02 dial component is built and verified on `feature/wp-02-dial`, awaiting coordinator merge.

## Last decisions that matter

- 0022: owner accepted 10/10 pair-rating as the product gate (SPEC-011 closed by waiver); IoU is now a relative metric. Phase 1 per tasks.md is UNBLOCKED.
- 0023 (branch strategy): `master` untouched; `phase-1` is the integration branch; per-WP worktree branches merge into `phase-1`, never master.
- 0024 (first wave): WP-01 and WP-03 dispatched in parallel; WP-02/WP-04 held until WP-01's tokens/types land on phase-1.
- 0025/0026 (WP-03): colour constants live once in `src/lib/shade/color-constants.ts`, codegen'd into `color.glsl` with parity enforced by test; GPU agreement measured on headless SwiftShader via direct CDP (no Playwright needed).
- 0027 (WP-03 outcome): 48/48 vitest green — 34/34 Sharma CIEDE2000 pairs within 1e-4, round-trips within 1e-3, CPU-vs-GPU Lab worst Δ 0.000086 (bar 0.05). Merged into phase-1 by coordinator (bf4bf6a), re-verified green.
- 0028/0029 (WP-01): SvelteKit 2 + Svelte 5 shell, tokens from mockup, dark/light + text-size toggles, plain-language start screen, state machine skeleton, repo automation (lefthook, CI, PR template). 12/12 unit + 51/51 Playwright (Chromium/Firefox/WebKit) + axe zero violations. Merged into phase-1 by coordinator; package.json/tsconfig/ledger conflicts resolved (agent's 0009/0010 renumbered to 0028/0029).
- 0030/0031/0032 (WP-02): Dial.svelte per the design.md 4.11 contract (270-degree SVG rotary, ticks every 10%, role slider with aria name/value, pointer-angle drag, Shift/600 ms-touch-long-press fine mode, wheel, Arrow 1% / PageUp/Down 10% / Home neutral / End max, value bubble, haptic on the neutral detent, one gesture commits one undo entry via onCommit). Label tables from the mockup in src/lib/copy/strings.ts; OI-4 records the SPEC-035 "Natural" vs mockup "Original" mismatch (mockup adopted). New test-only devDependency @testing-library/svelte (justified in ledger); /dev/dial dev-only bench route for AT/visual verification. 22/22 new component tests + 3 e2e per browser (a11y tree, keyboard e2e, axe) green on Chromium and Firefox; `bun run check` green; screenshots verified dark/light at 360/1280 px. WebKit unrunnable (missing system lib, apt mirrors down — environmental). Ready for coordinator merge into phase-1.

## Not yet decided

- Final prosthesis material and manufacturer (intent section 12, item 1).
- Whether the public deployment includes restyle on an operator-paid key (intent section 12, item 2).
- The working name (intent section 12, item 3).

## Next

WP-01, WP-02 and WP-03 built; WP-02 awaits coordinator merge. WP-04 (ingest) dispatches next — unblocked by WP-01's tokens/types on phase-1. Work queue: WP-04 → WP-05, WP-06 → WP-07 → WP-08..WP-12 → WP-13, WP-14 → WP-15 → stretch goals in owner order. HALT only on quota or owner stop.

## Substrate note

Declared S3. Context is intuition-based because the ledger holds no outcomes from built software. Many decisions are pre-locked; see substrate.md.
