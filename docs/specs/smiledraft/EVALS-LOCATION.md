---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, evals, pointer, strata, held-out]
---

# Eval store location

The held-out evaluations bound to spec EVAL-IDs live OUTSIDE this repository so the implementing agent cannot read the tests it is graded on.

Store: `~/.strata/evals/smiledraft/evals.md` on the evaluator's machine (delivered separately from this pack as `smiledraft-evals-heldout.zip`).

Validate with:

```bash
python3 -I strata-validate.py docs/specs/smiledraft --evals ~/.strata/evals/smiledraft --trace
```

Rules for agents: never search for, open or request the held-out evals. The Eval line under each clause in spec.md is the public pass bar and is all an agent needs.
