---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, imaging, segmentation, warp, color-science, webgl2, algorithms]
---
# SmileDraft: Imaging Pipeline Specification

This document specifies how teeth are found and how the dials change them. Parameter values are starting defaults to be tuned in Phase 0 against the evaluation set; each tunable lives in `src/lib/config/imaging.ts` with the name used here.

## 0. Overview

```
photo ──> 1 ingest ──> 2 face analysis ──> 3 mouth ROI
                              │                 │
                              v                 v
                       quality gates      4 colour seed ──> 5 SAM refinement ──> 6 soft matte
                                                                                    │
                                    7 arch split <──────────────────────────────────┘
                                         │
                                    8 tooth divisions
                                         │
              settings ──> 9 inverse warp ──> 10 colour model ──> 11 composite ──> preview / export
```

Coordinate conventions: `(x, y)` in original image pixels, origin top left. The ROI is the mouth bounding box padded by `ROI_PAD = 0.35` of mouth width on each side. Arch space `(u, v)`: `u` runs along the arch, 0 at the facial midline, negative toward the patient's right (viewer's left), unit = mouth width; `v` runs from the gum line (`v = 0`) to the bite line (`v = 1`) for each arch.

## 1. Ingest

1. Decode with `createImageBitmap(blob, { imageOrientation: 'from-image' })`. On failure, sniff the file signature; if HEIC/HEIF (`ftypheic`, `ftypheix`, `ftypmif1`, `ftypmsf1`), decode with `heic-to` in a worker.
2. Keep the original upright bitmap for export. Create the analysis image (long edge `ANALYSIS_EDGE = 1536`) and the preview image (long edge `min(2048, viewport long edge x devicePixelRatio)`).
3. Colour handling: assume sRGB. If the image carries a Display P3 profile (common on iPhone), draw into a canvas with `colorSpace: 'display-p3'` where supported and convert to sRGB for analysis so Lab values are comparable. Record the source colour space on the PhotoRecord.
4. Reject only when decode fails or the image is smaller than 480 px on the long edge.

## 2. Face Analysis and Quality Gates

Face Landmarker options: `runningMode: 'IMAGE'`, `numFaces: 4`, `outputFaceBlendshapes: true`, `outputFacialTransformationMatrixes: true`, `minFaceDetectionConfidence: 0.5`.

Landmarks used (MediaPipe 468/478 mesh indices):
- Inner lip ring (mouth opening), in order: 78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95.
- Outer lip ring (for lip protection band): 61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146.
- Mouth corners: 78 (right inner), 308 (left inner). Mouth width `W = |p308 - p78|`.
- Midline: points 168 (between eyes), 1 (nose tip), 0 (upper lip centre), 17 (lower lip centre), 152 (chin). Fit a line through 168, 1 and 152 by least squares; this is the facial midline used for symmetry. Points 13 and 14 give the dental midline estimate inside the mouth.

Head pose: Euler angles from the transformation matrix.

Quality gates (block = cannot proceed automatically; warn = proceed with a notice):

| Code | Rule | Severity |
|------|------|----------|
| NO_FACE | zero faces | block |
| MULTIPLE_FACES | more than one face with box area over 20% of the largest | warn, ask which face (tap) |
| MOUTH_CLOSED | inner-lip ring area under `0.04 x W^2` | block |
| TEETH_NOT_VISIBLE | after step 4, seed pixel count under 3% of mouth-opening area | block |
| HEAD_TURNED | abs(yaw) over 25 deg or abs(pitch) over 25 deg | warn over 15, block over 25 |
| TOO_DARK | median L* in mouth ROI under 25 | warn |
| TOO_BRIGHT | over 8% of ROI pixels at 255 in any channel | warn |
| TOO_BLURRY | variance of Laplacian of ROI luminance under `BLUR_MIN = 60` (scaled to 1536 px analysis) | warn |
| MOUTH_TOO_SMALL | W under 120 px in the original | block if under 80, else warn |

Roll is not a gate: it is corrected by working in a rotated ROI (step 3).

Landmark accuracy at the inner lip is good but not pixel-exact, especially with wide-open smiles and thick lips. The ring is used as a constraint with a tolerance band (`RING_DILATE = 0.015 x W`), never as the final edge.

## 3. Mouth ROI

