/**
 * Frame lifecycle pieces that owe nothing to React: rAF-coalesced render
 * scheduling, pointer-move coalescing, and margin/geometry resolution.
 *
 * Extracted from `stream/useFrame.ts`, the composition hook all four Stream
 * Frames share. What stayed there is what React actually owns — effects,
 * `useId`, `useMemo`, the store subscription, and the graphics props whose
 * value type is `ReactNode`. What moved here is the machinery underneath: two
 * small state machines whose correctness is subtle and framework-independent,
 * and one pure geometry function.
 *
 * Follows `stream/FrameRuntime` — plain objects with injected dependencies and
 * no framework knowledge. The `MutableBox` type is deliberately structurally
 * identical to React's `MutableRefObject`, so the driver can hand a controller
 * box straight back to frame code that expects a ref without wrapping.
 */
import { reserveFrameChromeMargin } from "../stream/titleLayout"

/** A mutable cell. Structurally a React `MutableRefObject`, minus the react import. */
export interface MutableBox<T> {
  current: T
}

/**
 * The small scheduling surface a frame needs. Keeping this separate from the
 * browser global gives tests a deterministic, handle-agnostic seam without
 * coupling the frame lifecycle to a broader scheduler abstraction.
 */
export interface FrameScheduler {
  requestAnimationFrame(callback: FrameRequestCallback): number
  cancelAnimationFrame(handle: number): void
}

/**
 * `requestAnimationFrame` is a Window API. Prefer `window` when it exists
 * rather than retaining a different test/global host at module evaluation time;
 * this keeps the browser default and injected schedulers equivalent.
 */
export const browserFrameScheduler: FrameScheduler = {
  requestAnimationFrame: (callback) =>
    (typeof window === "undefined" ? globalThis : window).requestAnimationFrame(
      callback
    ),
  cancelAnimationFrame: (handle) =>
    (typeof window === "undefined" ? globalThis : window).cancelAnimationFrame(
      handle
    )
}

// ── Margin + geometry ──────────────────────────────────────────────────────

/**
 * Frame-supplied margin defaults. Each Stream Frame has its own — XY's differs
 * from Ordinal's, Network has both a default and a CENTERED variant for radial
 * chart types.
 */
export interface FrameMargin {
  top: number
  right: number
  bottom: number
  left: number
}

/**
 * Shallow-merge the caller's partial margin over the family default, then
 * reserve top chrome for a title and/or a top-positioned legend.
 *
 * Reserving before plot geometry is calculated is what stops a compact caller
 * margin from placing marks directly beneath the title.
 */
export function resolveFrameMargin(
  marginDefault: FrameMargin,
  userMargin: Partial<FrameMargin> | undefined,
  hasTitle: boolean,
  hasTopLegend: boolean
): FrameMargin {
  return reserveFrameChromeMargin(
    { ...marginDefault, ...userMargin },
    hasTitle,
    hasTopLegend
  )
}

/** Plot-area dimensions left after the margin is taken out of the frame size. */
export function resolveAdjustedSize(
  size: [number, number],
  margin: FrameMargin
): { adjustedWidth: number; adjustedHeight: number } {
  return {
    adjustedWidth: size[0] - margin.left - margin.right,
    adjustedHeight: size[1] - margin.top - margin.bottom
  }
}

// ── Render scheduling ──────────────────────────────────────────────────────

export interface RenderSchedulerController {
  /** Token of the pending rAF, or `null` if none. `0` is a valid token. */
  rafBox: MutableBox<number | null>
  /** The frame assigns its render closure here. */
  renderFnBox: MutableBox<() => void>
  /** Queue a render on the next animation frame. Coalesces. */
  schedule: () => void
  /**
   * Cancel a queued render, if any. Direct/hydration paints use this before
   * taking over so a stale rAF cannot race a synchronous frame.
   */
  cancel: () => void
  /** Swap the underlying scheduler (the frame's `frameScheduler` prop can change). */
  setScheduler: (scheduler: FrameScheduler) => void
}

/**
 * rAF-coalesced render scheduling.
 *
 * A second `schedule()` while a rAF is already pending is a no-op. The token is
 * released immediately before an rAF-driven render runs, so a render closure
 * can call `schedule()` itself — to continue an animation — without being
 * silently coalesced into the frame that is already running.
 *
 * The synchronous-scheduler handling is the subtle part and the reason this is
 * one implementation rather than four. Browsers always invoke rAF
 * asynchronously, but a useful deterministic test scheduler may flush
 * synchronously, which breaks two assumptions at once: the handle must not be
 * written back into `rafBox` after the callback already cleared it, and a frame
 * requesting continuation during that synchronous render must not recurse
 * indefinitely. Browser callbacks stay free to queue their normal next frame.
 */
