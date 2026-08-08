# Toolchain cleanup and migration — design

Date: 2026-08-07. Baseline: `semiotic@3.8.9`, main @ `d01558fe`.

Preparatory work before the `specs/vue-port/` phases begin. Four independent
changes, sequenced safest-first, each revertable on its own.

## Goals

1. Delete provably-dead files and relocate two misplaced live ones.
2. Replace `tsup` with `tsdown` in the library build.
3. Replace Prettier and ESLint with oxfmt and oxlint.
4. Confirm Vite and Vitest are current.

## Non-goals

- No change to what `npm run lint` accepts or rejects. Warn-level rules stay
  warnings; the exhaustive-deps and `no-explicit-any` backlogs are separate work.
- No pruning of `scripts/` or the `check:*` script surface.
- No change to published package contents, export map, or bundle budgets. The
  tsdown migration is a build-tool swap whose success criterion is byte-comparable
  output, not different output.
- No source changes beyond formatting, the two file moves, and the comment
  corrections named below.

## Blocking precondition

`node_modules/` is empty. Nothing in this design is verifiable until
`npm install` completes. Step 1 exists solely to establish that.

---

## 1. Cleanup

### 1.1 Delete — verified zero live references

| Path | Size | Evidence |
|---|---|---|
| `semiotic-3.8.1.tgz` | 5.2 MB | Sole occurrence is the string `"fileName": "semiotic-3.8.1.tgz"` at `benchmarks/setup/machine-baseline.json:104` — a recorded measurement attribute, not a file load |
| `ssr-gallery.html` (root) | 105 KB | Stale generator output. `generate:ssr-gallery` writes to `docs/public/ssr-gallery.html`. Remaining matches are the literal string inside `scripts/ssr-gallery.tsx` usage docs and a code sample in `SSRGalleryPage.jsx` |
| `browserstack_logo.png` | 6.4 KB | Zero references in any tracked file, including README |
| `.parcelrc` | — | Zero parcel packages anywhere in the dependency tree |
| `.prettierignore` | 0 bytes | Empty file; removed with Prettier in step 4 |

Add `/ssr-gallery.html` to `.gitignore` so the stale root artifact cannot
reappear from a developer running the documented `> ssr-gallery.html` form.

### 1.2 Relocate — live files in the wrong place

- `.probe/probe.test.tsx` → `src/components/server/`, where the server tests
  already sit flat alongside their sources (`componentSSR.test.tsx`,
  `renderToStaticSVG.test.tsx`, and so on — there is no `__tests__/`
  subdirectory). Rename it to describe what it asserts rather than keeping
  `probe`. This file is **not dead**: Vitest's default `**/*.test.tsx` include already
  runs it, and it asserts concrete `font-size` attribute serialization for the
  ordinal axis via `renderChart`. Move it, verify it still runs and passes, then
  remove the empty `.probe/` directory.
- `generate-legend-test-page.ts` (root) → `scripts/`. Imported by
  `integration-tests/server-legend.spec.ts`; update that single importer.

### 1.3 Keep — audited, all have live inbound references

`map_icons/` (`ParisIsometricLandmarksExamplePage.jsx`), `benchmarks/`
(`vitest.config.mts:70` plus vue-port phases 1–2), `evals/` (four `scripts/*.mjs`
plus vue-port phase 5), `etc/` (`generate-api-surface.mjs`,
`check-api-surface.mjs`), `deploy/` (`ai/mcp-server.ts`, `ai/mcp-logging.ts`,
cloud-run manifest tests), `spec/` (`package.json` `files` and `exports`).

`rules/semiotic.mdc` and `chatgpt-app-submission/` have no code references but
are agent and distribution surfaces in the same class as `.agents/` and
`agent-skill/`. Keep both.

### 1.4 Verification

`npm run test`, `npm run check:api-surface`, and a focused Playwright run of
`integration-tests/server-legend.spec.ts`.

---

## 2. tsup → tsdown

`tsdown` is Rolldown-based and exposes a tsup-compatible config surface
including `.d.ts` emission, so the five call sites translate near-verbatim
rather than requiring a hand-written Rolldown config for 28 export entries.

