# WP-00 Feasibility Spike Report

**Date:** 2026-10-12
**Branch:** `spike/wp-00`
**Serves:** SPEC-011 (teeth outline), SPEC-032 (size warp), SPEC-033 (spacing warp)

## Verdict: GATE FAILS

The WP-00 feasibility gate does **not** pass on the measured evidence. Per the halt
conditions in `plays/build.md`, this report documents what was built, what was
measured, why it falls short, and the options. No Phase 1 work was started.

### Gate criteria vs measurements

| Criterion (tasks.md WP-00 DoD) | Measured | Pass? |
|---|---|---|
| Mean IoU ≥ 0.88 on ≥ 30 photos | **0.385** on 16 photos | **No** |
| 10 pairs rated acceptable on ≥ 7 | **0/10** faces fully acceptable (7/40 variants) | **No** |

## What was built

A standalone Vite + TypeScript spike (`spike/`) implementing imaging-pipeline.md
sections 2 (face analysis + quality gates), 3 (mouth ROI), 4 (colour seed),
5 (SAM refinement — seed-only path), 6 (soft matte), and 9 (inverse warp for
size/spacing), with minimal UI. Plus:

- `spike/label.html` — labelling helper (polygon drawing, pair rating modes).
- `bun run eval` (`spike/eval/run.ts`) — headless Playwright Chromium eval over
  the eval set; writes `eval/report.json` with per-photo IoU, mean IoU, per-stage
  timings; renders before/after pairs.

### Key technical decisions

- **Face landmarks:** `@mediapipe/tasks-vision` FaceLandmarker (IMAGE mode,
  numFaces 4, blendshapes on), model downloaded to git-ignored `eval/models/`.
  Works reliably on all 16 synthetic faces; yaw/pitch from the 4×4 matrix with a
  landmark-heuristic fallback.
- **Section 5 (SAM):** Seed-only fusion path per spec §5.5
  (confidence = 0.5·compactness + 0.5·fraction(t > 0.8)). Real SAM 2.1 via
  onnxruntime-web was **not** attempted: seed-only IoU (0.385) is far below the
  0.80 threshold where SAM would be considered, and the task instructed not to
  burn hours on SAM. Documented here as the spike finding.
- **Eval harness:** This Chromium build (152.0.7977.82) blocks `localhost` HTTP
  via `ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS` with no working override
  flag. The eval therefore runs over `file://` with
  `--allow-file-access-from-files`. All assets (WASM, model, images) are local;
  no image data leaves the device.

## Measurements

### Segmentation (SPEC-011)

- **Mean IoU: 0.385** over 16 synthetic faces (per-photo 0.196–0.536).
- Labels: agent-produced polygons traced by eye from coordinate-grid mouth
  crops via the labelling helper (see Disclosures).
- Per-stage timings (mean over 16): face ~700 ms (incl. first-run WASM init),
  ROI ~40 ms, seed ~600 ms, refine ~30 ms, matte ~180 ms, arches ~35 ms.
  Total pipeline ~1.3 s per image on 2 vCPU, CPU/WASM only. The seed stage
  dominates; the guided filter and Lab conversions are the hot spots.
- Quality gates fired as designed: TOO_BLURRY (warn) on 15/16 — the Laplacian
  threshold (60) appears miscalibrated for these synthetic images (measured
  27–50); TEETH_NOT_VISIBLE correctly did not fire. No blocking gates fired;
  all 16 faces produced outlines.
- Seed-only confidence ranged 0.33–0.74 (mean 0.56); 15/16 fell below the 0.75
  SAM-trigger threshold, i.e. the spec's fusion logic would request SAM on
  nearly every photo.

**Why IoU is low (honest assessment):** the seed-only colour model finds the
brightest tooth-like pixels but under-segments: it misses darker inter-tooth
regions and tooth edges, and the component filtering drops valid fragments.
Visual inspection of overlays shows the prediction is *plausibly located* on
the teeth but is a "core" rather than a full outline. Closing the gap to 0.88
requires the SAM refinement path (or a stronger seed), which was out of spike
scope per the task's SAM decision.

### Warp (SPEC-032 size, SPEC-033 spacing)

40 variants rendered (10 faces × size ±1, spacing ±1), rated by eye:

- **7/40 variants acceptable; 0/10 faces fully acceptable.**
- Size +1 (enlarge): 7/10 acceptable — teeth visibly larger, gum line
  preserved, plausible.
