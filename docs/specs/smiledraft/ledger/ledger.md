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

## 2026-10-13 — WP-04 ingest decisions (SPEC-001/002/007/104)

- Decision 0030 (EXIF orientation neutralisation): decode the file with its EXIF orientation tag patched to 1 in a byte copy, then apply the orientation transform exactly once with canvas 2D. Rationale: verified empirically that Chrome 156 applies EXIF orientation inside `createImageBitmap` even with `imageOrientation: 'none'`, so the pipeline's `from-image` decode plus a manual transform would double-apply on some browsers and do nothing on others. Patching the tag makes every browser yield the stored pixels deterministically; the original file bytes are never modified (the record keeps the file exactly as provided per design.md 3.1). Implemented in `src/lib/ingest/exif.ts` (`stripExifOrientation`, `orientationCanvasTransform` for all 8 values); unit tests prove the tag patch round-trips and the eight matrices are correct and invertible.
- Decision 0031 (HEIC path): `heic-to` 1.6.6 (libheif, self-contained JS decoder, no WASM asset needed) called inside our own module Web Worker (`src/lib/ingest/heic-worker.ts`); the library already decodes in its own internal worker, so the UI thread never blocks. Justification for the dependency: no browser except Safari decodes HEIC natively, so a client-side decoder is the only way to meet SPEC-001; `heic-to` is the maintained zero-dependency wrapper. HEIC EXIF orientation inside the meta box is not read (recorded limitation); container rotation is applied by libheif.
- Decision 0032 (mirroring, SPEC-104): metadata-only, conservative. `detectMirroredSelfie` returns null (unknown -> the app asks once) when EXIF text fields mention a front camera (e.g. LensModel) or the shot came from the front camera; otherwise false. The image is never flipped, per imaging-pipeline.md section 13. The ask-once UI (`MirrorQuestion.svelte`) writes the answer onto the photo record.
- Decision 0033 (size guards, SPEC-007): `computeWorkScales` rejects under 480 px long edge (`image-too-small`, pipeline section 1) and over 64 MP (`image-too-large`); SPEC-007 requires 48 MP to work and 64 MP keeps the full-resolution bitmap under ~256 MB. Analysis edge 1536, preview edge min(2048, viewport x dpr), never upscale. Six stable error codes in `src/lib/ingest/errors.ts`, each tracing to a SPEC clause, with plain-language copy in `src/lib/copy/strings.ts` (SPEC-100 checked).
- Decision 0034 (state wiring): new `appState` store allows only transitions the WP-01 machine declares (SPEC-210); `acceptPhoto` drives capture -> loading -> analysing | error. The machine itself was not modified (shared contract). Display P3 sources are sniffed from the ICC profile and converted to sRGB for analysis (pipeline section 1 step 3), best effort. Added the `$lib` alias to `vitest.config.ts` (unit tests could not resolve it; additive, no conflicts).
- Fixture note: all fixtures synthetic (`tests/fixtures/synthetic-*`), generated by `scripts/gen-ingest-fixtures.ts` (sharp + piexifjs + pillow-heif for the real HEIC encode; sharp has no HEVC encoder). The generator numerically verifies its sharp pixel transforms against a pure-JS EXIF reference model before writing. Two generator bugs were caught by the e2e comparison itself: an RGBA/RGB channel mismatch in the raw round-trip, fixed with `removeAlpha()`.

## 2026-10-13 — WP-04 ingest outcome (SPEC-001/002/007/104)

- Outcome 0035: `bun run check` green (svelte-check 0 errors, eslint clean, SPEC-100 copy check clean). `bun run test`: 97/97 unit tests pass, every test naming its SPEC clause (orientation parse for all 8 values incl. big-endian TIFF and WebP EXIF chunk, transform matrices, format sniffing, error codes + copy rules, 48 MP scale math and both size guards, mirroring signals, machine transitions).
- Outcome 0036: Playwright ingest matrix 19/19 on Chromium and 19/19 on Firefox: JPEG/PNG/WebP/HEIC fixtures and all eight EXIF orientations display upright (pixel-compared against the base image), corrupt/tiny/non-photo files reach the error screen with plain-language messages plus the SPEC-102 good-photo example, the SPEC-104 question appears exactly for the front-camera fixture, and the `data-state` attribute follows capture -> loading -> analysing. WebKit run pending at ledger time (system library install in progress); all 19 tests are written browser-agnostic. Existing WP-01 e2e (a11y, layout, privacy, textsize, theme, visual) still green on Chromium.
- Branch `feature/wp-04-ingest` ready for coordinator merge into `phase-1` (base: da47d9f). New runtime dependency: `heic-to` 1.6.6 (see decision 0031). Dev-only additions: `sharp`, `piexifjs` (fixture generation).