### 2.1 Changes

- `scripts/build.mjs` — replace `import { build as tsupBuild } from "tsup"`
  with tsdown's `build`, and update the five call sites at lines 90, 127, 414,
  434, and 454. Carry `entry`, `format`, `dts`, and `minify` across; resolve any
  option whose name or default differs against tsdown's documented config rather
  than assuming parity.
- `scripts/build.mjs:147` — the metafile log line says "tsup default". Correct
  it to whatever tsdown actually emits, or drop the line if tsdown emits no
  metafile.
- `scripts/lib/browser-baseline.mjs:98,132` — comments describing tsup's
  sourcemap `sourcesContent` ordering. The **parsing logic depends on this
  ordering**, so re-verify it against tsdown output before merely rewording.
- `src/components/stream/workerModuleUrl.ts:4` — documents that tsup's CommonJS
  transform rewrites `import.meta` to an object whose `url` is unusable. This is
  a real runtime behavior the shim exists to work around. Re-verify the shim is
  still required under tsdown's CJS output before changing the comment; if
  tsdown does not perform the rewrite, removing the shim is a separate change
  with its own test, not part of this migration.

### 2.2 Verification

The success criterion is *output equivalence*, not a green build.

- Before touching anything, run `npm run dist:prod` under tsup and archive
  `dist/` as the comparison baseline.
- After migrating, diff the tsdown `dist/` against that baseline across all 28
  export entries — file presence, `.d.ts` content, format (ESM/CJS), and the
  three worker bundles (`forceLayoutWorker`, `physicsWorker`,
  `processSankeyLayoutWorker`).
- Gates: `npm run size`, `check:bundle-sizes`, `check:cold-consumer`,
  `check:pack`, `check:api-surface`, `npm run test:dist`.
- Byte-identical output is not expected and not required. Every difference must
  be explained and accepted, not waved through.

---

## 3. Prettier + ESLint → oxfmt + oxlint

### 3.1 Why this is a clean swap

`eslint.config.mjs` uses `tseslint.configs.recommended`, **not**
`recommendedTypeChecked`. No type-aware rule is enabled anywhere, so oxlint's
lack of full type-aware linting costs nothing here. Every enabled rule
(`eslint:recommended`, `eslint-plugin-react` recommended + jsx-runtime,
`react-hooks`, and the eight named `@typescript-eslint` rules) has a native
oxlint equivalent.

oxfmt 0.62's configuration schema supports every key in `.prettierrc`:
`printWidth`, `tabWidth`, `useTabs`, `semi`, `singleQuote`, `trailingComma`,
`bracketSpacing`, `proseWrap`. The deprecated `jsxBracketSameLine: false` maps
to `bracketSameLine`, whose default is already `false`.

### 3.2 Changes

- Add `.oxlintrc.json` reproducing the current rule set, including the ignore
  list (`src/vendor/**`, `dist/**`, `docs/build/**`, `.parcel-cache/**`,
  `coverage/**`) and the React 19.2 settings pin.
- Add `.oxfmtrc.json` mirroring `.prettierrc` value-for-value.
- Delete `eslint.config.mjs`, `.prettierrc`, `.prettierignore`.
- `package.json`: `lint` → `oxlint src`, `lint:fix` → `oxlint src --fix`. Add
  `format` (`oxfmt src`) and `format:check` (`oxfmt --check src`).
- Remove 11 devDependencies: `eslint`, `@eslint/js`, `@eslint/compat`,
  `eslint-plugin-react`, `eslint-plugin-react-hooks`,
  `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`,
  `typescript-eslint`, `globals`, `prettier`, `tsup`. Add three: `oxlint`,
  `oxfmt`, `tsdown`.
- Confirm `--legacy-peer-deps` is no longer needed. The
  `eslint-plugin-react` / ESLint 10 peer conflict documented in
  `eslint.config.mjs:8-12` was the reason for it; if that was the only reason,
  remove the flag from `.npmrc`, CI workflows, and `CONTRIBUTING.md`. Verify
  before removing — there may be an unrelated second cause.
- Update `CONTRIBUTING.md` and `DEVELOPMENT.md` where they name Prettier,
  ESLint, or tsup.

