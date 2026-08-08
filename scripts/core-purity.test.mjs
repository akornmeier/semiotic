/**
 * Smoke tests for the framework-agnostic boundary gate (node:test).
 * Run: node --test scripts/core-purity.test.mjs
 *
 * The violation cases run against a synthetic repo under a temp `--root`, so a
 * deliberately broken tree never has to be written into the real source.
 */
import { describe, it, before, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, cpSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, "..")
const script = resolve(__dirname, "check-core-purity.mjs")

function run(args = []) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: repoRoot,
    encoding: "utf8"
  })
}

/**
 * A minimal repo root the gate can scan: one boundary directory, plus whatever
 * files the case writes into it. The gate resolves its baseline relative to
 * `--root`, so each fixture starts with an empty ratchet.
 */
let fixtureRoot

function fixtureFile(relPath, contents) {
  const full = join(fixtureRoot, relPath)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, contents)
  return full
}

describe("check-core-purity", () => {
  before(() => {
    fixtureRoot = mkdtempSync(join(tmpdir(), "core-purity-"))
    mkdirSync(join(fixtureRoot, "scripts"), { recursive: true })
    cpSync(script, join(fixtureRoot, "scripts/check-core-purity.mjs"))
    mkdirSync(join(fixtureRoot, "src/components/core"), { recursive: true })
    writeFileSync(
      join(fixtureRoot, "scripts/core-purity-baseline.json"),
      JSON.stringify({ typeChains: [] })
    )
  })

  after(() => rmSync(fixtureRoot, { recursive: true, force: true }))

  it("passes on the real tree", () => {
    const result = run()
    assert.equal(
      result.status,
      0,
      `expected exit 0, got ${result.status}\n${result.stdout}\n${result.stderr}`
    )
    assert.match(result.stdout, /core purity gate passed/)
  })

  it("reports boundary size as JSON", () => {
    const result = run(["--json"])
    assert.equal(result.status, 0, result.stderr)
    const report = JSON.parse(result.stdout)
    assert.equal(report.valueViolations.length, 0)
    assert.ok(report.totals.files > 100)
    assert.ok(report.totals.lines > 10000)
    assert.ok(report.boundaryPaths.includes("src/components/core"))
  })

  it("fails on a direct React import under the boundary", () => {
    fixtureFile(
      "src/components/core/badDirect.ts",
      'import { useMemo } from "react"\nexport const x = useMemo\n'
    )
    const result = run(["--root", fixtureRoot])
    assert.equal(result.status, 1)
    assert.match(result.stderr, /React ships in the graph/)
    assert.match(result.stderr, /badDirect\.ts/)
    rmSync(join(fixtureRoot, "src/components/core/badDirect.ts"))
  })

  it("fails on React reached one hop away, and prints the chain", () => {
    fixtureFile(
      "src/components/charts/shared/reactish.ts",
      'import * as React from "react"\nexport const el = React\n'
    )
    fixtureFile(
      "src/components/core/badIndirect.ts",
      'import { el } from "../charts/shared/reactish"\nexport const y = el\n'
    )
    const result = run(["--root", fixtureRoot])
    assert.equal(result.status, 1)
    assert.match(result.stderr, /React ships in the graph/)
    // The whole chain is reported, not just the entry file.
    assert.match(result.stderr, /badIndirect\.ts/)
    assert.match(result.stderr, /reactish\.ts/)
    rmSync(join(fixtureRoot, "src/components/core/badIndirect.ts"))
  })

  it("treats a type-only hop as a ratcheted finding, not a hard failure", () => {
    // `import type` is erased at build, so no React ships — but the type is
    // still React-shaped, so it must be reported as new against the baseline.
    fixtureFile(
      "src/components/core/typeOnly.ts",
      'import type { ReactNode } from "../charts/shared/reactTypes"\nexport type X = ReactNode\n'
    )
    fixtureFile(
      "src/components/charts/shared/reactTypes.ts",
      'export type { ReactNode } from "react"\n'
    )
    const result = run(["--root", fixtureRoot])
    assert.equal(result.status, 1)
    assert.doesNotMatch(result.stderr, /React ships in the graph/)
    assert.match(result.stderr, /newly reach a React type/)
    assert.match(result.stderr, /typeOnly\.ts/)
  })

  it("passes once a type-only finding is baselined", () => {
    const written = run(["--root", fixtureRoot, "--write"])
    assert.equal(written.status, 0, written.stderr)
    const result = run(["--root", fixtureRoot])
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
    assert.match(result.stdout, /core purity gate passed/)
    rmSync(join(fixtureRoot, "src/components/core/typeOnly.ts"))
  })

  it("a value import still fails even when the file is type-baselined", () => {
    // Guards the ratchet against being used to wave through real React.
    fixtureFile(
      "src/components/core/escalates.ts",
      'import type { ReactNode } from "../charts/shared/reactTypes"\nexport type X = ReactNode\n'
    )
    assert.equal(run(["--root", fixtureRoot, "--write"]).status, 0)
    writeFileSync(
      join(fixtureRoot, "src/components/core/escalates.ts"),
      'import { useMemo } from "react"\nexport const x = useMemo\n'
    )
    const result = run(["--root", fixtureRoot])
    assert.equal(result.status, 1)
    assert.match(result.stderr, /React ships in the graph/)
  })
})
