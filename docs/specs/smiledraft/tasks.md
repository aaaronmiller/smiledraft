---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, tasks, work-packages, agentic-development, parallelization, acceptance]
---
# SmileDraft: Build Plan for Coding Agents

Each work package (WP) maps to one folder under `src/lib/` where possible, lists its dependencies, the clauses it satisfies and a machine-checkable definition of done. Packages in the same lane can run in parallel in separate git worktrees. No dates; order is by phase and dependency.

## Lane map

```
Phase 0  WP-00 spike (single agent, blocking gate)
            |
Phase 1  WP-01 shell+tokens ----+---- WP-02 Dial component ----+---- WP-03 colour math (shade/color)
            |                   |                              |
Phase 2  WP-04 ingest ---- WP-05 vision worker ---- WP-06 segment worker
            \                   |                      /
Phase 3              WP-07 renderer + primary dials
                                |
Phase 4  WP-08 fix tools        WP-09 compare/variants/history
Phase 5  WP-10 export + dentist card
Phase 6  WP-11 capture
Phase 7  WP-12 advanced + presets
Phase 8  WP-13 shade libraries + calibration
Phase 9  WP-14 persistence + offline
Phase 10 WP-15 hardening (perf, a11y, privacy, cross-browser)
Phase 11 WP-16 restyle + intent (stretch)
```

## Work packages

### WP-00 Feasibility spike (gate)
- Depends on: none
- Do: build `spike/` page (plain Vite or a SvelteKit route behind `?spike`) implementing imaging-pipeline.md sections 2 to 6 and 9 with minimal UI; a labelling helper page that saves polygon outlines to `eval/labels/`; `bun run eval` script.
- Done when: `eval/report.json` shows mean IoU at least 0.88 on at least 30 photos; ten before and after pairs for size and spacing rated acceptable by the helper on at least seven; timings recorded. Write findings and tuned parameters to `docs/specs/smiledraft/spike-report.md`. If the gate fails, stop and report options; do not proceed.
- Requirements: feasibility of SPEC-011, SPEC-032, SPEC-033

### WP-01 App shell, tokens, themes
- Depends on: WP-00
- Do: SvelteKit 2 + Svelte 5, adapter-static, Tailwind v4 tokens from design.md 6.2 (copy values from `mockup/index.html`), dark default and light toggle persisted, text size toggle, top bar, stepper, state machine skeleton, empty start screen copy.
- Done when: Playwright visual snapshots of start screen at 360, 768, 1280 widths in both themes; axe-core zero violations.
- Requirements: SPEC-090, SPEC-093, SPEC-100 (banned-term copy check wired into lint), SPEC-102, SPEC-231, SPEC-240, SPEC-242, SPEC-243

### WP-02 Dial component
- Depends on: WP-01 tokens
- Do: `Dial.svelte` per design.md section 4.11 contract.
- Done when: Vitest component tests for keyboard, wheel and pointer angle mapping; screen reader name and value verified via Playwright accessibility snapshot.
- Requirements: SPEC-035, SPEC-036, SPEC-241

### WP-03 Colour math
- Depends on: none (pure)
- Do: `shade/color.ts` conversions and CIEDE2000; GLSL include with identical constants.
- Done when: CIEDE2000 matches the Sharma reference pairs to 1e-4; CPU and GPU Lab agree within 0.05 on 1,000 random colours (GPU check via a headless WebGL test).
- Requirements: SPEC-031, SPEC-070 support

### WP-04 Ingest
- Depends on: WP-01
- Do: imaging-pipeline.md section 1; HEIC via `heic-to` in a worker; error codes.
- Done when: fixtures for JPEG, PNG, WebP, HEIC and all eight EXIF orientations display upright in Chromium, WebKit and Firefox tests.
- Requirements: SPEC-001, SPEC-002, SPEC-007, SPEC-104 (mirroring detection from metadata)

### WP-05 Vision worker
- Depends on: WP-04, WP-00 parameters
- Do: sections 2, 3, 4, 7, 8 of the pipeline; quality gates and messages; detection reveal data.
- Done when: unit tests for each QualityCode; eval IoU for seed-only at least 0.82; arch labels correct on at least 95% of eval photos.
- Requirements: SPEC-010, SPEC-012 to SPEC-016

### WP-06 Segment worker
- Depends on: WP-04
- Do: section 5 with WebGPU and WASM paths, pinned model revision, automatic prompts, fusion.
- Done when: eval mean IoU at least 0.90 with refinement; decode latency logged under 150 ms on WebGPU in CI headless Chromium with WebGPU enabled (or recorded on a real device if CI lacks a GPU).
- Requirements: SPEC-011, SPEC-014

