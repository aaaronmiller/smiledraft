---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, readme, spec-pack, handoff, smile-preview, dental]
---
# SmileDraft Spec Pack

Build-ready design files for SmileDraft: a private, in-browser tool that finds the teeth in a smiling photo and lets the user change whiteness, size and spacing with three dials, then save a picture for their dentist. This pack contains specifications only; no application code.

## Contents

| File | Purpose |
|------|---------|
| `AGENTS.md` and `CLAUDE.md` | Instructions for the coding agent: standing gates, read order, rules, commands, verification (`CLAUDE.md` imports `AGENTS.md`) |
| `docs/specs/smiledraft/intent.md` | Human layer: goal, constraints, quality expectations, success and failure conditions, personas, 28 user stories, scope, prior art, open questions |
| `docs/specs/smiledraft/spec.md` | Human layer: 84 clauses (SPEC-xxx) in technology-free language, each with a public Eval line, an intent trace and a held-out evaluation tag |
| `docs/specs/smiledraft/context.md` | Derived layer: 28 decisions (CTX-xxx) indexing the design, each citing intent and clauses |
| `docs/specs/smiledraft/design.md` | Derived: architecture, stack, data model, components, contracts, hosting, security, phases, tests |
| `docs/specs/smiledraft/imaging-pipeline.md` | Derived: face analysis, teeth finding, refinement, matting, arch and tooth division, warp, colour model |
| `docs/specs/smiledraft/experience.md` | Derived: interaction model, tokens, component contracts, copy rules, accessibility |
| `docs/specs/smiledraft/shade-calibration.md` | Derived: feasibility of dentist shade codes, accuracy tiers, calibration, market notes |
| `docs/specs/smiledraft/tasks.md` | Derived: work packages with dependencies, definitions of done and parallel lanes |
| `docs/specs/smiledraft/plays/` | Reusable procedures: scaffold, build, commit, deploy; they read targets from intent and context |
| `docs/specs/smiledraft/ledger/` | Append-only decision log and the overwritten standing summary |
| `docs/specs/smiledraft/substrate.md` | Honest declaration of the autonomy level (S3) and what is pre-locked |
| `docs/specs/smiledraft/constitution.md` | Reference stub; the owner owns governance |
| `docs/specs/smiledraft/EVALS-LOCATION.md` | Where the held-out evaluations live (outside this pack) |
| `docs/specs/smiledraft/traceability.md` | Stories and failure conditions to clauses, evaluations and work packages; old to new identifiers |
| `docs/specs/smiledraft/stretch-goals.md` | Addendum: 22 stretch ideas across three horizons, plus rejected ideas and a recommended order |
| `docs/specs/smiledraft/research-notes.md` | Prior art, how others approach masking, sources |
| `docs/specs/smiledraft/refinement-log.md` | The four review passes and what each changed |
| `docs/specs/smiledraft/open-issues.md` | Unresolved questions with defaults |
| `mockup/index.html` | Interactive mockup: working dials, themes, detection reveal, advanced panel, dentist card |
| `mockup/screens/*.png` | Screenshots of the mockup in dark and light at desktop and phone sizes |

## How to start a build

1. Create an empty repository and copy this pack into it.
2. Open a coding agent session in the repository with this prompt: "Read AGENTS.md and follow its read order. Then run the build play starting at WP-00 and stop at its gate with a spike report."
3. Review the spike report. If the gate passes, continue with Phase 1 work packages; lanes in tasks.md show what can run in parallel worktrees.

Spec-driven tool mapping: `spec.md` is the SpecKit `spec.md` or OpenSpec spec; `context.md`, `design.md` and `imaging-pipeline.md` form the SpecKit `plan.md` or OpenSpec `design.md`; `tasks.md` is the task list. Kiro and Cursor can load the files directly.

## Held-out evaluations

The evaluation manifest is delivered separately (`smiledraft-evals-heldout.zip`). Keep it outside any repository and out of reach of coding agents. Only the owner or evaluator uses it, at the WP-00 gate and before deployment. To check the pack at any time, run the STRATA validator with the store path (command in `EVALS-LOCATION.md`).

## Governance

`constitution.md` is a reference stub on purpose. It is a governance document the project owner should write (or generate with SpecKit or OpenSpec tooling) and own; the standing gates and ground rules in `AGENTS.md` cover the agent-facing essentials until then.
