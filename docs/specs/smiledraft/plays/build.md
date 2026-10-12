---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, plays, build, strata, work-packages, parallel-lanes]
---

# Play: build

## Reads
- Work packages, dependencies and definitions of done: tasks.md.
- Public pass bars for each clause: the Eval line under each clause in spec.md.
- Component contracts: context.md decisions, each pointing to design.md and imaging-pipeline.md sections.
- Parameters to tune: imaging-pipeline.md (starting values only).
- Where the project stands and open conflicts: ledger/standing.md and open-issues.md.

## Preconditions
- ledger/standing.md read, and the last five ledger entries read.
- The work package's dependencies are merged and the shared types it consumes exist (tasks.md definition of ready).
- Fixtures for the work package are available locally; real photos are in git-ignored folders only.

## Steps
1. Select the next work package by phase and dependency from tasks.md; packages in the same lane may run as parallel agents, each in its own worktree and dev-server port.
2. Read the clauses the package serves in spec.md and the context decisions that cite them.
3. Implement; every behaviour that satisfies a clause gets a test whose name contains the SPEC-ID.
4. Run the commands named in AGENTS.md that apply to the change; for interface changes capture dark and light screenshots at 360 and 1280 widths; for imaging changes attach the evaluation report difference.
5. Record tuned parameters and why in the spike report or the pull request.
6. Check the work package's definition of done line by line; if any line cannot be verified in this environment, say so and record the manual result.
7. Open the pull request using the repository template, then append ledger entries and overwrite standing.md.

## Halt conditions
- The WP-00 gate fails: stop, report the options, do not proceed to Phase 1.
- A clause looks wrong or impossible: write the conflict to open-issues.md with a proposed resolution, append a ledger entry, and stop that package.
- Two consecutive failed attempts on the same definition of done.
- A change would alter shared contracts without a dedicated reviewed pull request.
- Anything would send image data off the device in a core path.

## Ledger emission
One decision entry per package started (which clauses, which approach), one outcome entry per package finished (checks run, results, screenshots, tuned parameters), and a pivot entry if a halt condition fired.
