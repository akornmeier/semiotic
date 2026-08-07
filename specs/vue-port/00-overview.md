# Vue port — phase map

Index for the briefs in this directory. Each numbered file is self-contained
and written to be handed to `/planf3` on a fresh context, in order.

Baseline: `semiotic@3.8.9`, main @ d01558fe. Full parity estimated at 15–22
engineer-months; ≈4–6 calendar months at 3–4 engineers.

| # | Brief | Eng-months | Gate to advance |
|---|---|---|---|
| 1 | `01-core-extraction.md` — framework-agnostic core | 2–3 | React package runs unchanged on the extracted core |
| 2 | `02-vue-adapter-xy-slice.md` — Vue driver + XY vertical slice | 2–3 | 3 Vue charts pixel-identical to React against existing baselines |
| 3 | `03-vue-chart-families.md` — coverage to parity | 3–4 | each family ships with equivalence + a11y tests |
| 4 | `04-vue-ssr.md` — SSR and static rendering | 1 | 462 `ssr-parity` snapshots unmoved |
| 5 | `05-ai-mcp-vue-surface.md` — schema, MCP, codegen | 1–1.5 | Vue generation passes evals |
| 6 | `06-docs-and-examples.md` — docs site and live examples | 2–3 | `check:website-build` green with Vue examples executing |
| 7 | `07-packaging-release-ci.md` — packaging, versioning, CI | 1 | `release:check` green end to end |

Tests are not a separate phase — each phase carries its own. The cross-framework
equivalence harness is built in phase 2 and extended thereafter.

## Sequencing notes

- **Phases 1 and 2 are the real risk.** Everything after them is volume work
  that scales with people. If the seam in phase 1 is wrong, phase 2 exposes it
  cheaply; if phase 2 ships without exposing it, phases 3–7 inherit the mistake
  at 10× the cost to reverse.
- **Phase 4 can run parallel with phase 3** once XY and ordinal are done.
- **Phase 7 decisions leak backward.** Package layout (one package vs monorepo)
  is asked in phase 1, and versioning policy shapes phase 3's shipping cadence.
  Read `07` before finalizing `01`.
- **Stop-early points**: after phase 2 you have a proof of concept and a much
  better estimate. After phase 3 you have a usable library with no docs. Both
  are defensible places to reassess rather than commit further.

## Two things Vue users can already do, unported

- `renderChart()` from `semiotic/server` returns an SVG string — usable in any
  Vue template today for static charts.
- The `ai/` + MCP + `schema.json` layer is framework-neutral; only import paths
  and JSX emission are React-specific.
