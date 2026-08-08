"use client"
import { createStore } from "./createStore"
import type { ChartObservation } from "../core/observationTypes"

// The observation event vocabulary is plain data and lives in
// `core/observationTypes.ts`; this file is the React store over it. Every type
// is re-exported here so no import site moved.
export type {
  ActivateObservation,
  AnnotationActivateObservation,
  BrushEndObservation,
  BrushObservation,
  ChartObservation,
  ClickEndObservation,
  ClickObservation,
  ControlObservation,
  FocusObservation,
  HoverEndObservation,
  HoverObservation,
  LateDataObservation,
  ObservationInputType,
  OnObservationCallback,
  SelectionEndObservation,
  SelectionObservation
} from "../core/observationTypes"

// ── Store ────────────────────────────────────────────────────────────────

export interface ObservationStoreState {
  /** Ring buffer of recent observations (newest last). Mutated in place for perf. */
  observations: ChartObservation[]
  maxObservations: number
  /** Monotonic counter incremented on each push — use as change signal */
  version: number
  pushObservation: (observation: ChartObservation) => void
  clearObservations: () => void
}

export const [ObservationProvider, useObservationSelector] =
  createStore<ObservationStoreState>((set) => ({
    observations: [],
    maxObservations: 100,
    version: 0,

    pushObservation(observation: ChartObservation) {
      set((current) => {
        const obs = current.observations
        obs.push(observation)
        if (obs.length > current.maxObservations) {
          obs.shift()
        }
        // Bump version to signal change — array identity stays the same
        // which avoids O(n) copies on every hover event
        return { version: current.version + 1 }
      })
    },

    clearObservations() {
      set(() => ({ observations: [], version: 0 }))
    }
  }))
