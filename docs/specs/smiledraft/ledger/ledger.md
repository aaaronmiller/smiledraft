---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, ledger, continuity, strata, append-only]
---

# Ledger (append-only)

## 0001 1.1 decision

- What: Intent captured from the owner's brief: a private in-browser tool where his father previews final full-arch dental prostheses from one smiling photo using three dials (whiteness, size, spacing), saves a picture and hands his dentist a card.
- Why: owner brief; the final teeth are made once at real cost and patients struggle to describe what they want.
- Effect: created the first intent with personas P1 to P4 and 28 user stories.
- Outcome: accepted by the owner; no built software exists.

## 0002 2.1 decision

- What: Research settled two feasibility questions by reasoning and prior art, not by measurement. Teeth finding is layered (landmarks, colour seed, promptable refinement, soft matting, tap and brush fixes) behind a measured feasibility gate. Shade codes are offered in tiers from approximate to calibrated, always labelled.
- Why: reduce the chance of an ugly or misleading result; shade accuracy from uncalibrated phone photos is unreliable.
- Effect: imaging-pipeline.md and shade-calibration.md written; WP-00 defined as a blocking gate (mean intersection-over-union at least 0.88 on 30 or more photos).
- Outcome: pending. Nothing has been measured.

## 0003 3.1 decision

- What: Requirements written as 62 functional and 20 non-functional requirements with acceptance lines, plus design, tasks, mockup and stretch goals, before the STRATA migration.
- Why: the owner asked for design files only, in a zip, ready for coding agents.
- Effect: requirements.md, design.md, tasks.md, mockup and stretch-goals.md created.
- Outcome: superseded in structure by entry 0007; content preserved.

## 0004 4.1 refinement

- What: Review pass 1, adversarial edge cases on real photos and phones. Twelve findings applied (for example spacing disabled below a confidence threshold, hold-to-compare alternatives, mouth-only card, session-only mode).
- Why: find what breaks on a real photo of an older man on a real phone.
- Effect: pack version 1.1.0.
- Outcome: findings applied; effect on real photos unknown.

## 0005 4.2 refinement

- What: Review pass 2, traceability and consistency. Six findings applied (unassigned requirements mapped, tokens aligned to the mockup, font self-hosting, download budget itemised).
- Why: an agent must be able to implement every requirement without contradictions.
- Effect: pack version 1.2.0; traceability.md added.
- Outcome: findings applied.

## 0006 4.3 refinement

- What: Review pass 3, current agentic practice. Seven findings applied (cross-origin isolation headers, explicit security headers, privacy test definition, instruction file import, pre-commit and CI gates, definition of ready).
- Why: make the pack usable by parallel coding agents.
- Effect: pack version 1.3.0.
- Outcome: findings applied.

## 0007 5.1 pivot

- What: Migrated the pack to STRATA 2.1. requirements.md was replaced by spec.md with clause identifiers renumbered (FR-n became SPEC-n; NFR-n became SPEC-(200+n)); each clause now carries a held-out evaluation tag; the evaluation manifest is stored outside the pack; context.md was added as the decision index over design.md and imaging-pipeline.md; experience.md, plays, ledger, standing, substrate and constitution stub were added; derived files were marked `layer: derived`; intent.md was restructured to the twelve-section form.
- Why: enforce separation of intent from implementation and stop the implementing agent from grading its own work.
- Effect: all identifiers in design, tasks, pipeline, shade, stretch and traceability documents were remapped; the old identifiers are listed in traceability.md. Work packages and design content unchanged.
- Outcome: pending validation.

## 0008 5.2 outcome

- What: Validation of the migrated pack with the STRATA 2.1 validator: structure, separation (static and self-armed denylist, 174 harvested names), testability, fidelity (84 clauses), eval binding to the external manifest (84 of 84 resolve), drift (every clause cited by context, no dangling citations), continuity and substrate. Audit of intent.md and spec.md clean. Depth check: 261 requirement-like lines retained against 97 in the old requirements file.
- Why: confirm entry 0007 did not lose content or leak implementation into the human layer.
- Effect: two compound requirements were split into single-behaviour clauses (SPEC-039 from the old FR-033, SPEC-054 from the old FR-051), so the clause count is 84 rather than 82.
- Outcome: passed. No behaviour has been measured; the held-out evaluations have not been run against any built software.

## 2026-10-13 — ROUND 2 kickoff: Phase 1 unblocked, iteration coordinator dispatched

