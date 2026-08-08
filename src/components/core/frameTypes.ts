/**
 * Frame configuration types that are plain data.
 *
 * `stream/types.ts` is the frame type barrel and carries
 * `import type { ReactNode } from "react"` for its callback and slot types, so
 * every module importing from it inherits a React-shaped type — including 105
 * files under the framework-agnostic boundary (see
 * `scripts/core-purity-baseline.json`). The configs here are pure and were
 * blocking core modules that have nothing to do with rendering, so they moved
 * down. `stream/types.ts` re-exports both, so no import site changed.
 *
 * This is the first slice of neutralizing that barrel; the rest is phase 5's
 * descriptor work.
 */
import type {
  LifecycleBand,
  LifecycleBandThresholds
} from "../realtime/lifecycleBands"

export interface TransitionConfig {
  /** Animation duration in ms (default: 300) */
  duration?: number
  /** Easing function (default: "ease-out") */
  easing?: "ease-out" | "linear"
}

export interface StalenessConfig {
  /**
   * ms without data before "stale" (default: 5000). In graded mode this
   * is the base TTL the lifecycle bands are measured against — `aging`
   * begins here, `stale` at 1.5×, `expired` at 3× (overridable).
   */
  threshold?: number
  /** Canvas alpha when stale, binary mode (default: 0.5) */
  dimOpacity?: number
  /** Render LIVE/STALE badge (default: false) */
  showBadge?: boolean
  /** Badge position (default: "top-right") */
  badgePosition?: "top-left" | "top-right" | "bottom-left" | "bottom-right"
  /**
   * Opt into graded (banded) staleness. Instead of a single live→stale
   * flip at `threshold`, frames that support graded staleness dim
   * progressively through fresh → aging → stale → expired as idle time
   * crosses multiples of `threshold`, sharing one schedule with per-datum
   * decay and annotation freshness. (Currently honored by `StreamXYFrame`,
   * which backs the realtime XY charts; other frames treat it as binary.)
   * `true` uses the default per-band opacities; pass an object to override
   * the band thresholds or opacities.
   */
  graded?:
    | boolean
    | {
        /** Multiples of `threshold` marking each band edge (see LifecycleBandThresholds). */
        thresholds?: LifecycleBandThresholds
        /** Per-band canvas alpha override. Missing bands use the defaults. */
        opacities?: Partial<Record<LifecycleBand, number>>
      }
}
