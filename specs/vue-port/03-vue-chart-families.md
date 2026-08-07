# Brief: Vue chart families — coverage to parity

Context-free brief for `/planf3`. Phase 3 of the Vue port. Figures measured
from `semiotic@3.8.9`, main @ d01558fe.

## Depends on

Phase 2 (`02-vue-adapter-xy-slice.md`) — the Vue adapter, one frame, and three
XY charts proven pixel-identical to React against existing visual baselines.
The adapter API questions (authoring format, prop parity, slots, push API)
must be settled before this phase scales them across 50+ components.

## Goal

Take Vue from one family to full chart coverage. This is the volume phase:
largely mechanical if phase 2 got the adapter right, and the point at which
adapter mistakes become expensive to reverse.

## Scope

### Remaining frames — 5,827 LOC

`StreamOrdinalFrame` (1,185), `StreamNetworkFrame` (1,564), `StreamGeoFrame`
(1,482), `StreamPhysicsFrame` (1,596). XY (1,489) is done.

### Remaining chart components — ~60 components, ~44k LOC

| Family | Components | LOC | Notes |
|---|---|---|---|
| `charts/xy` (remainder) | 16 of 19 | 10.3k total | Heatmap, Candlestick, ScatterplotMatrix, MinimapChart, MultiAxisLineChart |
| `charts/ordinal` | 15 | 5.7k | Bar family, Box/Violin/Swarm, Pie/Donut/Gauge |
| `charts/network` | 10 | 10.8k | Force, Sankey, ProcessSankey, Chord, Tree, Treemap, CirclePack, Orbit |
| `charts/geo` | 4 | 2.2k | d3-geo projections, tile basemaps, particle flows, drag-rotate |
| `charts/physics` | 15 | 19.7k | worker-driven; `stream/physics` is 11.5k with 7 React files |
| `charts/realtime` | 6 | 2.8k | push-ref streaming, decay/staleness |
| `charts/value` | 1 | 2.0k | BigNumber — its own accessibility contract |
| `charts/custom` | 4 | 1.0k | custom-layout recipes |

### Cross-cutting surfaces

- `LinkedCharts` coordination — hover cross-highlight, brush cross-filter,
  linked crosshairs, selection sync. Backed by `store/` (`useSelection` 326
  LOC, `useChartInterrogation` 343, `LinkedCrosshairStore` 106).
- `ChartContainer`, `DetailsPanel`, `ChartGrid`, `ContextLayout`,
  `CategoryColorProvider`, `ThemeProvider`.
- Annotations: `charts/shared/annotationRules.tsx` alone is 1,065 LOC and
  returns elements. Phase 1 decided how neutral chrome is expressed — apply
  that decision consistently here.
- Physics workers: `stream/physics` runs simulations off-thread
  (`workerModuleUrl.ts`, `usePhysicsFrameLifecyclePolicy.ts`). Worker code is
  framework-free; only lifecycle binding changes.

## Sequencing

Ordinal → network → realtime → value/custom → geo → physics. Ordinal shares
the most machinery with XY, so it validates that the adapter generalizes.
Physics last: highest LOC, worker lifecycle, and the least-shared code path.

Ship per family. Each family that lands with green equivalence tests is
independently usable by Vue consumers.

## Constraints

- `AGENTS.md`: strict TS, double quotes, no semicolons, Prettier, ESLint.
  Preserve public API compatibility on the React side throughout.
- Every family lands with: cross-framework equivalence tests against the
  **existing** visual baselines (136 ordinal-frame, 58 network-frame, 30
  geo-charts snapshots already exist), accessibility parity (canvas
  `aria-label`, keyboard legends, `aria-live` tooltips, SVG `<title>`/`<desc>`,
  `accessibleTable` where the component has it), and dev-mode prop validation.
- No forked snapshots. A Vue-only baseline means the core is leaking framework
  behavior — fix the core, not the baseline.
- Bundle discipline: Vue family subpaths must mirror React's split so
  `semiotic-vue/xy` costs roughly what `semiotic/xy` costs. `check:entry-graph-size`
  and `check:multi-import-size` equivalents must run against the Vue entries.
- Do not weaken assertions or raise size budgets to make a family pass.

## Gates

Per family: `npm run typescript`, `npm run test`, `npm run lint`, equivalence
specs, `npm run size`. Benchmarks (`npm run bench:compare`) on the physics and
realtime families — those are the ones where reactivity overhead shows up.

## Open questions the plan must answer

1. **Physics workers**: does the Vue frame reuse the identical worker bundle,
   or does worker module resolution differ enough per bundler to need its own
   path? (`workerModuleUrl.ts` is the current indirection.)
2. **Realtime push semantics**: React coalesces rapid pushes into one layout
   per animation frame while preserving synchronous read-after-write. Confirm
   Vue's scheduler does not break that, and test it explicitly.
3. **`LinkedCharts` across frameworks**: can a React chart and a Vue chart
   share one selection store in the same page? Worth supporting for
   incremental migration, or explicitly unsupported?
4. **Annotation chrome**: how much of `annotationRules.tsx` becomes shared
   descriptors vs per-framework rendering, and does the React output change?
5. **Coverage bar for "parity"**: all components, or is physics (19.7k LOC,
   15 components) deferrable to a later release?
6. **Geo peers**: `world-atlas` and `topojson-client` — same peer strategy on
   the Vue package?

## Out of scope

SSR (phase 4), AI/MCP surface (phase 5), docs (phase 6), packaging and release
(phase 7).