## 2026-10-13 — WP-04 coordinator note: false "interrupted" signal, independent verification

- Outcome 0037: the runtime monitor reported the WP-04 agent as interrupted; the coordinator dispatched a resume agent into the same worktree. The original agent was in fact still working (file writes at 08:13/08:20 PDT after the 08:11 resume dispatch) and completed normally with ledger entries 0030–0036. No work was lost and no writes collided destructively, but the two sessions shared one worktree for ~7 hours — the resume agent correctly wrote no ledger entries and no commits to avoid collision.
- The resume agent independently verified the tree (97/97 unit, 19/19 Playwright on Chromium/Firefox/WebKit), fixed one strict-TS error the strip-approach rewrite introduced (`Uint8Array<ArrayBufferLike>` → fresh `Uint8Array` in decode.ts), corrected the stale exif.ts docstring (old `imageOrientation: 'none'` description) and the standing.md "WebKit pending" line, and ran extra probes: pillow-heif HEIC with EXIF orientation=6 ingests upright (libheif applies container rotation — no SPEC-002 gap for HEIC), and HEIC conversion succeeds with all cross-origin requests blocked (SPEC-220 holds; WASM bundled, worker same-origin).
- Follow-up recorded (not done): add a rotated-HEIC fixture (EXIF orientation in the meta box) to the permanent e2e matrix — pipeline proven via /tmp probe only.
- Lesson for the coordinator: an "interrupted" monitor signal is not proof of death — check worktree file activity (mtimes) before re-dispatching into the same tree. If re-dispatching, the resume brief's no-commit/no-ledger rule worked as designed.

## 2026-10-13 — WP-06 segment worker decisions (SPEC-011/014/220)