- Size −1 (shrink): 0/10 — systematic brown/pink colour artefacts on teeth;
  the shrink path reuses the gap-fill colour logic incorrectly.
- Spacing +1 (open): 0/10 — **critical bug:** black vertical lines rendered at
  every division boundary, extending across the mouth/chin. The inserted-gap
  fill (gum/cavity colour + grain) is producing black, likely a Lab→RGB or
  alpha bug in the NaN-sentinel path.
- Spacing −1 (close): 0/10 — **critical bug:** teeth collapse into a
  brown/pink blob; the monotone-map inversion fails when divisions compress.

The spacing warp (SPEC-033) does not work in this spike. The size warp
(SPEC-032) works in one direction only.

## Tuned parameters (with why)

| Parameter | Spec start | Spike value | Why |
|---|---|---|---|
| Seed sigmoid slopes (L*, a*, C*) | 0.25 / 0.35 / 0.20 | unchanged | Separation was adequate; the failure is coverage, not thresholding. |
| `seedFraction` block threshold | 0.03 | unchanged | Never falsely blocked; all 16 faces passed. |
| Blur gate threshold | 60 | unchanged (but flagged) | Fired warn on 15/16 synthetic images with measured variance 27–50; threshold likely needs recalibration on real photos, not tuned here to avoid overfitting synthetics. |
| Division prominence | 1.5 | unchanged | Produced 0–8 divisions; plausible counts on wide smiles. |
| Size scale | 1 + 0.12·s | unchanged | s=+1 visibly enlarges; the direction works. |

No parameter tuning could fix the warp bugs (they are implementation defects,
not calibration issues) or the seed-only coverage gap.

## Disclosures (read before citing any number)

1. **Synthetic faces only.** There are no real photos in this environment. All
   16 eval faces were generated; they are git-ignored (`eval/images/`).
2. **Labels are agent-produced.** Polygons were traced by the agent (me) by eye
   from coordinate-grid mouth crops using the labelling helper. The IoU is a
   **self-consistency signal**, not a real accuracy claim. A human labeller
   would produce different (likely tighter) polygons.
3. **Pair ratings are agent-produced.** Acceptable/unacceptable judgements were
   made by the agent viewing the renders. They are a plausibility signal only.
4. **The spec's gates must be re-run by the owner** with ≥ 30 real photos,
   human labels, and human pair ratings before any Phase 1 decision.
5. **16 photos, not 30.** The DoD asks for ≥ 30; the spike used 16 (the
   generated set). Even at n=30 the IoU gap (0.385 vs 0.88) is far too large
   for sample size to matter.

## Options (per halt conditions)

1. **Fix the warp bugs, then re-spike.** The spacing-warp black-line/collapse
   bugs and size-minus colour artefacts are implementation defects in
   `spike/src/pipeline/warp.ts`. A focused fix pass (gap-fill colour path,
   monotone inversion edge cases) could make SPEC-032/033 testable. Estimate:
   1–2 days.
2. **Attempt SAM refinement.** If the outline is the priority, wire SAM 2.1
   tiny via onnxruntime-web (needs a sourced model file) and re-measure. This
   is the spec's intended path for seed-only confidence < 0.75 (which was 15/16
   photos). Estimate: 2–4 days including model sourcing.
3. **Re-scope the spike.** If the product can tolerate a "core outline" rather
   than a full tooth outline, redefine the WP-00 bar (e.g. IoU ≥ 0.60 on
   seed-only) and re-gate. This needs owner intent input — do not do this
   unilaterally.
4. **Stop.** If teeth segmentation at 0.88 IoU is a hard product requirement
   and options 1–2 are not funded, WP-00 has answered: the seed-only approach
   is not feasible, and the warp needs rework. Do not proceed to Phase 1.

## Artefacts

- `eval/report.json` — per-photo IoU, mean IoU, timings, pair manifest.
- `eval/labels/*.json` — 16 agent-produced labels.
- `eval/ratings/ratings.json` — 40 pair ratings.
- `eval/pairs/` — 50 rendered images (10 originals + 40 variants).
- `spike/` — the spike implementation (not the app shell).

## Reproduction

```bash
cd spike
bun install
bun run eval   # builds, runs headless Chromium over file://, writes ../eval/report.json
```
