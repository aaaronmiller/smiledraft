---
date: 2026-10-13 23:30 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Muse Spark (iteration coordinator)
tags: [smiledraft, standing, continuity, strata, final]
---

# Standing — FINAL (Phase 1 complete, iteration loop halted by owner order)

## Where this is

SmileDraft Phase 1 build is COMPLETE on branch `phase-1` (master untouched per decision 0023). WP-01 through WP-15 are all merged. The iteration loop halted 2026-10-13 by the owner's wrap-up order: no new work packages, no new experiments, no new branches.

Final verification on `phase-1`: `bun run check` green (svelte-check 0 errors, eslint clean, SPEC-100 copy check clean). `bun run test`: 513/513 across 68 files. `bun run trace`: 84/84 SPEC clauses map to a work package with eval tag + Eval line; SC-001..007 map to WP-15. Playwright Chromium: 133 passed / 1 failed (the failure is the environmental weights-dependent capture SPEC-003; green with the git-ignored model assets in static/).

## Gate (owner decision 2026-10-13, decision 0022)

10/10 pair-rating is the accepted product gate (SPEC-011 closed by waiver). IoU is a RELATIVE metric — track deltas, no absolute bar. The 0.88 IoU bar was unmeasurable: inter-annotator agreement on our own labels was 0.462 overall / 0.596 on clean faces; models at 0.55–0.63 sat at the human ceiling; no published system reaches ≥0.85 IoU on teeth-in-smile-photos.

## What shipped per work package

- **WP-01** app shell (`feature/wp-01-shell`): SvelteKit 2 + Svelte 5, tokens, dark/light + text-size, state machine, repo automation.
- **WP-02** dial component (`feature/wp-02-dial`): Dial.svelte per design.md 4.11 (270° rotary, fine mode, keyboard, haptics).
- **WP-03** colour math (`feature/wp-03-color`): CIEDE2000 (Sharma 1e-4), codegen'd GLSL twin, CPU/GPU parity.
- **WP-04** ingest (`feature/wp-04-ingest`): EXIF/heic-to worker, 8-orientation handling, 6 SPEC-traced error codes, SPEC-104 ask-once.
- **WP-05** vision (`feature/wp-05-vision`): MediaPipe Face Landmarker, mouth ROI, colour seed, 9 QualityCodes. Known limitation: arch accuracy 82.8% vs 95% bar.
- **WP-06** segment worker (`feature/wp-06-segment`): EasyPortrait pinned `easyportrait-fpn-fp-512@cc5e9ce1`, WebGPU→WASM, fusion tiers. OI-4: imaging-pipeline §5 names SAM 2.1 tiny; shipped weights-first path instead.
- **WP-07** renderer (`feature/wp-07-renderer`): WebGL2 3-pass (geometry → Lab whiteness → composite), AdjustScreen + ReviewScreen, 0.5 ms median frame.
- **WP-08** fix tools (`feature/wp-08-fixtools`): tap/brush/division-drag, manual marking, 20-edit undo, UNPACK_ALIGNMENT fix.
- **WP-09** compare/variants/history (`feature/wp-09-compare`): split-view, mouth zoom, hold-to-compare, labelled history + jump-to-step, 6-look tray, comparison grid. Fixed the Dial-bindable bug (render takes explicit values) and a latent canvas-context bug (offscreen-GL + 2D-stage).
- **WP-10** export + dentist card (`feature/wp-10-export`): off-UI-thread export at original resolution, 1800×2400 card, hand-rolled PDF 1.4, share fallback. OI-7: wide-gamut is future work.
- **WP-11** camera capture (`feature/wp-11-capture`): front-camera-default, guidance engine, 3 s countdown + manual shutter, unmirrored stills, SPEC-008 flows. OI-8: auto-capture stays off without the detector.
- **WP-12** advanced + presets (`feature/wp-12-advanced`): fine-tune controls, Natural/Bright natural/Hollywood presets, SPEC-061 dial display.
- **WP-13** shade libraries (`feature/wp-13-shades`): 19 cited tabs (VITA Classical + 3D-Master bleach, Dias et al. 2023), tiers T0–T3, clinic import, tap calibration.
- **WP-14** persistence + offline (`feature/wp-14-persist`): IndexedDB session store, SPEC-094 memory-only gate, SPEC-095 metered-download consent, offline service worker.
- **WP-15** hardening (`feature/wp-15-harden`): `bun run trace` SPEC-coverage script, CSP, a11y audit, cross-browser matrix, screen-level AdjustScreen render assertion (closes the canvas-context coverage gap).

## Branch inventory

`phase-1` tip: `d68e218` (merge of WP-15). Per-WP branches (all merged, all clean): `feature/wp-01-shell`, `feature/wp-02-dial`, `feature/wp-03-color`, `feature/wp-04-ingest`, `feature/wp-05-vision`, `feature/wp-06-segment`, `feature/wp-07-renderer`, `feature/wp-08-fixtools`, `feature/wp-09-compare`, `feature/wp-10-export`, `feature/wp-11-capture`, `feature/wp-12-advanced`, `feature/wp-13-shades`, `feature/wp-14-persist`, `feature/wp-15-harden`. Worktrees under `~/workspace/repos/smiledraft-wpNN` mirror the branches. `master` untouched.

## How to build and test

```bash
cd ~/workspace/repos/smiledraft          # phase-1 branch
bun install
bun run check     # svelte-check + eslint + SPEC-100 copy check
bun run test      # vitest unit (513 tests)
bun run trace     # SPEC clause → WP mapping + eval tags (84/84)
bunx playwright test --project=chromium   # e2e (model weights needed in static/, git-ignored)
bun run dev -- --host                     # HTTPS dev server
```

## Not yet decided (owner)

- Final prosthesis material and manufacturer (intent §12 item 1).
- Whether the public deployment includes restyle on an operator-paid key (intent §12 item 2).
- The working name (intent §12 item 3).

## What remains

Stretch goals NOT started: S-01 explainer, S-06 clinician overlays, S-07 project file, S-13 generative restyle, S-14 natural-language control, S-15 live mirror, S-03 tooth shape styles, S-12 learned inpainting, S-16 (0.6312 finetuned checkpoint as optional upgrade). **S-13 requires the owner's image-edit provider + budget decision before any implementation.** S-19/S-18 (clinic mode / native apps) only if the clinic opportunity is validated — not an agent call. Real-device verification open: camera behaviour, render timing on phones, WebGPU latency, real-photo blind review.

## Open issues

OI-4 (pipeline §5 SAM vs EasyPortrait), OI-5 (SPEC-035 "Natural" vs mockup "Original"), OI-6 (SPEC-023 division-drag placement), OI-7 (SPEC-050 wide-gamut), OI-8 (detector-gated auto-capture).

## Known limitations carried

- WP-05 arch accuracy 82.8% vs 95% bar (seed coverage root cause).
- WebGPU <150 ms target unmeasurable on this VM (no GPU) — real-device follow-up.
- Ingest SPEC-001 e2e flake (decision 0093): analysing races to error without vision weights.
- Tiled-composite e2e flake (WP-10): 1 fail then 4 passes, suspected SwiftShader artifact.
