/**
 * The observation event vocabulary — what a chart reports about user
 * interaction. Plain data, no framework: a Vue driver emits the same shapes a
 * React driver does, and `core/observationQueries.ts` filters them without
 * knowing which produced them.
 *
 * Moved out of `store/ObservationStore.ts`, which now re-exports every name
 * here so no import site had to change. That file keeps only the React store
 * construction.
 */
import type { Datum } from "../charts/shared/datumTypes"
import type { ControlObservation } from "../controls/controlContract"

export type { ControlObservation } from "../controls/controlContract"

interface ObservationBase {
  timestamp: number
  chartType: string
  chartId?: string
}

/** Input channel that produced a semantic chart interaction. */
export type ObservationInputType =
  | "keyboard"
  | "pointer"
  | "touch"
  | "navigation-tree"

export interface HoverObservation extends ObservationBase {
  type: "hover"
  datum: Datum
  x: number
  y: number
}

export interface HoverEndObservation extends ObservationBase {
  type: "hover-end"
}

export interface BrushObservation extends ObservationBase {
  type: "brush"
  extent: { x: [number, number]; y: [number, number] }
}

export interface BrushEndObservation extends ObservationBase {
  type: "brush-end"
}

export interface SelectionObservation extends ObservationBase {
  type: "selection"
  selection: { name: string; fields: Datum }
}

export interface SelectionEndObservation extends ObservationBase {
  type: "selection-end"
  selection: { name: string }
}

export interface ClickObservation extends ObservationBase {
  type: "click"
  datum: Datum
  x: number
  y: number
}

export interface ClickEndObservation extends ObservationBase {
  type: "click-end"
}

/** A datum became the reader's active focus target. */
export interface FocusObservation extends ObservationBase {
  type: "focus"
  datum: Datum
  inputType: Exclude<ObservationInputType, "touch">
}

/** A datum was deliberately activated, independent of input modality. */
export interface ActivateObservation extends ObservationBase {
  type: "activate"
  datum: Datum
  inputType: ObservationInputType
}

/** A stable, interactive annotation was deliberately activated. */
export interface AnnotationActivateObservation extends ObservationBase {
  type: "annotation-activate"
  annotationId: string
  inputType: ObservationInputType
}

/**
 * Emitted when an event-time stream receives a record outside its
 * lateness/grace window (see `ReorderBuffer`). Surfaces lateness as an
 * observable signal — for stream diagnostics — rather than silently
 * dropping it.
 */
export interface LateDataObservation extends ObservationBase {
  type: "late-data"
  /** The late datum that arrived outside the grace window. */
  datum: Datum
  /** Event-time of the late datum. */
  eventTime: number
  /** Watermark (largest event-time seen) when it arrived. */
  watermark: number
  /** Whether it was dropped or kept, per the late policy. */
  policy: "drop" | "keep"
  /** Running total of late events seen on this chart. */
  lateCount: number
}

export type ChartObservation =
  | HoverObservation
  | HoverEndObservation
  | BrushObservation
  | BrushEndObservation
  | SelectionObservation
  | SelectionEndObservation
  | ClickObservation
  | ClickEndObservation
  | FocusObservation
  | ActivateObservation
  | AnnotationActivateObservation
  | ControlObservation
  | LateDataObservation

export type OnObservationCallback = (observation: ChartObservation) => void
