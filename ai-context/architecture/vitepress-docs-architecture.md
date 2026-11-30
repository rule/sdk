# VitePress Documentation Architecture

> **Status**: Implemented. Phases 1–8 of the implementation plan (§15) are in place; Phase 9 (versioned snapshots) is not. Where the implementation diverged from the original proposal, this document describes what was actually built.

## 1. Current Workspace Analysis

### Project Layout

The workspace is an Nx monorepo with one application (`apps/docs/`, the docs site) and a set of library packages. The top-level structure is:

```
rule-io-sdk/
  apps/
    docs/                 VitePress docs site (Nx project: "docs")
  packages/
    client/               @rule/client         — PUBLIC, HTTP API client
    rcml/                 @rule/rcml           — PUBLIC, RCML email + SMS builder
    sdk/                  @rule/sdk            — PUBLIC, meta-package umbrella
    template-engine/      @rule/template-engine — PRIVATE, XML compiler
    vendor/               @rule/vendor         — PRIVATE, shared preset infrastructure
    vendor-bookvisit/     @rule/vendor-bookvisit — PRIVATE, hotel booking preset
    vendor-bookzen/       @rule/vendor-bookzen — PRIVATE, hospitality preset
    vendor-norce/         @rule/vendor-norce   — PRIVATE, e-commerce (Norce Commerce) preset
    vendor-samfora/       @rule/vendor-samfora — PRIVATE, donations preset
    vendor-shopify/       @rule/vendor-shopify — PRIVATE, e-commerce preset
  tests/
    integration/          integration test suite (Nx project: "integration")
  .github/workflows/
    ci.yml                lint + test + build on push/PR, plus a "Docs Quality" job
    docs.yml              build docs site and publish to gh-pages on push to main
    integration.yml       manually-dispatched integration tests against the live API
    release.yml           Nx Release → conventional commits → npm publish (gated by the npm-production environment)
  dist/                   build outputs (gitignored)
  nx.json
  project.json            root Nx project "rule-io-sdk" (local-registry target)
  package.json            npm workspaces (packages/*), node >=20, docs:* scripts
  tsconfig.json           root TS config with @rule/* path aliases
  typedoc.json            TypeDoc config for the docs API reference
  tsconfig.typedoc.json   tsconfig used by TypeDoc (public package sources only)
```

The npm scope was renamed from `@rulecom` to `@rule`; `apps/docs/src/guide/migration.md` documents the rename for consumers.

### Published vs. Private Packages

Only three packages are in the Nx Release scope (`release.projects` in `nx.json`) and published to npm:

| Package | npm name | Status |
|---|---|---|
| client | `@rule/client` | published, beta |
| rcml | `@rule/rcml` | published, beta |
| sdk | `@rule/sdk` | published, beta |

All vendor packages and `template-engine` are private (not published). The docs site documents the three public packages. Private packages may be documented for internal developer use but are not the primary audience.

### Build & Release Conventions

- Build tool: `@nx/js:tsc`, output to `dist/packages/{name}/`
- The three released packages share a single fixed version (`projectsRelationship: "fixed"`); private packages are not versioned by Nx Release
- Releases triggered by merge to `main`, version calculated from conventional commits
- Changelogs: root `CHANGELOG.md` + `packages/{name}/CHANGELOG.md`
- npm dist-tag: every release, `0.x` betas included, publishes under `latest`; there is no `beta` dist-tag (see `versioning-and-release.strategy.md` → Prerelease Channels)

### Existing Documentation

| File | Notes |
|---|---|
| `packages/client/docs/` | `@rule/client` conceptual docs — synced into the site |
| `packages/rcml/docs/` | `@rule/rcml` email + SMS docs — synced into the site |
| `packages/sdk/docs/` | `@rule/sdk` overview and sending-emails guide — synced into the site |
| `apps/docs/src/` | Homepage + cross-package guides (getting started, contributing, migration) |
| `packages/sdk/README.md` | Short npm overview linking to the docs site |
| `packages/template-engine/README.md` | Template authoring syntax reference |
| `packages/client/README.md` | Minimal overview |
| `packages/rcml/README.md` | Feature list |
| `packages/vendor-bookzen/docs/rule-setup.md` | Rule.io account setup guide (private package, not synced) |
| Root `README.md` | Monorepo guide (dev workflow, release process, docs site commands) |

Among private packages, only `vendor-bookzen` has a `docs/` subdirectory; `vendor-norce` and `vendor-bookvisit` have READMEs only.

### Key Constraints Affecting Docs Architecture

- `apps/docs/` is the only project under `apps/`.
- Package manager is npm workspaces. No `pnpm-workspace.yaml`, no `packageManager` field in root `package.json`.
- Nx 22.7.0, TypeScript 5.9, NodeNext ESM module resolution.
- `ci.yml` uses `paths-ignore: '*.md'` (plus `ai-context/**`), which only matches root-level Markdown files — edits under `packages/*/docs/` and `apps/docs/src/` still trigger CI, including its `docs` job. Deployment lives in a separate `docs.yml` workflow.

---

## 2. Documentation Goals

The documentation system must:

1. **Serve conceptual documentation** authored in Markdown close to the package it documents.
2. **Serve generated API reference** derived from TypeScript public exports and JSDoc comments.
3. **Host on GitHub Pages** as a static site, built from the `main` branch.
4. **Integrate with Nx** so docs generation and build are cacheable, repeatable Nx targets.
5. **Stay accurate to the source** — generated docs are build artifacts, not source of truth.
6. **Support future versioning** without requiring architectural rework.
7. **Work with the existing release strategy** — docs should publish when a new version reaches `main`.
8. **Remain minimal and maintainable** — no complex custom tooling or docs DSL. Small deterministic scripts for sync, cleanup, and sidebar generation are acceptable.

Primary audience: SDK consumers using `@rule/client`, `@rule/rcml`, and `@rule/sdk`.

---

## 3. Recommended Architecture

### Docs App Location

```
apps/docs/
```

Rationale: This is the idiomatic Nx location for a non-library project. Creating `apps/` for the first time is acceptable because a docs site is architecturally an application (has a build output, a deployment target, and is not a reusable library). Alternatives considered:

- `docs/` at root: conflicts with the VitePress convention that `docs/` is the content directory inside the VitePress project.
- `sites/docs/`: introduces an unusual directory not seen in Nx conventions.

### Project Structure

VitePress is configured with `srcDir: 'src'` so all content lives under `apps/docs/src/`, keeping config and scripts separate from Markdown content.

```
apps/docs/
  project.json                    Nx project (name: "docs", projectType: application)
  tsconfig.json                   NodeNext TS config for .vitepress/ and scripts/
  eslint.config.mjs               extends root base config; ignores generated dirs
  .gitignore                      ignores src/api/, src/packages/, .vitepress/{.temp,dist,cache}/
  .vitepress/
    config.mts                    main VitePress config (srcDir: 'src', base, nav, sidebar)
    sidebar.ts                    hand-written guide sidebar + auto-generated API sidebar
  redirect/
    index.html                    gh-pages root redirect to /sdk/latest/ (copied by docs.yml)
  src/                            VitePress srcDir — all content lives here
    index.md                      homepage (layout: home, hero only)
    guide/
      getting-started.md          installation, authentication, quick start, options, errors
      contributing.md             docs authoring guidelines
      migration.md                @rulecom → @rule scope rename
    api/                          GENERATED — TypeDoc output (gitignored)
    packages/                     GENERATED — copied package docs (gitignored)
      .generated                  marker file (written by sync script, not in Git)
  scripts/
    sync-package-docs.ts          copy package docs into src/packages/
    docs-packages.ts              API_PACKAGES and DOCS_PACKAGES allowlists
```

