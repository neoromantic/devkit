# Lint and format standard

Every JavaScript and TypeScript repo that uses devkit is formatted with
[`bun fmt`](https://bun.com/docs/format) and linted with
[`bun lint`](https://bun.com/docs/lint) plus the
[landmines](https://github.com/interfere-inc/landmines) rules. Both commands are part of Bun, so
a repo installs no formatter and no linter. Python and Go repos keep their own tools.

The Bun version in `packageManager` is the formatter and linter version: an exact Bun 1.5.0 or
later, the same one in CI and on the machines that commit.

## What runs

- **`bun fmt`** with its defaults at 100 columns: double quotes, semicolons, trailing commas. It
  formats every file type it supports: JS, TS, JSON, Markdown, YAML, TOML, CSS, HTML.
- **`bun lint`**: the `correctness` category as errors, plus a few bug-finding rules filed
  elsewhere: `eqeqeq` (`== null` allowed), `no-fallthrough`, `array-callback-return`,
  `no-self-compare`, `no-case-declarations`, `no-prototype-builtins`, `no-constructor-return` and
  `@typescript-eslint/ban-ts-comment`. `no-unused-vars` allows names that start with `_` and keys
  left out by object rest destructuring. The category includes Bun's own `bun:test` rules, such as
  `bun:test/valid-expect`, which finds an async assertion without `await`.
- **landmines**: the full `recommended` set as errors: the `landmines-testing` rules,
  `landmines-style/no-comments`, `landmines-structure/*` and
  `landmines-types/no-explicit-return-types`. `landmines-structure/package-exports` needs
  explicit `exports` entrypoints: a wildcard that maps `./*` to source files fails (see the
  [code patterns standard](code-patterns.md#workspaces)). `bun lint` runs these plugins itself;
  they need no Node.
- **bun:test gaps**: two built-in rules cover what landmines misses in Bun tests:
  `no-restricted-properties` bans `mock.module`, and `no-restricted-imports` bans
  `setDefaultTimeout` from `bun:test`. The other Bun shapes landmines doesn't see are in the
  [testing standard](testing.md#doubles).

The commands always carry the same flags:

```sh
bun fmt --no-script --check
bun lint --no-script --threads=4 --deny-warnings
```

- `--no-script` runs the built-in command. Without it, `bun lint` runs the package script named
  `lint`, and a `lint` script that calls `bun lint` calls itself.
- `--threads=4` caps the memory. By default the linter takes every core, and each thread loads the
  plugins again.
- `--deny-warnings` fails on warnings too, stale disable comments included, so the output is
  either empty or a list of things to fix.

`typeAware = false` in `[lint]` leaves out the `correctness` rules that need type information.

## Type checking and compiling

The type checker is the native TypeScript compiler, known as `tsgo` while it was in preview: `tsc`
from `typescript` 7 or later, pinned to an exact version. It replaces the JavaScript compiler of
TypeScript 5 in every repo, so there is one compiler to learn and to configure.

- **Type check:** `tsc --noEmit`, in `check` or in a `typecheck` script.
- **Bundles and binaries:** `bun build` and `bun build --compile`. Bun runs TypeScript as it is,
  so a script or a service needs no build.
- **Published libraries:** `tsc` with `declaration` writes the JavaScript and the `.d.ts` files.
- `@typescript/native-preview` is not needed: TypeScript 7 is the same compiler, released.
- TypeScript 7 loads no `@types` packages on its own. Name them in `tsconfig.json`, as in
  `"types": ["bun"]`.

TypeScript 7 has no JavaScript compiler API. A tool that imports it keeps its own `typescript`
5.x in its own folder, as [Coherence](coherence.md) does in `tools/coherence`; the repo's `tsc`
stays native.

## React

There is no separate React config. `bun lint` turns on the React, hooks, `jsx-a11y` and Next.js
rules in a package whose own `package.json` lists `react` or `next`. A shared UI package without
`next` in its `package.json` gets no Next.js rules; name the ones you want in an override for its
folder.

`jsx-a11y/control-has-associated-label` and `prefer-tag-over-role` stay off, as in jsx-a11y's own
recommended set. In an async server component `react-hooks/purity` reports `Date.now()` too, where
it is safe: disable it on that line with the reason.

## Where it runs

- `bun fmt` formats the repo in place. There is no `format` script.
- `bun run check` runs `bun fmt --no-script --check` and `bun run lint` first, then the type check
  and Knip. `ci-bun` runs `check`.
- Pre-commit: the shared lefthook config checks staged files with `bun fmt`, from the folder
  whose `bunfig.toml` has a `[fmt]` section, and with `bun lint`, from the folder whose
  `bunfig.toml` has the devkit block. In a repo without them it does nothing. It skips paths
  listed in `.devkit-exclude`.
- In a repo with several workspaces, lint and format run once from the root, where the settings
  live.

## Where the config lives

Everything is in `bunfig.toml`. Bun has no `extends`, so devkit keeps the shared part as a marked
block in the file, and the repo owns everything around it:

```toml
[fmt]
printWidth = 100

[lint]
typeAware = false
ignorePatterns = ["dist/**"]

# devkit:lint v1 (managed by devkit): …
# …the shared plugins, categories and rules; `sync` replaces this part
# /devkit:lint

[[lint.overrides]]
files = ["src/client/mtproto.test.ts"]
rules = { no-restricted-properties = "off" }
```

| Part of `bunfig.toml`              | Owner                                                         |
| ---------------------------------- | ------------------------------------------------------------- |
| `[fmt]`                            | The repo: the shared `printWidth = 100`.                      |
| `[lint]`, above the block          | The repo: `typeAware = false` and its `ignorePatterns`.       |
| `# devkit:lint` … `# /devkit:lint` | devkit (managed): the shared plugins, categories and rules.   |
| `[[lint.overrides]]`, below it     | The repo: its exceptions. `files = ["**"]` is the whole repo. |
| Everything else, such as `[test]`  | The repo.                                                     |

`.prettierignore` is the repo's too, if it needs one: paths `bun fmt` leaves alone, such as
byte-exact fixtures and vendored files.

`bun fmt` and `bun lint` read the nearest `bunfig.toml` from the current folder up, even past the
root of the repo. A `bunfig.toml` without the section passes the search on to its parent, so
every folder whose scripts run these commands has its own `[fmt]` and `[lint]`.

`devkit init` sets all of this up in a Bun repo: `@interfere/landmines` pinned, the `lint`
script, `check` running the format check and lint, and `bunfig.toml`. Then run `bun fmt` once,
commit the result on its own, and fix what `bun run lint` reports.

### Why `packageExtensions`

landmines declares oxlint as a peer dependency, and `bun install` installs peers. `bun lint` runs
the plugins without it, and with `oxlint` in the root `package.json` it switches to oxlint's
smaller rule set. The root `package.json` therefore marks the peer as optional:

```json
{
  "packageExtensions": {
    "@interfere/landmines": { "peerDependenciesMeta": { "oxlint": { "optional": true } } }
  }
}
```

Knip doesn't read the plugin list in `bunfig.toml`, so `knip.json` names `@interfere/landmines` in
`ignoreDependencies`.

## The toolchain check

`devkit toolchain` keeps a repo from drifting back. In CI it is `toolchain: true` on the `hygiene`
job; locally run `bunx github:neoromantic/devkit#v1 toolchain`. It reads the tracked files, except
the paths in `.devkit-exclude`, and fails on:

- ESLint, Prettier, Biome, dprint, oxlint or oxfmt in `package.json` or as a config file, and
  oxlint or oxfmt installed through another package in `bun.lock`;
- one of them called from a package script, a `.sh` file, a workflow step or a lefthook config, or
  used as an action;
- `bun lint` or `bun fmt` without `--no-script`, and `bun lint` without `--threads=`;
- `packageManager`, `.bun-version` or `bun-version` that is not an exact version from 1.5.0;
- `oven-sh/setup-bun` that is not pinned by commit SHA, or has no Bun version to read;
- a package whose scripts run `bun lint` or `bun fmt` with no `[lint]` or `[fmt]` in the
  `bunfig.toml` beside it, or `bun lint` without the devkit block there.

`.prettierignore` stays allowed: `bun fmt` reads it. Commands typed inside a TypeScript or Python
script are out of its reach.

## Markdown

`bun fmt` formats Markdown too: it pads tables and formats fenced code blocks in their language.
An ordered list that starts above 1 directly under a paragraph line is paragraph text in
CommonMark, and `bun fmt` joins it into the paragraph; put a blank line before the list. Markdown
that a program reads, such as parser fixtures, generated files or vendored files pinned by hash
(installed agent skills), goes in `.prettierignore`. When a repo adopts the standard, it formats
everything, docs included, in one commit of its own.

## Exceptions

Fix the code, not the config. An exception is for a case where meeting a rule would change
what the product does, or needs a rewrite out of all proportion to the change at hand, such as
a protocol client that the HTTP mocking library can't serve.

1. Use the narrowest form. The `no-fixed-sleep`, `strict-msw` and `no-flake-masking` rules take
   a per-file allowlist with an exact count. A count that is too high is an error too, so the
   list only shrinks. It applies to the whole repo, so it goes in an override for `**`:

   ```toml
   [[lint.overrides]]
   files = ["**"]

   [lint.overrides.rules]
   "landmines-testing/no-fixed-sleep" = ["error", { allow = { "src/daemon/reconnect.test.ts" = 1 } }]
   ```

   Other rules get an override for the files in question, not a repo-wide switch:

   ```toml
   [[lint.overrides]]
   files = ["src/client/mtproto.test.ts"]
   rules = { no-restricted-properties = "off" }
   ```

   An override replaces a rule's options instead of merging them. A repo that sets its own
   `no-restricted-properties` or `no-restricted-imports` repeats devkit's entries.

2. A published library sets `publicApi` on `landmines-style/no-comments` to its entrypoints, in
   an override for `**`, so TSDoc on its public API stays:
   `"landmines-style/no-comments" = ["error", { publicApi = ['/src/index\.ts$'] }]`.
3. List every exception in the pull request that adds it: rule, file, count and why.

## Comments

The `no-comments` rule keeps functional directives (`eslint-disable`, `oxlint-disable`,
`@ts-expect-error`, `/* @__PURE__ */`), licence headers, single-line `// WARNING:` comments for
real recurring footguns, and TSDoc on exported public API. Rationale goes in the pull request, the
commit message or the docs. Files synced from devkit carry their mark as a `// WARNING:` line.

`bun lint` reads both `eslint-disable` and `oxlint-disable` comments. Use the rule name it prints:
`@next/next/no-img-element`, not oxlint's `next/no-img-element`.
