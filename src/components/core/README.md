# `src/components/core/` — the framework-agnostic boundary

Chart logic that no framework owns. A driver (React today, potentially another
tomorrow) sits above this directory and adapts it; nothing in here knows a
driver exists.

This is a directory boundary, not a package. Nothing here is published, and
there is no `semiotic/core` export subpath. See
`specs/adr-core-boundary.md` for why.

## The contract

1. **No React.** No `react`, `react-dom`, or `react/jsx-runtime` import — value
   or type. Enforced by `.oxlintrc.json`'s `no-restricted-imports` override and
   by `npm run check:core-purity`.
2. **No upward imports.** Core may import from core and from other
   framework-free modules. It may not import from driver directories
   (`charts/`, `stream/` hooks, `store/`, `server/`, `controls/`, …). The
   dependency arrow points one way.
3. **No module-load side effects.** Nothing runs at import time — no observer
   registration, no DOM access, no store construction. Import a core module and
   nothing happens until you call something.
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
