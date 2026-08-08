/**
 * The reactive protocol: the one piece of shared state machinery the
 * framework-agnostic core exposes.
 *
 * A `Source<T>` is a `getState` / `subscribe` pair — deliberately the exact
 * shape React's `useSyncExternalStore` consumes, because that is what this was
 * before it moved here (it lived privately inside `store/createStore.tsx` and
 * fed 24 `useSyncExternalStore` call sites). Vue reads the same shape with
 * `shallowRef` + `onScopeDispose`, Svelte with a store contract adapter.
 *
 * Not a signals library: no dependency tracking, no computed graph, no
 * scheduler. A driver already owns all of that. Anything stateful in the core
 * exposes a `Source<T>`; anything derived is a plain function the caller
 * memoizes (see `memoOne`).
 *
 * @see src/components/core/README.md for the boundary contract.
 */

/**
 * Read-and-observe handle over a piece of state. `subscribe` returns its own
 * unsubscribe function; listeners are notified after `getState` would return
 * the new value, never before.
 */
export interface Source<T> {
  getState(): T
  subscribe: (cb: () => void) => () => void
}

/**
 * Build a `Source<T>` from a state factory.
 *
 * `fn` receives a `set` that takes an updater returning a *partial* next state,
 * which is shallow-merged into the current state. An updater returning an empty
 * object is a no-op and notifies nobody — that check is what keeps a store from
 * waking every subscriber on a write that changed nothing.
 *
 * `initialState` is shallow-merged over the factory's result, so a caller can
 * seed a store without the factory knowing about it.
 */
export function createSource<T>(
  fn: (set: (updater: (current: T) => Partial<T>) => void) => T,
  initialState?: Partial<T>
): Source<T> {
  const listeners = new Set<() => void>()
  let state = {
    ...fn(set),
    ...(initialState ?? {})
  } as T

  function set(updater: (current: T) => Partial<T>) {
    const update = updater(state)
    if (!hasOwnEnumerableKey(update)) return
    state = { ...state, ...update } as T
    for (const listener of listeners) {
      listener()
    }
  }

  function subscribe(cb: () => void) {
    listeners.add(cb)
    return () => {
      listeners.delete(cb)
    }
  }

  return {
    getState() {
      return state
    },
    subscribe
  }
}

/** True if `value` has at least one of its own enumerable keys. */
export function hasOwnEnumerableKey(value: object): boolean {
  for (const key in value) {
    if (Object.prototype.hasOwnProperty.call(value, key)) return true
  }
  return false
}