- Decision 0038 (weights-first path, imaging-pipeline.md section 5): WP-06 ships the EasyPortrait FPN+ResNet50 weights (`fpn_resnet50_fp_512.onnx`) instead of the SAM 2.1 tiny refiner the spec text names. Rationale: measured evidence — SAM 2.1 tiny reached mean IoU 0.415 (outcome 0013), EasyPortrait 0.615/0.546 on the same metric (outcomes 0016/0020); the spec's fusion tier structure (agreement bands 0.8/0.6, confidence formulas, review flags) is model-agnostic and is implemented unchanged, fusing the weights outline with the WP-05 colour seed. Recorded as OI-4 in open-issues.md with the proposed resolution (re-derive section 5 around the measured weights-first path); no silent divergence.
- Pinned revision (ledger pin): file `easyportrait-fpn-fp-512.onnx`, SHA-256 `cc5e9ce11c8e51b00b2975ba24c560b82d298d428b8c4ee4d15e9d005d567d15`, revision id `easyportrait-fpn-fp-512@cc5e9ce1`, teeth = class 7 of 8, input 512 square, per-channel means/stds (EasyPortrait's own, not ImageNet). The worker verifies the SHA-256 after download and refuses to run on mismatch. File lives in git-ignored `eval/models/` (+ `static/models/` for serving); never committed.
- Decision 0039 (runtime deps): `onnxruntime-web@1.18.0` (runtime) + `onnxruntime-node@1.18.0` (dev, eval harness only). Justification: the only maintained WebGPU+WASM dual-path runtime for the pinned ONNX weights; 1.18.0 pinned because 1.19+ ship threaded-WASM-only builds (spike finding, outcome 0013) which break non-isolated contexts. `scripts/copy-ort-assets.ts` (postinstall + `bun run gen:ort`) copies the 4 needed WASM files to git-ignored `static/ort/` and the weights to `static/models/`; nothing binary enters git.
- Decision 0040 (provider policy + isolation headers): session probes `webgpu` then `wasm` in the worker; whichever creates a session wins. The vite dev server now sends `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp` so the threaded WASM build (SharedArrayBuffer) works; production serving must send the same headers (noted in src/lib/segment/README.md). Dev port moved 5173 -> 5177 for this worktree (playwright config, webServer, privacy spec origin updated to match).
- Decision 0041 (input boundary): coded against imaging-pipeline.md section 5, not WP-05's unfinished code. `VisionSeed` = M_open + M_lip + seed binary + toothness map + seed confidence at analysis resolution; `vision: null` is a defined fallback (`weights-only` source, confidence = outline compactness, review always requested). The whole-image weights path is what the spikes measured, so v1 runs whole-image parsing and intersects with M_open dilated by RING_DILATE (0.015 x width) — the reported IoU describes exactly what ships. ROI-crop-first (more teeth resolution) is a recorded follow-up needing re-measurement.
- Decision 0042 (low-tier hardening): in the A < 0.6 tier the seed is still ANDed with the dilated mouth opening. Section 4 already restricts the seed to M_open, so this never changes a well-formed seed; it only guards a degenerate one. Documented, not silent.
- Decision 0043 (lip falloff implementation): section 6's "2 px falloff" inside M_lip is implemented as a 2-texel box blur of the lip mask multiplying the alpha — a ramp approximating the spec falloff without a distance transform. Tunable parameter, recorded here.

## 2026-10-13 — WP-06 segment worker outcome (SPEC-011/014/220)

- Outcome 0044: `src/lib/segment/` ships types.ts (WP-05 boundary), easyportrait.ts (pinned card + pure preprocess/postprocess shared by browser worker and Node eval), morph.ts, fusion.ts (section 5 tiers), matte.ts (guided filter, section 6), session.ts (provider probing, same-origin URL guard, SHA-256 pin), segment-worker.ts (Web Worker entry), client.ts (UI-thread client), README.md. `scripts/eval-segment.ts` (`bun run eval:segment`) measures the pinned weights with the shipped preprocessing over the 32 synthetic faces; `tests/e2e/segment.spec.ts` drives the worker in headless Chromium on a synthetic drawing via the `/selftest-segment` Playwright harness page (clearly marked not user UI, no nav link).
- Outcome 0045 (verification): `bun run check` green (svelte-check 0 errors, eslint clean, SPEC-100 copy check clean). `bun run test`: 124/124 unit (every new test names its SPEC clause; synthetic arrays only, no photos). Playwright: 37/37 Chromium (incl. the new segment worker test + the privacy spec on port 5177), 72/72 Firefox+WebKit (segment test skips non-Chromium by design). Two real defects found by tests and fixed: RGBA-vs-RGB triplet mismatch in the worker bitmap read, and the fusion low tier returning an un-mouth-constrained seed; three test-side indexing errors fixed.
- Outcome 0046 (measurements, honest): `bun run eval:segment` -> eval/report-segment.json. Mean IoU **0.5374** on 32 faces (spike wp-00e measured 0.546 with PIL-bilinear resize; the -0.009 is resize-kernel noise — per-photo values track the spike within ~0.01, old-16 mean 0.6111 vs spike 0.615). Delta vs the 0.615 baseline: **-0.0776** on the harder 32-face set (relative metric per decision 0022; no absolute bar chased). This is the weights-only path; the fusion tiers need the WP-05 seed and must be re-measured once WP-05 lands. Decode latency (onnxruntime-node, CPU, 2 vCPU): mean **1749 ms/image** (first-image warmup 2366 ms). Browser (headless Chromium, WASM fallback, 320x240 synthetic): provider `wasm` (WebGPU probe failed as expected with no GPU), run 13.8 s, preprocess 217 ms, fuse 16 ms, matte 110 ms, total 14.2 s. The <150 ms WebGPU target is NOT measurable on this VM (no GPU) — recorded as an explicit real-device follow-up; WebGPU probing code is in place and falls back correctly.
- SPEC-220: weights fetched same-origin only (unit-tested URL guard + SHA-256 pin); the browser e2e asserts zero off-device requests during a full worker run; the start-screen privacy spec still passes. Weights and WASM assets are git-ignored; labels stay git-ignored; no image data in git.
- Branch `feature/wp-06-segment` ready for coordinator merge into `phase-1` (base: f968340). New runtime dep: `onnxruntime-web@1.18.0` (see decision 0039). Dev-only: `onnxruntime-node@1.18.0`, `sharp` already present. Follow-ups recorded (not done): re-measure IoU with WP-05 seed fusion; real-device WebGPU latency; ROI-crop-first experiment.
