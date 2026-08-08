"use client"
import { useState, useEffect } from "react"
import {
  createMediaQuerySource,
  FORCED_COLORS_QUERY,
  queryMatches,
  REDUCED_MOTION_QUERY
} from "../core/observers"

/**
 * React bindings over the media-query sources in `core/observers.ts`. The
 * `matchMedia` wiring and the Safari 14 listener fallback live there; these
 * hooks are the React state around it.
 *
 * Deliberately `useState` + `useEffect` rather than `useSyncExternalStore`: the
 * synchronous initializer is what avoids a flash of animation on first paint,
 * and switching to a server snapshot would change first-render output on the
 * client. Same reason the effect re-reads `matches` before subscribing — the
 * preference can change between the initializer and the effect.
 */

export { addMqlListener } from "../core/observers"

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => queryMatches(query))

  useEffect(() => {
    // Subscribe first: that is what primes the source from the live
    // MediaQueryList, so the re-read below sees the current value.
    const source = createMediaQuerySource(query)
    const unsubscribe = source.subscribe(() => setMatches(source.getState()))
    setMatches(source.getState())
    return unsubscribe
  }, [query])

  return matches
}

/**
 * SSR-safe hook that returns true when the user prefers reduced motion.
 * Initializes from matchMedia synchronously to avoid a flash of animation.
 */
export function useReducedMotion(): boolean {
  return useMediaQuery(REDUCED_MOTION_QUERY)
}

/**
 * SSR-safe hook that returns true when forced-colors or high-contrast mode is active.
 */
export function useHighContrast(): boolean {
  return useMediaQuery(FORCED_COLORS_QUERY)
}
