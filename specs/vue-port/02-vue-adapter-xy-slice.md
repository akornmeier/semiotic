# Brief: Vue adapter — XY vertical slice

Context-free brief for `/planf3`. Phase 2 of the Vue port. Figures measured
from `semiotic@3.8.9`, main @ d01558fe.

## Depends on

Phase 1 (`01-core-extraction.md`) — the framework-agnostic core must exist and
the React package must be running on it unchanged. Do not start this until the
seam is proven.

## Goal

Build the Vue 3 driver for the core and prove it end to end on one chart
family. Deliverable: `StreamXYFrame` plus `LineChart`, `AreaChart`,
`Scatterplot` working in Vue, rendering pixel-identical output to their React
counterparts.

**This phase is about the adapter, not coverage.** Three charts is enough. If
the adapter is right, phase 3 is mechanical; if it is wrong, better to learn it
here than 50 components in.

## Scope

### The frame

`StreamXYFrame.tsx` is 1,489 LOC (the five frames total 7,316: XY 1489,
Ordinal 1185, Network 1564, Geo 1482, Physics 1596). Everything below it is
already framework-free after phase 1 — `stream/renderers` (3.5k),
`xySceneBuilders` (1.5k), `layouts` (3.2k). The frame's job is lifecycle,
canvas host, SVG overlay, interaction wiring, and the push API.

React constructs the Vue driver must answer, with their in-repo counts:

| React | Vue | Notes |
|---|---|---|
| `useMemo` (644 sites) | `computed` | phase 1 decided where these live — follow it |
| `useRef` (431) | `ref` / `shallowRef` | template refs for canvas hosts |
| `useEffect` / `useLayoutEffect` (178/14) | `watchEffect`, `onMounted` | flush timing matters for canvas sizing |
| `useImperativeHandle` (44) + `forwardRef` (119) | `defineExpose` | the streaming push API |
| `useSyncExternalStore` (24) | `shallowRef` + store subscribe | `store/` is the model |
| `createContext` (15) / `useContext` (13) | `provide` / `inject` | theme, category color, linked selection |
| error boundaries (28) | `onErrorCaptured` | every chart ships one today |
| `useId` (23) | `useId` (Vue 3.5+) | SSR-stable ids for defs/clip paths |

### The charts

`charts/xy` is 19 components / 10.3k LOC. Port three. Chart components are
thin over the frame — most of their weight is prop normalization that phase 1
moved into the core.

### The equivalence harness

The highest-value artifact of this phase. The repo has 1,554 integration-test
files including 185 `xy-frame.spec.ts` snapshots and 174 `themed-charts`
snapshots. Build a harness that renders the same config through React and Vue
and asserts identical DOM/canvas output against the **existing** baselines —
no forked snapshots. If Vue needs its own baseline, the core is leaking.

## Constraints

- `AGENTS.md`: strict TS, double quotes, no semicolons, Prettier, ESLint.
- React package behavior and bundle sizes unchanged. `npm run size`,
  `check:entry-graph-size`, `check:multi-import-size` must stay green — Vue
  code must not enter any React entry graph.
- Vue is a peer dependency, never a runtime dependency. React must not appear
  anywhere in the Vue entry graph, and vice versa.
- Canvas rendering is the primary path; the SVG overlay carries axes and
  accessibility. Both must work before this phase is done.
- Accessibility is not deferrable: canvas `aria-label`, keyboard-navigable
  legends, `aria-live` tooltips, SVG `<title>`/`<desc>` ship with the slice.

## Gates

`npm run typescript`, `npm run test`, `npm run lint`, `npm run size`, the new
cross-framework equivalence spec, and existing XY visual baselines unmoved.

## Open questions the plan must answer

1. **Authoring format**: `<script setup>` SFCs, `defineComponent` with render
   functions, or `h()`-based factories generated from shared descriptors?
   SFCs need a build step in the library pipeline; render functions do not.
2. **Prop API parity**: React uses camelCase props and function accessors
   (`xAccessor` may be a string or a callback). Vue templates prefer
   kebab-case attributes and cannot pass functions from static templates —
   does the Vue API differ, and if so is that acceptable divergence?
3. **`frameProps` escape hatch**: every React chart accepts it. Does the Vue
   chart expose the same object, or Vue-idiomatic slots?
4. **Slots vs render props**: tooltips, annotations, and `DetailsPanel` take
   render functions in React. Vue scoped slots are the natural analogue but
   change the serialization story (`toConfig`/`fromConfig`).
5. **Reactivity depth**: chart data arrays can be large. `shallowRef` +
   explicit invalidation, or let Vue deep-proxy the data? Deep reactivity on a
   100k-row array is a performance trap — decide and benchmark
   (`benchmarks/unit/*.bench.ts`, `npm run bench:compare`).
6. **Push API shape**: `chartRef.current.push(...)` in React. Vue equivalent
   via `defineExpose` — what is the documented call, and does
   read-after-write synchronous semantics survive?
7. **Where does Vue source live?** `src/vue/`, a sibling package, or the
   monorepo phase 1 may have created.

## Out of scope

Other chart families, SSR, docs site, MCP/schema updates, packaging. Ordinal,
network, geo, physics, realtime, and value all wait for phase 3.
