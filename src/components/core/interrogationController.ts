/**
 * The chart-interrogation state machine: transcript, AI annotations, in-flight
 * and error state, plus the conversation-arc instrumentation around a query.
 *
 * Lifted out of `store/useChartInterrogation.ts`. What stayed in the driver is
 * everything React actually owns — the latest-value refs, and the `useMemo`s
 * that derive the summary / profile / suggestions / grounding passed into
 * `ask`. What moved here is the part a second driver would otherwise have to
 * rewrite: when `loading` flips, how a failure becomes a transcript entry, and
 * whether an announcement appends or replaces annotations.
 *
 * Modeled on `stream/FrameRuntime` — a plain object with injected dependencies
 * and no framework knowledge — and exposes its state as a `Source<T>`.
 *
 * State is written at most twice per `ask`: once when the query starts, once
 * when it settles. That matters because the React driver reads this through
 * `useSyncExternalStore`, where every notification is a potential render, and
 * the hook this replaced batched the same transitions into the same two.
 */
import type { Datum } from "../charts/shared/datumTypes"
import type { Source } from "./reactive"

/** One turn in the transcript. */
export interface InterrogationMessage {
  role: "user" | "assistant"
  text: string
}

export interface InterrogationResult {
  /** Natural-language answer to display to the user. */
  answer: string
  /** Optional Semiotic annotations to overlay on the chart. */
  annotations?: ReadonlyArray<Datum>
}

export interface InterrogationState {
  /** Conversation history, oldest first. */
  history: ReadonlyArray<InterrogationMessage>
  /** Annotations contributed by AI responses, in arrival order. */
  aiAnnotations: ReadonlyArray<Datum>
  /** True while a query is in flight. */
  loading: boolean
  /** Last error from the query handler, if any. */
  error: Error | null
}

/**
 * The two conversation-arc events this controller emits. Declared here rather
 * than imported from `ai/conversationArc` so the boundary owns its own
 * dependency shape: a driver supplies any sink that accepts these, and the
 * React one forwards to the arc store.
 */
export type InterrogationArcEvent =
  | {
      type: "interrogation-asked"
      /** Chart the question was directed at, if known. */
      component?: string
      /** Question text, truncated to `MAX_ARC_QUERY_LENGTH`. */
      query: string
    }
  | {
      type: "interrogation-answered"
      component?: string
      /** Answer text, truncated to `MAX_ARC_ANSWER_LENGTH`. */
      answer?: string
      annotationCount?: number
      error?: boolean
      latencyMs?: number
    }

export interface InterrogationArcSink {
  record(event: InterrogationArcEvent): void
}

export interface InterrogationControllerDeps {
  /** Where arc events go. Opt-in and no-op by default on the React side. */
  arc: InterrogationArcSink
  /**
   * Monotonic millisecond clock. Injected so latency is measurable in tests
   * without patching globals; the driver passes `performance.now()` when it is
   * available, since it tracks elapsed wall-clock regardless of tab throttling
   * or a system clock that moves backwards.
   */
  now: () => number
}

export interface InterrogationController {
  /** Live transcript + status, for the driver to subscribe to. */
  source: Source<InterrogationState>
  /**
   * Run a query. Records the user turn immediately, then the assistant turn
   * when `run` settles. Never throws: a rejected `run` becomes `error` plus an
   * apology turn, matching what a reader sees today.
   *
   * A blank query is ignored entirely — no state change, no arc event.
   */
  ask(
    query: string,
    options: {
      componentName?: string
      run: (query: string) => Promise<InterrogationResult>
    }
  ): Promise<void>
  /**
   * Append an AI-initiated turn with no query behind it. Annotations *merge*
   * rather than replace, because a live watcher calling this repeatedly should
   * accumulate notes on the chart rather than overwrite its last one.
   */
  announce(message: {
    text: string
    annotations?: ReadonlyArray<Datum>
  }): void
  /** Clear history, AI annotations, and error. Leaves `loading` alone. */
  reset(): void
}

// Truncate long strings before they land in the arc ring buffer.
// LLM responses can be kilobytes; multiply by 1000 events of capacity
// and the buffer grows fast. Clamping the recorded payload keeps the
// buffer reasonable while still leaving enough context for replay
// fixtures and analytics readouts. Slightly under the visible cap so
// the ellipsis doesn't replace meaningful tail content.
export const MAX_ARC_QUERY_LENGTH = 500
export const MAX_ARC_ANSWER_LENGTH = 2000

export function truncateForArc(
  text: string | undefined,
  max: number
): string | undefined {
  if (text == null) return text
  if (text.length <= max) return text
  return text.slice(0, max - 1) + "…"
}

const EMPTY_STATE: InterrogationState = {
  history: [],
  aiAnnotations: [],
  loading: false,
  error: null
}

export function createInterrogationController(
  deps: InterrogationControllerDeps
): InterrogationController {
  let state: InterrogationState = EMPTY_STATE
  const listeners = new Set<() => void>()

  function set(patch: Partial<InterrogationState>) {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  return {
    source: {
      getState: () => state,
      subscribe(cb) {
        listeners.add(cb)
        return () => {
          listeners.delete(cb)
        }
      }
    },

    async ask(query, { componentName, run }) {
      const trimmed = query.trim()
      if (!trimmed) return

      set({
        loading: true,
        error: null,
        history: [...state.history, { role: "user", text: trimmed }]
      })

      const askedAt = deps.now()
      deps.arc.record({
        type: "interrogation-asked",
        component: componentName,
        query: truncateForArc(trimmed, MAX_ARC_QUERY_LENGTH)!
      })

      try {
        const result = await run(trimmed)
        set({
          history: [
            ...state.history,
            { role: "assistant", text: result.answer }
          ],
          ...(result.annotations ? { aiAnnotations: result.annotations } : {}),
          loading: false
        })
        deps.arc.record({
          type: "interrogation-answered",
          component: componentName,
          answer: truncateForArc(result.answer, MAX_ARC_ANSWER_LENGTH),
          annotationCount: result.annotations?.length,
          // Clamp to ≥0 in case a Date.now() fallback clock moved backwards
          // between ask and answer.
          latencyMs: Math.max(0, Math.round(deps.now() - askedAt))
        })
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err))
        set({
          error: e,
          history: [
            ...state.history,
            { role: "assistant", text: "Sorry, I couldn't process that query." }
          ],
          loading: false
        })
        deps.arc.record({
          type: "interrogation-answered",
          component: componentName,
          error: true,
          latencyMs: Math.max(0, Math.round(deps.now() - askedAt))
        })
      }
    },

    announce({ text, annotations }) {
      const trimmed = text.trim()
      if (!trimmed) return
      set({
        history: [...state.history, { role: "assistant", text: trimmed }],
        ...(annotations && annotations.length > 0
          ? { aiAnnotations: [...state.aiAnnotations, ...annotations] }
          : {})
      })
    },

    reset() {
      set({ history: [], aiAnnotations: [], error: null })
    }
  }
}

/**
 * Merge caller-supplied annotations with the AI's. Returns one of the inputs
 * unchanged whenever the other is empty, so a driver memoizing on identity does
 * not see a new array every render.
 */
export function mergeAnnotations(
  initial: ReadonlyArray<Datum> | undefined,
  ai: ReadonlyArray<Datum>
): ReadonlyArray<Datum> {
  const seed = initial ?? []
  if (seed.length === 0) return ai
  if (ai.length === 0) return seed
  return [...seed, ...ai]
}