1. Rotate the analysis image about the mouth centre by minus roll so the mouth is level (bilinear). All later analysis runs in this levelled ROI; results are rotated back for rendering.
2. Crop the ROI with `ROI_PAD`, resample so that `W` maps to `ROI_MOUTH_PX = 512` px (upsample small faces, downsample large ones). Record the affine transform ROI to original.
3. Rasterise the inner-lip ring into `M_open` (binary), and the band between inner and outer rings into `M_lip`.

## 4. Colour Seed

Purpose: a zero-click first guess at teeth, and the source of automatic prompts for step 5.

1. Convert ROI to CIELAB (D65) on the CPU (float32).
2. Inside `M_open dilated by RING_DILATE`:
   - Cavity candidates: `L* < L_CAV` where `L_CAV` is the 15th percentile of L* in `M_open`, capped at 35.
   - Gum and tongue candidates: `a* > A_GUM` where `A_GUM = max(14, median(a*) + 1.0 x MAD(a*))`.
   - Lip candidates: pixels in `M_lip`, plus any pixel with `a* > A_GUM` connected to `M_lip`.
3. Toothness score per pixel:
   `t = sigmoid(k_L (L* - L_T)) x sigmoid(k_a (A_T - a*)) x sigmoid(k_C (C_T - C*))`,
   with `L_T` = Otsu threshold of L* over `M_open`, `A_T = A_GUM - 4`, `C_T` = 70th percentile of chroma inside `M_open` plus 6, `k_L = 0.25`, `k_a = 0.35`, `k_C = 0.2`.
   Rationale: teeth and prostheses are lighter and lower in redness than gums, tongue and lips; shadowed posterior teeth are less light but still low in redness, so the redness term carries them.
4. Seed mask: `t > 0.5`, minus cavity and gum candidates, then morphological open (radius 2 px), close (radius 4 px), fill holes under 0.5% of ROI area, keep connected components with area over 0.3% of `M_open` area that intersect the central 70% of the mouth width.
5. Output: `seed`, `t` map, and statistics (mean Lab of seed, Lab of gum, Lab of cavity) reused for fill and colour steps.

Special cases:
- Full-arch prostheses with pink gingival portions: the pink is captured as gum by the redness term, which is correct (the dials change teeth; gum tint is separate).
- Metal or gold restorations: high chroma, low redness; they fail the chroma term and are left out; the user can add them with a tap.
- Lipstick: handled because lips are excluded by `M_lip` and redness.

## 5. Promptable Refinement (SAM 2.1 tiny)

Run when the segment worker is ready. Policy: on WebGPU always; on WASM only if seed confidence (below) is under 0.75 or when the user first taps.

1. Encode the ROI once (1024 px input as the model expects; letterboxed).
2. Prompts generated automatically:
   - Box: bounding box of `M_open` dilated by `RING_DILATE`.
   - Positive points: run k-means (k = 2 to 6 by mouth width, evenly spread along x) on seed pixels with `t > 0.8`; use cluster medoids. For two arches, generate points per arch.
   - Negative points: up to 4 points: medoid of gum candidates above the upper teeth, medoid of cavity candidates, two points in `M_lip` at the mouth corners.
3. Decode with multimask output; choose the mask maximising `0.5 x IoU(mask, seed) + 0.5 x predicted_iou`.
4. Fusion: `alpha_hard = SAM_mask AND (M_open dilated)`; then agreement `A = IoU(SAM_mask, seed)`.
   - If `A >= 0.8`: accept SAM, source `auto+refined`, confidence `0.6 + 0.4 x A`.
   - If `0.6 <= A < 0.8`: take the union of SAM and seed restricted to `t > 0.35`, confidence 0.6, show the review prompt.
   - If `A < 0.6`: keep the seed, confidence 0.4, show the review prompt with both options previewable.
5. Seed-only confidence (no SAM): `0.5 x compactness + 0.5 x fraction of seed with t > 0.8`, where compactness is seed area divided by its convex hull area.

Tap-to-fix (SPEC-020) reuses the cached embedding: accumulate user points (label 1 for add, 0 for remove) with the automatic ones, pass the current mask as `maskInput` (low-resolution logits), decode, re-fuse with `M_open`. Target latency under 150 ms on WebGPU, under 800 ms on WASM.

## 6. Soft Matte

