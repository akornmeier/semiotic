"use client"

import { useSyncExternalStore } from "react"
import {
  crosshairSource,
  emptyCrosshairSource,
  readCrosshair,
  type CrosshairPosition
} from "../core/crosshairController"

/**
 * React driver over the linked-crosshair broadcast.
 *
 * The store itself — position state, lock semantics, subscription — lives in
 * `core/crosshairController.ts`; it was already framework-free, so the move was
 * verbatim. This file is the `useSyncExternalStore` binding, and re-exports the
 * mutators so no import site changed.
 */
export {
  clearCrosshairPosition,
  setCrosshairPosition,
  toggleCrosshairLock,
  unlockCrosshair,
  type CrosshairPosition,
  type CrosshairState
} from "../core/crosshairController"

/**
 * Hook to read a specific crosshair position by name.
 * Returns the X value, sourceId, and locked state, or null if no crosshair is active.
 */
export function useCrosshairPosition(
  name: string | undefined
): CrosshairPosition | null {
  // Charts without a crosshair name subscribe to a source that never emits,
  // rather than conditionally skipping the subscription.
  const source = name ? crosshairSource : emptyCrosshairSource
  const snap = useSyncExternalStore(
    source.subscribe,
    source.getState,
    source.getState
  )
  return readCrosshair(snap, name)
}
