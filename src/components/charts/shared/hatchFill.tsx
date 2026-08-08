// NOTE: intentionally no "use client" directive — this module is imported by
// the server SVG path (semiotic/server via staticAnnotations + geo configs) and
// must stay server-importable in RSC frameworks. It has no hooks or top-level
// browser access; the only canvas API (resolveHatchCanvasPattern) runs at call
// time, not module eval.
/**
 * Declarative hatch-fill descriptor that renders as a diagonal-line pattern
 * on both rendering backends.
 *
 * `HatchFill` is a plain, serializable descriptor that
 * can be set directly as `style.fill`. The canvas renderer resolves it to a
 * `CanvasPattern` (`resolveHatchCanvasPattern`); the SVG serializer resolves
 * it to a `<pattern>` def + `url(#id)` (`hatchPatternDef` / `hatchFillId`).
 * One declaration, both mediums — so a bar hatched via a style rule looks
 * identical whether it is drawn to canvas in the browser or serialized to
 * SVG on the server.
 *
 * The descriptor, its predicates and canvas resolution live in
 * `hatchFillCore.ts` so the framework-agnostic canvas renderers can use them
 * without React in their import graph; this module adds the SVG element
 * producers and re-exports the core so no call site has to know about the
 * split.
 *
 * @example
 * ```tsx
 * <BarChart
 *   styleRules={[
 *     { when: { gt: 10 }, style: { fill: { type: "hatch", background: "#ffd166", stroke: "#e0a92a" } } },
 *   ]}
 * />
 * ```
 */
import * as React from "react"
import { hatchFillId, isHatchFill, type HatchFill } from "./hatchFillCore"

export {
  clearHatchCanvasPatternCacheForTests,
  hatchFillId,
  hatchFillKey,
  isHatchFill,
  resolveHatchCanvasPattern,
  type HatchFill
} from "./hatchFillCore"

/**
 * Render a `HatchFill` descriptor as an SVG `<pattern>` element.
 * Place the returned element inside `<defs>` (or anywhere valid) and set
 * `fill="url(#id)"` on the target shape. Mirrors the canvas tile exactly:
 * parallel lines rotated by `angle` so the two backends read identically.
 */
export function hatchPatternDef(h: HatchFill, id: string): React.ReactElement {
  const {
    background = "transparent",
    stroke = "#000",
    lineWidth = 1.5,
    spacing = 6,
    angle = 45,
    lineOpacity = 1
  } = h
  const size = Math.max(8, Math.ceil(spacing * 2))
  return (
    <pattern
      key={id}
      id={id}
      width={size}
      height={size}
      patternUnits="userSpaceOnUse"
      patternTransform={angle !== 0 ? `rotate(${angle})` : undefined}
    >
      {background && background !== "transparent" && (
        <rect width={size} height={size} fill={background} />
      )}
      {/* Parallel vertical lines; patternTransform rotates them to `angle`. */}
      <line
        x1={0}
        y1={0}
        x2={0}
        y2={size}
        stroke={stroke}
        strokeWidth={lineWidth}
        strokeOpacity={lineOpacity}
      />
      <line
        x1={spacing}
        y1={0}
        x2={spacing}
        y2={size}
        stroke={stroke}
        strokeWidth={lineWidth}
        strokeOpacity={lineOpacity}
      />
    </pattern>
  )
}

/**
 * Resolve a `style.fill` for an SVG shape. Returns the paint string to use
 * plus, when the fill is a `HatchFill`, the `<pattern>` def to inject.
 *
 * @param fill    the raw `style.fill` (string color, `HatchFill`, or `CanvasPattern`)
 * @param idBase  prefix for the generated pattern id (should be node-unique-ish)
 * @param fallback solid color used when `fill` is null/undefined or a raw CanvasPattern
 */
export function resolveSvgFill(
  fill: string | HatchFill | CanvasPattern | null | undefined,
  idBase: string,
  fallback = "#4e79a7"
): { fill: string; def?: React.ReactElement } {
  if (isHatchFill(fill)) {
    const id = hatchFillId(idBase, fill)
    return { fill: `url(#${id})`, def: hatchPatternDef(fill, id) }
  }
  if (!fill || typeof fill !== "string") return { fill: fallback }
  return { fill }
}
