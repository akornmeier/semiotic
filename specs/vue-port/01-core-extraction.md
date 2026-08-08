# Brief: extract a framework-agnostic Semiotic core

Context-free brief for `/planf3`. Figures measured from the repo at
`semiotic@3.8.9`, main @ d01558fe.

## Goal

Separate Semiotic's chart logic from its React driver so the same core can be
driven by a second framework (Vue 3 is the motivating case, out of scope here).

**Deliverable of this plan: the extraction only.** No Vue code. Success is the
React package behaving identically on a core it no longer owns exclusively.

## Why this first

A Vue port is ~15–22 engineer-months. Nearly all of the estimate variance sits
in this extraction — everything downstream (Vue frames, Vue charts, Vue SSR)
assumes a clean seam exists. The extraction is also independently valuable to
the React package: pure functions are cheaper to test, benchmark, and reuse
across the browser, SSR, and MCP render paths.

## Starting point: the repo is already 57% there

Non-test `src/`: 212k LOC / 814 files. **558 files / 122k LOC never import
React.** Already pure and needing no work:

| Layer | LOC | React files |
|---|---|---|
| `stream/renderers` | 3.5k | 0 |
| `stream/xySceneBuilders` + `ordinalSceneBuilders` | 3.1k | 0 |
| `stream/layouts` | 3.2k | 0 |
| `data`, `geometry`, `export` | 6.7k | 0 |
| `recipes` (layout fns) | 25k | 18 of ~97 files |
| `ai` (schema, suggest, diagnose, MCP) | 17k | 6 of ~84 files |

The architecture is already `retained scene → canvas/SVG renderer`. React is a
thin driver on top of it. This plan makes that structural rather than
incidental.

## What actually has to move

### 1. `charts/shared` — 32 React files, 7.9k LOC (of 22k total)

The setup-hook family is the heart of it:

- `useChartSetup.ts` (397), `useNetworkChartSetup.ts` (367),
  `useCustomChartSetup.ts` (220), `useAreaSeriesSetup.ts` (245)
- `hooks.ts` (602), `formatUtils.ts` (480), `types.ts` (309)
- style resolvers: `useOrdinalPieceStyle` (254), `useXYPointStyle` (214),
  `useXYLineStyle` (201), `useSeriesFeatures` (193), `useEncodingDomain` (138)
- legend/streaming: `useChartLegend` (292), `useStreamingLegend` (193),
  `useStreamStatus` (194), `useSyncedPushData` (168), `useOrdinalStreaming` (59)
- imperative surface: `useFrameImperativeHandle` (263)
- JSX-bearing: `annotationRules.tsx` (1065), `annotationHierarchy.tsx` (229),
  `AnnotationLabel.tsx` (201), `hatchFill.tsx` (201), `tooltipUtils.tsx` (203),
  `withChartWrapper.tsx` (186), `annotationActivation.tsx` (112),
  `ChartError.tsx` (90), `statsTooltip.tsx` (79)

Most of these are `useMemo` wrappers around pure derivation. The pure part
extracts cleanly; the memo boundary is what needs a decision.

### 2. `stream` hooks — 1.5k LOC

`useFrame.ts` (547) is the load-bearing one. Then `useCanvasFrameHost.tsx`
(256), `useHydration.ts` (211), `useStableShallow.ts` (112),
`useSemanticFrameInteractions.ts` (85), `useResponsiveSize.ts` (78),
`useMediaPreferences.ts` (63), `useStalenessCheck.ts` (53),
`useLegendCategoryEmission.ts` (30), `useUpdateResultSnapshot.ts` (17),
`physics/usePhysicsFrameLifecyclePolicy.ts` (91).

### 3. `store/` — 6 React files, 1.1k LOC

`createStore.tsx` (131), `useSelection.ts` (326), `useChartInterrogation.ts`
(343), `LinkedCrosshairStore.ts` (106), `useChartFocus.ts` (98),
`useObservation.ts` (68). Already a store abstraction behind
`useSyncExternalStore` (24 call sites) — the closest thing to a finished seam
in the codebase, and the template for the rest.

### React APIs the seam must abstract

1,849 hook call sites total: `useMemo` 644, `useRef` 431, `useCallback` 326,
`useEffect` 178, `useState` 152, `useImperativeHandle` 44,
`useSyncExternalStore` 24, `useId` 23, `useLayoutEffect` 14, `useContext` 13.
Plus `forwardRef` ×119, `createContext` ×15, `createElement` ×65,
`renderToStaticMarkup` ×16, error boundaries ×28, `createPortal` ×5,
`cloneElement` ×6, `isValidElement` ×7.

Every one has a Vue equivalent. Volume is the cost, not novelty.

## Constraints

- `AGENTS.md` applies: strict TS, double quotes, no semicolons, Prettier,
  ESLint. Preserve public API compatibility — this is a refactor, not a
  breaking change. Never hand-edit generated artifacts (`dist/`, README marker
  blocks, manifests); run the owning generator.
- Zero behavior change to the React package. Gates: `npm run typescript`,
  `npm run test`, `npm run size` (30 export subpaths have bundle budgets),
  `npm run check:api-surface`, `npm run check:pack`, and the Playwright visual
  suite (1,554 integration-test files) — snapshots must not move.
- Do not widen entry graphs. `check:entry-graph-size` and
  `check:multi-import-size` will catch a core that accidentally pulls chart
  components into `semiotic/utils` or `semiotic/data`.
- 130k LOC of unit tests exist. Logic tests should survive the extraction
  unchanged; if a test has to change, that is a signal the seam moved behavior.

## Open questions the plan must answer

1. **What is the seam?** Plain functions + caller-owned memoization, a minimal
   signal protocol, or a small adapter interface each framework implements?
   `store/`'s `useSyncExternalStore` pattern is prior art in-repo.
2. **Where does memoization live?** 644 `useMemo` sites encode real perf
   assumptions. Pushing them to the driver risks regressions the benchmarks
   (`benchmarks/unit/*.bench.ts`, `bench:compare`) must catch.
3. **What replaces JSX in `charts/shared`?** Annotations, tooltips, legends,
   and error UI return elements today. Options: a neutral element descriptor
   the driver realizes, or keep these React-only and let each framework own
   its chrome.
4. **Packaging**: internal `src/core/` boundary enforced by lint, or a real
   `@semiotic/core` package? The second forces a monorepo and touches release
   tooling (132 npm scripts); the first is reversible.
5. **`useImperativeHandle` ×44 / `forwardRef` ×119** — the streaming push API
   is the most framework-shaped surface in the library. Does the core expose a
   plain imperative object each driver wraps?
6. **Scope of phase 1**: all three areas above, or `stream/useFrame` + `store/`
   first as a vertical slice through one chart family to validate the seam
   before committing to 32 more files?
7. **SSR**: `renderToStaticMarkup` ×16 in `server/` (9.2k LOC, 17 React files).
   In scope for the extraction, or deferred with the rest of the Vue work?

## Explicitly out of scope

Vue components, Vue SSR, Vue docs, dual packaging, `configToJSX` → SFC codegen.
Those follow once the seam is proven.
