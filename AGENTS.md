# Skóreová

## TypeScript Configuration

TypeScript 7 checks types and nothing else. Every other job has a tool of its own: Rolldown emits JavaScript and lowers syntax, Oxlint checks rules, Oxfmt formats, and Node.js runs only what it can run as-is. `vp check` type-checks every file it lints against the nearest `tsconfig.json`.

**One rule splits the configuration: the base says how TypeScript checks, each project says where its code runs.**

- `tsconfig.base.json` holds only what is the same everywhere: strictness, the lint-like options switched off because Oxlint checks them, `noEmit`, `target: "esnext"`, `erasableSyntaxOnly` and `verbatimModuleSyntax`. Nothing in it describes a runtime.
- Each project's `tsconfig.json` extends the base and describes its environment, and nothing else: `lib` for the built-in API its runtime has, `types` for its host API, `module` for who resolves its imports, and `include` for its files, as `["**/*.ts"]`.
- A project whose files run in two environments gets one config per environment, each including only the files that run there. Each application's `tsconfig.json` (`landing-page`, `platform`, `studio`) only references `tsconfig.app.json` (its `src`, in the browser and its Worker) and `tsconfig.node.json` (its Vite configs, in Node.js). `libraries/foundation/design` checks its `src` and config, loaded through Vite in Node.js, and its `scripts/tsconfig.json` checks the scripts Node.js runs as-is. `tools/oxlint` holds the Oxlint plugin, which Node.js loads as-is. The root `tsconfig.json` covers the root's own files alone, `["*.ts"]` (`alchemy.run.ts` and `vite.config.ts`), never another project's.

**Decisions behind the values:**

- `lib` matches the runtime, checked rather than assumed: `es2025` for Node.js 24, `es2022` and `dom` for Vite's default build target in the browser. TypeScript checks the API; nothing else can, as Rolldown lowers syntax but never adds API.
- The Workers (`src/entry.server.ts` in the landing page and the platform, and the platform's `src/worker.ts`) run in workerd but share their modules with the browser code, so they are checked with the application's `src` against `dom`, and declare the bindings they use themselves rather than taking `@cloudflare/workers-types`.
- `target` stays `esnext` in the base. Syntax is lowered by Rolldown, which bundles everything that ships, browser and workerd alike, and Node.js rejects what it cannot parse. TypeScript does not police syntax.
- `module` is `preserve` wherever a bundler or a loader resolves imports (Rolldown for the applications and the root, Vite for the design library, Alchemy for `alchemy.run.ts`), and `nodenext` only where Node.js resolves them itself: `tools/oxlint` and `libraries/foundation/design/scripts`.
- `allowImportingTsExtensions` and `.ts` import specifiers belong only to scripts that Node.js runs as-is. Everything bundled imports without an extension.
- `@types/node` is pinned to the Node.js major in `devEngines`. When the Node.js floor moves, move `devEngines.runtime`, `@types/node`, and the comments that name the version together.
- Options keep their TypeScript 7 defaults unless a reason is written beside them: `strict`, `types: []`, `moduleResolution` follow from what is set.

**Comments.** Every compiler option that is set carries a one-line comment in one form, stating who takes the job or what the value is checked against, without explaining why: ``Rule checked by Oxlint `eslint/no-unreachable` instead.``, `Rule checked by TypeScript, as Oxlint has no equivalent.`, `Imports resolved by Rolldown instead.`, `Built-in API checked against Node.js 24.`
