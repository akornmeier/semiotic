import { useRef, useState, useEffect, type RefObject } from "react"
import type { ResponsiveSizeOptions } from "./responsiveSize"
import {
  measurementsEqual,
  observeElementSize,
  resolveEffectiveSize,
  type SizeMeasurement
} from "../core/observers"

export { resolveResponsiveDimension } from "./responsiveSize"
export type { ResponsiveSizeOptions } from "./responsiveSize"

/**
 * Hook that measures the parent container and returns responsive dimensions.
 * Uses ResizeObserver to track container size changes.
 *
 * The observation and quantization live in `core/observers.ts`; this hook owns
 * the container ref and the measured-size state.
 *
 * @param baseSize - The default [width, height] from the size prop
 * @param responsiveWidth - Whether width should follow container width
 * @param responsiveHeight - Whether height should follow container height
 * @param options - Optional min/max and resize-quantization constraints
 * @returns [containerRef, effectiveSize] — attach the ref to the container div
 */
export function useResponsiveSize(
  baseSize: [number, number],
  responsiveWidth?: boolean,
  responsiveHeight?: boolean,
  options: ResponsiveSizeOptions = {}
): [RefObject<HTMLDivElement | null>, [number, number]] {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [measured, setMeasured] = useState<SizeMeasurement | null>(null)

  useEffect(() => {
    if (!responsiveWidth && !responsiveHeight) return
    const el = containerRef.current
    if (!el) return

    // Hold the previous measurement so an unchanged resolved size keeps its
    // object identity and does not re-render the frame.
    return observeElementSize(el, options, (next) =>
      setMeasured((prev) => (measurementsEqual(prev, next) ? prev : next))
    )
  }, [
    responsiveWidth,
    responsiveHeight,
    options.minWidth,
    options.maxWidth,
    options.widthStep,
    options.minHeight,
    options.maxHeight,
    options.heightStep
  ])

  return [
    containerRef,
    resolveEffectiveSize(baseSize, measured, responsiveWidth, responsiveHeight)
  ]
}
