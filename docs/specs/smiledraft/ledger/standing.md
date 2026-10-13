---
date: 2026-10-13 00:30:00 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Muse Spark
model: muse-spark
tags: [smiledraft, standing, continuity, strata]
---

# Standing

## Where this is
SmileDraft is a complete specification pack in STRATA 2.1 form. The WP-00
feasibility spike has been built and measured on branch `spike/wp-00`, and the
segmentation gate **FAILS** (ledger outcome 0012). The three WP-00 warp defects
(SPEC-032/SPEC-033) have now been fixed on branch `spike/wp-00c` (ledger
outcome 0018): 36/40 variants acceptable, 7/10 faces fully acceptable (was
7/40, 0/10). There is still no application shell; Phase 1 must not start
until the owner decides among the options in the spike report.

## Last decisions that matter
- 0002: teeth finding is layered and gated; the gate is mean intersection-over-union of at least 0.88 on 30 or more photos.
- 0009/0010: build kickoff; WP-00 uses synthetic faces with agent-produced labels (self-consistency signal only); the 0.88 gate must be re-run by the owner on real photos.
- 0011: WP-00 spike started (SPEC-011 outline, SPEC-032 size warp, SPEC-033 spacing warp); seed-only SAM path first.
- 0012: WP-00 outcome — GATE FAILS. Measured: mean IoU 0.385 (16 synthetic faces, agent labels) vs 0.88 required; 0/10 faces fully acceptable on before/after pairs vs ≥7 required. Seed-only segmentation under-segments; spacing warp critically broken (black division lines, collapse on close); size warp works for enlargement only. Full findings in docs/specs/smiledraft/spike-report.md.
- 0013: WP-00b outcome — SAM 2.1 tiny wired per imaging-pipeline.md §5, GATE STILL FAILS. Measured: mean IoU 0.415 (was 0.385) vs 0.75 Phase-A bar and 0.88 gate. HALT; Phase B (warp fixes) not started. 0/16 masks hit the accept tier (A≥0.8). Browser onnxruntime-web blocked by missing SharedArrayBuffer over file://; eval used Node backend (identical model/prompts/fusion).
- 0015/0016: WP-00c outcome — EasyPortrait FPN+ResNet50 face parsing (explicit TEETH class) measured on branch `spike/wp-00c`, GATE STILL FAILS. Measured: mean IoU 0.615 (per-photo 0.382–0.696) vs 0.415 (SAM tiny) and 0.385 (seed-only). Best single-model result so far; whole-image face parsing, no browser needed, ~0.9 s/image CPU. Previous wp-00b report preserved as eval/report-wp-00b.json. HALT per instructions; no further experiments unprompted.
- 0017/0018: WP-00 warp defects fixed (SPEC-032/SPEC-033) on `spike/wp-00c`. Root causes: (1) `biteY` fell back to ROI height when `arch.bite` null → chin stripes + corrupt gap measurement; fixed with alpha-derived per-column teeth bottom. (2) Closing map folded (`c*gapW > du`) breaking inversion; fixed with monotone clamp. (3) Shrink reused gap-fill blend for revealed areas; fixed by sampling source directly. Result: 36/40 variants acceptable, 7/10 faces fully acceptable (meets ≥7/10 target). Remaining: spacing artifacts on braces and wide-open both-arch mouths (documented, deeper fix).
- 0019/0020: WP-00e outcome — eval set extended to 32 synthetic faces (16 new, media-generated; diversity: wide smiles, 3 braces faces, varied lighting/angles/ages, gaps, partial visibility). EasyPortrait re-run on all 32: mean IoU **0.546** (old-16 recomputed 0.615 — exact reproduction; new-16 0.477). Model ranking unchanged (still best single model); gate still fails vs 0.88. All numbers remain self-consistency signal only (synthetic faces + agent labels).
- 0021/0022: WP-00k outcome — 2-fold CV of cheap domain adaptation on the 32 synthetic faces (branch `spike/wp-00k`): freeze ResNet50 backbone, finetune segmentation head only (4.97M params), heavy augmentation, wp-00d loss recipe, teeth targets from polygons + self-distilled other classes, synthetic faces only. Train A→held-out B: 0.4772→**0.5326** (+0.0554), sustained, 15/16 faces improved. Train B→held-out A: +0.019 at ep2 then degrades below baseline (label-noise overfit). Combined held-out +0.028–0.037 vs zero-shot 0.5462. Verdict: adaptation works but is LOW-YIELD for the 0.88 gate — best held-out numbers (0.53/0.63) are still ~0.3 short. Do NOT scale synthetic labeling as the gate strategy; PARK the validated recipe for real owner labels, don't kill it.

## Not yet decided
- Final prosthesis material and manufacturer (intent section 12, item 1).
- Whether the public deployment includes restyle on an operator-paid key (intent section 12, item 2).
- The working name (intent section 12, item 3).
- **Owner decision after WP-00b:** SAM path measured +0.030 IoU (0.415 vs 0.385) — still far from the bar. Options: (a) try stronger SAM prompts / larger SAM model, (b) re-scope the gate with owner intent input, (c) stop. Warp fixes are now done (0018) independent of the segmentation decision.
- **Owner decision after WP-00c (2026-10-12 ~22:40 PDT):** owner said "push, and move forward with the best plan." WP-00c measured EasyPortrait at mean IoU 0.615 — best single-model result, still below 0.88. Next candidate per the model-options comparison: SAM 3 (local on owner's 6GB RTX 4050, or fal API at $0.005/image), then labeled-data finetuning as the only clear path past 0.88. Awaiting owner direction on which to attempt next.

## Next
Owner reviews the WP-00c outcome and warp-fix results. Do not start Phase 1 or the application shell until the WP-00 gate passes on a re-run. The warp is now in good shape for the chosen segmentation model to plug into. The 32-face extended set (branch `spike/wp-00e`, report spike=wp-00e) is the current baseline for any future model comparison — new models should be measured against all 32, not just the original 16. WP-00k measured cheap domain adaptation (branch `spike/wp-00k`, report spike=wp-00k): a real but low-yield lever (+0.03–0.06 held-out), parked until real owner labels exist — do not scale synthetic labeling as the gate strategy.

## Substrate note
Declared S3. Context is intuition-based because the ledger holds no outcomes from built software. Many decisions are pre-locked; see substrate.md. The spike adds the first measured outcomes (0012), all on synthetic faces with agent-produced labels — not real-user evidence.