### WP-07 Renderer and primary dials
- Depends on: WP-02, WP-03, WP-05, WP-06
- Do: sections 9 to 11; dials wired; neutral identity; compare hold.
- Done when: neutral render pixel-identical to source; outside-mouth pixel diff zero at all dial extremes; frame time under 16 ms on desktop CI, recorded on a real phone; blind review sheet generated.
- Requirements: SPEC-030 to SPEC-034, SPEC-039, SPEC-037, SPEC-040, SPEC-103, SPEC-202, SPEC-250, SPEC-251

### WP-08 Fix tools
- Depends on: WP-06, WP-07
- Do: tap add and remove, brush and erase, zoom and pan, division dragging, manual mark path.
- Done when: scripted Playwright scenario fixes a deliberately broken outline with three taps; twenty-edit undo and redo test passes.
- Requirements: SPEC-017, SPEC-020 to SPEC-023, SPEC-039

### WP-09 Compare, variants, history
- Depends on: WP-07
- Do: split view, mouth zoom toggle, undo, redo, reset, variants tray, side-by-side grid.
- Requirements: SPEC-038, SPEC-040 to SPEC-042

### WP-10 Export and dentist card
- Depends on: WP-07
- Do: export worker, tiling, JPEG and PNG, metadata stripping, dentist card image and PDF, share sheet.
- Done when: exported dimensions equal original; no EXIF GPS in output (checked with an EXIF parser in test); card legible at letter and A4 print preview.
- Requirements: SPEC-050 to SPEC-054, SPEC-101

### WP-11 Camera capture
- Depends on: WP-05
- Do: capture view, guidance rules, countdown, unmirrored still, permission flows.
- Done when: Playwright with fake media stream (a video of a smiling face) reaches capture; permission-denied path shows guidance.
- Requirements: SPEC-003 to SPEC-006, SPEC-008

### WP-12 Advanced controls and presets
- Depends on: WP-07
- Requirements: SPEC-060 to SPEC-062

### WP-13 Shade libraries and calibration
- Depends on: WP-03, WP-07, WP-06 (tap segmentation for references)
- Do: shade-calibration.md; libraries with cited sources only; tiers T0 to T2; clinic import.
- Done when: every bundled Lab value has a citation in the JSON; lightness-order monotonic render test; grey-card test with two synthetic white balances lands within one tab.
- Requirements: SPEC-070 to SPEC-075

### WP-14 Persistence and offline
- Depends on: WP-07
- Requirements: SPEC-091, SPEC-092, SPEC-094, SPEC-095, SPEC-212

### WP-15 Hardening
- Depends on: all core WPs
- Do: performance on a low-end Android device and an older iPhone, accessibility audit, banned-term copy check, network privacy test, cross-browser matrix, CSP, and a `bun run trace` script that re-checks that every SPEC clause maps to a work package and carries an eval tag and an Eval line.
- Requirements: SPEC-201 to SPEC-205, SPEC-210, SPEC-211, SPEC-220 to SPEC-223, SPEC-230, SC-001 to SC-007

### WP-16 Restyle and intent (stretch)
- Depends on: WP-15
- Requirements: SPEC-080 to SPEC-085; see stretch-goals.md S-13, S-14

## Definition of ready (every WP)
- Its dependencies are merged on main.
- The shared types it consumes exist in `src/lib/types.ts`.
- Its fixtures are available locally (real photos in the git-ignored folders).

## Repository automation (set up in WP-01)
- `CLAUDE.md` containing the single line `@AGENTS.md`, so Claude Code and agents that read `AGENTS.md` share one instruction file.
- Pre-commit hook (lefthook): format, `svelte-check` on staged files, copy check (banned terms, em dashes).
- CI: check, unit, end-to-end (Chromium, WebKit, Firefox), axe, `bun run eval` with thresholds from the Eval lines in spec.md, `bun run trace`; the eval report diff is posted as a pull request comment.
- STRATA validator available to the owner: `strata-validate.py` run with the evaluator's store (see EVALS-LOCATION.md); CI runs only the tuning set.
- Pull request template with sections: WP and FRs served, commands run with summaries, screenshots (dark and light, 360 px and 1280 px), eval diff, unverifiable items.

## Parallelisation guidance

- Lanes after WP-00: {WP-01, WP-03} then {WP-02, WP-04} then {WP-05, WP-06} in parallel worktrees.
- After WP-07: {WP-08, WP-09, WP-10, WP-11, WP-12} are independent and can run as five parallel agents; WP-13 and WP-14 follow.
- Each agent works in its own worktree and dev-server port, merges through a pull request with Playwright and eval results attached.
