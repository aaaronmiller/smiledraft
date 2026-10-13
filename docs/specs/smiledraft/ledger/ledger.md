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

## 2026-10-12 — Build kickoff (Muse, this VM)
- Decision 0009: STRATA validator (create-new-project v2.1.0, new skill installed today replacing strata 2.0) run against docs/specs/smiledraft --trace. Result: 84/84 clauses trace to intent sections and user stories, all carry EVAL-IDs. Single violation is [eval-binding] missing eval manifest — BY DESIGN: the held-out store (smiledraft-evals-heldout.zip) was delivered separately to the owner/evaluator and agents are forbidden from seeking it. Not a build blocker; the WP-00 gate runs against the owner's store.
- Decision 0010: build starts at WP-00 per the build play. No real-face photo fixtures exist in this environment; the spike will use synthetic smiling faces (labelled synthetic-*.jpg per the banned-term/privacy rules) with agent-produced labels, disclosed as self-consistency signal only. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.

## 2026-10-12 — WP-00 spike start (Muse subagent, this VM)
- Decision 0011: WP-00 feasibility spike started on branch `spike/wp-00`. Serves SPEC-011 (automatic teeth outline), SPEC-032 (size inverse warp), SPEC-033 (spacing inverse warp). Approach: standalone Vite + TypeScript page under `spike/` (not the SvelteKit shell) implementing imaging-pipeline.md sections 2 (face analysis + quality gates), 3 (mouth ROI), 4 (colour seed), 5 (SAM refinement — seed-only confidence path first per spec 5.5), 6 (soft matte), 9 (inverse warp). Face landmarks via @mediapipe/tasks-vision FaceLandmarker (IMAGE mode, numFaces 4, blendshapes on); model file downloaded to git-ignored eval/models/. No real-face photos exist in this environment, so the eval set is 12-16 generated synthetic smiling faces (eval/images/, git-ignored) with agent-produced labels disclosed as a self-consistency signal only — NOT an accuracy claim. The spec's 0.88-mean-IoU-on-30-real-photos gate must be re-run by the owner with real fixtures. Real SAM 2.1 attempted only if seed-only mean IoU < ~0.80 and a model file can be sourced cleanly; otherwise seed-only is the spike finding. Privacy rule honoured: all inference local, no image data off-device; model files are static assets only.

## 2026-10-12 — WP-00 spike outcome: GATE FAILS (Muse subagent, this VM)
- Outcome 0012: WP-00 feasibility spike complete; the gate FAILS on measured evidence. Mean IoU 0.385 over 16 synthetic faces with agent-traced labels (gate requires ≥0.88 on ≥30 photos). Pair ratings: 7/40 variants acceptable, 0/10 faces fully acceptable (gate requires 10 pairs acceptable on ≥7). Findings: (1) Seed-only colour segmentation (spec §5.5) under-segments — plausible location but "core" not full outline; 15/16 photos fell below the 0.75 SAM-trigger threshold, so the spec's fusion logic would request SAM nearly always. Real SAM 2.1 was not attempted per the task's time-box decision. (2) Spacing warp (SPEC-033) critically broken: black vertical lines at division boundaries (gap-fill bug) and teeth collapse on close. (3) Size warp (SPEC-032) works for enlargement (7/10 acceptable) but shrink introduces colour artefacts. (4) Pipeline runs end-to-end at ~1.3 s/photo on 2 vCPU CPU/WASM; all 16 faces produced outlines, quality gates behaved. Full details, tuned parameters, disclosures, and options in docs/specs/smiledraft/spike-report.md. Per halt conditions: STOP — do not proceed to Phase 1. Options for owner: fix warp bugs and re-spike; attempt SAM refinement; re-scope the bar; or stop.
- Effect: spike-report.md written; eval/report.json, labels, ratings, and pairs committed under spike/wp-00. Standing updated to reflect the failed gate.

## 2026-10-12 — WP-00b kickoff: SAM 2.1 tiny path (owner chose option 2)
- Decision 0011: owner reviewed the WP-00 spike report (gate FAILED, mean IoU 0.385) and chose option 2 (wire SAM 2.1 tiny refinement, re-measure). Phase A: source community ONNX export, implement imaging-pipeline.md section 5 prompt generation + fusion tiers exactly, re-run eval. HALT if no working model after reasonable effort or mean IoU still < 0.75. Phase B (warp fixes) only if Phase A reaches IoU >= 0.75. No Phase 1 work regardless.
- Decision 0012: model sourced from SharpAI/sam2-hiera-tiny-onnx (community export): encoder.onnx 134MB (image [1,3,1024,1024] -> image_embed/high_res_feats), decoder.onnx 20.6MB (dynamic num_points). Verified by loading + running in onnxruntime — not trusted on filename alone. Files live in git-ignored eval/models/, never committed.