### 3.3 Behavior parity

`npm run lint` must exit 0 on the same input it exits 0 on today.
`react-hooks/exhaustive-deps` and `@typescript-eslint/no-explicit-any` stay at
warn severity, and oxlint must not be invoked with `--deny-warnings`.

Capture the full ESLint output before the swap. Compare against oxlint's output
finding-by-finding. Rules that oxlint reports differently — extra findings,
missing findings, different severity — are enumerated and each one resolved
explicitly: matched by config, or accepted with a written reason. A shorter
output list is a regression to investigate, not a win.

### 3.4 Formatting rollout

Two separate commits, in this order:

1. Config, scripts, and dependency changes. No reformatting.
2. `oxfmt src` run repo-wide over `src/`, **committed alone with no other
   changes**, and its SHA added to `.git-blame-ignore-revs` (creating that file
   if absent).

Prettier is currently referenced by no npm script, so `src/` is very likely not
Prettier-clean today and this diff will be large. That is expected. Keeping it
isolated is what makes it reviewable and blame-transparent.

Only `src/` is formatted. `scripts/`, `docs/`, and test directories are out of
scope.

### 3.5 Verification

`npm run lint` (output compared to the pre-swap ESLint baseline),
`npm run format:check`, `npm run typescript`, `npm run test`. The reformat
commit must not change any test result — if it does, oxfmt altered semantics and
the change is reverted pending investigation.

---

## 4. Vite and Vitest

Vitest `^4.1.10` is already the latest published version. Vite `^8.1.4` resolves
to 8.2.1, which the existing caret range already permits.

No version bump is authored. This step is `npm install`, a lockfile refresh, and
confirmation that the resolved versions are current.

One item to determine during install: whether Vite 8 already ships Rolldown as
its bundler. If it does, the tsdown migration puts the dev server and the
library build on a single oxc-based toolchain, and the pinned
`esbuild@0.28.1` entry in `overrides` may become unnecessary. Removing that
override is **out of scope for this design** — record the finding and handle it
separately, since the override also constrains transitive consumers.

Verification: `npm run test`, `npm run start`, `npm run build`.

---

## 5. Sequencing

Each step lands as its own commit and is independently revertable.

| # | Step | Gate to advance |
|---|---|---|
| 1 | `npm install`; confirm Vite/Vitest; archive tsup `dist/` baseline | `npm run test` green; baseline archived |
| 2 | Cleanup deletions + two relocations (§1) | `test`, `check:api-surface`, `server-legend.spec.ts` |
| 3 | oxlint swap (§3.2, §3.3) | `lint` output reconciled against ESLint baseline |
| 4 | oxfmt config, then bulk reformat as a separate commit (§3.4) | `format:check`, `typescript`, `test` all green; no test result changed |
| 5 | tsdown migration (§2) | dist diff explained across 28 entries; `size`, `check:bundle-sizes`, `check:cold-consumer`, `check:pack`, `check:api-surface`, `test:dist` |

Step 1 is a hard precondition for every other step. Steps 2, 3, and 5 are
otherwise independent; step 4 depends on step 3 only for dependency ordering,
not correctness.

## Risks

- **tsdown output drift** is the main risk. `dist/` feeds the export map, size
  budgets, cold-consumer measurements, and Playwright dist tests. The archived
  baseline from step 1 is the mitigation; without it the migration cannot be
  validated at all.
- **The `workerModuleUrl.ts` shim** encodes a tsup-specific CJS `import.meta`
  behavior. Assuming tsdown behaves identically, in either direction, breaks
  worker loading in built output. It must be tested, not reasoned about.
- **oxlint finding drift** could silently reduce coverage. §3.3's
  finding-by-finding reconciliation is the mitigation.
- **The reformat diff** will be large enough to hide an accidental substantive
  change. Committing it alone, with tests run before and after, is the
  mitigation.

## Out of scope

Pruning `scripts/` or the `check:*` surface; promoting warn-level rules to
errors; removing the `esbuild` override; formatting anything outside `src/`;
removing the `workerModuleUrl` shim; any `specs/vue-port/` phase work.
