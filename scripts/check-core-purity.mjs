#!/usr/bin/env node
/**
 * Framework-agnostic boundary gate — runs in CI.
 *
 * Asserts that React is not reachable from the boundary paths (see
 * `src/components/core/README.md`), by walking the relative-import graph out of
 * every boundary file and looking for `react` / `react-dom` /
 * `react/jsx-runtime` / `@testing-library/react`.
 *
 * Reachability rather than a direct-import check, because a direct-import check
 * calls a file pure while it pulls React in one hop away — which is exactly the
 * state `stream/renderers` was in when this gate was first written.
 *
 * Reachability also replaces a directory-level "no upward imports" rule. Most of
 * what the boundary imports from `charts/shared` (`datumTypes`, `colorPalettes`,
 * `minMax`, `gradient`, …) is already framework-free and is scheduled to join
 * the boundary path list; banning it by directory name would fail 70+ imports
 * that carry no React at all. The property that matters is whether React comes
 * with it.
 *
 * Two severities, because they cost different things:
 *
 *   value chains  — every edge is a runtime import, so React genuinely ships in
 *                   this module's graph. Hard failure, always.
 *   type chains   — at least one edge is `import type`, so the whole thing is
 *                   erased at build and no React ships. What remains is a
 *                   React-*shaped* type (`ReactNode` in `stream/types.ts`, which
 *                   every renderer imports). A Vue driver cannot satisfy those,
 *                   so they are real seam debt — but neutralizing them is seam
 *                   design, not boundary setup. Ratcheted instead: the baseline
 *                   in `scripts/core-purity-baseline.json` may shrink, never
 *                   grow.
 *
 * `.oxlintrc.json` carries the direct-import rule so violations also surface in
 * the editor.
 *
 * Flags:
 *   --write        Rewrite the type-chain baseline from the current tree.
 *   --root <dir>   Scan an alternate repo root (used by the gate's own tests).
 *   --json         Machine-readable report on stdout.
 */
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync
} from "node:fs"
import { dirname, extname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))

const rootFlag = process.argv.indexOf("--root")
const repoRoot =
  rootFlag === -1
    ? resolve(__dirname, "..")
    : resolve(process.argv[rootFlag + 1])
const jsonOut = process.argv.includes("--json")
const write = process.argv.includes("--write")
const baselinePath = join(repoRoot, "scripts/core-purity-baseline.json")

/**
 * Paths under the boundary. `src/components/core` is the extraction target; the
 * rest are directories measured as framework-free, listed here to lock that in.
 * Keep in sync with the `overrides` block in `.oxlintrc.json`. This list grows
 * as the extraction proceeds — that growth is the progress metric.
 */
const BOUNDARY_PATHS = [
  "src/components/core",
  "src/components/stream/renderers",
  "src/components/stream/layouts",
  "src/components/stream/xySceneBuilders",
  "src/components/stream/ordinalSceneBuilders",
  "src/components/data",
  "src/components/geometry",
  "src/components/export"
]

const REACT_SPECIFIERS = new Set([
  "react",
  "react-dom",
  "react-dom/client",
  "react-dom/server",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "@testing-library/react"
])

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts"]
const RESOLVE_ORDER = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mts",
  ".cts",
  "/index.ts",
  "/index.tsx",
  "/index.js",
  "/index.jsx"
]

// `import … from "y"` / `export … from "y"` / `import("y")` / `require("y")` /
// bare `import "y"`. Capture group 0 is the leading keyword run so `import type`
// can be told from `import`.
// ponytail: regex import scan — no AST parser is available to plain node
// scripts here. Swap for oxc-parser if it ever misreads a file.
const IMPORT_RE =
  /(?:^|\n)\s*((?:import|export)\s+type\s|(?:import|export)\s)[\s\S]*?from\s*["']([^"']+)["']|(?:^|[^\w.$])(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s*["']([^"']+)["']/g

function walk(dir, files = []) {
  if (!existsSync(dir)) return files
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist" || entry === "build") {
      continue
    }
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, files)
    else if (EXTENSIONS.includes(extname(entry))) files.push(full)
  }
  return files
}

/** → [{ specifier, typeOnly }] */
function importsIn(source) {
  const found = []
  IMPORT_RE.lastIndex = 0
  let m
  while ((m = IMPORT_RE.exec(source)) !== null) {
    const spec = m[2] ?? m[3] ?? m[4]
    if (!spec) continue
    found.push({ specifier: spec, typeOnly: /\stype\s$/.test(m[1] ?? "") })
  }
  return found
}

function countLines(source) {
  if (source.length === 0) return 0
  let n = 0
  for (let i = 0; i < source.length; i++) if (source.charCodeAt(i) === 10) n++
  if (!source.endsWith("\n")) n++
  return n
}

