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

## 2026-10-13 — WP-00d kickoff: finetune EasyPortrait on labeled teeth data (owner: "Fine tune further and push it")
- Decision 0019: owner directed finetuning to beat the 0.615 EasyPortrait baseline and push toward the 0.88 bar. New branch `spike/wp-00d` from `spike/wp-00c`. Plan: finetune the verified FPN+ResNet50 face-parsing model on EasyPortrait v1 labeled data (teeth-heavy subset), then re-measure on the same 16 synthetic faces + agent labels.
- Data (verified, not trusted): EasyPortrait v1 public set via HuggingFace mirror `gofixyourself/EasyPortrait` (20k images; annotations.zip 235MB downloaded and inspected: 20,000 masks). License: CC BY-SA 4.0 variant (upstream hukenovs/easyportrait) — private experiment use only. IMPORTANT correction found during verification: v1 annotation masks carry 9 classes (0-8), not 8 — mapping is 0 BACKGROUND, 1 PERSON, 2 SKIN, 3 LEFT_BROW, 4 RIGHT_BROW, 5 LEFT_EYE, 6 RIGHT_EYE, 7 LIPS, 8 TEETH. The face-parsing model uses 8 classes (PERSON dropped); training targets map annotation->model as [0,0,1,2,3,4,5,6,7]. An earlier ranking pass mistakenly ranked by class 7 (lips); killed and re-run ranking by class 8 (teeth).
- Training approach: convert verified fpn_resnet50_fp_512.onnx -> PyTorch via onnx2torch (avoids mmseg/mmvc dependency hell and keeps exact verified weights); finetune with class-weighted CE + teeth Dice, AdamW. Feasibility probe (20 steps) first; if full-model finetuning extrapolates beyond ~24h on 2 vCPU CPU, drop to frozen-backbone or smaller architecture per instructions. Images fetched selectively from train.zip (19.5GB) via HTTP Range requests (ZIP64-aware) — only teeth-heavy stems downloaded.
- Environment notes: /tmp is 512M tmpfs (pip must use TMPDIR=/home/hatch/.tmp); download.pytorch.org blocked via proxy — torch installed from PyPI (CPU wheels). No GPU on this VM; training runs on CPU in background as authorized.
- HALT conditions: no labeled data obtainable (not the case — verified), training diverges/infeasible, or eval done. No Phase 1 work. Held-out evals never sought.

## 2026-10-13 — WP-00d: conversion verified, feasibility probe passed
- Decision 0020: ONNX->PyTorch via onnx2torch (with a local Resize-18 registration patch; Resize-18's only delta is `antialias`, default 0, and this model's Resize nodes use mode=nearest/nearest_mode=floor which the v11/v13 converter handles exactly). Conversion verified NUMERICALLY against onnxruntime on synthetic-01: max abs logit diff 9.4e-05, mean 6.5e-06, argmax agreement 100%. The torch model is the verified model, not an approximation.
- Feasibility probe (20 steps, batch 2, full 28.5M params, 2 vCPU CPU): median 6.5s/step, loss 0.0629 -> 0.0221 smoothly decreasing, no divergence. Extrapolation: ~610 steps/epoch on 1219 images = ~1.1h/epoch. Full-model finetuning is CPU-feasible (2-3 epochs ≈ 2.2-3.3h, well under the 24h bar) — no need to drop to a smaller architecture or freeze the backbone.
- Training set: top 1019 teeth-visible train images (annot class 8 frac > 0.0005) + 200 teeth-negative images = 1219 pairs; images fetched selectively from the 19.5GB train.zip via HTTP Range (bash/curl driver after urllib proved flaky through the proxy; direct CDN URL used). Teeth is rare: only 80/14000 train images have teeth frac > 0.005.
- Loss: class-weighted CE (teeth x4) + 0.5 * teeth Dice; AdamW lr=1e-4; preprocessing identical to the eval driver (EasyPortrait mean/std, 512 BILINEAR/NEAREST).

