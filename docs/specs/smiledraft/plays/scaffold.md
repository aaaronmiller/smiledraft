---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, plays, scaffold, strata, application-shell]
---

# Play: scaffold

## Reads
- Stack and shell decisions: context.md, CTX-001 and CTX-002.
- Design tokens and theme defaults: experience.md section 2 (the mockup is the source of truth).
- Copy rules and banned terms: experience.md section 4.
- Work package definitions of done: tasks.md, WP-01.
- Where the project stands: ledger/standing.md.

## Preconditions
- The feasibility gate (WP-00) is recorded as passed in ledger/ledger.md. If not, halt.
- An empty repository with the pack copied in, and the agent instruction file present.

## Steps
1. Read ledger/standing.md and the last five ledger entries.
2. Create the application shell exactly as the stack decisions in context.md describe (SPEC-203, SPEC-230, SPEC-231).
3. Copy the design tokens from experience.md section 2 into the style layer without editing values (SPEC-090, SPEC-240).
4. Create the copy catalogue and wire the banned-term and em dash check into the lint step (SPEC-100).
5. Implement the theme (dark default, light toggle, persisted) and the text size toggle (SPEC-090, SPEC-093).
6. Create the stage state machine skeleton with an exit for every state (SPEC-210).
7. Run the checks named in AGENTS.md; capture screenshots of the start screen at 360, 768 and 1280 widths in both themes; run the accessibility audit (SPEC-240, SPEC-241, SPEC-242, SPEC-243).

## Halt conditions
- The feasibility gate has not passed.
- A token value in experience.md differs from the mockup: surface the conflict, do not choose.
- A step cannot be mapped to a SPEC-ID: append a ledger entry and stop.

## Ledger emission
A decision entry listing the shell files created, the check results and the screenshot set; an outcome entry when the accessibility audit result is known.
