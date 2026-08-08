/**
 * Pure construction of selection clauses, and the brush-extent normalization
 * that feeds them.
 *
 * These are the bodies of the `useCallback`s in `store/useSelection.ts`. The
 * clause *store* stays in the driver for now (it is a `createStore` instance);
 * what moves here is every piece of logic that turns raw interaction values —
 * field/value maps, a datum, a brush extent — into a clause. A second driver
 * reuses all of it and only supplies its own callback memoization.
 */
import type { Datum } from "../charts/shared/datumTypes"
import { hasOwnEnumerableKey } from "./reactive"

export interface PointFieldConstraint {
  type: "point"
  values: Set<unknown>
}

export interface IntervalFieldConstraint {
  type: "interval"
  range: [number, number]
}

export type FieldSelection = PointFieldConstraint | IntervalFieldConstraint

export interface SelectionClause {
  clientId: string
  type: "point" | "interval"
  fields: Record<string, FieldSelection>
}

/**
 * Build a point clause from a field → values map. Returns `null` when the map
 * is empty, which callers treat as "don't write" — an empty clause would
 * otherwise register as an active selection that matches nothing.
 */
export function buildPointClause(
  clientId: string,
  fieldValues: Record<string, unknown[]>
): SelectionClause | null {
  const fields: Record<string, FieldSelection> = {}
  let hasFields = false
  for (const [field, values] of Object.entries(fieldValues)) {
    fields[field] = { type: "point", values: new Set(values) }
    hasFields = true
  }
  if (!hasFields) return null
  return { clientId, type: "point", fields }
}

/** Build an interval clause from a field → range map. `null` when empty. */
export function buildIntervalClause(
  clientId: string,
  fieldRanges: Record<string, [number, number]>
): SelectionClause | null {
  const fields: Record<string, FieldSelection> = {}
  let hasFields = false
  for (const [field, range] of Object.entries(fieldRanges)) {
    fields[field] = { type: "interval", range }
    hasFields = true
  }
  if (!hasFields) return null
  return { clientId, type: "interval", fields }
}

/**
 * Project a datum onto the given fields as a point-selection map. Fields the
 * datum does not carry are omitted, and an all-omitted result is `null` so the
 * caller clears instead of writing an empty clause.
 */
export function datumToFieldValues(
  datum: Datum,
  fields: string[]
): Record<string, unknown[]> | null {
  const fieldValues: Record<string, unknown[]> = {}
  for (const field of fields) {
    const val = datum[field]
    if (val !== undefined) {
      fieldValues[field] = [val]
    }
  }
  return hasOwnEnumerableKey(fieldValues) ? fieldValues : null
}

// ── Brush extents ──────────────────────────────────────────────────────────

export type LinearBrushExtent = [number, number]
export type XYBrushExtent = [[number, number], [number, number]]
export type BrushExtent = LinearBrushExtent | XYBrushExtent | [number, number][]

export type BrushType = "xyBrush" | "xBrush" | "yBrush"

export function isXYBrushExtent(extent: BrushExtent): extent is XYBrushExtent {
  return (
    extent.length === 2 &&
    Array.isArray(extent[0]) &&
    extent[0].length === 2 &&
    Array.isArray(extent[1]) &&
    extent[1].length === 2
  )
}

export function isLinearBrushExtent(
  extent: BrushExtent
): extent is LinearBrushExtent {
  return (
    extent.length === 2 &&
    typeof extent[0] === "number" &&
    typeof extent[1] === "number"
  )
}

/** Which brush a pair of optional axis fields implies. */
export function brushTypeFor(
  xField: string | undefined,
  yField: string | undefined
): BrushType {
  return xField && yField ? "xyBrush" : xField ? "xBrush" : "yBrush"
}

/**
 * Normalize a brush extent into a field → `[lo, hi]` map, ordering each pair so
 * a brush dragged right-to-left reads the same as left-to-right.
 *
 * Returns `null` when the extent produced no ranges — an extent whose shape
 * does not match the brush type, or a brush with no mapped fields. Callers
 * treat that as "don't write".
 */
export function brushExtentToFieldRanges(
  extent: BrushExtent,
  brushType: BrushType,
  xField: string | undefined,
  yField: string | undefined
): Record<string, [number, number]> | null {
  const fieldRanges: Record<string, [number, number]> = {}

  if (brushType === "xyBrush" && isXYBrushExtent(extent)) {
    // extent = [[x0, y0], [x1, y1]]
    if (xField)
      fieldRanges[xField] = [
        Math.min(extent[0][0], extent[1][0]),
        Math.max(extent[0][0], extent[1][0])
      ]
    if (yField)
      fieldRanges[yField] = [
        Math.min(extent[0][1], extent[1][1]),
        Math.max(extent[0][1], extent[1][1])
      ]
  } else if (brushType === "xBrush" && isLinearBrushExtent(extent)) {
    if (xField)
      fieldRanges[xField] = [
        Math.min(extent[0], extent[1]),
        Math.max(extent[0], extent[1])
      ]
  } else if (brushType === "yBrush" && isLinearBrushExtent(extent)) {
    if (yField)
      fieldRanges[yField] = [
        Math.min(extent[0], extent[1]),
        Math.max(extent[0], extent[1])
      ]
  }

  return hasOwnEnumerableKey(fieldRanges) ? fieldRanges : null
}
