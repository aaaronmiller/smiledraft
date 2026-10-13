---
date: 2026-10-13 07:25:00 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, standing, continuity, strata]
---

# Standing

## Where this is

SmileDraft is a complete specification pack in STRATA 2.1 form with the first application code. WP-00's feasibility gate is resolved (entry 0009 references; see the owner's record): the 0.88 IoU bar proved unmeasurable against human annotator agreement, Aaron accepted 10/10 pair-rating as the product gate, and the build loop runs Phase 1 → improvements → stretch goals. WP-01 (app shell, tokens, themes) is built on branch feature/wp-01-shell in worktree smiledraft-wp01: SvelteKit 2 + Svelte 5 + adapter-static, tokens copied exactly from the mockup, dark default with persisted light toggle, text-size toggle, plain-language start screen, state machine skeleton, and repo automation (lefthook pre-commit, CI, PR template). Ledger entries 0009 (decision) and 0010 (outcome) record the details.

## Last decisions that matter

- 0002: teeth finding is layered and gated; the gate is mean intersection-over-union of at least 0.88 on 30 or more photos.
- 0004 to 0006: three review passes changed the pack from 1.0.0 to 1.3.0.
- 0007: migrated to STRATA 2.1; identifiers renumbered; the evaluation manifest lives outside the pack.
- 0008: the migrated pack passes validation (84 clauses, all bound to held-out evaluations); nothing has been measured against built software.
- 0009: WP-01 built the app shell on branch feature/wp-01-shell (tokens, themes, copy rules, state machine skeleton, repo automation); outcome in 0010.

## Not yet decided

- Final prosthesis material and manufacturer (intent section 12, item 1).
- Whether the public deployment includes restyle on an operator-paid key (intent section 12, item 2).
- The working name (intent section 12, item 3).

## Next

WP-01 is built and verified (see 0010); the coordinator merges feature/wp-01-shell into phase-1. The build loop continues with the parallel Phase 1 lanes (WP-02 dials, WP-03 colour math) against this shell's tokens and state contracts.

## Substrate note

Declared S3. Context is intuition-based because the ledger holds no outcomes from built software. Many decisions are pre-locked; see substrate.md.
