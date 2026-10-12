---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, plays, commit, strata, conventions]
---

# Play: commit

## Reads
- Commit and pull request conventions: AGENTS.md.
- The SPEC-IDs and work package the change serves: tasks.md and spec.md.
- Attribution lines required by the session: the environment, never hard-coded here.

## Preconditions
- The change maps to at least one SPEC-ID. If it does not, halt.
- The checks named in AGENTS.md that apply to the change have been run and their summary lines are available.
- No real photo, key or credential is staged.

## Steps
1. Review the staged diff for secrets, real photos and files outside the work package.
2. Write the message: a short subject, the work package, the SPEC-IDs served, the commands run with summary lines.
3. Commit; let the pre-commit hook run format, type check on staged files and the copy check (SPEC-100).
4. Append a ledger entry and overwrite ledger/standing.md.

## Halt conditions
- No SPEC-ID applies, or the diff touches intent.md or spec.md (those change only through the intent path, by the owner).
- A secret or real photo is detected in the diff.
- A hook fails twice for the same reason.

## Ledger emission
A decision entry naming the commit subject, SPEC-IDs served and checks run.
