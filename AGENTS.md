# Repository guidance

For game UI preset work, read `codex-tools/ui-builder/README.md` and use
`npm run ui:catalog` to choose components. Plan independently editable nodes
first. For new presets use createUI from codex-tools/ui-builder/index.ts,
then build and saveNewUI. For existing presets use openUI, target stable node
IDs, review diff() and save() only the intended edits. Prefer setStyle for
individual declarations. On conflicts reopen and reconcile the changed document.
Do not regenerate existing presets over manual edits.
Review ui.validate() before saving and run `npm run ui:check -- <key>` after
editing a preset. Review composition warnings and explain any retained
specialized views. Run `npm run test:ui-quality` for Builder or catalog changes.
Compose UI Document V2 presets from layout, basic and control nodes.
Do not create or reuse a monolithic React widget just to shorten JSON or
because its name matches the request. Keep specialized rendering or existing
host protocols narrowly scoped and explain why they are needed. Preserve
unrelated manual edits. When component metadata changes, update the catalog
with `npm run ui:catalog -- --write` and run `npm run test:ui-catalog`.

For UI Layout Lab components and shared UI renderers, follow the DOM part contract in
`core/ui/prefabs/README.md`. Give each rendered HTML/SVG element a stable semantic
data-ui-part and repeated entries a data-ui-key. Preserve these selectors when
refactoring. Run node --experimental-strip-types --test core/ui-document/uiParts.test.ts.

Before broad repository exploration or architecture changes, read `PROJECT_MAP.md` at the repository root.

Keep `PROJECT_MAP.md` current when changing any of the following:

- application or lab entry points;
- ownership between `core/`, `labs/`, `tools/`, `apps/`, and `config/`;
- shared rendering managers or configuration data flows;
- development API routes or persistence behavior.

The actual Git repository root is this directory. The surrounding workspace may contain another directory with the same name.

The user manages the 3D models and textures under `public/resources/Model/` through Drive.
Other public assets can be tracked in Git. Keep Drive-managed assets locally for development
and builds. Do not force-add ignored assets or re-enable Git LFS. Code, presets and resource
manifests under `codex-tools/` stay in Git. New checkouts require restoring the matching
`public/resources/Model/` directory.

When selecting models for a scene, start with `codex-tools/model-assets/SCENE_GUIDE.md`.
Use its per-model catalog to find the GLB path, source record and preview preset.
Regenerate the catalog with `node codex-tools/buildModelCatalog.mjs` after model imports or removals.

Model asset imports follow the user's 2026-10-08 preference documented in
`codex-tools/model-assets/README.md`: include assets with unclear or missing license
information, grouped by author, and label them as unverified imports authorized
by the user. Retain source and attribution evidence per pack/model; user approval
to import is not evidence of an author license. Do not relabel unknown licenses as
CC0 or verified commercial permission. This change does not undo earlier explicit
exclusions of assets with known noncommercial restrictions.

For automated Electron verification, use `codex-tools/spawnElectron.mjs` to launch
processes in disposable temporary working directories. Each Electron verification
entry must load `codex-tools/electronWorkspace.cjs` before Electron and resolve asset
and report paths with `resolveRepoPath`. Do not launch verification processes with
the repository root as their working directory: Windows native spelling under
the Codex sandbox can create empty garbled `Microsoft/Spelling/neutral` trees.

Codex helper tools and asset-processing records belong in `codex-tools/`. Read its README and reuse existing tools before creating new ones. Put disposable tools in ignored `.asset-migration/` and clean them up when finished. Do not recreate `scripts/` or scatter helper tools in the repository root.
