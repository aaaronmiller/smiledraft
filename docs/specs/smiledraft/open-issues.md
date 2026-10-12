---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, open-issues, clarifications, decisions]
---
# SmileDraft: Open Issues

Coding agents append conflicts here instead of silently diverging (see AGENTS.md). Seeded with the questions the spec could not settle. OI-1 to OI-3 mirror intent.md section 12.

| ID | Question | Why it matters | Default if unanswered |
|----|----------|----------------|-----------------------|
| OI-1 | Which material and manufacturer will make the final prostheses? | Decides the first manufacturer shade library (shade-calibration.md 2.2) | Ship VITA Classical and bleach libraries only |
| OI-2 | Will the public deployment include AI restyle on an operator-paid key? | Cost exposure and consent flow | Restyle hidden in production; available locally with a key in `.dev.vars` |
| OI-3 | Is "SmileDraft" acceptable as the working name? | Trademark search needed before commercial use | Keep as working name |