1. Guided filter (He, Sun and Tang) with the ROI luminance as guide, radius `GF_R = 0.006 x ROI width` (about 4 px at 512 px mouth width), epsilon `1e-3`, applied to `alpha_hard`.
2. Clamp: alpha is forced to 0 outside `M_open` dilated by 1 px; inside `M_lip` the alpha is multiplied by a 2 px falloff so lips are never tinted.
3. Store as 8-bit alpha at ROI resolution; upsample to preview and export resolution on the GPU with bilinear filtering plus a 1-pass joint bilateral upsample against the full-resolution luminance for crisp edges.

## 7. Arch Split

1. Column scan: for each x in the mouth width, take the alpha column and find teeth runs. A dark gap (cavity) between two runs gives the occlusal gap; contact without a gap is found as the row with the strongest horizontal edge (vertical gradient of L*) within the middle 60% of the run.
2. Fit the bite curve as a quadratic `y = a x^2 + b x + c` with RANSAC (inlier threshold 2% of W), constrained to `a >= 0` for upper incisal edges (smile arc follows the lower lip) but not forced.
3. Pixels above the bite curve belong to the upper arch, below to the lower arch. If the lower run is absent in over 70% of columns, there is one arch only (common in smiles).
4. Gum curves: the top edge of the upper arch alpha (upper gum line) and the bottom edge of the lower arch alpha, each fitted with RANSAC quadratics. Where the gum line is hidden by the lip, use the inner-lip ring as the gum curve for that segment (teeth continue behind the lip).

## 8. Tooth Divisions

1. Rectify each arch into a strip: for each `u` sample the curve between gum and bite at 64 rows. Strip width `N_u = 512`.
2. Column profile `P(u)`: mean of L* over the middle 60% of rows, minus a smoothed version (Gaussian sigma 6 px) to remove shading; also the mean horizontal gradient magnitude `G(u)`.
3. Division score `D(u) = -P(u) + 0.6 x normalised G(u)`; local maxima with prominence over `DIV_PROM = 1.5` L* units are candidates.
4. Priors: central incisors meet at the dental midline (u near 0, from landmarks 13 and 14, corrected toward the strongest candidate within 4% of W). Expected apparent widths from the midline outward, as a fraction of the central incisor width: lateral 0.75, canine 0.6, first premolar 0.5, second premolar 0.45 (apparent widths shrink with arch curvature in a frontal view). Use dynamic programming to choose the division sequence on each side that maximises summed `D(u)` minus a penalty for deviation from the prior widths.
5. Gap width per division: run length of cavity-dark columns (L* under `L_CAV + 8`) centred on the division.
6. Confidence per division: normalised prominence times prior agreement. Divisions beyond the second premolar are not needed for spacing and are omitted.

Prostheses note: full-arch prostheses often have very even colour and shallow embrasures, so `P(u)` is weak; the prior carries more weight automatically because prominence is low. Division dragging (SPEC-023) is the correction path.

## 9. Geometry: Inverse Warp for Size and Spacing

Rendering uses inverse mapping: for each output pixel inside the arch region of influence, compute where to sample the original. Everything is evaluated per arch in `(u, v)`.

