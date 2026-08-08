/**
 * Linked-crosshair broadcast: hover X-position shared across charts, with
 * click-to-lock.
 *
 * A process-wide singleton, because that is what "linked charts anywhere on the
 * page" means — charts find each other by crosshair name, not by a shared
 * provider. Lifted from `store/LinkedCrosshairStore.ts`, whose state machine was
 * already framework-free; that file now holds only the `useSyncExternalStore`
 * hook and re-exports everything here.
 *
 * Module load allocates an empty Map and nothing else: no observers, no DOM, no
 * timers. Safe to import from a Server Component.
 */
import type { Source } from "./reactive"

export interface CrosshairPosition {
  xValue: number
  sourceId: string
  locked?: boolean
}

export interface CrosshairState {
  positions: Map<string, CrosshairPosition>
}

type Listener = () => void

let state: CrosshairState = { positions: new Map() }
const listeners = new Set<Listener>()

function emit() {
  for (const l of listeners) l()
}

/**
 * Broadcast a hover position. Ignored while the crosshair is locked, and a
 * no-op when the position is unchanged — so a stream of identical hover events
 * wakes no subscribers.
 */
export function setCrosshairPosition(
  name: string,
  xValue: number,
  sourceId: string
) {
  const current = state.positions.get(name)
  // Ignore hover updates when locked
  if (current?.locked) return
  if (current && current.xValue === xValue && current.sourceId === sourceId)
    return
  state = {
    positions: new Map(state.positions).set(name, { xValue, sourceId })
  }
  emit()
}

/** Clear this source's crosshair. A locked crosshair survives hover-end. */
export function clearCrosshairPosition(name: string, sourceId: string) {
  const current = state.positions.get(name)
  // Don't clear a locked crosshair on hover-end
  if (current?.locked) return
  if (!current || current.sourceId !== sourceId) return
  const next = new Map(state.positions)
  next.delete(name)
  state = { positions: next }
  emit()
}

/** Toggle lock: if unlocked, lock at xValue; if locked, unlock and clear. Returns new locked state. */
export function toggleCrosshairLock(
  name: string,
  xValue: number,
  sourceId: string
): boolean {
  const current = state.positions.get(name)
  if (current?.locked) {
    // Unlock — remove the crosshair
    const next = new Map(state.positions)
    next.delete(name)
    state = { positions: next }
    emit()
    return false
  }
  // Lock at this position
  state = {
    positions: new Map(state.positions).set(name, {
      xValue,
      sourceId,
      locked: true
    })
  }
  emit()
  return true
}

/** Force-unlock a crosshair by name. When sourceId is provided, only unlocks if it matches (safe for multi-chart unmount). */
export function unlockCrosshair(name: string, sourceId?: string) {
  const current = state.positions.get(name)
  if (!current?.locked) return
  if (sourceId && current.sourceId !== sourceId) return
  const next = new Map(state.positions)
  next.delete(name)
  state = { positions: next }
  emit()
}

/** The live crosshair state, as a `Source` any driver can subscribe to. */
export const crosshairSource: Source<CrosshairState> = {
  getState: () => state,
  subscribe(listener) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
}

/**
 * A `Source` that never changes. Charts with no crosshair name subscribe to
 * this instead of branching on whether to subscribe at all, which keeps the
 * driver's subscription call unconditional.
 */
const EMPTY_STATE: CrosshairState = { positions: new Map() }
export const emptyCrosshairSource: Source<CrosshairState> = {
  getState: () => EMPTY_STATE,
  subscribe: () => () => {}
}

/** Read one crosshair out of a state snapshot. */
export function readCrosshair(
  snapshot: CrosshairState,
  name: string | undefined
): CrosshairPosition | null {
  if (!name) return null
  return snapshot.positions.get(name) ?? null
}
