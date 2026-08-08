import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { observeElementSize } from "./observers"

let resizeCallback: ResizeObserverCallback | undefined

class ResizeObserverMock {
  constructor(callback: ResizeObserverCallback) {
    resizeCallback = callback
  }
  observe = vi.fn()
  disconnect = vi.fn()
  unobserve = vi.fn()
}

describe("observeElementSize", () => {
  beforeEach(() => {
    resizeCallback = undefined
    vi.stubGlobal("ResizeObserver", ResizeObserverMock)
  })

  afterEach(() => vi.unstubAllGlobals())

  it("skips onMeasure when the resolved measurement is unchanged", () => {
    const onMeasure = vi.fn()
    observeElementSize({} as Element, {}, onMeasure)

    resizeCallback?.(
      [{ contentRect: { width: 100, height: 50 } } as ResizeObserverEntry],
      {} as ResizeObserver
    )
    // Drifts by a pixel but resolves to the same measurement (no step quantization
    // configured, so resolveResponsiveDimension rounds both to the same value).
    resizeCallback?.(
      [{ contentRect: { width: 100.2, height: 50.4 } } as ResizeObserverEntry],
      {} as ResizeObserver
    )

    expect(onMeasure).toHaveBeenCalledTimes(1)
    expect(onMeasure).toHaveBeenCalledWith({ w: 100, h: 50 })
  })

  it("still fires onMeasure when the resolved measurement changes", () => {
    const onMeasure = vi.fn()
    observeElementSize({} as Element, {}, onMeasure)

    resizeCallback?.(
      [{ contentRect: { width: 100, height: 50 } } as ResizeObserverEntry],
      {} as ResizeObserver
    )
    resizeCallback?.(
      [{ contentRect: { width: 200, height: 50 } } as ResizeObserverEntry],
      {} as ResizeObserver
    )

    expect(onMeasure).toHaveBeenCalledTimes(2)
    expect(onMeasure).toHaveBeenNthCalledWith(1, { w: 100, h: 50 })
    expect(onMeasure).toHaveBeenNthCalledWith(2, { w: 200, h: 50 })
  })
})