There is no custom theme (`.vitepress/theme/` does not exist); the site uses the VitePress default theme.

**TypeDoc configuration lives at the workspace root** (`typedoc.json`, alongside `nx.json` and `package.json`), not inside `apps/docs/`, together with `tsconfig.typedoc.json`. This ensures all paths in the config are workspace-root-relative and unambiguous — Nx runs all commands from the workspace root.

**No `apps/docs/package.json`.** VitePress, TypeDoc, `typedoc-plugin-markdown`, and `tsx` are root-level `devDependencies` in the workspace `package.json` (`vitepress ^1.0.0`, `typedoc ^0.28.0`, `typedoc-plugin-markdown ^4.0.0`, `tsx ^4.21.0`). This keeps the single lockfile intact, avoids a nested workspace package, and is consistent with how Nx projects typically manage tooling dependencies.

### Package-Level Markdown Docs Location

**Rule**: package-specific conceptual docs live in `packages/<name>/docs/`; cross-package guides (Getting Started, contributing, migration) live directly in `apps/docs/src/guide/`. The sync script copies only package-specific docs into the site. RCML docs (email and SMS) are package-specific and live in `packages/rcml/docs/`.

Public packages have a `docs/` subdirectory for extended conceptual documentation. Private packages (template-engine, vendor presets) are excluded from the docs site. Current trees:

```
packages/client/docs/             flat — one page per feature area
  index.md
  account.md  analytics.md  api-keys.md  async-operations.md
  blocking-subscribers.md  brand-styles.md  bulk-create-subscribers.md
  custom-fields.md  custom-fields-schema.md  dynamic-sets.md
  email-automations.md  email-campaigns.md  email-messages.md  email-templates.md
  error-handling.md  exports.md  managing-subscribers.md  managing-suppressions.md
  organizing-with-tags.md  recipients.md
  sms-automations.md  sms-campaigns.md  sms-messages.md  sms-templates.md
  subscriber-identifiers.md  syncing-subscribers.md  tag-automation-modes.md
  tags.md  webhooks.md

packages/rcml/docs/
  index.md
  email/
    building-programmatically.md  building-with-llm.md  validation.md
    concepts/
      basic/      template  containers  elements  rich-text-content  theme
      advanced/   switches  loops  custom-html
    rcml/
      index.md
      root/       rcml  rc-head  rc-body
      head/       rc-attributes  rc-brand-style  rc-class  rc-font  rc-plain-text  rc-preview
      body/
        layout/        rc-column  rc-group  rc-section  rc-wrapper
        content/       rc-button  rc-divider  rc-heading  rc-image  rc-logo  rc-raw
                       rc-social  rc-social-element  rc-spacer  rc-text  rc-video
        control-flow/  rc-case  rc-loop  rc-switch
    content/
      flavors.md
      block-nodes/   align  bullet-list  doc  hardbreak  list-item  ordered-list  paragraph
      inline-nodes/  loop-value  placeholder  text
      marks/         font  link
  sms/
    index.md
    building-programmatically.md  building-with-llm.md  validation.md
    concepts/     content  template  unsubscription
    rcml/         index  rc-sms
    content/
      flavors.md
      nodes/      doc  hardbreak  link  message  paragraph  placeholder  sms  text
      marks/      link

packages/sdk/docs/
  index.md
  sending-emails.md
```

(Entries listed without `.md` in the rcml tree are `.md` files.) No `docs/assets/` directories exist yet.

The existing `packages/vendor-bookzen/docs/rule-setup.md` follows this pattern but is for a private package — it is not synced into the docs site. READMEs remain in the package root (they serve npm, not the docs site).

---

## 4. Source of Truth Model

### Branch Responsibilities

```
main
  packages/*/src/**/*.ts          source code + JSDoc
  packages/*/docs/**              source-authored Markdown docs
  apps/docs/src/index.md          source-authored site content
  apps/docs/src/guide/**          source-authored site content
  apps/docs/.vitepress/config.mts VitePress config
  apps/docs/.vitepress/sidebar.ts sidebar definitions
  apps/docs/redirect/index.html   source of the gh-pages root redirect
  typedoc.json                    TypeDoc config
  tsconfig.typedoc.json           TypeDoc tsconfig
  apps/docs/scripts/**            docs generation/sync scripts

gh-pages
  index.html                      minimal root redirect to /sdk/latest/
  latest/                         latest docs — present from day one, including beta
  v1.0/                           (future) immutable snapshot, generated from tag v1.0.0
  v1.1/                           (future) immutable snapshot, generated from tag v1.1.0
```

`main` contains only source material and tooling. `gh-pages` contains only the deployed static output. The two branches have entirely separate content — generated artifacts are never committed to `main`.

### File Classification

| File | Classification | Branch |
|---|---|---|
| `packages/*/docs/**/*.md` | Source-authored | `main` |
| `packages/*/README.md` | Source-authored (npm) | `main` |
| JSDoc in `packages/*/src/**/*.ts` | Source-authored | `main` |
| `apps/docs/src/index.md`, `guide/**` | Source-authored | `main` |
| `apps/docs/.vitepress/config.mts`, `sidebar.ts` | Source-authored | `main` |
| `apps/docs/redirect/index.html` | Source-authored (deploy) | `main`; copied to `gh-pages/index.html` on deploy |
| `typedoc.json`, `tsconfig.typedoc.json` | Source-authored (tooling) | `main` |
| `apps/docs/scripts/**` | Source-authored (tooling) | `main` |
| `apps/docs/src/api/**` | Generated (TypeDoc) | neither — transient CI artifact |
| `apps/docs/src/packages/**` | Generated (copied) | neither — transient CI artifact |
| `apps/docs/.vitepress/dist/**` | Generated site build | transient in CI; contents published to `gh-pages/latest/` or `gh-pages/vX.Y/` |

### Generated Docs Are Not Committed to `main`

Generated API docs and copied package docs are excluded from `main` via `apps/docs/.gitignore`:

```gitignore
src/api/
src/packages/
.vitepress/.temp/
.vitepress/dist/
.vitepress/cache/
```

They are transient build artifacts produced during CI and discarded after the static output is published to `gh-pages/latest/` (or a versioned subfolder). They are never committed to `main`.

Rationale:
- Generated files become stale and create noisy diffs during development.
- Keeping generated files out of source makes the generation step mandatory, preventing accidentally shipping docs that don't match the code.
- This is consistent with the existing convention: `dist/` is gitignored.
- The `gh-pages` branch is the deployment record; `main` is the source record. Mixing them creates confusion about what is authoritative.

### Generated Directory Markers

The copied-docs directory contains a `.generated` marker file. It is **not committed to Git** — `sync-package-docs.ts` (re)writes it at the end of each run, alongside the copied content. The TypeDoc output directory (`src/api/`) has no marker; TypeDoc's own output is the only thing written there.

```
apps/docs/src/packages/.generated ← written by sync-package-docs.ts, gitignored
```

Content written by the sync script:
```
This directory is generated by `nx run docs:generate`. Do not edit files here directly.
```

This prevents developers from accidentally committing manual edits and makes the boundary visible in code review without requiring a separate committed skeleton.

---