/** Resolve a relative specifier to an absolute file path, or null. */
function resolveRelative(fromFile, spec) {
  const base = resolve(dirname(fromFile), spec)
  for (const suffix of RESOLVE_ORDER) {
    const candidate = base + suffix
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

const sourceCache = new Map()
function readSource(file) {
  let s = sourceCache.get(file)
  if (s === undefined) {
    s = readFileSync(file, "utf8")
    sourceCache.set(file, s)
  }
  return s
}

const rel = (p) => relative(repoRoot, p).replace(/\\/g, "/")

/**
 * Walk the relative-import graph from `entry`. Returns the worst chain found:
 * a value chain if one exists (every edge a runtime import), else a type chain,
 * else null. A chain that crosses one `import type` edge is erased wholesale at
 * build time, so it can never reintroduce React at runtime.
 */
function findReactChain(entry) {
  // Two independent frontiers: value-only reachability and any reachability.
  let typeChain = null
  const queue = [{ path: [entry], allValue: true }]
  const seen = new Map([[entry, true]]) // file → best (allValue) seen so far
  while (queue.length) {
    const { path, allValue } = queue.shift()
    const file = path[path.length - 1]
    for (const { specifier, typeOnly } of importsIn(readSource(file))) {
      const stillValue = allValue && !typeOnly
      if (REACT_SPECIFIERS.has(specifier)) {
        const chain = [...path.map(rel), specifier]
        if (stillValue) return { chain, kind: "value" }
        typeChain ??= { chain, kind: "type" }
        continue
      }
      if (!specifier.startsWith(".")) continue
      const target = resolveRelative(file, specifier)
      if (!target) continue
      // Revisit only when arriving on a strictly better (value) path.
      if (seen.has(target) && !(stillValue && !seen.get(target))) continue
      seen.set(target, stillValue)
      queue.push({ path: [...path, target], allValue: stillValue })
    }
  }
  return typeChain
}

function loadBaseline() {
  if (!existsSync(baselinePath)) return { typeChains: [] }
  return JSON.parse(readFileSync(baselinePath, "utf8"))
}

function main() {
  const valueViolations = []
  const typeFindings = []
  const perPath = []

  for (const boundary of BOUNDARY_PATHS) {
    const files = walk(join(repoRoot, boundary))
    let lines = 0

    for (const full of files) {
      lines += countLines(readSource(full))
      const found = findReactChain(full)
      if (!found) continue
      const entry = { file: rel(full), chain: found.chain }
      if (found.kind === "value") valueViolations.push(entry)
      else typeFindings.push(entry)
    }

    perPath.push({ path: boundary, files: files.length, lines })
  }

  const totals = perPath.reduce(
    (acc, p) => ({ files: acc.files + p.files, lines: acc.lines + p.lines }),
    { files: 0, lines: 0 }
  )
  const typeFiles = typeFindings.map((f) => f.file).sort()

  if (write) {
    writeFileSync(
      baselinePath,
      `${JSON.stringify(
        {
          note: "Files under the framework-agnostic boundary that reach React through a type-only import. Erased at build (no React ships), but React-shaped types a second driver cannot satisfy. Shrink-only: regenerate with `npm run check:core-purity -- --write`.",
          typeChains: typeFiles
        },
        null,
        2
      )}\n`
    )
    console.log(
      `Updated ${rel(baselinePath)}: ${typeFiles.length} type-chain entries.`
    )
    process.exit(0)
  }

  const baseline = loadBaseline()
  const known = new Set(baseline.typeChains ?? [])
  const newTypeChains = typeFindings.filter((f) => !known.has(f.file))
  const fixedTypeChains = [...known].filter(
    (f) => !typeFiles.includes(f) && existsSync(join(repoRoot, f))
  )

  const report = {
    boundaryPaths: BOUNDARY_PATHS,
    perPath,
    totals,
    valueViolations,
    typeChains: typeFiles,
    newTypeChains: newTypeChains.map((f) => f.file),
    fixedTypeChains
  }

  if (jsonOut) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)

  let failed = false

  if (valueViolations.length) {
    failed = true
    console.error(
      `\n✗ React ships in the graph of ${valueViolations.length} file(s) under the framework-agnostic boundary:\n`
    )
    for (const v of valueViolations) {
      console.error(`  ${v.chain.join("\n    → ")}\n`)
    }
    console.error(`Split the module that pulls React in: the pure half stays importable from
here, the element-producing half moves to the driver.
See src/components/core/README.md.
`)
  }

  if (newTypeChains.length) {
    failed = true
    console.error(
      `\n✗ ${newTypeChains.length} file(s) newly reach a React type from the boundary:\n`
    )
    for (const v of newTypeChains) {
      console.error(`  ${v.chain.join("\n    → ")}\n`)
    }
    console.error(`These are erased at build, but they are React-shaped types a second driver
cannot satisfy. Prefer a framework-neutral type. If the addition is genuinely
unavoidable, re-baseline with:
  npm run check:core-purity -- --write
`)
  }

  if (fixedTypeChains.length && !failed) {
    console.log(
      `\n${fixedTypeChains.length} baseline entr${fixedTypeChains.length === 1 ? "y is" : "ies are"} now React-free — tighten the ratchet:\n  npm run check:core-purity -- --write\n`
    )
  }

  if (failed) process.exit(1)

  if (!jsonOut) {
    // Progress is the point of these lines: the boundary should grow and the
    // type-chain count should shrink. CI logs are where that trend is visible.
    console.log(
      `✓ core purity gate passed (${totals.files} files, ${totals.lines} LOC framework-free, ${typeFiles.length} React-shaped type chains remaining).`
    )
    for (const p of perPath) {
      console.log(
        `    ${String(p.lines).padStart(6)} LOC  ${String(p.files).padStart(3)} files  ${p.path}`
      )
    }
  }
}

main()
