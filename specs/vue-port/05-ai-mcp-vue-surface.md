# Brief: AI, MCP, and schema surface for Vue

Context-free brief for `/planf3`. Phase 5 of the Vue port. Figures measured
from `semiotic@3.8.9`, main @ d01558fe.

## Depends on

Phase 3 (`03-vue-chart-families.md`) for the component set, and phase 4
(`04-vue-ssr.md`) if MCP `renderChart` is to serve Vue-authored configs.

## Goal

Make the AI tooling — Semiotic's actual differentiator — framework-aware, so
an assistant asked for a Vue chart emits correct Vue code with correct import
paths, instead of React code that silently fails in a Vue project.

## Scope

`src/components/ai` is 16,917 LOC with only 6 React-importing files, and `ai/`
at the repo root is data and tooling. Most of this phase is metadata and
codegen, not component work.

### Framework-neutral already — needs a framework dimension, not a rewrite

- `ai/schema.json` — prop schemas per component
- `ai/behaviorContracts.cjs` — canonical agent-visible rules (color precedence,
  required prop combinations, push refs, renderability)
- `ai/capabilities.json`, `ai/capability-scorecard.json`
- `suggestCharts`, `suggestChart`, `suggestStreamCharts`, `suggestDashboard`,
  `suggestStretchCharts`, `repairChartConfig`, `diagnoseConfig`, `auditData`,
  `interrogateChart`, `describeChart`

The prop *semantics* are identical across frameworks. What changes: import
paths, code emission, and any contract that names a React idiom.

### Needs real work

1. **Code emission.** `configToJSX()` produces React JSX. Vue needs the
   equivalent — SFC or `h()` — and `fromConfig`/`toConfig`/`toURL`/`copyConfig`
   need to round-trip regardless of target framework.
2. **Import-path guidance.** Every suggestion returns an import path today
   (`semiotic/xy`). It must return the right one for the requested framework.
3. **Behavior contracts that are React-shaped.** The push-mode contract
   ("omit `data`, use a ref; `data={[]}` is not push mode") and "formatters
   like `xFormat` are React callbacks, not JSON schema fields" both need Vue
   statements. Phase 2's decisions on `defineExpose` and slots determine the
   wording.
4. **MCP server.** 12 tools. `renderChart` and `renderInteractiveChart` render
   server-side and are framework-independent if phase 4 chose the neutral SVG
   builder. `getSchema` and the suggest family need a framework parameter.
5. **Docs-for-agents artifacts.** `ai/system-prompt.md`, `ai/reference.md`,
   `ai/examples.md`, `ai/surface-manifest.json`,
   `agent-skill/semiotic-charts/SKILL.md`, `context7.json`, `llms.txt` /
   `llms-full.txt`. All currently assume React.
6. **CLI.** `npx semiotic-ai --list/--schema/--suggest/--doctor` — same
   framework dimension.

## Constraints

- `AGENTS.md`: never hand-edit generated sections or manifests — run the owning
  generator. Relevant generators: `docs:ai-surface`, `docs:ai-contracts`,
  `docs:ai-instructions`, `docs:chart-specs:schema`, `docs:llms`,
  `docs:api-surface`, `docs:package-surface`.
- The matching checks all gate release and must stay green:
  `check:chart-specs`, `check:ai-schema`, `check:ai-contracts`,
  `check:ai-instructions`, `check:ai-reference-coverage`,
  `check:ai-examples-coverage`, `check:agent-skill`, `check:context7`,
  `check:llms`, `check:ai-surface`, `check:capability-coverage`, plus the MCP
  tests and `npm run typescript:mcp`.
- Existing MCP clients must not break. Framework selection defaults to React;
  absent parameter means React forever.
- `ai/schema.json` is consumed by third parties. Adding a framework dimension
  is an additive schema change, not a restructuring.
- `evals/` (64 files) exists to measure generation quality. Vue generation needs
  eval coverage or there is no evidence the tooling actually works.

## Gates

`npm run check:ai-schema`, `check:chart-specs`, `check:ai-contracts`,
`check:ai-instructions`, `check:ai-reference-coverage`,
`check:ai-examples-coverage`, `check:agent-skill`, `check:context7`,
`check:llms`, `npm run typescript:mcp`, MCP test suites, and the AI evals.

## Open questions the plan must answer

1. **How is framework selected?** A `framework: "react" | "vue"` parameter on
   MCP tools and suggest APIs, separate tools, or a server-level flag? The MCP
   HTTP mode is stateless since 3.7.2, so per-request is the natural place.
2. **One schema or two?** Add framework-conditional fields to `schema.json`, or
   publish a sibling schema? Third-party consumers argue for one file.
3. **Does `configToJSX` become `configToCode(config, { framework })`,** and is
   the old name kept as an alias? Public API compatibility rules say yes.
4. **Do configs stay portable?** A `toConfig()` from a React chart should
   `fromConfig()` into a Vue chart. Anything framework-specific in the config
   (function props, slots) breaks that — confirm the serialization contract
   survives phase 2's slot decisions.
5. **Examples burden**: `ai/examples.md` and `check:ai-examples-coverage`
   require examples per chart. Does every example double, or does Vue get a
   translation note plus a representative subset?
6. **Agent skill**: one `agent-skill/semiotic-charts/SKILL.md` covering both,
   or a second skill? One skill with a framework branch is less to keep in sync.
7. **Evals**: extend `evals/` to score Vue generation, and what is the pass bar
   before Vue support is announced?

## Out of scope

Docs site (phase 6), packaging and release (phase 7). Chart components and SSR
are assumed complete.
