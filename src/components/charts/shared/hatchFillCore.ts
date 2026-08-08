// NOTE: intentionally no "use client" directive — this module is imported by
// the server SVG path (semiotic/server via staticAnnotations + geo configs) and
// must stay server-importable in RSC frameworks. It has no hooks or top-level
// browser access; the only canvas API (resolveHatchCanvasPattern) runs at call
// time, not module eval.
/**
 * Framework-free half of the hatch-fill descriptor: the type, its predicates,
 * its identity/caching helpers, and canvas resolution. The SVG element
 * producers (`hatchPatternDef`, `resolveSvgFill`) live in `hatchFill.tsx`,
 * which re-exports everything here so no import site has to choose.
 *
 * Split so the canvas renderers under the framework-agnostic boundary can use
 * the descriptor without pulling React into their graph — see
 * `src/components/core/README.md` and `npm run check:core-purity`.
 *
 * @see hatchFill.tsx for the descriptor's usage documentation.
 */
import { createHatchPattern } from "./hatchPattern"
import { resolveCSSColor } from "../../stream/renderers/resolveCSSColor"

/**
 * A declarative diagonal-hatch fill. Assign it anywhere a `style.fill`
 * is accepted (`pieceStyle`, `styleRules`, annotation region `fill`).
 * Backend-agnostic: resolved to a `CanvasPattern` for canvas and an SVG
 * `<pattern>` for SSR / the SVG overlay.
 */
export interface HatchFill {
  /** Discriminator — marks this fill as a hatch descriptor. */
  type: "hatch"
  /** Tile background color painted under the lines. @default "transparent" */
  background?: string
  /** Color of the diagonal lines. @default "#000" */
  stroke?: string
  /** Width of the diagonal lines in px. @default 1.5 */
  lineWidth?: number
  /** Spacing between lines in px. @default 6 */
  spacing?: number
  /** Angle of the lines in degrees (0 = horizontal, 45 = diagonal). @default 45 */
  angle?: number
  /** Opacity applied to the hatch lines (SVG `<line>` stroke opacity). @default 1 */
  lineOpacity?: number
}

/** Type guard — is a resolved `style.fill` a `HatchFill` descriptor? */
export function isHatchFill(fill: unknown): fill is HatchFill {
  return (
    typeof fill === "object" &&
    fill !== null &&
    (fill as { type?: unknown }).type === "hatch"
  )
}

/**
 * Stable, content-derived key for a hatch descriptor. Used to cache canvas
 * patterns and to mint deterministic SVG `<pattern>` ids so identical
 * descriptors dedupe rather than proliferate.
 */
export function hatchFillKey(h: HatchFill): string {
  return [
    "hatch",
    h.background ?? "transparent",
    h.stroke ?? "#000",
    h.lineWidth ?? 1.5,
    h.spacing ?? 6,
    h.angle ?? 45,
    h.lineOpacity ?? 1
  ].join("|")
}

/** Deterministic, SVG-id-safe identifier for a hatch descriptor. */
export function hatchFillId(prefix: string, h: HatchFill): string {
  // Hash the content key to a short, charset-safe suffix. A tiny FNV-1a is
  // plenty here — collisions only cost a shared (identical) pattern def.
  let hash = 0x811c9dc5
  const key = hatchFillKey(h)
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${prefix}-hatch-${(hash >>> 0).toString(36)}`
}

// Canvas patterns are cached by (content key + device-pixel-ratio) so a
// per-frame repaint reuses one pattern rather than rebuilding a tile canvas
// on every draw. DPR is part of the key because a pattern baked at 1x reads
// blurry on a 2x context. Mirrors `barFunnelCanvasRenderer`'s cache.
const _canvasPatternCache = new Map<string, CanvasPattern | null>()

/** Test helper: drop the canvas hatch cache between cases. */
export function clearHatchCanvasPatternCacheForTests(): void {
  _canvasPatternCache.clear()
}

/**
 * Resolve a `HatchFill` descriptor to a `CanvasPattern` for the given
 * context. Cached by descriptor content + DPR. Returns `null` only when
 * the environment can't create a pattern (SSR/test) — callers fall back
 * to the descriptor's `background` color.
 */
export function resolveHatchCanvasPattern(
  h: HatchFill,
  ctx: CanvasRenderingContext2D
): CanvasPattern | null {
  // CSS custom properties cannot be used as fillStyle on an offscreen tile —
  // the browser treats invalid paint as black. Resolve against the live canvas
  // DOM ancestor first; cache key includes the resolved paint so theme toggles
  // still re-bake.
  const backgroundRaw = h.background ?? "transparent"
  const strokeRaw = h.stroke ?? "#000"
  const background =
    backgroundRaw === "transparent" || backgroundRaw === "none"
      ? backgroundRaw
      : resolveCSSColor(ctx, backgroundRaw) || backgroundRaw
  const stroke = resolveCSSColor(ctx, strokeRaw) || strokeRaw || "#000"

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1
  const key = `${hatchFillKey(h)}|${background}|${stroke}@${dpr}`
  const cached = _canvasPatternCache.get(key)
  if (cached !== undefined) return cached
  const result = createHatchPattern(
    {
      background,
      stroke,
      lineWidth: h.lineWidth,
      spacing: h.spacing,
      angle: h.angle
    },
    ctx
  )
  // A real `ctx` is only ever passed on canvas, so `result` is a CanvasPattern
  // here; the descriptor branch (SSR) can't be reached. Guard anyway to keep
  // the cache strictly CanvasPattern | null.
  const pattern = isHatchFill(result) ? null : result
  _canvasPatternCache.set(key, pattern)
  return pattern
}
