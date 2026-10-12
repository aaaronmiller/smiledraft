---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, agents, handoff, coding-agent, verification, conventions]
---
# AGENTS.md: SmileDraft

Instructions for any coding agent (Claude Code, Codex, Cursor, others) building this project. Read this file fully before writing code.

## Before anything else
Read `docs/specs/smiledraft/ledger/standing.md` and the last five entries of `docs/specs/smiledraft/ledger/ledger.md`. Reading diffs to reconstruct intent is the failure this project exists to avoid.

## Read order
1. `docs/specs/smiledraft/ledger/standing.md` and the ledger tail (where the project stands)
2. `docs/specs/smiledraft/intent.md` (who and why; stories US-xx; failure conditions F1 to F9)
3. `docs/specs/smiledraft/spec.md` (SPEC-IDs; the contract; the Eval line under each clause is the public pass bar)
4. `docs/specs/smiledraft/context.md` (decision index; each decision points to the detail files)
5. `docs/specs/smiledraft/design.md` (architecture, stack, data model, components)
6. `docs/specs/smiledraft/imaging-pipeline.md` (algorithms; the hardest part)
7. `docs/specs/smiledraft/experience.md` and `mockup/index.html` (tokens, layout, dial behaviour, copy tone)
8. `docs/specs/smiledraft/tasks.md` and `docs/specs/smiledraft/plays/` (work packages and the plays that run them)
9. `docs/specs/smiledraft/shade-calibration.md` and `stretch-goals.md` when working on those areas

## Standing gates
- Every change maps to a SPEC-ID; if it cannot, stop and append a ledger entry instead of guessing.
- Append a ledger entry for every decision and outcome, and overwrite `standing.md`, every time.
- Upstream changes enter at `intent.md` only, by the owner; context, design, experience and plays are re-derived, never patched to dodge a clause.
- Claims of done require evidence: commands run, results, screenshots for interface changes.
- Never search for, open or request the held-out evaluations (see `docs/specs/smiledraft/EVALS-LOCATION.md`).

## Ground rules

- Start with WP-00. Do not build the application shell before the feasibility gate passes.
- Every commit references the SPEC-ID and WP it serves. Every clause you implement gets a test that names it (for example `test('SPEC-031 whiteness leaves lips unchanged', ...)`).
- Never send image data off the device in core code paths. The only network calls allowed in core are static assets and model files. A Playwright test enforces this; do not weaken it.
- Never invent shade Lab values. Cite a source in the library JSON or ship ordering only (shade-calibration.md section 5).
- User-facing copy: plain language, sentence case, no technical terms from the banned list in `src/lib/copy/banned.ts` (mask, segmentation, model, inference, landmark, pixel, tensor). No em dashes in UI copy.
- Code is production quality: strict TypeScript, no placeholder functions, no TODO stubs left in merged code.
- Prefer platform features over dependencies. Any new dependency needs a one-line justification in the pull request.

## Commands
```bash
bun install
bun run dev -- --host        # HTTPS dev server; phones on the LAN can use the camera
bun run check                # svelte-check + eslint
bun run test                 # vitest (unit, numeric)
bunx playwright test         # e2e, visual, accessibility, privacy
bun run eval                 # segmentation and timing report -> eval/report.json
bun run build && bunx wrangler deploy
```

## Verification before claiming done
- Run the commands above that apply to your change and paste the summary lines into the pull request.
- For any UI change, open the page in a real browser (Playwright, Chrome DevTools for agents, or equivalent), take screenshots in dark and light themes at 360 px and 1280 px, and attach them. Claims about appearance must be backed by a screenshot.
- For imaging changes, attach the `eval/report.json` diff against main.
- If something cannot be verified in CI (for example WebGPU timing on a phone), say so explicitly and record the manual result.

## Data and fixtures
- Real photos never enter git. `eval/images/` and `tests/fixtures/private/` are git-ignored.
- Synthetic test faces are allowed and must be named `synthetic-*.jpg`.

## Parallel work
- One work package per agent, each in its own git worktree and dev-server port.
- Shared contracts (types in `src/lib/types.ts`, shader includes, tokens) change only through a dedicated pull request reviewed before dependants merge.

## When stuck
- Re-read the relevant section of imaging-pipeline.md; parameters are starting points and may be tuned, but record tuned values and why in `spike-report.md` or the PR.
- If a clause looks wrong or impossible, stop and write the conflict into `docs/specs/smiledraft/open-issues.md` with a proposed resolution instead of silently diverging.
