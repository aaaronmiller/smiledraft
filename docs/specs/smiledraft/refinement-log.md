---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, refinement, review, edge-cases, traceability, agentic-development]
---
# SmileDraft: Refinement Log

Identifier note: entries below were written when requirements used FR and NFR numbers. They have been remapped to SPEC numbers (see traceability.md section 4).

Three review passes were run over the first complete draft (v1.0.0). Each pass used a different lens so that it found different problems. Every change below was applied to the documents; version numbers moved from 1.0.0 to 1.3.0 on the documents that changed.

## Pass 1 (v1.1.0): Adversarial edge cases

Lens: "What will break on a real photo of a real older man on a real phone?"

| # | Finding | Change |
|---|---------|--------|
| 1 | Spacing on prostheses with uniform colour may produce warped teeth when divisions are guesses | SPEC-033 now disables Spacing with a reason and a "mark tooth edges" path below a confidence threshold; pipeline section 13 defines the threshold |
| 2 | Hold-to-compare excludes people who cannot press and hold | SPEC-040 adds a "Show original" toggle and keyboard-operable split divider |
| 3 | Undo after a dial drag could take dozens of steps | SPEC-038 defines one gesture as one undo step; design Dial contract states when entries commit |
| 4 | Sending a full-face card may feel invasive | SPEC-051 adds a mouth-only card; US-28 added |
| 5 | Wide-gamut iPhone photos would shift colour on export | SPEC-050 preserves colour space; pipeline section 11 describes the P3 path |
| 6 | Neutral dials could not be bit-exact because of GPU colour round trips | Pipeline section 11 adds a neutral short-circuit and a per-pixel short-circuit outside the mouth |
| 7 | Re-encoding the original on import wastes time and quality for 48 MP files | PhotoRecord stores the file as provided; metadata stripping happens only at export |
| 8 | Shared family computers keep the photo | SPEC-094 and US-27 add a session-only mode |
| 9 | 34 MB optional download on a metered phone connection | SPEC-095 asks first when data saving is signalled |
| 10 | Size growth hidden behind a low lip line looks like a broken dial | SPEC-103 explains it once and suggests the split view |
| 11 | Mirrored selfies swap left and right in clinician views | SPEC-104 asks once; pipeline never flips the image |
| 12 | Moustache, missing WebGL2 and low lip line not covered in failure table | Pipeline section 13 extended |

## Pass 2 (v1.2.0): Traceability and consistency

Lens: "Could an agent implement every requirement from these documents alone, without contradictions?"

| # | Finding | Change |
|---|---------|--------|
| 1 | Automated check found six requirements not assigned to any work package and three not addressed in design documents | Assigned in tasks.md (WP-01, WP-05, WP-15); design UX section now covers SPEC-100, SPEC-210, SPEC-243 |
| 2 | No story-to-requirement-to-work-package view | Added traceability.md; WP-15 adds a `bun run trace` CI script so the mapping stays true |
| 3 | Design tokens in design.md differed from the mockup | design.md section 6.2 now carries the exact mockup token table; mockup declared the source of truth |
| 4 | Mockup loads its font from a third-party CDN, which would leak visitor addresses and break offline use | Design requires self-hosting through Fontsource |
| 5 | Download budget asserted but not itemised | Itemised budget added to design section 7.1, including the risk if the int8 encoder is needed |
| 6 | Every clause verified to have an acceptance line (script) | No change needed |

## Pass 3 (v1.3.0): Current agentic development practice and platform opportunities

Lens: "Is this pack set up for how coding agents actually work now, and does it use the platform fully?"

| # | Finding | Change |
|---|---------|--------|
| 1 | WASM fallback for segmentation would be single-threaded without cross-origin isolation | Design section 8.1.1 adds COOP and COEP (credentialless) headers and an end-to-end check for `crossOriginIsolated` |
| 2 | CSP was described but not specified | Full header set added so the agent does not guess |
| 3 | Privacy test was loosely defined | Design 10.2 now specifies request routing with allowlist and body checks |
| 4 | Agents read different instruction files | `CLAUDE.md` importing `AGENTS.md` specified in tasks.md repository automation |
| 5 | Verification relied on agent discipline alone | Pre-commit hooks, CI eval thresholds with pull request comments, and a pull request template requiring screenshots and eval diffs |
| 6 | No definition of ready for work packages, risking parallel agents starting on unmerged contracts | Added to tasks.md |
| 7 | AGENTS.md already required empirical verification with screenshots, matching the pattern teams report working with browser-driving agent tools | Kept |

## Pass 4 (v2.0.0): STRATA 2.1 migration

Lens: "Does the pack separate what must be true from how it is built, and can the builder grade its own work?"

| # | Finding | Change |
|---|---------|--------|
| 1 | Requirements and design shared one vocabulary; the validator found no technology tokens in requirements but the structure did not enforce it | spec.md replaces requirements.md; intent.md restructured to twelve sections; separation checked by the validator |
| 2 | Acceptance lines were visible to the builder with no held-out check | Every clause carries an eval tag; the manifest (84 evaluations, fixture sets T, H, A, F, D, L, P) is stored outside the pack |
| 3 | Non-functional clauses had no acceptance lines | Each now has an Eval line in spec.md and a held-out evaluation |
| 4 | No record of why decisions were taken, so a restart would re-derive from diffs | Ledger seeded with the project history; standing.md added |
| 5 | The stack decisions were pre-locked without saying so | substrate.md declares S3 and lists pre-locked and live-resolved decisions |
| 6 | Tasks were the only build instructions | Plays added (scaffold, build, commit, deploy) that read from intent and context instead of naming targets |
| 7 | Two identifier families (FR, NFR) | One family; old identifiers mapped in traceability.md |

## Not changed, deliberately

- Generative restyle remains a stretch with strict compositing; making it core would break the privacy principle and the "looks like me" outcome.
- No fine-tuned segmentation model in the core; the Phase 0 gate decides whether it is needed.
- Shade Lab values are not included in this pack. Section 5 of shade-calibration.md requires cited sources, and inventing plausible numbers would be worse than shipping ordering only.
