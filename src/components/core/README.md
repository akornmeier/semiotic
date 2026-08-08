# `src/components/core/` — the framework-agnostic boundary

Chart logic that no framework owns. A driver (React today, potentially another
tomorrow) sits above this directory and adapts it; nothing in here knows a
driver exists.

This is a directory boundary, not a package. Nothing here is published, and
there is no `semiotic/core` export subpath. See
`specs/adr-core-boundary.md` for why.

## The contract

1. **No React at runtime.** `npm run check:core-purity` walks the import graph
   of every boundary file and hard-fails if `react`/`react-dom`/
   `react/jsx-runtime` is reachable through a *value* import anywhere in it —
   direct or many hops away. A graph that only reaches React through an
   `import type` hop (erased at build, so nothing ships) is tolerated as a
   shrink-only ratchet against `scripts/core-purity-baseline.json`: existing
   entries pass, new ones fail the build. Separately, `.oxlintrc.json`'s
   `no-restricted-imports` override blocks any file in this directory from
   directly writing `import`/`import type ... from "react"` itself, so that
   case is caught in the editor before the graph walk ever runs.
2. **Framework-free, not directory-isolated.** The dependency arrow points one
   way — core may not pull React in — but that is checked by whether React is
   *reachable*, not by which directory a module lives in. Core already imports
   upward: `frameController.ts` and `observers.ts` pull runtime code from
   `stream/titleLayout` and `stream/responsiveSize` (both framework-free
   despite the directory), and `frameTypes.ts`, `interrogationController.ts`,
   `observationTypes.ts`, and `selectionClauses.ts` pull `import type` shapes
   from `realtime/lifecycleBands`, `charts/shared/datumTypes`, and
   `controls/controlContract`. Each is sanctioned because it carries no React
   value import; adding a new upward import is fine under the same condition —
   run `npm run check:core-purity` to confirm before merging.
3. **No module-load side effects.** Nothing runs at import time that reaches
   outside the module: no observer registration, no DOM access, no timers, no
   network or async I/O. Allocating empty in-memory state at module scope — a
   `Map`, a `Set`, a plain object literal — is not a side effect: it does
   nothing observable until a driver calls in. `core/crosshairController.ts`
   is the existing example: its module-scope `state`/`listeners` are empty
   containers, safe to import from a Server Component, and distinct from
   "store construction" in the sense this rule means to forbid (wiring up
   observers, opening connections, scheduling work).
4. **RSC-importable.** React Server Components ship a build of `react` that
   omits `createContext` and the rest of the client-only surface, and
   `semiotic/server` pulls in module-level constructions. Rule 1 makes this
   structural: a module with zero React imports cannot trip it. Rule 3 keeps it
   true for everything else. `store/createStore.rsc-safety.test.tsx` is the
   existing guard.

## The four seam kinds

Anything added here should be recognizably one of these. If it is none of them,
it probably belongs in the driver.

| Kind | Shape | In-repo prior art |
|---|---|---|
| Reactive state | `Source<T>`: `{ getState, subscribe }` | `createStore.tsx`, consumed at 24 `useSyncExternalStore` sites |
| Lifecycle | a plain controller object with injected dependencies | `stream/FrameRuntime.ts` |
| Derivation | a pure `compute*()` function, memoized by the caller | the 644 `useMemo` sites wrap these already |
| Presentation | pure layout returning descriptors; the driver realizes them | `stream/renderers` does this for marks |

## Adding a module

- Name it for what it produces (`chartSetup.ts`, `frameController.ts`), not for
  the hook it came from.
- Export the pure function or controller factory. Leave the hook wrapper in the
  driver, re-exporting from its original path so no call site moves.
- When you move a `useMemo` body here, keep one core call per existing memo
  boundary. Do not merge or split boundaries in the same change that moves the
  code — `npm run bench && npm run bench:compare` is the only instrument that
  sees that break.
- Use `memoOne` when a derivation is called per-datum, so a driver without a
  dependency array is not forced to recompute per row.
- Run `npm run check:core-purity` before committing.

## Also enforced outside this directory

The same no-React rule is applied to directories that are already pure, to lock
that in: `stream/renderers`, `stream/layouts`, `stream/xySceneBuilders`,
`stream/ordinalSceneBuilders`, `data`, `geometry`, `export`. Adding a React
import to any of them is a lint error, not a review comment.
