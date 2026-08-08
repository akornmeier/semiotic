/**
 * Last-arguments identity cache — the core-side equivalent of a `useMemo`
 * dependency array.
 *
 * The extraction moves ~644 `useMemo` bodies out of hooks and into pure
 * `compute*()` functions. Each of those memos encodes a real performance
 * assumption, and the rule for the phases that move them is one core call per
 * existing memo boundary, never merging or splitting. Where the caller is a
 * driver with its own memoization that is enough. Where it is not — a
 * derivation called per datum, or a driver without a dependency array — the
 * boundary has to travel with the function, and that is what this is for.
 *
 * Cache depth is one, matching `useMemo`: a call with the previous arguments
 * hits, anything else recomputes and replaces. Deliberately not an LRU. A
 * deeper cache would change recompute behavior rather than preserve it, and
 * preserving it is the entire point.
 *
 * Arguments are compared with `Object.is`, positionally, which is what a
 * dependency array does. Pass a custom `areEqual` for value semantics.
 *
 * @example
 * ```ts
 * const resolveStyle = memoOne(computePointStyle)
 * // Called per datum in a render loop; recomputes only when inputs change.
 * for (const d of data) marks.push(resolveStyle(d.value, theme))
 * ```
 */
export function memoOne<A extends unknown[], R>(
  fn: (...args: A) => R,
  areEqual: (a: A, b: A) => boolean = shallowArgsEqual
): (...args: A) => R {
  let lastArgs: A | null = null
  let lastResult: R
  return (...args: A): R => {
    if (lastArgs !== null && areEqual(lastArgs, args)) return lastResult
    lastArgs = args
    lastResult = fn(...args)
    return lastResult
  }
}

/** Positional `Object.is` comparison — the semantics of a dependency array. */
export function shallowArgsEqual<A extends unknown[]>(a: A, b: A): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false
  }
  return true
}