## 2026-10-12 — WP-00b outcome: SAM 2.1 tiny wired, gate still FAILS (HALT)
- Outcome 0013: SAM 2.1 tiny refinement implemented per imaging-pipeline.md §5 (SPEC-011) and measured. Mean IoU **0.415** on 16 synthetic faces (was 0.385 seed-only) — improvement of +0.030, far below the 0.75 Phase-A continuation bar and the 0.88 gate. HALT per WP-00b instructions; Phase B (warp fixes) NOT started.
- Model: SharpAI/sam2-hiera-tiny-onnx (community export). Encoder [1,3,1024,1024] → image_embed + high-res feats; decoder dynamic num_points → 3 masks + iou_predictions. Verified by loading + running (not trusted on filename). Files in git-ignored eval/models/.
- Implementation: spike/src/pipeline/sam-common.ts (pure prompt/fusion logic: box=bbox(M_open) dilated, k-means medoids on t>0.8 per arch, negatives=gum-above-upper-teeth/cavity/lip-corners, multimask select 0.5*IoU+0.5*pred_iou, fusion tiers 0.8/0.6); sam.ts (browser via onnxruntime-web 1.18.0); eval/sam-node.ts (Node via onnxruntime-node 1.18.0, used by the eval harness).
- Environment blocker: browser onnxruntime-web cannot run in this eval setup — 1.19+ ship only threaded WASM (needs SharedArrayBuffer, unavailable over file:// with crossOriginIsolated=false); 1.18.0's Emscripten loader fails opaquely over file://. Eval uses hybrid: browser for face/ROI/seed, Node for SAM encode/decode. Model, prompts, fusion identical; production will use onnxruntime-web over HTTPS with COOP/COEP.
- Timings (honest, CPU-only): SAM encode ~2.8-3.8s/image, decode ~0.1-0.3s/image (onnxruntime-node, 2 vCPU). Base64 transfer browser↔Node <1s (Playwright typed-array structured clone was ~100s — avoided).
- Fusion tiers observed: 0 accept (A≥0.8), 6 union (0.6≤A<0.8), 10 seed (A<0.6). Agreement A (IoU SAM vs seed) ranged 0.31-0.76. SAM masks diverge substantially from seeds; the small IoU gain suggests SAM finds slightly better boundaries but not the missing edge/inter-tooth regions.
- Dependency added: onnxruntime-web@1.18.0 (browser, pinned — 1.19+ lack non-threaded WASM) + onnxruntime-node@1.18.0 (dev, eval harness). Justification: SAM 2.1 tiny ONNX inference for the spec §5 promptable refinement path (WP-00b).

## 2026-10-12 — WP-00c: local-GPU test scripts for the owner's RTX 4050 (6GB)
- Decision 0014: owner has a 6GB RTX 4050 (laptop GPU) available; the segmentation-model decision now has a local-GPU test path. New `gpu-tests/` suite on branch `spike/wp-00c` (committed, untracked outputs git-ignored): `test_sam3.py` (SAM 3 via official Meta sam3 repo, text prompt, per-tooth instance union; gated HF + custom SAM License — not Apache/MIT), `test_sam21.py` (SAM 2.1 large via transformers, Apache-2.0 ungated; box modes `label` (oracle: separates prompt quality from model quality), `seed` (real refiner path from TS colour-seed masks), `manual`), `test_easyportrait.py` (EasyPortrait 8-class ONNX, teeth=class 7, free/private/10-minute control), plus `eval_common.py` (label rasterization, IoU, overlays, VRAM peak) and `SETUP.md`. Each writes masks + red overlays + summary.jsonl (n_instances, mean_score, iou, peak_vram_gb) and, where eval/labels/<stem>.json exists, IoU vs agent-produced labels (self-consistency signal only). Subagent review: added missing `accelerate` dependency (test_sam21.py uses device_map="auto"), git-ignored gpu-tests/out|models|.venv and __pycache__. Scripts are syntax-checked only — this VM has no GPU; first run on the 4050 is the real test. API uncertainties for the owner to confirm on first run: exact `build_sam3_image_model`/`Sam3Processor` signatures against the installed sam3 repo version; EasyPortrait class order and the exact ONNX filename in sadzip/EasyPortrait-ONNX (script fails loudly if wrong).
- Effect: no Phase 1 work; spike/wp-00 and main untouched. The model decision (fal SAM-3 API vs local SAM 3 vs EasyPortrait vs finetune) now has an empirical path on the owner's hardware before any commitment.

## 2026-10-12 — WP-00c kickoff: EasyPortrait face-parsing path (owner chose "best plan")
- Decision 0015: owner approved pushing forward with the best plan (EasyPortrait first, local-first). New branch `spike/wp-00c` from `spike/wp-00`. Test EasyPortrait FPN+ResNet50 face parsing (explicit TEETH class, unlike CelebAMask-HQ/BiSeNet) as the teeth segmenter. Model: community ONNX export `sadzip/EasyPortrait-ONNX` `fpn_resnet50_fp_512.onnx` (114MB), verified by loading + running (not trusted on filename). License: CC BY-SA 4.0 variant (upstream hukenovs/easyportrait) — private experiment use only, noted here. Files in git-ignored eval/models/, never committed. HALT after measurement; no further experiments unprompted; no Phase 1 work.

## 2026-10-12 — WP-00c outcome: EasyPortrait measured, gate still FAILS (HALT)
- Outcome 0016: EasyPortrait FPN+ResNet50 (face parsing, teeth=class 7 of 8) measured on the same 16 synthetic faces, same IoU metric vs agent-traced polygons. Mean IoU **0.615** (per-photo 0.382–0.696) vs 0.415 (SAM 2.1 tiny) and 0.385 (seed-only). HALT per WP-00c instructions; gate still fails (0.88 required).
- Implementation: spike/eval/easyportrait-run.py (standalone Python driver — PIL decode, PIL-BILINEAR resize to 512x512 square, RGB (x-mean)/std with EasyPortrait's own means/stds, NCHW float32; onnxruntime 1.31.0 CPU; argmax over 8 classes; teeth mask resized to full res with NEAREST; IoU ported from run.ts computeIou). Whole-image face parsing needs no browser/landmarks — eval ran fully outside Chromium.
- Timings (honest, CPU-only 2 vCPU): ~0.6–1.7 s/image inference (mean ~0.9 s); total pipeline well under 2 s/photo.
- Preprocessing verified against preposition17/ComfyUI-EasyPortrait easy_portrait.py: class order (background, skin, left brow, right brow, left eye, right eye, lips, teeth), BGR-read→RGB flip equivalent (driver decodes RGB directly), custom IMG_MEAN/IMG_STD (not ImageNet), square BILINEAR resize, NEAREST mask upsample.
- Notable: synthetic-11 is an outlier (0.382, only 3419 teeth px vs 8879–30427 elsewhere) — model under-segments that face; cause not diagnosed (no further experiments per halt).
- Correction to earlier research note: an unverified "teeth mIoU 0.8262" figure circulated in the model-options comparison; it was NOT found in the EasyPortrait paper or ONNX repo docs and must not be cited as fact.
- Previous wp-00b report preserved as eval/report-wp-00b.json; eval/report.json now carries spike=wp-00c. Commit on spike/wp-00c; main untouched; held-out evals never sought.

## 2026-10-12 — WP-00 warp defects fixed (SPEC-032/SPEC-033)
- Decision 0017: owner-directed warp bugfix pass on branch `spike/wp-00c` (independent of segmentation model choice). The three WP-00 warp defects from spike-report.md are implementation bugs in spike/src/pipeline/warp.ts, not model-dependent. Fixed all three with targeted changes; re-rendered 40 pairs; re-rated by eye.
- Outcome 0018: all three defects fixed. Pair ratings: **36/40 variants acceptable** (was 7/40), **7/10 faces fully acceptable** (was 0/10) — meets the ≥7/10 target. Changes to warp.ts:
  - Bug 1 (spacing-open black chin stripes): root cause was `biteY` falling back to ROI height `h` when `arch.bite` is null (single-arch smile). This extended the arch influence region to the ROI bottom (stripes painted down the chin) and corrupted `measureGaps` (sampled below teeth). Fix: per-column teeth-bottom from alpha (`colBottom`), scanning down from the gum line and stopping at the first sustained alpha gap (inter-arch space) so undetected lower teeth are not pulled into the upper warp. Also gated inserted-gap fill on `mOpen` per SPEC 9.4.
  - Bug 2 (spacing-close brown blob collapse): the closing forward map `F(u) = u - sign(u)*c*closed(u)` folds when `c*gapW > du`, breaking the binary-search inversion. Fix: enforce monotonicity with a minimum positive slope clamp (`du*0.2`) after grid construction — folds iron into mild local compression instead of collapse. Combined with the Bug 1 fix (realistic gap widths from correct `measureGaps`), teeth no longer collapse.
  - Bug 3 (size-minus brown/pink artifacts): the shrink path reused the gap-fill vertical gum→cavity blend at full brightness for revealed areas, painting pink/brown halos. Fix: revealed areas now sample the source image directly (the source already contains real mouth interior at those locations) instead of synthesising a flat fill.
- Remaining (documented, not fixed — deeper than focused fix): spacing-open gaps bleed through on wide-open both-arch mouths (synthetic-07, 08); spacing-close pink blob on braces (synthetic-05). These involve arch-interaction and complex segmentation (braces), beyond the 1–2 day estimate.
- Verification: 40 pairs re-rendered via new `spike/eval/render-pairs.ts` (pairs-only; does not touch report.json, preserving wp-00c EasyPortrait results). Ratings updated in eval/ratings/ratings.json with by-eye plausibility signal (synthetic faces only).
- Commits reference SPEC-032/SPEC-033. Branch `spike/wp-00c`; main and `spike/wp-00` untouched; held-out evals never sought.

## 2026-10-13 — WP-00e kickoff: extend eval set to 32 faces (SPEC-011)
- Decision 0019: extend the WP-00 eval set from 16 to 32 synthetic faces on branch `spike/wp-00e` (from `spike/wp-00c` tip `1e83b3a`). The original 16 faces' generation method is not recorded anywhere in the repo (ledger/spike-report say only "generated"), so the 16 new faces (synthetic-17..32.jpg) were generated with the media image pipeline as 1600x1600 synthetic portraits, deliberately adding diversity the old set lacks: wider/open-mouth smiles (17, 21, 28, 32), more braces (18 metal, 19 ceramic 3/4-angle, 27 metal 3/4-angle), varied lighting (21 dim warm, 24/28 bright sun, 25 low-key, 29 blue-tinted, 31 backlit, 32 harsh overhead), 3/4 angles (19, 27, 30), older faces (20, 26, 31), partial visibility (23 teeth peeking, 29 sliver), gaps (20, 22 diastema), crooked lower teeth (30), denture-like teeth (26). All marked `"synthetic": true` plus `"extension": "wp-00e"`. Labels traced by eye from PIL-generated coordinate-grid mouth crops (40px step, absolute 1600-space coords; spike/eval/mk-grid-crops.py), same polygon convention as the original set (upper: left corner -> gum edge -> right corner -> bite edge; lower: left corner -> bite edge -> right corner -> gum edge), 8–24 points/arch; brackets included in the tooth band on braces faces. Every new label verified with a polygon-overlay render (spike/eval/verify-labels-wp00e.py); two traces corrected (27 upper top edge was riding the lip; 30 polygons misplaced on the 3/4 view).

## 2026-10-13 — WP-00e outcome: EasyPortrait on 32 faces, mean IoU 0.546 (SPEC-011)
- Outcome 0020: re-ran the EasyPortrait baseline (same driver code — spike/eval/easyportrait-run-wp00e.py is a copy of easyportrait-run.py with spike=wp-00e; same model easyportrait-fpn-fp-512.onnx, same preprocessing) on all 32 faces. Extended-set mean IoU **0.546** over 32 labelled photos; old-16 recomputed **0.615** (reproduces wp-00c exactly — driver/metric unchanged); new-16 mean **0.477**. eval/report.json now carries spike=wp-00e with per-photo entries for all 32 (old and new comparable); previous wp-00c report preserved as eval/report-wp-00c.json.
- New-face per-photo IoU: 17: 0.432, 18: 0.537, 19: 0.683, 20: 0.389, 21: 0.368, 22: 0.639, 23: 0.282, 24: 0.627, 25: 0.636, 26: 0.598, 27: 0.325, 28: 0.456, 29: 0.374, 30: 0.274, 31: 0.612, 32: 0.403.
- Reading: model ranking unchanged — EasyPortrait still best single model (0.546 on 32 vs 0.415 SAM-tiny / 0.385 seed-only on 16), but the harder new cases pull the mean down 0.069. Lowest new scores cluster on wide-open laughs (17/21/28/32: 0.37–0.46), 3/4-angle braces/crooked teeth (27: 0.325, 30: 0.274), and partial-visibility slivers (23: 0.282, 29: 0.374) — cases where the tooth-band boundary is genuinely ambiguous (tongue shadow, brackets, foreshortening) and where by-eye label precision is lowest. Braces per se are not the driver (18: 0.537, 19: 0.683). Gate still FAILS (0.546 vs 0.88 required). All numbers remain self-consistency signal (synthetic faces + agent labels), NOT real-world accuracy.
- Label-quality self-assessment: new labels are first-pass by-eye traces (±10–15px) with one overlay-verification pass — consistent with the original set's precision. Weakest: 29 (tiny sliver, boundary guesswork), 26 lower (thin low-contrast band, flagged in label notes), 23 (lip-covered gum line). Braces faces include brackets in the band — if the model classifies brackets as non-teeth, IoU is depressed by label convention, not just model error.
- Housekeeping: eval/images/ and eval/models/ stay git-ignored; the 16 new images live on disk only (shared physical dir with the main tree — other axes' drivers will also glob them). Labels, reports, driver copy, labelling helpers, and ledger committed on spike/wp-00e; main, spike/wp-00, spike/wp-00b, spike/wp-00c, spike/wp-00d untouched. Held-out evals never sought.

## 2026-10-13 — WP-00j kickoff: Light HQ-SAM ONNX export spike (SPEC-011)
- Decision 0021: test Light HQ-SAM (ViT-Tiny, `sam_hq_vit_tiny.pth` from lkeab/hq-sam) as a promptable refinement backbone on a new branch `spike/wp-00j` (from `spike/wp-00i` tip `0322804`). HQ-SAM was trained for high-quality boundaries on HQSeg-44K — exactly our failure mode — and the SAMRefiner appendix shows it beating SAM inside the same refinement framework (DAVIS-585 IoU 90.6 vs 87.7). Time-boxed research spike, no training/finetuning; answer YES/NO on ONNX export + CPU refinement, 2-3 face smoke test, commit export script or exact failure log + verdict doc. Never seek held-out evals; work only in the wp00j worktree; weights git-ignored (code/docs/ledger only).

## 2026-10-13 — WP-00j outcome: export works, refinement gives no gain — DROP (SPEC-011)
- Outcome 0022: export WORKS; refinement gives NO IoU gain — drop Light HQ-SAM as refinement backbone.
- Checkpoint: `sam_hq_vit_tiny.pth` (lkeab/hq-sam, 42.5 MB) downloaded to git-ignored eval/models/; loads into SysCV/sam-hq `build_sam_vit_t` with all state-dict keys matched (10.58M params). Code fetched file-by-file via GitHub raw (the full repo clone stalled on a 30MB+ pack). Environment notes: HF hub library choked on the VM's authenticated proxy URL (httpx2 invalid-port parse bug) — curl worked; venv torchvision C-extension broken (nms op missing), so timm/torchvision imports needed a minimal inference-only stub (DropPath/to_2tuple/trunc_normal_, resize/to_pil_image/batched_nms) — unused at inference, documented in the export script.
- Export: two ONNX models, opset 17, numeric verification PASS vs torch (max abs diff 2.5e-05 encoder, 1.8e-05 decoder, tol 1e-4). `hqsam-tiny-encoder.onnx` (1,3,1024,1024) -> image_embeddings (1,256,64,64) + interm (1,160,64,64), ~28 MB. `hqsam-tiny-decoder.onnx` (embeddings + image_pe + sparse (1,10,256) + dense + interm) -> masks (1,1,256,256) + iou_pred (1,1), ~18 MB. multimask_output=False / hq_token_only=False baked in; sparse fixed at 10 tokens (1 box = 2 + 8 points, -1 not-a-point padding) after the new torch.onnx dynamo exporter rejected dynamic_axes; prompt encoding + image_pe stay in torch. Models in git-ignored eval/models/ (weights + .onnx.data never committed).
- Smoke test (3 faces, EasyPortrait coarse -> CEBox/crop -> HQ-SAM box+4pos+4neg EDT/NMS point refinement, no mask prompt): synthetic-01: 0.6363 -> 0.5625 (-0.074); synthetic-05 (braces): 0.6642 -> 0.6482 (-0.016); synthetic-11 (EasyPortrait outlier): 0.3823 -> 0.3912 (+0.009). Mean delta ~-0.027. Eye-check overlays confirmed masks land on teeth (no prompt bug); predicted IoU wildly overconfident (0.77-0.97 vs actual 0.39-0.65). Timings CPU 2-vCPU: encoder ~2-3 s, decoder ~0.5-0.7 s/face.
- Reading: same mechanism as WP-00h's SAM 2.1 tiny finding (~zero gain): our gap is not boundary quality — the coarse mask misclassifies whole regions (lips/gum in, teeth out); refinement can only sharpen what prompts already localize. Two backbones, two recipes, same conclusion. Full detail in docs/specs/smiledraft/wp-00j-hqsam-verdict.md.
- Effect: spike/eval/hqsam-export.py + spike/eval/hqsam-smoke.py committed on spike/wp-00j; verdict doc committed; .gitignore gained .venv-wp00j/; standing updated. Main and all other spike branches untouched; held-out evals never sought.
