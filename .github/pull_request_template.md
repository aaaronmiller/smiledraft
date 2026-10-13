## WP and clauses served

- Work package: WP-01 (app shell, tokens, themes)
- SPEC clauses: SPEC-090, SPEC-093, SPEC-100, SPEC-102, SPEC-231, SPEC-240, SPEC-242, SPEC-243

## Commands run

- [ ] `bun run check` — svelte-check, eslint, SPEC-100 copy check
- [ ] `bun run test` — vitest unit tests (each names its SPEC clause)
- [ ] `bun x playwright test` — e2e: visual snapshots, axe, privacy, layout
- [ ] `bun run eval` — WP-01 gate report → `eval/report.json`
- [ ] `bun run trace` — dependency provenance → `eval/trace.json`

Summaries:

```
(paste the summary lines of each command here)
```

## Screenshots

Dark and light at 360 px and 1280 px:

| Width   | Dark     | Light    |
| ------- | -------- | -------- |
| 360 px  | (attach) | (attach) |
| 1280 px | (attach) | (attach) |

## Eval diff

(paste the `eval/report.json` clause summary, or link the CI artifact)

## Unverifiable items

- Items that cannot be verified in CI (for example WebGPU timing on a phone): list them here explicitly per AGENTS.md.

## New dependencies

- (name, one-line justification per AGENTS.md ground rules; none if empty)
