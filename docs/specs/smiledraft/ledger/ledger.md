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

## 0009 WP-01 decision

- What: WP-01 built the SvelteKit 2 + Svelte 5 app shell on branch feature/wp-01-shell (worktree smiledraft-wp01, dev port 5173). Tokens copied exactly from mockup/index.html :root into src/app.css per design.md 6.2 (verified by a token-for-token comparison in scripts/eval.ts). Dark default + light toggle persisted in localStorage (SPEC-090); text-size toggle through a --fs multiplier on rem-based layout (SPEC-093); copy in src/lib/copy/ with the banned-term list in banned.ts and a copy-check script wired into `bun run check` and the lefthook pre-commit (SPEC-100); good-photo example on the start screen (SPEC-102); TopBar + numbered Photo/Adjust/Save stepper + empty start screen; state machine skeleton (start|capture|loading|analysing|review|adjust|export|error) with every state carrying at least one exit, enumerated by a unit test (SPEC-210). Repo automation: lefthook pre-commit (prettier, svelte-check, copy check), GitHub Actions CI (check, unit, e2e on Chromium/Firefox/WebKit, eval, trace), PR template with WP/FRs, commands, screenshots, eval diff and unverifiable items.
- Why: WP-01 is the first build lane after WP-00; the shell, tokens and gates are the shared contract every later work package builds on.
- Effect: first application code in the repo; no imaging code yet. New dependencies: @fontsource/atkinson-hyperlegible-next (self-hosted font per design.md 6.2; avoids a runtime font-CDN request that would leak the visitor's address and break offline use), playwright + @axe-core/playwright (e2e, visual and WCAG 2.2 AA gates), happy-dom (store unit tests).
- Outcome: recorded in 0010.

## 0010 WP-01 outcome

- What: WP-01 verification complete on feature/wp-01-shell. `bun run check` green (svelte-check 0 errors, eslint 0 errors, SPEC-100 copy check clean). `bun run test` 12/12 unit tests pass, each naming its SPEC clause (SPEC-090 theme default/persistence, SPEC-093 text size, SPEC-100 copy rules, SPEC-210 machine exits/reachability). Playwright 51/51 across Chromium, Firefox and WebKit: visual snapshots of the start screen at 360/768/1280 px in both themes (each render eyeball-verified before baseline acceptance), axe-core zero violations in both themes (SPEC-240), all buttons >=44x44 and body text >=17px (SPEC-242), reduced motion collapses transitions (SPEC-243), no horizontal overflow at 320x568 and 568x320 (SPEC-231), theme toggle + persistence + text-size scaling (SPEC-090, SPEC-093), and zero off-device network requests on the start screen (SPEC-220, self-hosted fonts). `bun run eval` -> eval/report.json: SPEC-090/093/100/102/210 pass, SPEC-231/240/242/243 held-out for the evaluator's store as designed; `bun run trace` -> eval/trace.json (23 dependencies pinned).
- Why: evidence bar per AGENTS.md "Claims of done require evidence".
- Effect: WP-01 done-when met. Branch ready for the coordinator to merge into phase-1.
- Outcome: passed. Two defects were found and fixed during the build: the 320 px top bar overflowed 148 px (stepper hidden below 640 px per design.md 6.1 phone layout), and axe flagged a missing <title> (added to app.html). WebKit system libraries were missing on this VM; installed via playwright install-deps (apt mirror stalled once, retried clean).
