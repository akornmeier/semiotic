# Brief: documentation and examples for Vue

Context-free brief for `/planf3`. Phase 6 of the Vue port. Figures measured
from `semiotic@3.8.9`, main @ d01558fe.

## Depends on

Phase 3 (`03-vue-chart-families.md`) for components, phase 4
(`04-vue-ssr.md`) for SSR guidance, phase 5 (`05-ai-mcp-vue-surface.md`) for
import paths and code emission — the docs site consumes generated artifacts
from all three.

## Goal

Give Vue users first-class documentation without forking the docs site or
doubling the maintenance surface.

## Scope

`docs/` is 828 files, 425 of them `.jsx`, with 499 files under `docs/src/pages`.
It is a Vite + React application with live, editable examples — the examples
are executed React source, not code blocks.

Surfaces that need Vue treatment:

- **Chart pages** (`docs/src/pages`, 499 files) — every chart's live example
- **Playground** — interactive prop exploration, backed by
  `PropControls.jsx`, `PropTable.jsx`, `codegen.js`
- **Recipes / cookbook** (`docs/src/examples/recipes`)
- **Getting started, frames, features, annotations, accessibility**
- **Blog** (50 files) — historical, stays React
- **Generated artifacts**: `docs:api:json` (typedoc), `docs:llms`,
  `generate:ssr-gallery`, `docs:bundle-sizes`, `docs:cold-consumer`

The docs build is itself a release gate: `check:website-build` runs
`check:router-alignment`, `check:ai-instructions`, `dist:prod`, typedoc,
llms.txt generation, SSR gallery, demo GIFs, blog checks, OG cards, RSS, the
Vite build, prerender, and `check:docs-routes`. Related gates:
`check:docs-coverage`, `check:docs-example-integrity`,
`check:docs-prop-tables`, `check:docs-playground-controls`.

## The key decision

Option A — **framework toggle on shared pages.** One page per chart, a
React/Vue switch that swaps the live example and the code panel. Prose written
once. Highest value, most work: the docs app must host two runtimes, or embed
Vue examples in iframes.

Option B — **parallel Vue section.** `/vue/*` routes with their own examples.
Simpler to build, guaranteed to drift.

Option C — **Vue-native docs site.** Best Vue-user experience, worst
maintenance. Two doc apps, two build pipelines, two sets of gates.

Option A is the right target if the docs app can host both runtimes; the cost
is concentrated in the example harness, not in 499 pages of prose.

## Constraints

- `AGENTS.md`: prefer high-level chart components in public examples; prefer
  family subpath imports (`semiotic/xy`, and the Vue equivalent) — do not widen
  entry graphs in examples.
- Never hand-edit generated sections or manifests; run the owning generator.
- `check:docs-coverage` requires every component to be documented. Adding Vue
  components without docs will fail release.
- `check:docs-example-integrity` executes examples — Vue examples must actually
  run, not just be code blocks.
- Accessibility docs are a release surface (European Accessibility Act framing
  in the README). Vue examples must demonstrate the same keyboard, accessible
  table, reduced-motion, and forced-colors paths.
- Bundle-size tables in `README.md` and the docs are generated
  (`sync-bundle-sizes.mjs`, `measure-cold-consumer.mjs`) — Vue entries must
  flow through those generators, not be typed by hand.

## Gates

`npm run check:website-build`, `check:docs-routes`, `check:docs-coverage`,
`check:docs-example-integrity`, `check:docs-prop-tables`,
`check:docs-playground-controls`, `check:social-meta`, `check:llms`,
`npm run test:examples:source` (Playwright against docs examples).

## Open questions the plan must answer

1. **Option A, B, or C** — and if A, how does one Vite app host React and Vue
   live examples? Iframe-per-example, dual roots on one page, or a
   sandboxed example runner?
2. **Playground codegen**: `codegen.js` emits React JSX from control state. Does
   it emit both, and does it reuse phase 5's `configToCode`? It should — two
   codegen implementations will diverge.
3. **Example source of truth**: is there one config per example that both
   frameworks render (which would also strengthen the phase 2 equivalence
   harness), or two hand-written examples per chart?
4. **`test:examples:source` scope**: does the Playwright docs-example suite run
   both frameworks, and does that double CI time acceptably?
5. **Migration guide**: React → Vue prop mapping, slots vs render props, push
   API differences. Where does it live, and is it generated from the schema?
6. **What does not get Vue examples?** Blog entries (50) and talk demos are
   historical — confirm they stay React-only and that
   `check:docs-example-integrity` tolerates that.

## Out of scope

Packaging, versioning, release, and CI (phase 7).