## 5. API Documentation Generation

### Recommended Tool

**TypeDoc** with **`typedoc-plugin-markdown`** output format.

TypeDoc is the dominant TypeScript API documentation tool. The `typedoc-plugin-markdown` plugin outputs Markdown files instead of HTML, making the output directly compatible with VitePress.

Alternatives evaluated:
- **API Extractor + api-documenter**: More powerful for multi-package rollups but significantly more complex to configure; requires `.d.ts` rollup files.
- **TSDoc + custom renderer**: Too much custom tooling.
- **TypeDoc HTML**: Produces a separate site, not integrable with VitePress content.

### TypeDoc Configuration

TypeDoc configuration lives at the **workspace root** (`typedoc.json`). All paths are workspace-root-relative:

```jsonc
{
  "entryPoints": [
    "packages/client/src/index.ts",
    "packages/rcml/src/index.ts",
    "packages/sdk/src/index.ts"
  ],
  "entryPointStrategy": "resolve",
  "out": "apps/docs/src/api",
  "plugin": ["typedoc-plugin-markdown"],
  "name": "Rule.io SDK",
  "excludePrivate": true,
  "excludeProtected": true,
  "excludeInternal": true,
  "excludeExternals": true,
  "readme": "none",
  "entryFileName": "index",
  "tsconfig": "tsconfig.typedoc.json",
  "validation": {
    "notDocumented": true
  }
}
```

Key settings:
- `entryPoints`: the three public package entry points, workspace-root-relative.
- `entryPointStrategy: "resolve"`: each entry point becomes one module. The original proposal of `"packages"` was not used.
- `out`: writes directly into the VitePress srcDir.
- `entryFileName: "index"`: module landing pages are `index.md`, so VitePress serves them at directory URLs (`/api/`, `/api/client/src/`).
- `tsconfig`: `tsconfig.typedoc.json`, which extends the root `tsconfig.json` (for the `@rule/*` path aliases) but `include`s only `packages/{client,rcml,sdk}/src/**/*.ts` and excludes `*.test.ts` / `*.spec.ts`.
- `excludeInternal: true` suppresses symbols tagged `@internal`.
- `excludeExternals: true` prevents re-exported third-party symbols from polluting the output.
- `validation.notDocumented: true` makes TypeDoc warn on undocumented public symbols. The `docs:check` target runs `typedoc --treatValidationWarningsAsErrors` to turn those warnings into a failure (see §7).

### Generated Output Layout

With the `resolve` strategy, TypeDoc names each module after its entry point's path relative to the common root, so output is nested under `{pkg}/src/`:

```
apps/docs/src/api/
  index.md                        "Rule.io SDK" — lists modules client/src, rcml/src, sdk/src
  client/src/
    index.md
    classes/  functions/  interfaces/  type-aliases/  variables/
  rcml/src/
    index.md
    classes/  enumerations/  functions/  interfaces/  type-aliases/  variables/
  sdk/src/
    index.md                      re-exports only — no category subdirectories
```

The API sidebar (§10) relies on this `{pkg}/src/{category}/` structure. Root-relative links into the API reference therefore take the form `/api/client/src/...`.

### Avoiding Internal Symbol Leakage

Any TypeScript symbol that should not appear in docs must be tagged:

```typescript
/** @internal */
export function internalHelper() { ... }
```

This is the preferred way to keep the public API surface clean. The `excludeInternal` TypeDoc option respects this tag.

### JSDoc Expectations

For generated API docs to be useful, public symbols in the three public packages must have:
- A one-sentence `@description` or summary paragraph.
- `@param` tags for non-trivial parameters.
- `@returns` description when the return type is non-obvious.
- `@example` blocks for primary usage patterns.
- `@throws` for expected error cases (e.g., `RuleApiError`).
- `@since` for tracking when a symbol was introduced (useful during beta churn).

---

## 6. Markdown Documentation Sync Strategy

### Problem

VitePress requires all source files to exist inside its configured `srcDir`. Package docs live in `packages/*/docs/`, which is outside `apps/docs/src/`.

Two approaches:

#### Option A: Copy during generation (chosen)

A generation step copies `packages/*/docs/` into `apps/docs/src/packages/*/` before the VitePress build. Relative links within a package's docs are preserved. Image files anywhere under `packages/*/docs/` are also copied.

Pros:
- Simple, predictable, CI-friendly.
- GitHub Pages static build works with no server-side logic.
- VitePress routing is deterministic.
- Nx can cache this step based on inputs.

Cons:
- Local authoring requires running the generation step to see changes in VitePress dev mode.
  - Mitigation: watch mode via a shell loop or a `chokidar`-based script.
- Relative links that escape the `docs/` directory (e.g., linking to `../README.md`) will break after copy.
  - Mitigation: Enforce a convention that docs links stay within `docs/`. Detect violations in the sync script.

#### Option B: VitePress symlinks

Configure VitePress to read files from outside its srcDir via symlinks. VitePress does not natively support multiple source roots. Symlinks work but are fragile in CI environments.

Pros:
- Authors see live changes without a copy step.

Cons:
- Symlinks are brittle in CI.
- GitHub Actions runners may not preserve symlinks.
- VitePress does not officially support multi-root configurations.

### Implementation: Option A (copy during generation)