## 2026-10-13 — WP-00d warmup eval: 0.6212 (baseline 0.6152)
- Warmup: 3 epochs on 157 top-teeth images (annot class 8 frac > ~0.004), batch 2, from the verified converted model. Eval via torch (ft_eval.py), same 16 synthetic faces + agent labels, same IoU metric.
- Result: mean IoU 0.6212 vs 0.6152 baseline (+0.006). Small but positive; direction confirmed. synthetic-11 (prior outlier at 0.382) improved to 0.476. No regressions beyond noise on other faces.
- Disclosure: synthetic faces + agent-traced polygons — self-consistency signal, not a real accuracy claim.
- Next: full training run on the complete 1219-image teeth-heavy set (download in progress), initialized from the warmup checkpoint.

## 2026-10-13 — WP-00d incident: working tree switched to spike/wp-00g, training killed
- At ~11:21 UTC the working tree was switched from spike/wp-00d to spike/wp-00g (another agent's branch; branches wp-00e/f/g/h exist — parallel WP-00 experiments). Untracked files in spike/finetune/ (venv, training data) were deleted. Committed code (83a062a) survived in spike/wp-00d; checkpoints in eval/models/ survived (ep1 10:36, ep2 11:21).
- Main training (3 epochs on 866 images) was killed during epoch 3. Epochs 1-2 completed and checkpointed. The ep2 checkpoint (2 epochs, 866 images, init from warmup) is available for eval.
- Switched back to spike/wp-00d. Rebuilding venv to eval the ep2 checkpoint. Training data must be re-downloaded if further training is needed.

## 2026-10-13 — WP-00d main training outcome: 0.6128 (BELOW warmup 0.6212)
- Main training: 2 epochs on 866 images (top 2500 teeth-ranked, init from warmup), batch 2, same loss/optimizer. Completed epochs 1-2; epoch 3 killed by branch switch incident.
- Eval (ft_eval.py, torch, 16 synthetic faces): mean IoU 0.6128 vs warmup 0.6212 vs baseline 0.6152. The larger dataset HURT performance (-0.008 vs warmup, -0.002 vs baseline).
- Interpretation: quality > quantity. The warmup's 157 images were the highest teeth-fraction examples (cleanest signal); the 866-image set includes lower-fraction/noisier examples that degraded the model. Possible overfitting to videoconferencing distribution vs synthetic faces.
- Disclosure: synthetic faces + agent labels — self-consistency signal only.
- Next: eval the ep1 checkpoint (less training = less overfitting?); consider training only on top-K teeth images.

## 2026-10-13 — WP-00d ep1 outcome: 0.6312 (best so far, +0.016 over baseline)
- Main ep1 (1 epoch, 866 images, init from warmup): mean IoU 0.6312 vs baseline 0.6152 (+0.016). This is the best WP-00d result.
- Ep2 dropped to 0.6128 — clear overfitting with more epochs. The optimal finetuning is brief (1 epoch); longer training hurts synthetic-face generalization.
- Summary of WP-00d IoU (16 synthetic faces, agent labels):
  - Baseline (wp-00c, no finetune): 0.6152
  - Warmup (3ep, 157 top-teeth images): 0.6212 (+0.006)
  - Main ep1 (1ep, 866 images, from warmup): 0.6312 (+0.016) ← BEST
  - Main ep2 (2ep, 866 images): 0.6128 (-0.002)
- Disclosure: synthetic faces + agent labels — self-consistency signal only, not real accuracy. Still far from 0.88 gate.
- HALT per instructions: eval is done. No Phase 1.

## 2026-10-13 — OWNER DECISION: WP-00 gate resolved — pair-rating 10/10 accepted as the product gate
- Aaron reviewed the iteration-loop verdict (11 axes, wp-00d..wp-00m): the 0.88 IoU bar is unmeasurable — inter-annotator agreement on our own labels is 0.462 (0.596 easy faces), models at 0.55–0.63 are at the human ceiling, and no published system reaches 0.85+ on teeth-in-smile photos.
- Decision: 10/10 pair-rating is acceptable as the product gate. IoU demoted to a relative metric (track deltas, not an absolute bar). Phase 1 is UNBLOCKED.
- Directive: proceed with other improvement tasks and begin addressing the stretch goals (stretch-goals.md, recommended order: S-01, S-06/S-07, S-13/S-14, S-15, S-03/S-12, ...) iteratively until instructed to cease.
- SPEC-011 (gate) disposition: closed by owner waiver, not by measurement. Recorded here per standing gates.
