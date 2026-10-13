---
date: 2026-10-12 22:30:00 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, standing, continuity, strata]
---

# Standing

## Where this is
SmileDraft is a complete specification pack in STRATA 2.1 form. The WP-00
feasibility spike has been built and measured on branch `spike/wp-00`, and the
gate **FAILS** (ledger outcome 0012). There is still no application shell; per
the halt conditions, Phase 1 must not start until the owner decides among the
options in the spike report.

## Last decisions that matter
- 0002: teeth finding is layered and gated; the gate is mean intersection-over-union of at least 0.88 on 30 or more photos.
- 0009/0010: build kickoff; WP-00 uses synthetic faces with agent-produced labels (self-consistency signal only); the 0.88 gate must be re-run by the owner on real photos.
- 0011: WP-00 spike started (SPEC-011 outline, SPEC-032 size warp, SPEC-033 spacing warp); seed-only SAM path first.
- 0012: WP-00 outcome — GATE FAILS. Measured: mean IoU 0.385 (16 synthetic faces, agent labels) vs 0.88 required; 0/10 faces fully acceptable on before/after pairs vs ≥7 required. Seed-only segmentation under-segments; spacing warp critically broken (black division lines, collapse on close); size warp works for enlargement only. Full findings in docs/specs/smiledraft/spike-report.md.
- 0013: WP-00b outcome — SAM 2.1 tiny wired per imaging-pipeline.md §5, GATE STILL FAILS. Measured: mean IoU 0.415 (was 0.385) vs 0.75 Phase-A bar and 0.88 gate. HALT; Phase B (warp fixes) not started. 0/16 masks hit the accept tier (A≥0.8). Browser onnxruntime-web blocked by missing SharedArrayBuffer over file://; eval used Node backend (identical model/prompts/fusion).
- 0015/0016: WP-00c outcome — EasyPortrait FPN+ResNet50 face parsing (explicit TEETH class) measured on branch `spike/wp-00c`, GATE STILL FAILS. Measured: mean IoU 0.615 (per-photo 0.382–0.696) vs 0.415 (SAM tiny) and 0.385 (seed-only). Best single-model result so far; whole-image face parsing, no browser needed, ~0.9 s/image CPU. Previous wp-00b report preserved as eval/report-wp-00b.json. HALT per instructions; no further experiments unprompted.

## Not yet decided
- Final prosthesis material and manufacturer (intent section 12, item 1).
- Whether the public deployment includes restyle on an operator-paid key (intent section 12, item 2).
- The working name (intent section 12, item 3).
- **Owner decision after WP-00b:** SAM path measured +0.030 IoU (0.415 vs 0.385) — still far from the bar. Options: (a) try stronger SAM prompts / larger SAM model, (b) re-scope the gate with owner intent input, (c) stop. Warp fixes (Phase B) were gated on IoU ≥ 0.75 and did not proceed.
- **Owner decision after WP-00c (2026-10-12 ~22:40 PDT):** owner said "push, and move forward with the best plan." WP-00c measured EasyPortrait at mean IoU 0.615 — best single-model result, still below 0.88. Next candidate per the model-options comparison: SAM 3 (local on owner's 6GB RTX 4050, or fal API at $0.005/image), then labeled-data finetuning as the only clear path past 0.88. Awaiting owner direction on which to attempt next.

## Next
Owner reviews the WP-00b outcome. Do not start Phase 1 or the application shell until the WP-00 gate passes on a re-run. Do not start Phase B warp fixes without owner direction (the 0.75 precondition was not met).

## Substrate note
Declared S3. Context is intuition-based because the ledger holds no outcomes from built software. Many decisions are pre-locked; see substrate.md. The spike adds the first measured outcomes (0012), all on synthetic faces with agent-produced labels — not real-user evidence.
