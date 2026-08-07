# Brief: packaging, release, and dual-framework CI

Context-free brief for `/planf3`. Phase 7 of the Vue port — the phase that
decides whether Vue support survives contact with the release process. Figures
measured from `semiotic@3.8.9`, main @ d01558fe.

## Depends on

Phases 2–6. Some of this must be decided earlier (package layout is a phase 1
question), but the full pipeline lands here.

## Goal

Ship Vue support through the existing release machinery without doubling
release effort or letting the Vue package silently rot behind the React one.

## Scope

### What exists today

- **30 export subpaths** on one package: `.`, `./xy`, `./ordinal`, `./network`,
  `./realtime{,/core,/react}`, `./physics{,/rapier,/matter}`,
  `./server{,/node,/edge}`, `./ai{,/core}`, `./data`, `./geo`, `./rough`,
  `./controls`, `./themes{,/core,/react}`, `./utils{,/core,/react}`,
  `./recipes{,/core,/react}`, `./experimental{,/vacp}`, `./value`, `./spec/*`.
- **132 npm scripts**, including a `release:check` chain of ~35 gates.
- **Bundle budgets** per entry — `size-limit` plus `check:entry-graph-size` and
  `check:multi-import-size`. Published numbers are generated into `README.md`
  by `sync-bundle-sizes.mjs` and `measure-cold-consumer.mjs` (a real
  `npm pack` → consumer bundle → gzip measurement).
- **Surface checks**: `check:api-surface`, `check:package-surface`,
  `check:pack`, `npm pack --dry-run`.
- **Distribution beyond npm**: MCP registry (`publish-mcp-registry.yml`), Cloud
  Run deploy (`check:cloud-run-release`), Context7, DeepWiki, GitMCP,
  `llms.txt`, `agent-skill/`, ChatGPT Apps submission.
- **CI**: `.github/workflows/node.js.yml`, `docs.yml`, `release.yml`.

### What this phase must produce

1. Package layout and naming for the Vue artifact, with the same family-subpath
   split so Vue users get the same tree-shaking story.
2. Vue entries wired into `size-limit`, entry-graph, multi-import, and
   cold-consumer measurement — with their own budgets and generated tables.
3. `check:api-surface` / `check:package-surface` extended to the Vue surface, so
   an accidental export change fails CI.
4. A versioning and release policy (see below).
5. CI matrix: React and Vue unit suites, both Playwright suites, and the
   cross-framework equivalence specs — inside a tolerable wall-clock budget.
6. `check:pack` smoke coverage proving a fresh consumer can install and import
   the Vue package with only Vue as a peer.

## The versioning decision

Option A — **lockstep**, one version for both. Simple to reason about,
guarantees Vue never lags, forces every release to wait for Vue parity.

Option B — **independent versions**, shared core. Vue ships when ready, React
is never blocked, users must reason about compatibility ranges.

Option C — **Vue tracks React with an explicit lag** (documented "Vue is at
3.8.x when React is at 3.9.x"). Honest, but invites permanent drift.

The estimate assumed ~30–40% ongoing overhead per feature under lockstep. If
that is unacceptable, option B with a strictly versioned core is the fallback —
and that pushes the phase 1 packaging question toward a real monorepo.

## Constraints

- `AGENTS.md`: do not add production dependencies, change lockfiles, publish
  packages, push branches, or deploy without explicit scope. Never hand-edit
  generated manifests or README marker blocks — run the owning generator.
- Vue must be a peer dependency. React must not appear in any Vue entry graph;
  Vue must not appear in any React entry graph. `check:entry-graph-size` and a
  new cross-framework leak check should both enforce this.
- Existing React bundle budgets must not move. A Vue port that grows
  `semiotic/xy` is a failed port.
- `release:check` must remain a single command that gates a release. If it
  becomes so slow nobody runs it, the port has damaged the project.
- The published README's generated tables (bundle sizes, cold consumer,
  release dashboard) must cover both frameworks or explicitly scope themselves.

## Gates

`npm run release:check` end to end, `npm run size`, `check:api-surface`,
`check:package-surface`, `check:pack`, `check:bundle-sizes`,
`check:cold-consumer`, `check:readme-dashboard`, `npm pack --dry-run`, plus the
CI matrix on a clean checkout.

## Open questions the plan must answer

1. **One package or two?** `semiotic` with `semiotic/vue/*` subpaths, or a
   separate `semiotic-vue` package depending on `@semiotic/core`? Two packages
   keep install size honest; one package keeps the release simple.
2. **Versioning**: option A, B, or C above.
3. **CI cost**: what is the acceptable wall-clock ceiling, and what runs on
   every PR vs nightly? The visual suites are already large (462 SSR-parity
   snapshots alone).
4. **Ownership**: `.github/CODEOWNERS` — who reviews Vue changes, and is a
   React-only PR allowed to land without Vue follow-up?
5. **Definition of done for a release**: does a feature require both frameworks
   before it ships, or can React ship first with a tracked Vue gap?
6. **Distribution surfaces**: does the MCP registry entry, Cloud Run wrapper,
   Context7 config, and ChatGPT Apps submission need Vue-specific updates, or
   are they framework-neutral once phase 5 lands?
7. **Deprecation path**: if Vue support fails to find users, what is the exit?
   A port with no documented exit becomes permanent maintenance.

## Out of scope

Nothing downstream — this is the final phase. Anything discovered here that
belongs in an earlier phase should be raised as a change to that phase's plan.
