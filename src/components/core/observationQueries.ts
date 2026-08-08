/**
 * Pure queries over an observation log.
 *
 * These are the bodies of the two `useMemo`s in `store/useObservation.ts` and
 * `store/useChartFocus.ts`. The hooks keep their memo boundaries and now call
 * through to here; a second driver reuses the same filtering and focus
 * normalization with whatever memoization it has.
 */
import type { ChartObservation } from "./observationTypes"

export interface ObservationFilter {
  /** Max observations to return (default 50). Keeps the newest. */
  limit?: number
  /** Restrict to these observation types. */
  types?: ChartObservation["type"][]
  /** Restrict to one chart instance. */
  chartId?: string
}

/**
 * Filter an observation log, newest last. Returns the input array unchanged
 * when no filter narrows it — callers rely on that identity to skip work.
 */
export function filterObservations(
  observations: ChartObservation[],
  { limit = 50, types, chartId }: ObservationFilter = {}
): ChartObservation[] {
  let result = observations

  if (types && types.length > 0) {
    const typeSet = new Set(types)
    result = result.filter((o) => typeSet.has(o.type))
  }

  if (chartId) {
    result = result.filter((o) => o.chartId === chartId)
  }

  if (result.length > limit) {
    result = result.slice(result.length - limit)
  }

  return result
}

/**
 * The focus shape `useChartInterrogation` consumes: the datum the reader is
 * currently pointing at, plus where it is on screen.
 *
 * Structurally identical to `InterrogationFocus` in
 * `store/useChartInterrogation.ts`, which is where it is declared; declared
 * again here rather than imported because that module reaches React, and the
 * boundary may not.
 */
export interface ObservationFocus {
  datum: Record<string, unknown>
  x?: number
  y?: number
  source?: "hover" | "click" | "selection" | "manual"
}

/**
 * Normalize the latest observation into a focus, or `null` when there is
 * nothing to focus on.
 *
 * The `*-end` types mean "the reader moved away", so they clear focus rather
 * than leaving it stuck on the previous datum. `hover` and `click` carry the
 * datum directly; `selection` carries it under `selection.fields`. Every other
 * observation type is not a focus signal at all.
 */
export function observationToFocus(
  latest: ChartObservation | null | undefined
): ObservationFocus | null {
  if (!latest) return null
  if (
    latest.type === "hover-end" ||
    latest.type === "selection-end" ||
    latest.type === "brush-end" ||
    latest.type === "click-end"
  ) {
    return null
  }
  let datum: unknown
  if (latest.type === "selection") {
    datum = latest.selection.fields
  } else if (latest.type === "hover" || latest.type === "click") {
    datum = latest.datum
  } else {
    return null
  }
  if (!datum || typeof datum !== "object") return null
  return {
    datum: datum as Record<string, unknown>,
    x: (latest as { x?: number }).x,
    y: (latest as { y?: number }).y,
    source: latest.type as ObservationFocus["source"]
  }
}

/**
 * Observation types that count as "reader attention" by default: hover, click
 * and selection, plus their `-end` variants so moving away clears focus.
 */
export const DEFAULT_FOCUS_TYPES: ChartObservation["type"][] = [
  "hover",
  "hover-end",
  "click",
  "click-end",
  "selection",
  "selection-end",
  "brush-end"
]
