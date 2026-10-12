---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, plays, deploy, strata, release, privacy-test]
---

# Play: deploy

## Reads
- Deployment target and cost constraint: intent.md section 3.
- How that constraint is realised (host, headers, model file hosting): context.md section 6 and the decisions it cites.
- Header set and supply chain controls: design.md section 8.
- Budgets: the Eval lines of the performance clauses in spec.md.

## Preconditions
- All core work packages merged and the hardening package (WP-15) complete.
- Evaluation thresholds met on the tuning set, and the evaluator has run the held-out set and recorded the result in the ledger. The agent never runs or reads the held-out set.
- The network privacy test is green locally.

## Steps
1. Build the production output and check the total size of the core flow against the download budget (SPEC-204).
2. Deploy to a preview target following the constraint and realisation read above.
3. Verify the response headers on every asset class: transport security, content security policy, cross-origin isolation (SPEC-223, SPEC-211).
4. Run the network privacy test against the preview: no request carries image-derived bytes (SPEC-220, SPEC-221).
5. Run the offline test: load once, go offline, run the core flow (SPEC-092).
6. Run the accessibility audit and the compatibility matrix on the preview (SPEC-230, SPEC-231, SPEC-240).
7. Promote to production only when every step passed; record the preview and production identifiers.

## Halt conditions
- Any held-out result missing or failing.
- A header missing or weaker than specified.
- Model file revisions not pinned, or the download budget exceeded.
- The deployment constraint in intent.md section 3 cannot be met by the realisation in context.md: surface to the owner.

## Ledger emission
A decision entry naming the target (by reference to the sections read, never by value), and an outcome entry with the check results.
