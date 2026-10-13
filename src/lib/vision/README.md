# Vision worker (WP-05)

Implements imaging-pipeline.md sections 2 (face analysis + quality gates),
3 (mouth ROI), 4 (colour seed), 7 (arch split) and 8 (tooth divisions).
SPEC-010, SPEC-012, SPEC-013, SPEC-014, SPEC-015, SPEC-016.

## Layout

| File            | Contents                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`      | `QualityCode`, `VisionResult`, `DetectionReveal`, `VisionBlockedError`                                                    |
| `landmarks.ts`  | MediaPipe mesh index sets (inner/outer lip rings, midline)                                                                |
| `face.ts`       | Face Landmarker loading, detection, geometry, face-stage gates                                                            |
| `roi.ts`        | Levelled mouth ROI, `mOpen`/`mLip`, ROI<->image transforms                                                                |
| `lab.ts`        | Batch sRGB->CIELAB (shared constants with the shade engine), stats                                                        |
| `morph.ts`      | Binary morphology, polygon rasterization, convex hull                                                                     |
| `seed.ts`       | Colour seed (toothness, cavity/gum candidates), `teethNotVisible`                                                         |
| `gates.ts`      | ROI-stage gates: `TOO_DARK`, `TOO_BRIGHT`, `TOO_BLURRY`                                                                   |
| `arches.ts`     | Arch split (bite/gum curves) and tooth divisions with priors; luminance fallbacks for seed under-segmentation (see below) |
| `confidence.ts` | Seed-only confidence (pipeline section 5.5), review decision                                                              |
| `reveal.ts`     | Detection-reveal frames for the S-01 explainer                                                                            |
| `pipeline.ts`   | `runVision` orchestrator with progress callbacks                                                                          |
| `actions.ts`    | `analysePhoto`: analysing -> review                                                                                       | error wiring |

Tunables live in `src/lib/config/imaging.ts` with the names the pipeline
document uses. The Lab conversion reuses the constant values from
`src/lib/shade/color-constants.ts` (WP-03 single source of truth).

## Arch split: luminance fallbacks (SPEC-012)

The colour seed systematically under-segments darker lower teeth (spike
report: "failure is coverage, not thresholding"). The column scan in
`splitArches` therefore gains two luminance-based fallbacks that do not
change any tuned seed parameter:

1. **Merged arches**: a tall single run hiding a strong internal luminance
   edge (gradient > 7 L* in the middle 60%) is split at that edge.
2. **Missing lower band**: below a single run, a dark valley followed by a
   distinct bright bump — a ridge with a real decline after it, so a mere
   brightening toward the lip does not count — marks the bite line.

Eval (32 synthetic faces): 24/29 arch labels correct (82.8%; 3 blocked by
design). The 5 misses are edge cases (thin/dark lower bands, one lip
false positive). WP-06's SAM-refined outline is expected to close this.

## Model files (git-ignored, required at runtime)

The Face Landmarker runs fully on-device. Two git-ignored static assets
must be present for `runVision` to work; they are never committed:

- `static/models/face_landmarker.task` — the landmark bundle
  (3.7 MB). Copy from `eval/models/face_landmarker.task`.
- `static/vision-wasm/vision_wasm_internal.{js,wasm}` — the tasks-vision
  WASM runtime (SIMD build). Copy from
  `node_modules/@mediapipe/tasks-vision/wasm/`.

Both are same-origin static assets, so the SPEC-220 privacy guarantee
holds: no image data leaves the device. Production deploys must include
these files.

## Design notes

- Geometry and every quality gate are pure functions of typed arrays, so
  each `QualityCode` has unit tests that run without the model
  (`__tests__/quality-codes.test.ts`).
- The delegate preference is GPU with CPU fallback; the eval harness
  forces CPU for determinism on machines without a GPU.
- `MOUTH_TOO_SMALL` is measured in original-image px (pipeline section 2),
  so `runVision` takes the original dimensions.
- The review prompt fires when the seed-only outline confidence is under
  0.6 or the mean division confidence is under 0.45 (SPEC-014).
- `MULTIPLE_FACES` is a warning: the pipeline proceeds with the largest
  face and records the notice. Tap-to-choose belongs to the review/fix
  work packages.
- New dependency: `@mediapipe/tasks-vision` — the pipeline spec mandates
  MediaPipe Face Landmarker for the 478-point face mesh; no platform API
  provides facial landmarks.
