/**
 * Browser environment observers, exposed as things a driver can subscribe to
 * rather than as hooks.
 *
 * `useReducedMotion`, `useHighContrast` and `useResponsiveSize` were each a
 * thin `useState` + `useEffect` wrapper around `matchMedia` or `ResizeObserver`.
 * The wiring — the Safari 14 listener fallback, the SSR guards, the
 * measurement dedupe — is what a second driver would otherwise reimplement, so
 * it lives here; the hooks keep only their React state.
 *
 * Nothing runs at module load: no query is registered and no observer is
 * constructed until a factory is called. Safe to import from a Server
 * Component.
 */
import {
  resolveResponsiveDimension,
  type ResponsiveSizeOptions
} from "../stream/responsiveSize"
import type { Source } from "./reactive"

// ── Media queries ──────────────────────────────────────────────────────────

/**
 * Register a `MediaQueryList` change listener, returning its unsubscribe.
 *
 * Safari 14 and older only implement the legacy `addListener`/`removeListener`
 * pair, so fall back to it when the standard `addEventListener` is missing.
 */
export function addMqlListener(
  mql: MediaQueryList,
  handler: (e: MediaQueryListEvent) => void
): () => void {
  if (typeof mql.addEventListener === "function") {
    mql.addEventListener("change", handler)
    return () => mql.removeEventListener("change", handler)
  }
  // Safari 14 and older: legacy API
  type LegacyMediaQueryList = MediaQueryList & {
    addListener: (listener: (event: MediaQueryListEvent) => void) => void
    removeListener: (listener: (event: MediaQueryListEvent) => void) => void
  }
  const legacyMql = mql as LegacyMediaQueryList
  legacyMql.addListener(handler)
  return () => legacyMql.removeListener(handler)
}

/** SSR-safe `matchMedia` check. `false` wherever `matchMedia` is unavailable. */
export function queryMatches(query: string): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false
  return window.matchMedia(query).matches
}

/**
 * A media query as a `Source<boolean>`. `false` on the server.
 *
 * While subscribed, `getState` returns the value carried by the last `change`
 * event rather than re-reading the `MediaQueryList`. Those agree in a browser —
 * `mql.matches` is updated before the event fires — but the event is the
 * authoritative signal, and trusting it keeps the source correct under a test
 * double whose `matches` is static. Before the first subscribe, and after
 * unsubscribing, `getState` falls back to reading `matchMedia` directly.
 */
export function createMediaQuerySource(query: string): Source<boolean> {
  let latest: boolean | null = null
  return {
    getState: () => latest ?? queryMatches(query),
    subscribe(cb) {
      if (typeof window === "undefined" || !window.matchMedia) return () => {}
      const mql = window.matchMedia(query)
      latest = mql.matches
      const off = addMqlListener(mql, (e) => {
        latest = e.matches
        cb()
      })
      return () => {
        latest = null
        off()
      }
    }
  }
}

/** The query behind reduced-motion preference. */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)"
/** The query behind forced-colors / high-contrast mode. */
export const FORCED_COLORS_QUERY = "(forced-colors: active)"

// ── Element size ───────────────────────────────────────────────────────────

/** A container measurement, already quantized by the responsive options. */
export interface SizeMeasurement {
  w: number
  h: number
}

/**
 * Observe an element's content box, reporting quantized measurements.
 *
 * `onMeasure` fires only when the *resolved* measurement changes — raw
 * `ResizeObserver` output is passed through `resolveResponsiveDimension` first,
 * so a container drifting by a pixel inside one quantization step reports
 * nothing. Returns the disconnect function; a no-op where `ResizeObserver` is
 * unavailable.
 */
export function observeElementSize(
  el: Element,
  options: ResponsiveSizeOptions,
  onMeasure: (measurement: SizeMeasurement) => void
): () => void {
  if (typeof ResizeObserver === "undefined") return () => {}

  const resolveMeasurement = (
    width: number,
    height: number
  ): SizeMeasurement => ({
    w: resolveResponsiveDimension(
      width,
      options.minWidth,
      options.maxWidth,
      options.widthStep
    ),
    h: resolveResponsiveDimension(
      height,
      options.minHeight,
      options.maxHeight,
      options.heightStep
    )
  })

  let lastMeasurement: SizeMeasurement | null = null

  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const { width, height } = entry.contentRect
      const next = resolveMeasurement(width, height)
      if (measurementsEqual(lastMeasurement, next)) continue
      lastMeasurement = next
      onMeasure(next)
    }
  })
  observer.observe(el)
  return () => observer.disconnect()
}

/**
 * Combine the declared base size with the latest measurement, per axis.
 *
 * An axis that is not responsive — or that has no measurement yet — keeps its
 * base value, which is what makes the first paint use the `size` prop rather
 * than zero.
 */
export function resolveEffectiveSize(
  baseSize: [number, number],
  measured: SizeMeasurement | null,
  responsiveWidth: boolean | undefined,
  responsiveHeight: boolean | undefined
): [number, number] {
  return [
    responsiveWidth && measured ? measured.w : baseSize[0],
    responsiveHeight && measured ? measured.h : baseSize[1]
  ]
}

/** True when two measurements are interchangeable. */
export function measurementsEqual(
  a: SizeMeasurement | null,
  b: SizeMeasurement | null
): boolean {
  if (a === null || b === null) return a === b
  return a.w === b.w && a.h === b.h
}

// ── Staleness ──────────────────────────────────────────────────────────────

/**
 * Decide whether a staleness poll should repaint.
 *
 * A repaint is owed whenever the resolved *band* changes, not just when the
 * binary `isStale` flips — that is what lets the graded ramp advance through
 * aging → stale → expired while `isStale` has already been true the whole time.
 *
 * Pure: the caller supplies the previous band and flag and applies whatever
 * comes back. `null` means nothing changed and nothing should be scheduled.
 */
export function evaluateStalenessTransition(
  resolved: { band: string; isStale: boolean },
  lastBand: string,
  isStale: boolean
): { band: string; isStale: boolean; isStaleChanged: boolean } | null {
  if (resolved.band === lastBand && resolved.isStale === isStale) return null
  return {
    band: resolved.band,
    isStale: resolved.isStale,
    isStaleChanged: resolved.isStale !== isStale
  }
}

/** The interval, in ms, at which a frame re-checks its data's freshness. */
export const STALENESS_POLL_MS = 1000

// ── Document visibility ────────────────────────────────────────────────────

/**
 * Document visibility as a `Source<boolean>`. `true` on the server and
 * anywhere `document` is unavailable, so a frame never starts out frozen.
 */
export function createVisibilitySource(): Source<boolean> {
  return {
    getState: () => typeof document === "undefined" || !document.hidden,
    subscribe(cb) {
      if (typeof document === "undefined") return () => {}
      const handler = () => cb()
      document.addEventListener("visibilitychange", handler)
      return () => document.removeEventListener("visibilitychange", handler)
    }
  }
}