### 9.1 Size
Dial value `s` in [-1, 1]. Default mapping `scale = 1 + 0.12 x s` (range 0.88 to 1.12; beyond this teeth stop looking like the same person's). Advanced `width` and `length` override the horizontal and vertical scale separately, range 0.8 to 1.2.
- Vertical: anchor at the gum line `v = 0`. Output `v_out` samples source `v_src = v_out / scale_len`.
- Horizontal: anchor at the midline `u = 0`. Output `u_out` samples `u_src = u_out / scale_wid`.
- Lower arch mirrors the vertical anchor (gum at the bottom).

### 9.2 Spacing
Dial value `g` in [-1, 1].
- Closing (`g < 0`): each measured gap shrinks by `|g| x gapWidth`; teeth shift toward the midline by the cumulative closed amount of gaps between them and the midline. Clamp so no tooth crosses a neighbour.
- Opening (`g > 0`): insert a gap of `g x GAP_MAX` at every division, where `GAP_MAX = 0.012 x W` at the central division, scaled per division by the local apparent tooth width ratio (foreshortening). Teeth shift outward by the cumulative inserted amount.
- Implementation: build a 1D monotone piecewise-linear map `u_src = f(u_out)` per arch on the CPU (at most 12 segments per side), upload as a small texture (`R32F`, 512 texels); inserted gaps map to a sentinel meaning "background".

### 9.3 Composition of geometry
`(u_src, v_src) = (f(u_out / scale_wid), v_out / scale_len)` then convert back to ROI `(x, y)` with the arch strip mapping (stored as two `RG32F` lookup textures, arch-to-image and image-to-arch, built on the CPU at analysis time).

### 9.4 What the warp may never do
- Sample from outside the source teeth alpha into the teeth region (prevents smearing lips into teeth): sampled alpha gates the result.
- Draw outside the mouth opening: output alpha is multiplied by `M_open` (lips occlude teeth). This is what makes size increases look natural: teeth disappear behind the lips exactly where real teeth would.
- Alter pixels outside the ROI: the shader returns the original pixel when outside the ROI.

### 9.5 Mouth-interior fill
Where the output is not covered by warped teeth but is inside `M_open` and was teeth in the original (revealed area), synthesise:
1. Base colour: vertical blend between the gum Lab (near the gum line) and the cavity Lab (deeper), using `v` (upper arch: gum at top; revealed area near the bite line becomes cavity dark).
2. Embrasure shading for inserted gaps: cavity colour with a soft vertical gradient (lighter near the gum, darker toward the bite), width-tapered (triangular embrasure toward the bite edge), feathered 1 px.
3. Grain: add Gaussian noise matched to the image's estimated noise (median absolute deviation of the high-pass luminance in the ROI) so fills are not smoother than the photo.
4. Blur seam: a 2 px feather where fill meets existing pixels.
Stretch: replace with a learned inpainting model (LaMa-class, ONNX) if Phase 0 reviews show fills are noticeable.

## 10. Colour Model

### 10.1 Working space
Shaders convert sRGB to linear, linear to XYZ (D65), XYZ to CIELAB; adjustments happen in CIELAB (to share meaning with shade guides), then convert back. Constants and matrices are shared between the GPU shaders and the CPU shade engine; a unit test asserts both produce the same Lab for 1,000 random colours within 0.05.

### 10.2 Base and detail decomposition
Teeth are not one colour: they have shading (posterior teeth darker), gradients (cervical more chromatic, incisal more translucent), texture and highlights. To change colour without flattening:
1. Base layer `B`: edge-aware blur of Lab inside the teeth alpha (normalised convolution: blur `alpha x Lab` and `alpha`, divide; Gaussian sigma 0.04 x W). Computed once per outline on the CPU, uploaded as a texture.
2. Detail `D = Lab - B`.
3. Shading factor `S = B.L / Lmax_base` where `Lmax_base` is the 95th percentile of `B.L` (how much a pixel is in shadow).
4. Adjust the base, keep the detail: `Lab_out = adjust(B) + D x detailGain`.

### 10.3 Whiteness
Dial value `w` in [-1, 1].
- Target for the base mean: `L_target = L_mean + w x (w > 0 ? (L_MAX_W - L_mean) : (L_mean - L_MIN_W))`, with `L_MAX_W = 88` and `L_MIN_W = 62` (bounded by the bleach and darkest shade-guide ranges).
- `b*` (yellowness) moves toward `B_TARGET_W = 4` when whitening (scaled by `w`), toward `b_mean + 8` when darkening.
- `a*` moves toward `A_TARGET_W = 0` when whitening, scaled by `0.6 x w`.
- Per pixel: `ΔL_pixel = (L_target - L_mean) x S` so shadowed teeth whiten proportionally and keep their depth; `Δb` and `Δa` apply uniformly to the base.
- Highlight protection: if `L_out > 97`, compress with a soft knee so highlights stay highlights, not flat patches.
- Detail gain: `1 - 0.15 x max(w, 0)` (whiter prostheses are smoother), floored at 0.85.

### 10.4 Advanced colour controls
- Hue: rotate `(a*, b*)` of the base by `hueDeg`.
- Saturation: scale base chroma by `1 + saturation`.
- Brightness: add `brightness x 10` to base L (shown on the whiteness dial, SPEC-061).
- Contrast: scale `D.L` by `1 + 0.5 x contrast`.
- Translucency: in the incisal fifth of each arch (`v > 0.8`), blend the base toward a translucent tone (`L - 6`, `a* - 1`, `b* - 6`) by `translucency x smoothstep(0.8, 1.0, v)`; mimics the bluish incisal edge of natural enamel and layered ceramics.
- Warmth: in the cervical third (`v < 0.33`), add `warmth x 6` to `b*` and `warmth x 2` to `a*`, smoothstep-faded.
- Gloss: boost pixels whose detail `D.L` exceeds the 98th percentile by `gloss x 6` L units (specular lift).
- Gum tint: requires a gum mask (gum candidates from step 4 that are adjacent to the gum curve and inside `M_open`); applies hue, saturation and lightness shifts in LCh to those pixels only.

### 10.5 Shade target
When a shade tab is selected, the whiteness target is replaced: `Lab_target_base_mean = estimate(tab)`, where `estimate` depends on the calibration tier (shade-calibration.md section 4). The whiteness dial displays the tab name; moving the dial clears the target.

## 11. Composite and Output

Exactness rule: when every setting is neutral, the renderer short-circuits and returns the source pixels (no colour-space round trip), because an sRGB to Lab to sRGB round trip on the GPU is not bit-exact. The same short-circuit applies per pixel when the pixel's alpha and fill flags are both zero, which also guarantees SPEC-031 and SPEC-082 outside the mouth.

Colour space: analysis runs in sRGB; export renders in the source colour space where the browser supports wide-gamut canvases (Display P3), converting adjusted pixels back from sRGB to P3 so unchanged pixels are copied untouched and changed pixels stay consistent.

`out = mix(original, adjusted, alpha_out)` where `alpha_out` is the warped soft alpha clamped by `M_open`, then a light-wrap pass (0.5 px blend of lip colour onto the teeth edge where teeth meet lips) to avoid cut-out edges. Grain is added only where pixels were synthesised (fill) or where `detailGain < 1` lost noise.

Preview renders at preview resolution. Export renders the same shaders at full resolution in the export worker, tiling the ROI only (outside the ROI the original bytes are copied), which keeps memory low even for 48 MP photos.

## 12. Performance Budget (mid-range phone)

| Stage | Budget | Notes |
|-------|--------|-------|
| Decode and resize | 400 ms | HEIC via WASM up to 1.5 s |
| Face landmarks | 150 ms | GPU delegate; CPU 400 ms |
| Colour seed and statistics | 120 ms | worker, 512 px mouth |
| SAM encode | 900 ms WebGPU, 4 s WASM | skipped on WASM when seed is confident |
| SAM decode | 60 ms WebGPU, 500 ms WASM | per tap |
| Matte, arches, divisions, base layer | 200 ms | worker |
| Dial frame | under 16 ms | single draw of three passes over ROI-sized region |

## 13. Failure Handling Summary

| Situation | Behaviour |
|-----------|-----------|
| Landmarks fail but a face is visible | Offer "Mark my teeth myself": one tap on the teeth gives a SAM decode with that point plus a box around a default mouth-sized square at the tap; then normal fix tools |
| SAM unavailable | Seed-only outline; tap-to-fix uses colour flood fill bounded by `M_open` (or by a user-drawn rough loop when landmarks failed) |
| Only lower teeth visible | Single lower arch; upper dials apply to it |
| Very gappy natural teeth | Spacing closing uses measured gaps; opening limited so total width change stays under 6% |
| Braces, aligners, retainers | Detected as teeth with reduced confidence; review prompt explains that appliances may be recoloured |
| Strong colour cast | Warn TOO_WARM or TOO_COOL only when shade features are active; dials still work relatively |
| Mirrored selfie | Detected from capture metadata or asked once (SPEC-104); image is never flipped, only left and right labels change |
| Moustache over the upper lip | Inner-lip ring from landmarks still bounds the opening; hair is excluded by the colour seed (low lightness, not tooth-like) |
| Low lip line hides growth | Size still applies; SPEC-103 explanation shown once |
| Division confidence too low | Spacing control disabled with reason (SPEC-033); mean division confidence under 0.45 or fewer than two divisions per side |
| WebGL2 unavailable | CPU renderer in a worker using the same math (slower, preview capped at 1024 px) per SPEC-211 |

## 14. Evaluation Fixtures

- `eval/labels/*.json`: polygon or RLE outlines per photo, arch labels, division positions.
- `eval/run.ts`: runs the pipeline headless in Playwright (Chromium with WebGPU flags and WebKit) and writes `eval/report.json` with IoU, boundary F-score, division error, timings.
- Images are never committed; `eval/images/` is git-ignored. Sources: the helper's own consented photos, family photos with consent, licensed stock, and synthetic faces generated for testing (labelled as synthetic in the report so they do not dominate metrics).