- Decision 0022: owner accepted 10/10 pair-rating as the product gate (SPEC-011 closed by waiver); IoU is now a relative metric. Phase 1 per tasks.md is UNBLOCKED. Owner directive: proceed with improvement tasks and stretch goals iteratively until instructed to cease.
- Decision 0023 (branch strategy): `master` stays untouched until owner says otherwise. New integration branch `phase-1` created from master (9a1a259); all Phase 1 WP branches merge into `phase-1`, never master. Per-AGENTS.md parallel-work rule: one WP per agent, each in its own git worktree + dev-server port; shared contracts (src/lib/types.ts, tokens) change only via dedicated reviewed PR before dependants merge.
- Decision 0024 (first wave): WP-01 (app shell + tokens + repo automation) and WP-03 (colour math, pure, no deps) dispatched in parallel per tasks.md lane guidance {WP-01, WP-03} -> {WP-02, WP-04} -> {WP-05, WP-06}. WP-02/WP-04 held until WP-01's tokens/types land on phase-1.
- Work queue after first wave: WP-02, WP-04; then WP-05, WP-06; then WP-07; then WP-08..WP-12; WP-13, WP-14; WP-15; stretch goals in owner order (S-01, S-06/S-07, S-13/S-14 flagged for provider+budget before implementation, S-15, S-03/S-12; S-19/S-18 only if clinic opportunity validated — not an agent call).
- Improvement carry-overs from WP-00 loop: wp-00k CV domain-adaptation recipe (0.5834 held-out, parked — integrate only with product value); 32-face extended eval (adopted); 0.6312 finetuned checkpoint as S-16 optional upgrade path.
- Standing: iteration coordinator round 2 active; checkpoints to owner after each WP. HALT only on quota or owner stop; blockers pivot, never idle.

## 2026-10-13 — WP-03 colour math built and verified (SPEC-031, SPEC-070)

- Decision 0025 (constant sharing): single source of truth in `src/lib/shade/color-constants.ts`; `scripts/gen-color-glsl.ts` renders identical literals into `src/lib/shade/color.glsl`; `glsl-parity.test.ts` fails the build on drift. Rationale: imaging-pipeline.md §10.1 requires CPU/GPU constant identity; duplicated literals drift. CIEDE2000 stays CPU-only (shade engine, per §10.1 — shaders only need the conversions).
- Decision 0026 (GPU test without Playwright): this VM has no GPU and the Playwright browser cache is empty, but the repo's chrome-headless-shell ships SwiftShader (verified WebGL2 + EXT_color_buffer_float via CDP probe). The agreement test drives it directly over CDP — same Chromium+SwiftShader stack Playwright would use — zero new dependencies.
- Outcome 0027: `src/lib/shade/` ships `color.ts` (sRGB⇄linear⇄XYZ⇄Lab D65, CIEDE2000, strict TS, pure, no network), generated `color.glsl`, README. `bun run check` clean; vitest 48/48 green: 34/34 Sharma-Wu-Dalal (2005) reference pairs within 1e-4; sRGB→Lab→sRGB round-trip within 1e-3 on 2015-colour fixed corpus; GLSL parity enforced; CPU-vs-GPU Lab worst Δ = 0.000086 on 1000 colours (bar: 0.05) — genuinely measured on SwiftShader, not stubbed. Per shade-calibration.md §5: conversions only, no shade-tab values invented. Branch `feature/wp-03-color` ready for coordinator merge into `phase-1` (base: e7fbe6c).

## 2026-10-13 — WP-01 app shell built and verified (SPEC-090/093/100/102/210/220/231/240/242/243)

- Decision 0028: WP-01 built the SvelteKit 2 + Svelte 5 app shell on branch feature/wp-01-shell (worktree smiledraft-wp01, dev port 5173). Tokens copied exactly from mockup/index.html :root into src/app.css per design.md 6.2 (verified by token-for-token comparison in scripts/eval.ts). Dark default + light toggle persisted in localStorage (SPEC-090); text-size toggle via --fs multiplier on rem layout (SPEC-093); copy in src/lib/copy/ with banned-term list in banned.ts and copy-check wired into `bun run check` + lefthook pre-commit (SPEC-100); good-photo example on start screen (SPEC-102); TopBar + numbered Photo/Adjust/Save stepper + empty start screen; state machine (start|capture|loading|analysing|review|adjust|export|error) with every state carrying an exit, enumerated by unit test (SPEC-210). Repo automation: lefthook pre-commit (prettier, svelte-check, copy check), GitHub Actions CI (check, unit, e2e x3 browsers, eval, trace), PR template. New deps: @fontsource/atkinson-hyperlegible-next (self-hosted font per design.md 6.2 — avoids a runtime font-CDN request), @playwright/test + @axe-core/playwright (e2e/visual/WCAG gates), happy-dom (store unit tests).
- Outcome 0029: verification complete on feature/wp-01-shell. `bun run check` green (svelte-check 0 errors, eslint clean, SPEC-100 copy check clean). `bun run test` 12/12 unit, each naming its SPEC clause. Playwright 51/51 across Chromium/Firefox/WebKit: visual snapshots at 360/768/1280 px both themes (each render eyeball-verified before baseline acceptance), axe zero violations both themes (SPEC-240), buttons >=44px / body >=17px (SPEC-242), reduced motion collapses transitions (SPEC-243), no overflow at 320x568 and 568x320 (SPEC-231), theme persistence + text-size scaling, zero off-device requests on start screen (SPEC-220). `bun run eval` -> eval/report.json (SPEC-090/093/100/102/210 pass; SPEC-231/240/242/243 recorded held-out for the evaluator's store, as designed); `bun run trace` -> eval/trace.json. Two defects found and fixed: 320px top-bar overflow (stepper hidden below 640px per design.md 6.1), missing <title> flagged by axe. WebKit system libs installed via playwright install-deps (one apt stall, retried clean). Merged into phase-1 by coordinator; conflicts resolved (package.json union + gen:glsl, tsconfig = WP-01's, ledger 0028/0029 renumbered from agent's 0009/0010).
