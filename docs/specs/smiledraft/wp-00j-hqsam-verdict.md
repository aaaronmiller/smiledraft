# WP-00j verdict: Light HQ-SAM (ViT-Tiny) ONNX export + smoke test

Date: 2026-10-13. Branch: `spike/wp-00j`. Serves SPEC-011. Eval-side only, no training.
All IoUs are self-consistency signal (synthetic faces + agent-traced labels), not accuracy claims.
Held-out evals never sought.

## Verdict: YES, export works — NO, do not adopt as refinement backbone

**Export: works.** `sam_hq_vit_tiny.pth` (lkeab/hq-sam, 42.5 MB, all state-dict keys matched
into SysCV/sam-hq `build_sam_vit_t`) exports to two ONNX models that run on CPU via
onnxruntime 1.31.0:

| model | in | out | size | torch-vs-ONNX max abs diff |
|---|---|---|---|---|
| `hqsam-tiny-encoder.onnx` | (1,3,1024,1024) | image_embeddings (1,256,64,64), interm (1,160,64,64) | 27.8 MB (+1 MB graph) | 2.5e-05 PASS |
| `hqsam-tiny-decoder.onnx` | embeddings + image_pe + sparse (1,10,256) + dense + interm | masks (1,1,256,256), iou_pred (1,1) | 18 MB | 1.8e-05 PASS |

(multimask_output=False, hq_token_only=False baked in; sparse fixed at 10 tokens =
1 box (2) + 8 points, padded with -1 not-a-point; prompt encoding stays in torch —
PromptEncoder is tiny and image_pe is a fixed constant.)

**Smoke test: no IoU gain.** EasyPortrait coarse teeth mask → CEBox/crop → HQ-SAM
box+point refinement (4 farthest-inside + 4 farthest-outside EDT/NMS points, no mask
prompt), 3 faces:

| face | coarse IoU | HQ-refined IoU | Δ | HQ predicted IoU |
|---|---|---|---|---|
| synthetic-01 | 0.6363 | 0.5625 | −0.074 | 0.9536 |
| synthetic-05 (braces) | 0.6642 | 0.6482 | −0.016 | 0.9721 |
| synthetic-11 (EasyPortrait outlier) | 0.3823 | 0.3912 | +0.009 | 0.7688 |

Mean Δ ≈ −0.027. Eye-check overlays confirmed the masks land on the teeth (no prompt
bug); refinement trims boundaries slightly but loses tooth mass. Predicted IoU is
wildly overconfident (0.77–0.97 vs actual 0.39–0.65).

Timings (2-vCPU CPU): encoder ~2–3 s, decoder ~0.5–0.7 s per face — viable for a
local pipeline, but irrelevant given zero gain.

## Why this fails (same mechanism as WP-00h)

HQ-SAM was trained for high-quality *boundaries* on HQSeg-44K — exactly where
SAM 2.1 tiny already produced correct masks. Our gap is not boundary quality: the
coarse EasyPortrait mask misses whole tooth regions / includes lip and gum (face-11:
only 3419 teeth px). Promptable refinement can only sharpen what the prompts already
localize; it cannot recover a misclassified band. Two independent backbones (SAM 2.1
tiny in WP-00h, HQ-SAM here) and two recipes now agree: refinement ≈ zero gain.

## Recommendation: DROP Light HQ-SAM as refinement backbone

The export path is real and reusable (script + models committed/documented), but the
accuracy answer is no. The remaining lever is still the coarse segmenter itself —
SAM 3 / labeled-data finetune per the owner's earlier direction — not boundary
refinement. Do not spend more refinement-axis effort (mask-prompt variants, cascaded
passes) on this line.

## Reproduce

Models live in git-ignored `eval/models/` (never committed): `sam_hq_vit_tiny.pth`,
`hqsam-tiny-encoder.onnx[.data]`, `hqsam-tiny-decoder.onnx[.data]`.

```bash
.venv-wp00j/bin/python spike/eval/hqsam-export.py   # export + numeric verify
.venv-wp00j/bin/python spike/eval/hqsam-smoke.py [faces...]  # 3-face smoke, prints JSON
```

Env deps: `SAMHQ_CODE` (SysCV/sam-hq `segment_anything` package) and `TIMM_STUB`
(minimal stub for 3 timm functions + torchvision imports — the VM's torchvision
C-extension is broken and unused here) default to `/tmp/samhq_code`, `/tmp/timm_stub`.
