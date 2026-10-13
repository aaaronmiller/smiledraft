# src/lib/shade — colour math (WP-03)

Pure colour-science library supporting SPEC-031 (whiteness in CIELAB) and
SPEC-070 (shade-library matching via CIEDE2000). Zero runtime dependencies,
no network calls, no I/O — safe to run in a worker.

## Files

| File | What |
|---|---|
| `color-constants.ts` | **Single source of truth** for every conversion constant (sRGB transfer, XYZ matrices, D65 white, Lab epsilon/kappa, DE2000 kL/kC/kH). |
| `color.ts` | sRGB ⇄ linear RGB ⇄ XYZ (D65) ⇄ CIELAB, plus CIEDE2000. Strict TS. |
| `color.glsl` | GLSL ES 3.00 versions of the conversions, **generated** from `color-constants.ts` — never hand-edited. |
| `scripts/gen-color-glsl.ts` | The generator (`bun run gen:glsl`). |

## Constant-sharing approach

imaging-pipeline.md §10.1 requires the CPU shade engine and the GPU shaders
to use identical constants. Duplicated literals drift, so:

1. Constants live exactly once in `color-constants.ts`.
2. `bun run gen:glsl` renders them into `color.glsl` (identical literals).
3. `glsl-parity.test.ts` fails the build if the checked-in GLSL differs from
   generator output — parity is enforced, not assumed.
4. `gpu-agreement.test.ts` runs the generated GLSL on headless SwiftShader
   and asserts CPU-vs-GPU Lab agreement within 0.05 on 1000 colours
   (measured 2026-10-13: worst Δ = 0.000086).

Precision note: literals are identical; the GPU evaluates in float32 vs the
CPU's float64, hence the small measured delta above.

## Rules

- Per shade-calibration.md §5: conversions only. **Never add shade-tab Lab
  values here** — shade libraries (with cited sources) are WP-13's job.
- `srgbToLab` / `labToSrgb` are the pipeline working-space conversions (§10.1).
- `ciede2000` is validated against the 34 Sharma/Wu/Dalal (2005) reference
  pairs to 1e-4 (`__tests__/fixtures/sharma-pairs.ts`, source cited in-file).