`apps/docs/scripts/sync-package-docs.ts` (run with `tsx`):
1. Deletes `apps/docs/src/packages/` (it cleans its own destination, in addition to the `generate` target's `rm -rf`).
2. Reads the `DOCS_PACKAGES` allowlist from `apps/docs/scripts/docs-packages.ts` (explicit list — never glob all packages blindly).
3. Recursively copies `packages/{name}/docs/` to `apps/docs/src/packages/{name}/`, keeping `*.md` files and images matching `*.{png,jpg,jpeg,gif,svg,webp}` (case-insensitive). Other file types are skipped.
4. **Preserves relative links** as-is — the destination keeps the same relative structure.
5. **Fails with a clear error** (exit code 1) on any Markdown link that escapes the package's `docs/` directory (e.g., `../README.md`, `../../src/foo.ts`). Failing loudly is better than silently producing broken pages.
6. Writes the `apps/docs/src/packages/.generated` marker (§4).

The escaping-link check is a simple regex scan of `[text](target)` / `![alt](target)` links. Targets starting with `/` (VitePress root-relative), `http`, `#`, or `mailto:` are always allowed. Reference-style links and links inside raw HTML are not scanned; switch to a Markdown parser only if that becomes a real problem.

### Package Allowlist

`apps/docs/scripts/docs-packages.ts` defines the allowlists:

```typescript
// Public packages whose API reference is generated via TypeDoc
// (keep in sync with typedoc.json `entryPoints`).
export const API_PACKAGES = ['client', 'rcml', 'sdk'] as const;

// Public packages with docs/ content to sync into the site.
export const DOCS_PACKAGES = ['client', 'rcml', 'sdk'] as const;

export type ApiPackage = (typeof API_PACKAGES)[number];
export type DocsPackage = (typeof DOCS_PACKAGES)[number];
```

`DOCS_PACKAGES` is consumed by `sync-package-docs.ts`; `API_PACKAGES` by `.vitepress/sidebar.ts`, which maps each entry to the `api/<pkg>/src` directory and an `@rule/<pkg>` label (since PR #197; before that the sidebar kept its own copy and this export was unused). TypeDoc still reads its entry points from `typedoc.json`. Adding a new public package to the docs site therefore means touching several places:

- `apps/docs/scripts/docs-packages.ts` — `DOCS_PACKAGES` and `API_PACKAGES`
- `typedoc.json` — `entryPoints`
- `tsconfig.typedoc.json` — `include`
- `apps/docs/.vitepress/sidebar.ts` — `guideSidebar` (package docs pages)
- `apps/docs/project.json` — `inputs` of `generate`, `build`, and `check`

---

## 7. Nx Targets and Workflow

### Project and Target Naming

- **Nx project name**: `docs` (set in `apps/docs/project.json` as `"name": "docs"`)
- **Target names** (explicit in `project.json`): `generate`, `build`, `dev`, `preview`, `check`, `clean`. Nx also infers an `eslint:lint` target from `apps/docs/eslint.config.mjs`.
- **CLI form**: `nx run docs:generate`, `nx run docs:build`, etc.
- **`dependsOn` within the same project**: use the short form `"generate"`, not `"docs:generate"`

### Target Definitions in `apps/docs/project.json`

All targets use the `nx:run-commands` executor and run from the workspace root.

#### `generate`

**Purpose**: Clean generated directories, run TypeDoc, copy package Markdown docs.

**Cached**: yes (`"cache": true`). `"parallel": false` so the commands run in order.

**Inputs**: concrete globs over the public packages' sources and `docs/`, the TypeDoc configs and the sync scripts — do not use `packages/*` wildcards that would include private packages. The authoritative list is `targets.generate.inputs` in `apps/docs/project.json`; see the summary in [§13](#13-ci-and-caching-considerations).

**Outputs**:
- `{workspaceRoot}/apps/docs/src/api`
- `{workspaceRoot}/apps/docs/src/packages`

**Commands** (run in sequence from workspace root):
```bash
# 1. Clean stale output — stale files survive deleted APIs otherwise
rm -rf apps/docs/src/api apps/docs/src/packages
# 2. Generate API reference (typedoc.json is at workspace root)
typedoc
# 3. Copy package Markdown docs (public packages only, per DOCS_PACKAGES)
tsx apps/docs/scripts/sync-package-docs.ts
```

The clean step is non-optional. Stale generated files from renamed or deleted APIs will silently appear in the site if generation does not start from a clean slate.

**Implementation preference**: If the inline shell commands grow complex, consider replacing them with a single orchestration script:
```bash
tsx apps/docs/scripts/generate-docs.ts
```
This keeps `project.json` clean and the logic in version-controlled TypeScript. This is optional — the inline commands are still simple, and no such script exists.

#### `build`

**Purpose**: Build the static VitePress site.

**Cached**: yes.

**Depends on**: the `generate` target in the same project. In `project.json`, expressed as `"dependsOn": ["generate"]`.

**Inputs**: `targets.build.inputs` in `apps/docs/project.json` — summarised in [§13](#13-ci-and-caching-considerations).

**Outputs**:
- `{workspaceRoot}/apps/docs/.vitepress/dist`

**Command**:
```bash
vitepress build apps/docs
```

VitePress fails the build on dead internal links by default (`ignoreDeadLinks` is not set in `config.mts`), so `build` doubles as the site's link checker.

#### `preview`

**Purpose**: Preview the built site locally.

**Not cached** (interactive).

**Command**:
```bash
vitepress preview apps/docs
```

#### `dev`

**Purpose**: Start VitePress dev server (with generation first).

**Not cached**.

**Depends on**: `generate` (same project, expressed as `"dependsOn": ["generate"]` in `project.json`). Generation runs once at startup — edits to `packages/*/docs/` need a re-run of `generate` to show up.

**Command**:
```bash
vitepress dev apps/docs
```

#### `check`

**Purpose**: Fail if any public symbol lacks documentation (JSDoc coverage gate).

**Cached**: yes. No outputs.

**Inputs**: `targets.check.inputs` in `apps/docs/project.json` — summarised in [§13](#13-ci-and-caching-considerations).

**Command**:
```bash
typedoc --treatValidationWarningsAsErrors
```

Combined with `validation.notDocumented: true` in `typedoc.json`, any undocumented public export fails the target. Because `typedoc.json` sets `out`, a successful run also writes TypeDoc output into `apps/docs/src/api/` (the target declares no outputs, so this is not cached).

#### `clean`

**Purpose**: Remove generated artifacts.

**Not cached**.

**Command**:
```bash
rm -rf apps/docs/src/api apps/docs/src/packages apps/docs/.vitepress/dist apps/docs/.vitepress/cache
```

### Developer Command Flow

Root `package.json` defines `docs:*` scripts that wrap the Nx targets:

| Script | Runs |
|---|---|
| `npm run docs:generate` | `nx run docs:generate` |
| `npm run docs:dev` | `nx run docs:dev` |
| `npm run docs:build` | `nx run docs:build` |
| `npm run docs:preview` | `nx run docs:preview` |
| `npm run docs:check` | `nx run docs:check` |
| `npm run docs:clean` | `nx run docs:clean` |

```bash
# Local development (generate once, then dev server at http://localhost:5173/sdk/)
npm run docs:dev

# Full build, then preview
npm run docs:build      # runs generate first via dependsOn
npm run docs:preview

# JSDoc coverage gate (same as CI)
npm run docs:check

# Clean generated artifacts
npm run docs:clean
```

CI workflows invoke the targets directly with `npx nx run docs:<target>`.

### Package-Level Targets

Not used. A per-package `docs-api` target would require running TypeDoc per-package. API doc generation stays centralized in the `generate` target.

---

## 8. GitHub Pages Deployment

### Deployment Strategy

A dedicated GitHub Actions workflow (`.github/workflows/docs.yml`) separate from `ci.yml` and `release.yml`.

The generated static site is published to a dedicated `gh-pages` branch. GitHub Pages is configured to deploy from that branch. This approach is used from the beginning, including during beta, because it:

- Keeps `main` clean (source only, no generated output).
- Gives the docs a persistent place to live between releases.
- Makes it straightforward to preserve versioned snapshot folders when versioning is introduced later.
- Works naturally with the existing git-based workflow.

### Trigger Strategy

**Implemented**: Deploy on every push to `main`.

Rationale: deploying on every `main` push keeps docs in sync with the latest released code. Note that the release workflow's version-bump commit (`chore(release): vX.Y.Z [skip ci]`) does **not** trigger a deploy — `[skip ci]` suppresses all push-triggered workflows — so the deployed site is built from the merge commit just before the bump. Anything that reads the version at build time (e.g. a version badge from `packages/sdk/package.json`) would show the previous version unless the deploy is also triggered by the release workflow or the tag.

**Manual trigger** (`workflow_dispatch`) is also available for re-deploys without a code push. A `concurrency` group (`${{ github.workflow }}-${{ github.ref }}`, `cancel-in-progress: true`) cancels an in-flight deploy when a newer push arrives.

### Build Source and Publish Target

| Step | Location |
|---|---|
| Source checkout | `main` branch |
| Docs generation | `apps/docs/src/api/**` + `apps/docs/src/packages/**` (transient) |
| VitePress build output | `apps/docs/.vitepress/dist` (transient) |
| Staging directory | `/tmp/gh-pages/` on the runner (`index.html` + `latest/`) |
| Published to | `gh-pages` branch |

The repository is `rule/sdk`, so the site is served at `https://rule.github.io/sdk/` and the current docs at `https://rule.github.io/sdk/latest/`.

### Base URL Configuration

The VitePress `base` is configurable so a custom domain can be added later without a config change:

```typescript
// apps/docs/.vitepress/config.mts
base: (process.env['DOCS_BASE'] ?? '/sdk/') as `/${string}/`,
```

- Default (local dev/preview, GitHub Pages project-site root): `/sdk/`
- Deployed `latest/` build: `docs.yml` sets `DOCS_BASE=/sdk/latest/` on the build step
- Custom domain: `'/'` (set `DOCS_BASE=/` in CI when a custom domain is active)

### Required GitHub Configuration

1. GitHub Pages must be enabled in repository settings with source: **Deploy from a branch → `gh-pages`, folder `/ (root)`** (not GitHub Actions artifact deployment). The first workflow run creates the `gh-pages` branch.
2. The workflow needs `contents: write` permission to push to `gh-pages`.

### Root Redirect

The root of `gh-pages` must contain a minimal `index.html` redirect page that sends users to `/sdk/latest/`. It must not contain the full docs site at the root.

The redirect is committed at `apps/docs/redirect/index.html` and copied to `gh-pages/index.html` on every deploy:

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="refresh" content="0; url=/sdk/latest/" />
    <link rel="canonical" href="/sdk/latest/" />
    <title>Rule.io SDK Docs</title>
  </head>
  <body>
    <a href="/sdk/latest/">Redirecting to latest docs…</a>
  </body>
</html>
```

The redirect uses absolute `/sdk/...` paths, so it must be updated if the repository name or a custom domain changes the base.

Publishing uses `keep_files: true` so that sibling content on `gh-pages` (future version folders) is not deleted when `/latest/` is updated.

### Fit with Existing Release Workflow

The docs workflow does not need to know about release versions during beta. It simply builds and deploys the current `main` state to `gh-pages/latest/`. When versioning is introduced (§9), the workflow gains responsibility for adding a versioned subfolder and updating `/latest/` without touching existing version folders or the root redirect.

### `docs.yml` (as implemented)

```yaml
name: Deploy Docs

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build-and-deploy:
    name: Build and deploy docs
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Setup Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: 'npm'
      - name: Install dependencies
        run: npm ci
      - name: Generate API docs and sync package docs
        run: npx nx run docs:generate
      - name: Build VitePress site
        run: npx nx run docs:build
        env:
          DOCS_BASE: /sdk/latest/
      - name: Stage deployment (redirect at root + docs at latest/)
        run: |
          mkdir -p /tmp/gh-pages/latest
          cp apps/docs/redirect/index.html /tmp/gh-pages/index.html
          cp -r apps/docs/.vitepress/dist/. /tmp/gh-pages/latest/
      - name: Publish to gh-pages
        uses: peaceiris/actions-gh-pages@v4
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
          publish_dir: /tmp/gh-pages
          keep_files: true
```

Instead of `destination_dir: latest`, the workflow stages a directory that mirrors the `gh-pages` root (redirect + `latest/`) and publishes it as a whole. This re-writes the root redirect on every deploy, so it never goes missing. `keep_files: true` preserves anything else already on `gh-pages` (e.g., future `vX.Y/` folders).

### Docs Quality Job in `ci.yml`

`ci.yml` has a separate `docs` job ("Docs Quality") that runs on pushes to `main` and on pull requests to `main`/`develop`:

```yaml
- run: npm ci
- name: Check JSDoc coverage (all public symbols documented)
  run: npx nx run docs:check
- name: Build docs site (dead-link check)
  run: npx nx run docs:build
```

This catches undocumented public exports and broken links before merge; `docs.yml` only deploys.

---

## 9. Versioning Strategy

### Beta Phase (0.x) — Current

`gh-pages` has a `latest/` subfolder from day one. The root of `gh-pages` contains only a minimal redirect to `latest/`. No version selector, no additional version folders.

```
gh-pages/
  index.html            ← minimal redirect to /sdk/latest/
  latest/               ← current beta docs, updated on every main push
```

The VitePress `base` during beta points to the `latest/` subfolder (`/sdk/latest/`, set via `DOCS_BASE` in `docs.yml`). No version badge or version selector is implemented; a badge showing the current package version (read from `packages/sdk/package.json` at build time) could be added without a version selector.

### Future Versioning (Post-beta)

When versioning is introduced, the `gh-pages` branch gains immutable snapshot folders alongside `latest/`:

```
gh-pages/
  index.html            ← minimal redirect to /sdk/latest/
  latest/               ← always updated, points to the most recent release
  v1.0/                 ← immutable snapshot, generated from tag v1.0.0
  v1.1/                 ← immutable snapshot, generated from tag v1.1.0
  v1.2/                 ← ...
```

#### How versioning works at release time

1. The release workflow is triggered by a **release tag** (e.g., `v1.0.0`). Immutable version folders must correspond to release tags, not arbitrary `main` commits.
2. It checks out the tagged commit, runs `generate` + `build` with a version-specific base path (e.g., `DOCS_BASE=/sdk/v1.0/`).
3. It publishes the output to `gh-pages/vX.Y/` using `destination_dir: vX.Y` and `keep_files: true`.
4. It also updates `gh-pages/latest/` with a **separate** build using `DOCS_BASE=/sdk/latest/` (the `vX.Y` output cannot be reused — its base points at `/sdk/vX.Y/`), published with `destination_dir: latest` and `keep_files: true`.
5. **Existing version folders are preserved as-is.** Historical versions are never regenerated.

`/latest/` may also be updated on every `main` push (the existing beta workflow) to keep it current between releases. The choice between "update latest on every main push" vs "update latest only on release tags" is a workflow preference to decide at implementation time.

#### Key constraints

- **Generate once, preserve forever**: each `vX.Y/` snapshot is built exactly once from the corresponding release tag. No mechanism rebuilds historical versions.
- **`main` stays clean**: even when versioning is active, no generated static output is committed to `main`.
- **VitePress `base` must match the subfolder**: the `latest/` build uses `base: '/sdk/latest/'`; the `v1.0/` build uses `base: '/sdk/v1.0/'`. A misconfigured base breaks all asset URLs.
- **`keep_files: true` is mandatory**: every publish step must preserve sibling folders. Publishing `/latest/` must not delete `/v1.0/` or the root redirect. Publishing `/vX.Y/` must not delete `/latest/` or older version folders.

#### When to introduce versioning

Versioning is not needed during beta. Introduce it when the first stable `1.0.0` release is made, or earlier if consumers need a stable reference while breaking changes land on `main`.

---

## 10. Sidebar and Navigation Strategy

### Top Nav and Sidebar Routing

Scope: `@rule/client`, `@rule/rcml`, `@rule/sdk`. Private packages (template-engine, vendor presets) are excluded.

`apps/docs/.vitepress/config.mts` defines:

- **Top nav**: `Guide` → `/guide/getting-started` (active for `/guide/` and `/packages/`), and `API Reference` → `/api/` (active for `/api/`).
- **Sidebar**, keyed by path prefix:
  - `/guide/` and `/packages/` → `guideSidebar` (hand-written, exported from `.vitepress/sidebar.ts`)
  - `/api/` → `buildApiSidebar(srcDir)` (generated at config-load time from `src/api/`)
- **Homepage** (`src/index.md`): VitePress `layout: home` hero with "Get Started" and "API Reference" buttons — not part of any sidebar.
- `markdown.anchor.level: [2, 3, 4, 5, 6]` — anchors are generated for H2–H6.

### Guide Sidebar (`guideSidebar`)

Hand-maintained in `.vitepress/sidebar.ts`. Current top-level groups:

```
Getting Started
  Quick Start                     /guide/getting-started
  Contributing to Docs            /guide/contributing
Migration
  @rulecom → @rule                /guide/migration
@rule/sdk
  Overview                        /packages/sdk/
  Sending Emails                  /packages/sdk/sending-emails
@rule/client
  Overview                        /packages/client/
  Concepts                        async-operations, webhooks
  Tags
  Subscribers (collapsed)         subscriber-identifiers, managing-subscribers, custom-fields,
                                  organizing-with-tags, tag-automation-modes, blocking-subscribers,
                                  managing-suppressions, syncing-subscribers, bulk-create-subscribers
  Brand Styles, Recipients
  Email                           email-campaigns, email-automations, email-messages, email-templates
  SMS                             sms-campaigns, sms-automations, sms-messages, sms-templates
  Dynamic Sets, Analytics, Exports, Custom Field Schema, API Keys, Account, Error Handling
@rule/rcml
  Overview                        /packages/rcml/
  Email
    Concepts                      Basic (template, containers, elements, rich-text-content, theme)
                                  Advanced (switches, loops, custom-html)
    RCML                          Overview; Root / Head / Body (Layout, Content, Control flow) components
    RCML Content                  Flavors; Block nodes; Inline nodes; Marks
    Validation, Building programmatically, Building with LLM
  SMS
    Overview                      /packages/rcml/sms/
    Concepts                      template, content, unsubscription
    SMS RCML                      Overview, rc-sms
    RCML Content                  Flavors; Block nodes (sms); Inline nodes (message, link, placeholder)
    Building programmatically, Validation, Building with LLM
```

Because the guide sidebar is hand-written, a new page under `packages/*/docs/` is only reachable from the sidebar once it is added to `guideSidebar`. Pages that exist but are intentionally not listed in the sidebar: the "(removed)" stubs `packages/rcml/docs/sms/content/marks/link.md` and `packages/rcml/docs/sms/content/nodes/{doc,paragraph,text,hardbreak}.md`, kept so old links resolve to a pointer at the current flat `sms` model.

### API Sidebar (`buildApiSidebar`)

Auto-generated by scanning `src/api/` when the config loads. For each entry in `API_PACKAGES` from `scripts/docs-packages.ts` (`client` → `api/client/src`, labelled `@rule/client`; likewise `rcml`, `sdk`) it emits an `Overview` link plus one collapsed group per non-empty TypeDoc category directory (`classes`, `enumerations`, `functions`, `interfaces`, `type-aliases`, `variables`), listing `.md` files alphabetically. If `src/api/` does not exist (generation not run), the API sidebar is empty.

### What to Omit Initially

- **Private package API reference** — vendor presets and template-engine APIs are not generated (not in `typedoc.json` `entryPoints` or `tsconfig.typedoc.json` `include`).
- **Versioned docs section** — added later.
- **Framework-specific integration guides** (Shopify, Bookzen, Norce, BookVisit) — these belong in vendor package READMEs.

### Note on Private Package Documentation

Three rules apply to private packages:

1. **APIs**: Private package APIs must never appear in the generated API reference (not a TypeDoc entry point; `excludeExternals: true` in TypeDoc).
2. **Concepts**: Public-facing concepts that happen to be implemented in private packages may be documented in authored pages. Example: RCML template syntax and custom field notation are observable public behavior even though `template-engine` is private. In practice these are documented from the `@rule/rcml` consumer's perspective in `packages/rcml/docs/`; cross-package material goes in `apps/docs/src/guide/`.
3. **Vendor-specific docs**: Vendor preset documentation (Shopify, Bookzen, Samfora, Norce, BookVisit) stays in those packages' own READMEs (and, for Bookzen, `packages/vendor-bookzen/docs/`). It does not belong in the public SDK docs unless that vendor package becomes a published public package.

### Navigation Design Notes

- The API Reference sidebar auto-generates by scanning `src/api/` (see above). If TypeDoc output becomes too noisy or the grouping is wrong, fall back to a curated sidebar maintained manually.
- The guide sidebar is curated by hand and covers both `/guide/` and `/packages/` routes, so cross-package guides and package docs share one navigation tree.
- Top-level nav items: Guide, API Reference.
- RCML concepts are authored (not generated) and live under the `@rule/rcml` group.

---

## 11. Documentation Authoring Guidelines

### What Belongs in Markdown Docs (`packages/*/docs/`)

- Conceptual explanations of how a feature works.
- Tutorials and step-by-step guides.
- Architecture overviews (e.g., how the RCML pipeline works).
- Migration guides.
- Background context that would not fit in a JSDoc comment.

Package-specific conceptual docs belong in `packages/<name>/docs/` (including RCML concepts, in `packages/rcml/docs/`). Cross-package guides (Getting Started, contributing, migration) belong in `apps/docs/src/guide/` as source-authored content. The contributor-facing version of these guidelines is `apps/docs/src/guide/contributing.md`.

### Page Style Rules

Page-level style rules for docs under `packages/*/docs/` live in `.claude/rules/` and are not repeated here:

- `.claude/rules/vitepress-docs-headings.md` — short, concept-focused H2 headings (they form the right-hand "on this page" nav)
- `.claude/rules/vitepress-docs-cross-references.md` — link to another namespace's page instead of inlining its code
- `.claude/rules/sms-docs-concepts.md` — structure of the SMS Concepts pages (XML / JSON / programmatic sections; no type definitions)

### What Belongs in JSDoc

- Description of what a function/class/type does.
- Parameter descriptions and type constraints that are not already obvious from the TypeScript type.
- Return value descriptions.
- `@example` blocks for inline usage samples.
- `@throws` for expected error cases.
- `@since` for tracking introduction version.
- `@deprecated` with migration guidance.

### What to Avoid

- Do not duplicate TypeScript type signatures in JSDoc prose (TypeDoc renders them automatically).
- Do not describe implementation details — describe behavior and guarantees.
- Do not link to internal files from public docs.
- Do not commit generated files as source truth.

### Code Examples

- All code examples must be valid TypeScript.
- Examples in JSDoc `@example` blocks should be minimal (3–10 lines).
- Longer examples belong in `packages/*/docs/` or `apps/docs/src/guide/`.
- Examples in docs use `@rule/sdk` for imports (the meta-package), unless the guide is specifically about `@rule/client` or `@rule/rcml`. In practice the package docs import from `@rule/client` and `@rule/rcml` directly, since nearly every page is package-specific. The old `@rulecom/*` scope appears only in the migration guide.

### Stable Output for Generated Docs

To keep TypeDoc output stable:
- Avoid anonymous object types in public APIs; prefer named types.
- Avoid re-exporting third-party types without aliasing.
- Tag all implementation details `@internal`.
- Use `@module` tag in index files to control module documentation.

---

## 12. Assets and Examples Strategy

### Images and Diagrams

- Store in `packages/*/docs/assets/` alongside the Markdown that references them. (No package has images yet.)
- `sync-package-docs.ts` copies image files (`png`, `jpg`, `jpeg`, `gif`, `svg`, `webp`) from anywhere under `docs/`, so an `assets/` subdirectory is copied along with everything else. Other non-Markdown file types are not copied.
- Use relative paths in Markdown: `![diagram](assets/flow.png)`.
- After copy to `apps/docs/src/packages/*/`, relative paths remain correct.
- For docs authored directly in `apps/docs/src/`, store assets in `apps/docs/src/public/` (does not exist yet; create it when first needed).

### Code Examples

- Static code blocks in Markdown (fenced with language identifier).
- VitePress supports syntax highlighting natively.
- No executable examples in the initial architecture (no Stackblitz or CodeSandbox embeds).

### Generated Email Template Examples

The template-engine and vendor packages produce XML email templates. These can be shown as:
- Static code blocks in the RCML docs (`packages/rcml/docs/`).
- A dedicated examples section under `packages/rcml/docs/email/`.
- Screenshot images if HTML-rendered previews are valuable (out of scope initially).

### Where Package Assets Live

```
packages/{name}/docs/assets/             ← source
apps/docs/src/packages/{name}/assets/    ← copied (gitignored)
apps/docs/src/public/                    ← docs-specific static assets (not created yet)
```

---

## 13. CI and Caching Considerations

### Nx Cache Inputs and Outputs

| Target | Inputs | Outputs |
|---|---|---|
| `generate` | `packages/{client,rcml,sdk}/src/**/*.ts` (client/rcml exclude `*.test.ts`/`*.spec.ts`), `packages/{client,rcml,sdk}/docs/**`, `typedoc.json`, `tsconfig.typedoc.json`, root `tsconfig.json` (extended by `tsconfig.typedoc.json`), `scripts/sync-package-docs.ts`, `scripts/docs-packages.ts` | `apps/docs/src/api`, `apps/docs/src/packages` |
| `build` | `apps/docs/src/**` minus `src/api/**` and `src/packages/**`, `.vitepress/config.mts`, `.vitepress/sidebar.ts`, `scripts/docs-packages.ts`, `scripts/sync-package-docs.ts`, the `DOCS_BASE` env var, plus the same public-package source/docs and TypeDoc config inputs as `generate` | `apps/docs/.vitepress/dist` |
| `check` | `packages/{client,rcml,sdk}/src/**/*.ts` (client/rcml exclude tests), `typedoc.json`, `tsconfig.typedoc.json`, root `tsconfig.json` | none |

`build` excludes the generated directories from its own inputs and instead lists the sources they are generated from (including the sync script that produces `src/packages/**`), so its cache key tracks the real source of truth. `DOCS_BASE` is an env input because it changes every URL in the output: building twice with different bases must not be a cache hit. The authoritative lists are the `inputs` in `apps/docs/project.json`.

Inputs are listed per public package explicitly. Do not use `packages/*` wildcards in Nx inputs — that would cause unnecessary cache misses on changes to private packages (vendor presets, template-engine) that do not affect docs.

### Determinism

- TypeDoc output is deterministic for a given set of inputs.
- The copy script must produce identical output for identical inputs (no timestamps, no random filenames).
- `Date.now()` or build metadata must not appear in generated docs content.

### CI Build Steps

`docs.yml` (deploy):
```
npm ci
npx nx run docs:generate                         (cacheable)
DOCS_BASE=/sdk/latest/ npx nx run docs:build     (cacheable, depends on generate)
```

`ci.yml` `docs` job (quality gate):
```
npm ci
npx nx run docs:check                            (JSDoc coverage)
npx nx run docs:build                            (dead-link check, depends on generate)
```

No Nx Cloud remote cache is configured (`nx.json` has no `nxCloudId`), so in CI the cache is local to each run.

Since `generate` depends on package source files (not built JS), the packages do not need to be built before docs generation. TypeDoc reads TypeScript source directly.

### Avoiding Stale Generated Docs

- The `build` target must declare `generate` in its `dependsOn` so Nx always regenerates before building.
- `generate` must declare the three public package source directories as explicit inputs (not `packages/*`) so the Nx cache is invalidated only when public API sources change.
- In CI, never restore cached generated docs from a previous run without re-validating inputs.

---

## 14. Risks and Tradeoffs

| Risk | Mitigation |
|---|---|
| **Generated docs become stale** | `build` target declares `dependsOn: [generate]`; generated files are gitignored from `main` so they must always be regenerated. |
| **VitePress versioning is manual** | Deferred to post-beta; persistent folder-per-version in `gh-pages` architecture is already in place. |
| **TypeDoc exposes internals** | Use `@internal` tags on all non-public symbols; configure `excludeInternal: true` and `excludeExternals: true`. |
| **Broken links from copied Markdown** | Links in `packages/*/docs/` must not escape the `docs/` directory; sync script fails loudly on violations. |
| **Assets not resolving after copy** | The sync script copies image files from the whole `docs/` tree (including `assets/`); relative paths in Markdown are preserved by the copy. |
| **API docs too noisy** | `typedoc-plugin-markdown` output controlled with TypeDoc options; private/protected/internal symbols excluded. |
| **Docs app coupling to package internals** | Only public entry points (`src/index.ts`) are TypeDoc entry points; internal structure is invisible. |
| **Docs tool versions diverge from workspace** | Add VitePress, TypeDoc, and related tools as root devDependencies. Single lockfile prevents version drift. |
| **VitePress base URL for GitHub Pages** | `base` is configurable via `DOCS_BASE` env var; default is `/sdk/` (repo `rule/sdk`), custom domain uses `/`. |
| **NodeNext module resolution vs TypeDoc** | TypeDoc runs against `tsconfig.typedoc.json`, which extends the NodeNext root config; this works in practice (`docs:generate` and `docs:check` run in CI). |
| **Undocumented public symbols** | `validation.notDocumented` + `docs:check` (`--treatValidationWarningsAsErrors`) fails CI on any undocumented public export. |
| **Package docs page missing from navigation** | The guide sidebar is hand-written; new pages must be added to `guideSidebar` in `.vitepress/sidebar.ts`. Nothing checks this automatically. |
| **gh-pages publish step deletes root redirect or old version folders** | Every publish step must use `keep_files: true`. Publishing `/latest/` must not delete the root redirect or sibling version folders. Publishing `/vX.Y/` must not delete `/latest/` or older snapshots. |
| **`gh-pages` contains generated artifacts** | This is intentional: `gh-pages` is the deployment record, not a source branch. Never cherry-pick or merge `gh-pages` content into `main`. Treat `gh-pages` as write-only from CI. |
| **VitePress `base` wrong for subfolder** | Every build must use a `base` matching its target subfolder (`/sdk/latest/` or `/sdk/vX.Y/`). A mismatch breaks all asset URLs. Set `base` via env var in CI; the source only hardcodes the `/sdk/` fallback. |
| **Immutable version built from wrong commit** | Version snapshot folders (`/vX.Y/`) must be generated from the corresponding release tag, not from an arbitrary `main` commit. The release workflow must check out the tag before running `generate` + `build`. |

---

## 15. Implementation Plan

### Phase 1: Add Docs App Skeleton

**Status**: Done. The config file is `config.mts` (not `config.ts`), and no separate link-checker dependency was added — VitePress's built-in dead-link detection is used instead (Phase 5).

**Changes**:
- Create `apps/docs/` with `project.json` and `.gitignore`. No `apps/docs/package.json`.
- Create `apps/docs/.vitepress/config.ts` with minimal VitePress config (`title`, `description`, `srcDir: 'src'`, `base` from env).
- Create `apps/docs/src/index.md` homepage.
- Add VitePress, TypeDoc, `typedoc-plugin-markdown`, `tsx`, and the selected link-checker to the **root `package.json` devDependencies**.
- Add `dev`, `build`, and `preview` targets to `apps/docs/project.json`.

**Validate**: `nx run docs:dev` serves a minimal homepage.

---

### Phase 2: Add Package Docs Convention

**Status**: Done. `packages/sdk/README.md` is now a short overview; there is no separate `installation.md` — installation is a section of `getting-started.md`.

**Changes**:
- Create `packages/client/docs/`, `packages/rcml/docs/`, and `packages/sdk/docs/` directories.
- Split `packages/sdk/README.md` (533 lines) into two destinations:
  - SDK-specific content (API surface, SDK-level examples) → `packages/sdk/docs/index.md` and siblings.
  - Cross-package guide content (getting started, authentication, framework overview) → `apps/docs/src/guide/getting-started.md` and siblings. Do not blindly move the entire README to `apps/docs/src/guide/`.
- Leave the SDK `README.md` as a concise npm overview (install command, one-paragraph description, link to docs site).
- Leave other package READMEs unchanged for now.

**Validate**: `apps/docs/src/guide/` has framework-level guide content. `packages/sdk/docs/` has SDK-specific content. `packages/sdk/README.md` is a short npm-focused overview.

---

### Phase 3: Add TypeDoc Generation

**Status**: Done, with `entryPointStrategy: "resolve"` and a dedicated `tsconfig.typedoc.json` (§5).

**Changes**:
- Create `typedoc.json` at the workspace root with the configuration from §5. (`typedoc` and `typedoc-plugin-markdown` were already added to root devDependencies in Phase 1.)
- Add the `generate` target to `apps/docs/project.json` (TypeDoc step only, no copy yet).
- Test TypeDoc output quality; add `@internal` tags to non-public symbols as needed.

**Validate**: `nx run docs:generate` produces `apps/docs/src/api/` with Markdown files for the three public packages.

---

### Phase 4: Add Markdown Sync

**Status**: Done (§6).

**Changes**:
- Create `apps/docs/scripts/docs-packages.ts` with the `API_PACKAGES` and `DOCS_PACKAGES` allowlists.
- Create `apps/docs/scripts/sync-package-docs.ts`.
- Update `generate` to run the sync script after TypeDoc.
- Update `generate` inputs to include `packages/client/docs/**`, `packages/rcml/docs/**`, `packages/sdk/docs/**`.

**Validate**: After `nx run docs:generate`, `apps/docs/src/packages/` contains copied docs from `client`, `rcml`, and `sdk`.

---

### Phase 5: Add VitePress Nav, Sidebar, and Link Checking

**Status**: Done. The API sidebar is auto-generated; the guide sidebar is hand-written (§10). Link checking is VitePress's default dead-link failure during `build`.

**Changes**:
- Update `apps/docs/.vitepress/config.ts` with full nav and sidebar configuration.
- Add `apps/docs/.vitepress/sidebar.ts` helper that auto-generates the API Reference sidebar from the `src/api/` directory structure.
- Author initial content: `src/guide/getting-started.md`, `src/guide/installation.md`.
- Add a link-checker step to `build` or as a post-build check. Link checking belongs here because copied Markdown docs are a common source of broken links — catch problems at the first working build.

**Validate**: `nx run docs:build` produces a complete static site with working navigation and zero broken links.

---

### Phase 6: Add Nx Target Polish

**Status**: Done. A `check` target was also added (§7).

**Changes**:
- Configure explicit `inputs`/`outputs` for `generate` and `build` in `project.json` for proper Nx caching.
- Inputs for `generate` must reference only public package source files (per the allowlists in `docs-packages.ts`), not all packages.
- Add the `clean` target.
- Verify cache behavior: change a source file, confirm Nx re-runs only the necessary targets.

**Validate**: Nx cache hit on unchanged inputs; cache miss on changed inputs.

---

### Phase 7: Add GitHub Pages Workflow

**Status**: Done. The redirect is committed at `apps/docs/redirect/index.html`; instead of `destination_dir: latest`, `docs.yml` stages the redirect plus `latest/` in one directory and publishes that with `keep_files: true` (§8). `DOCS_BASE` is `/sdk/latest/`. `apps/docs/src/guide/contributing.md` exists.

**Changes**:
- Create `.github/workflows/docs.yml` (sketch from §8).
- Enable GitHub Pages in repository settings with source set to **`gh-pages` branch**.
- Configure `DOCS_BASE` in the VitePress config via env var. For beta, set it to `/<repo-name>/latest/`.
- Create the root `gh-pages` redirect page (`index.html` redirecting to `latest/`). This can be a static file committed alongside the workflow, or generated and published as part of the first deploy.
- Configure the publish action (`peaceiris/actions-gh-pages`) with `destination_dir: latest` and `keep_files: true` to publish into `gh-pages/latest/` and preserve the root redirect.
- Document the authoring guidelines from §11 in `apps/docs/src/guide/contributing.md`.

**Validate**: Push to `main` triggers the workflow; the `gh-pages` branch is updated; visiting the root GitHub Pages URL redirects to `/latest/`; the site is accessible and navigable at `/latest/`.

---

### Phase 8: Add Docs Quality Rules

**Status**: Done. `ci.yml`'s `docs` job runs `docs:check` (JSDoc coverage — a hard failure, not a warning) and `docs:build` (dead links).

**Changes**:
- Add a CI check that `nx run docs:build` succeeds with zero broken links.
- Optionally add a JSDoc coverage check: warn when a public export of an API-reference package is missing a description.

**Validate**: CI fails on a broken link or missing JSDoc on a public API.

---

### Phase 9: Add Version Snapshot Workflow (Future)

**Status**: Not started.

**Changes** (deferred to post-beta):
- Add a release tag-triggered workflow (or extend `release.yml`) to build and publish version snapshots.
- The workflow checks out the release tag (e.g., `v1.0.0`), runs `generate` + `build` with `DOCS_BASE=/sdk/v1.0/`, and publishes to `gh-pages/v1.0/` using `destination_dir: v1.0` and `keep_files: true`.
- A second build with `DOCS_BASE=/sdk/latest/` (not the `v1.0` output, whose base is `/sdk/v1.0/`) updates `gh-pages/latest/`. `DOCS_BASE` is an input of the `build` target, so the second build is not served from the Nx cache.
- The main branch `docs.yml` workflow continues to update `/latest/` on every `main` push (or is changed to only update on tags, depending on the chosen release flow).
- Add a version selector to the VitePress navbar.

**Validate**: After a release tag is pushed, `gh-pages/vX.Y/` is populated with the correct versioned site. `/latest/` is also updated. Previously published version folders are still accessible. The root redirect still works.

---

## 16. Open Questions

1. ~~**Repository name for GitHub Pages base URL**~~ — Resolved: the repository is `rule/sdk`, so the site is `https://rule.github.io/sdk/`, the `base` fallback in `config.mts` is `/sdk/`, and the deployed build uses `DOCS_BASE=/sdk/latest/`.

2. ~~**Package manager invocation**~~ — Resolved: npm workspaces with no `packageManager` field. Developers use the root `npm run docs:*` scripts; CI workflows use `npx nx run docs:<target>`.

3. **Custom domain**: Deferred. The docs site runs on the default `rule.github.io/sdk/` URL. A custom domain can be added later by configuring a `CNAME` file and setting `DOCS_BASE=/` in CI — plus updating the absolute `/sdk/latest/` paths in `apps/docs/redirect/index.html`.
