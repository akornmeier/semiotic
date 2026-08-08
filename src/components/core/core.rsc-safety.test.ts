/**
 * Regression: every module under `src/components/core/` must be importable
 * from a React Server Component.
 *
 * Generalizes `store/createStore.rsc-safety.test.tsx` from one module to the
 * whole boundary. RSC ships a build of `react` that omits `createContext` and
 * the rest of the client-only surface, and `semiotic/server` pulls in
 * module-level constructions from these files; an eager client-only call would
 * crash the import with `(0, p.createContext) is not a function` before
 * `renderChart` ever ran.
 *
 * `check:core-purity` already proves no core module *imports* React, which
 * makes the failure structurally impossible for that route. This test covers
 * the other half of the contract — rule 3 in `README.md`, no module-load side
 * effects — by mocking `react` into a value that throws on any property access
 * and then importing every core module for real. Anything that touched React,
 * the DOM, or a timer at load time fails here.
 *
 * The module list comes from `import.meta.glob`, so a new core module is
 * covered the moment it lands.
 */
/// <reference types="vite/client" />
import { describe, it, expect, beforeEach, vi } from "vitest"

const MODULES = import.meta.glob<Record<string, unknown>>([
  "./**/*.ts",
  "./**/*.tsx",
  "!./**/*.test.ts",
  "!./**/*.test.tsx"
])

const MODULE_PATHS = Object.keys(MODULES).sort()

/**
 * Throws on any property read — stricter than RSC, where the client-only names
 * are merely absent.
 *
 * Returned as the Proxy itself, not a spread of one: spreading a Proxy calls
 * `ownKeys` (which reports nothing here), so the copy would be an ordinary
 * empty object and every named import would quietly resolve to `undefined`
 * instead of throwing. The negative-control test below exists because that is
 * exactly the mistake this mock invites.
 *
 * `default` yields the same trap so `import * as React` and `import React` both
 * arm it; the module-interop keys the ESM/CJS bridge probes are answered
 * literally rather than thrown, since a throw there fails the import for
 * reasons that have nothing to do with the contract under test.
 */
const INTEROP_KEYS = new Set(["__esModule", "then", Symbol.toStringTag])

function reactTrap(): Record<string, unknown> {
  const trap: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "default") return trap
        if (INTEROP_KEYS.has(prop as string)) {
          return prop === "__esModule" ? true : undefined
        }
        throw new Error(
          `core module touched React at import time: react.${String(prop)}`
        )
      }
    }
  ) as Record<string, unknown>
  return trap
}

describe("core boundary — RSC import safety", () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it("finds the core modules to check", () => {
    // Guards the enumeration itself: an empty list would make every case
    // below pass vacuously.
    expect(MODULE_PATHS.length).toBeGreaterThan(0)
    expect(MODULE_PATHS).toContain("./reactive.ts")
  })

  it("the React trap it mocks with actually throws", () => {
    // Negative control. If the trap were inert, every case below would pass
    // whether or not the module touched React.
    const mocked = reactTrap() as unknown as { createContext: unknown }
    expect(() => mocked.createContext).toThrow(/touched React at import time/)
  })

  for (const path of MODULE_PATHS) {
    it(`imports ${path} without touching React`, async () => {
      vi.doMock("react", reactTrap)
      const imported = await MODULES[path]()
      expect(imported).toBeTypeOf("object")
    })
  }
})