export function createRenderScheduler(
  initialScheduler: FrameScheduler = browserFrameScheduler
): RenderSchedulerController {
  const rafBox: MutableBox<number | null> = { current: null }
  const renderFnBox: MutableBox<() => void> = { current: () => {} }
  let scheduler = initialScheduler
  let pendingScheduler: FrameScheduler | null = null
  let synchronouslyRendering = false

  const schedule = () => {
    if (rafBox.current !== null || synchronouslyRendering) return
    const active = scheduler
    let firedSynchronously = false
    let requestReturned = false
    const handle = active.requestAnimationFrame(() => {
      firedSynchronously = true
      const synchronous = !requestReturned
      if (synchronous) synchronouslyRendering = true
      rafBox.current = null
      pendingScheduler = null
      try {
        renderFnBox.current()
      } finally {
        if (synchronous) synchronouslyRendering = false
      }
    })
    requestReturned = true
    if (!firedSynchronously) {
      rafBox.current = handle
      pendingScheduler = active
    }
  }

  const cancel = () => {
    if (rafBox.current === null) return
    const active = pendingScheduler ?? scheduler
    active.cancelAnimationFrame(rafBox.current)
    rafBox.current = null
    pendingScheduler = null
  }

  return {
    rafBox,
    renderFnBox,
    schedule,
    cancel,
    setScheduler: (next) => {
      scheduler = next
    }
  }
}

// ── Pointer coalescing ─────────────────────────────────────────────────────

/** The pointer fields the hover path consumes. */
export interface PointerCoords {
  clientX: number
  clientY: number
  pointerType?: string
}

export interface PointerCoalescerController<C extends PointerCoords> {
  /** The frame assigns its hover handler closure here. */
  handlerBox: MutableBox<(coords: C) => void>
  /** The frame assigns its pointer-leave closure here. */
  leaveBox: MutableBox<() => void>
  /** Capture coords and queue a single rAF to drain into `handlerBox`. */
  onPointerMove: (e: PointerCoords) => void
  /** Cancel any pending hover rAF and invoke `leaveBox`. */
  onPointerLeave: () => void
  /** Drop the pending move and its rAF. For teardown. */
  dispose: () => void
  setScheduler: (scheduler: FrameScheduler) => void
}

/**
 * Coalesce pointer moves to one per animation frame.
 *
 * Pointer events fire faster than the display refreshes — sometimes 240Hz on
 * hi-fi mice — and each move triggers a hit test and a tooltip re-render, so
 * coalescing keeps the hover path bounded at the refresh rate. Only the most
 * recent coords survive; intermediate positions are dropped, not queued.
 */
export function createPointerCoalescer<C extends PointerCoords = PointerCoords>(
  initialScheduler: FrameScheduler = browserFrameScheduler
): PointerCoalescerController<C> {
  const handlerBox: MutableBox<(coords: C) => void> = { current: () => {} }
  const leaveBox: MutableBox<() => void> = { current: () => {} }
  let scheduler = initialScheduler
  let pendingCoords: C | null = null
  let moveRaf: number | null = null
  let pendingScheduler: FrameScheduler | null = null

  const flushPendingMove = () => {
    const coords = pendingCoords
    pendingCoords = null
    if (coords) handlerBox.current(coords)
  }

  const cancelPending = () => {
    if (moveRaf === null) return
    const active = pendingScheduler ?? scheduler
    active.cancelAnimationFrame(moveRaf)
    moveRaf = null
    pendingScheduler = null
  }

  return {
    handlerBox,
    leaveBox,
    onPointerMove(e) {
      pendingCoords = {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType
      } as C
      if (moveRaf === null) {
        const active = scheduler
        let firedSynchronously = false
        const handle = active.requestAnimationFrame(() => {
          firedSynchronously = true
          moveRaf = null
          pendingScheduler = null
          flushPendingMove()
        })
        if (!firedSynchronously) {
          moveRaf = handle
          pendingScheduler = active
        }
      }
    },
    onPointerLeave() {
      pendingCoords = null
      cancelPending()
      leaveBox.current()
    },
    dispose() {
      pendingCoords = null
      cancelPending()
    },
    setScheduler: (next) => {
      scheduler = next
    }
  }
}
