# Segment worker (WP-06)

Teeth outline with soft edges: SPEC-011 (outline), SPEC-014 (confidence +
review prompt), SPEC-220 (nothing leaves the device).

## Pipeline

```
analysis bitmap (WP-04) + vision seed (WP-05)
  -> segment-worker.ts (Web Worker, off the UI thread)
     1. read RGB            (OffscreenCanvas)
     2. preprocess          (easyportrait.ts: bilinear resize to 512^2,
                             per-channel normalise, NCHW float32)
     3. run weights         (session.ts: onnxruntime-web,
                             WebGPU preferred, WASM fallback)
     4. teeth outline       (easyportrait.ts: argmax, class 7 of 8,
                             nearest-neighbour upscale)
     5. fuse with seed      (fusion.ts: imaging-pipeline.md section 5 tiers)
     6. soft matte          (matte.ts: guided filter, section 6)
  -> SegmentResult { alpha, teethBox, source, confidence,
                     reviewRequired, agreement, timings }
```

## Pinned weights

`easyportrait.ts` `MODEL_CARD` pins the measured file:

- file: `easyportrait-fpn-fp-512.onnx`
- sha256: `cc5e9ce11c8e51b00b2975ba24c560b82d298d428b8c4ee4d15e9d005d567d15`
- revision id: `easyportrait-fpn-fp-512@cc5e9ce1`

Measured in the WP-00 spikes: mean IoU 0.615 on 16 faces / 0.546 on 32
(relative metric, decision 0022). The file lives in git-ignored
`eval/models/`; `bun run gen:ort` (postinstall) copies it to git-ignored
`static/models/` for same-origin serving, and copies the onnxruntime-web
WASM assets to git-ignored `static/ort/`. Neither is ever committed.

Swapping the weights later is a contained change: replace the card
(filename, sha256, class index, normalisation, input size). The worker,
fusion and matte code do not change.

## Fusion tiers (section 5, weights + seed)

`hard = weights AND (M_open dilated by RING_DILATE)`; `A = IoU(hard, seed)`:

| Agreement      | Source                                          | Confidence    | Review |
| -------------- | ----------------------------------------------- | ------------- | ------ |
| A >= 0.8       | `refined`                                       | 0.6 + 0.4 x A | no     |
| 0.6 <= A < 0.8 | `combined` (union, seed restricted to t > 0.35) | 0.6           | yes    |
| A < 0.6        | `seed` (still mouth-constrained)                | 0.4           | yes    |
| no seed        | `weights-only`                                  | compactness   | yes    |

## Privacy

The only network request the worker makes is the same-origin weights fetch
(`/models/...`); `assertSameOriginModelUrl` refuses anything else and the
SHA-256 pin is verified after download. Covered by
`tests/unit/segment/privacy.test.ts` and `tests/e2e/segment.spec.ts`.

## Browser requirements

The threaded WASM build needs `SharedArrayBuffer`, so the dev server sends
`Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp` (vite.config.ts). Production
serving must send the same headers. Without them the worker falls back to
the non-threaded WASM build automatically.

## Eval

`bun run eval:segment` runs the pinned weights over the synthetic eval faces
(Node, onnxruntime-node) with the shipped preprocessing code and writes
`eval/report-segment.json` (per-photo IoU + decode latency). The fusion
tiers need the WP-05 seed, so the reported IoU is the weights-only path;
re-measure once WP-05 lands.
