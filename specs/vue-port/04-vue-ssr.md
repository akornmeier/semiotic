# Brief: Vue SSR and static rendering

Context-free brief for `/planf3`. Phase 4 of the Vue port. Figures measured
from `semiotic@3.8.9`, main @ d01558fe.

## Depends on

Phase 3 (`03-vue-chart-families.md`) for full component coverage, though this
phase can start once XY and ordinal are done and run in parallel with the
remaining families.

## Goal

Two distinct capabilities, both currently React-only:

1. **Component SSR** — Vue chart components render meaningful SVG when
   server-rendered (Nuxt, `@vue/server-renderer`), then hydrate to the canvas
   path on the client without a flash or mismatch.
2. **Standalone static rendering** — the `semiotic/server` equivalent:
   `renderChart()` returning an SVG string, plus `renderToImage` (PNG, needs
   `sharp`) and `renderToAnimatedGif` (needs `sharp` + `gifenc`), callable from
   any Node process with no framework in play.

## Scope

`src/components/server/` is 9,178 LOC across 17 React-importing files, and it
splits cleanly:

**Already framework-free (~3.4k LOC)** — the chart config layer:
`serverChartConfigsXY.ts` (903), `serverChartConfigsNetwork.ts` (800),
`serverChartConfigsOrdinal.ts` (718), `serverChartConfigsPhysics.ts` (546),
`serverChartConfigsGeo.ts` (321), `serverChartConfigs.ts` (129),
`renderEvidence.ts` (167).

**React-bound (~5.7k LOC)** — the static renderers, all `.tsx`:
`staticLegend.tsx` (750), `animatedGif.tsx` (689), `staticSVGChrome.tsx` (659),
`renderToStaticSVG.tsx` (592), `staticAnnotations.tsx` (557),
`staticNetwork.tsx` (429), `staticOrdinal.tsx` (415), `staticValue.tsx` (360),
`staticXY.tsx` (292), `staticGeo.tsx` (216).

`renderToStaticMarkup` appears 16 times. These files emit SVG element trees
through React purely as a string builder — React is doing no real work here,
which makes this the strongest candidate in the codebase for **eliminating the
framework entirely** rather than porting it.

## The key decision

Option A — **port**: reimplement `static*.tsx` with `@vue/server-renderer`.
Two parallel implementations forever, two sets of SSR bugs.

Option B — **de-framework**: rewrite the static renderers as a plain SVG
string/element-tree builder in the core. One implementation, both packages
call it, `semiotic/server` gets faster and drops a React DOM dependency.

Option B is almost certainly right, but it changes existing React SSR output
paths — which is exactly what the 462 `ssr-parity.spec.ts` snapshots exist to
protect. Plan it as a refactor with those snapshots as the contract.

## Constraints

- `AGENTS.md`: strict TS, double quotes, no semicolons. Never hand-edit
  generated artifacts; run the owning generator.
- **462 `ssr-parity.spec.ts-snapshots` must not move.** They are the definition
  of correct SSR output. If option B changes a single pixel, the change is
  wrong or the snapshot needs an explicit, reviewed justification.
- `npm run check:ssr` and the existing SSR test suite stay green throughout.
- Static rendering requires real `data` — push mode (omit `data`, use a ref) is
  browser-only. Preserve that contract and its error messages in Vue.
- `renderChartWithEvidence` must work identically: mark counts by scene type,
  resolved axis domains, empty flag, annotation count, accessible name. A
  successful render is not proof marks were drawn.
- `sharp` and `gifenc` stay optional peers, lazily required.
- Semiotic's `"use client"` directive defines the React package boundary. Vue
  has no equivalent — Nuxt's client/server split is different and needs its own
  documented guidance.

## Gates

`npm run check:ssr`, `npm run test`, the `ssr-parity` Playwright suite,
`npm run typescript`, `npm run size` (server entries have bundle budgets:
`semiotic/server` 226 KB, `semiotic/server/edge` 241 KB).

## Open questions the plan must answer

1. Option A or option B above — and if B, does `semiotic/server` (React) adopt
   the new builder in the same change or a follow-up?
2. **Hydration**: React charts render SVG on the server and swap to canvas on
   the client. Does the Vue version hydrate the same way, and how are
   hydration mismatches suppressed for the canvas host? `useHydration.ts`
   (211 LOC) is the existing model.
3. **SSR-stable ids**: `useId` has 23 call sites feeding clip paths, gradients,
   and defs. Vue 3.5's `useId` differs in format — do server and client agree,
   and do the SSR snapshots contain ids at all?
4. **Nuxt story**: a module, a plugin, or plain component imports? Does the
   package need `nuxt` in its test matrix?
5. **Edge runtime**: `semiotic/server/edge` exists for React. Same for Vue, or
   does the de-frameworked builder make the edge/node split unnecessary?
6. **Animated GIF** (`animatedGif.tsx`, 689 LOC) — does it need any framework
   at all, or is it pure frame-sequence composition once the SVG builder is
   neutral?

## Out of scope

AI/MCP surface (phase 5), docs (phase 6), packaging and release (phase 7).
