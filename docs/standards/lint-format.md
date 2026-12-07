# Lint and format standard

Every JavaScript and TypeScript repo that uses devkit is formatted with
[`bun fmt`](https://bun.com/docs/format), Bun's built-in formatter, and linted with
[oxlint](https://oxc.rs/docs/guide/usage/linter) plus the
[landmines](https://github.com/interfere-inc/landmines) rules. Python and Go repos keep their
own tools.

## What runs

- **`bun fmt`** with its defaults at 100 columns: double quotes, semicolons, trailing commas. It
  formats every file type it supports: JS, TS, JSON, Markdown, YAML, TOML, CSS, HTML. The
  formatter is part of Bun, so the Bun version in `packageManager` is the formatter version:
  Bun 1.4.4 or later, the same one in CI and on the machines that commit.
- **oxlint**: the `correctness` category of the `typescript`, `unicorn`, `oxc` and `import`
  plugins, as errors, plus a few bug-finding rules oxlint files elsewhere: `eqeqeq` (`== null`
  allowed), `no-fallthrough`, `array-callback-return`, `no-self-compare`, `no-case-declarations`,
  `no-prototype-builtins`, `no-constructor-return` and `typescript/ban-ts-comment`.
  `no-unused-vars` allows names that start with `_` and keys left out by object rest
  destructuring.
- **landmines**: the full `recommended` set as errors: the `landmines-testing` rules,
  `landmines-style/no-comments`, `landmines-structure/*` and
  `landmines-types/no-explicit-return-types`. `landmines-structure/package-exports` needs
  explicit `exports` entrypoints: a wildcard that maps `./*` to source files fails (see the
  [code patterns standard](code-patterns.md#workspaces)).
- **bun:test gaps**: two built-in rules cover what landmines misses in Bun tests:
  `no-restricted-properties` bans `mock.module`, and `no-restricted-imports` bans
  `setDefaultTimeout` from `bun:test`. The other Bun shapes landmines doesn't see are in the
  [testing standard](testing.md#doubles).

Warnings fail too (`oxlint --deny-warnings`), so the output is either empty or a list of
things to fix.

The landmines rules run as oxlint JS plugins and need Node 22.18 or later on `PATH`. When there
is no `node` at all, `bun run` stands in for it. `ci-bun` installs Node 24 on runners with
an older one.

## React

React repos also extend the managed `.oxlintrc.devkit.react.jsonc`:
`"extends": ["./.oxlintrc.devkit.jsonc", "./.oxlintrc.devkit.react.jsonc"]`. It adds the
`correctness` rules of the `react` and `jsx-a11y` plugins, which include the hook rules
`eslint-plugin-react-hooks` recommends (`exhaustive-deps`, `set-state-in-effect`, `purity`,
`refs`, `immutability`), and turns on `rules-of-hooks`, which oxlint files under pedantic.
`jsx-a11y/control-has-associated-label` and `prefer-tag-over-role` stay off, as in jsx-a11y's own
recommended set. Framework rules such as oxlint's `nextjs` plugin stay in the repo's
`.oxlintrc.json`: they flag plain `<img>` and `<a>` in any React code.

oxlint's `jest` and `vitest` plugins skip test files that import from `bun:test`.

## Where it runs

- `bun fmt` formats the repo in place. There is no `format` script.
- `bun run check` runs `bun fmt --check` and `bun run lint` (`oxlint --deny-warnings`) first,
  then the type check and Knip. `ci-bun` runs `check`.
- Pre-commit: the shared lefthook config checks staged files with `bun fmt`, from the folder
  whose `bunfig.toml` has a `[fmt]` section, and with oxlint, from the folder that holds
  `.oxlintrc.devkit.jsonc`. In a repo without them it does nothing. It skips paths listed in
  `.devkit-exclude`.
- In a repo with several workspaces, lint and format run once from the root, where the configs
  live.

## Where the config lives

| File                           | Owner                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `bunfig.toml`                  | The repo: the `[fmt]` section holds the shared `printWidth = 100`.                      |
| `.oxlintrc.devkit.jsonc`       | devkit (managed): the shared oxlint config.                                             |
| `.oxlintrc.devkit.react.jsonc` | devkit (managed), React repos only: the shared React rules.                             |
| `.oxlintrc.json`               | The repo: `extends` the shared config and holds this repo's exceptions.                 |
| `.prettierignore`              | The repo, if needed: paths `bun fmt` leaves alone: byte-exact fixtures, vendored files. |

`devkit init` sets all of this up in a Bun repo: the pinned `oxlint` and `@interfere/landmines`
devDependencies, the `lint` script, `check` running `bun fmt --check` and lint, `[fmt]` in
`bunfig.toml` and `.oxlintrc.json`. Then run `bun fmt` once, commit the result on its own, and
fix what `bun run lint` reports.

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
   list only shrinks:

   ```json
   {
     "$schema": "./node_modules/oxlint/configuration_schema.json",
     "extends": ["./.oxlintrc.devkit.jsonc"],
     "rules": {
       "landmines-testing/no-fixed-sleep": [
         "error",
         { "allow": { "src/daemon/reconnect.test.ts": 1 } }
       ]
     }
   }
   ```

   Other rules get an `overrides` entry for the files in question, not a repo-wide switch:

   ```json
   {
     "overrides": [
       {
         "files": ["src/client/mtproto.test.ts"],
         "rules": { "no-restricted-properties": "off" }
       }
     ]
   }
   ```

   oxlint replaces a rule's options instead of merging them. A repo that sets its own
   `no-restricted-properties` or `no-restricted-imports` repeats devkit's entries.

2. A published library sets `publicApi` on `landmines-style/no-comments` to its entrypoints,
   so TSDoc on its public API stays:
   `"landmines-style/no-comments": ["error", { "publicApi": ["/src/index\\.ts$"] }]`.
3. List every exception in the pull request that adds it: rule, file, count and why.

## Comments

The `no-comments` rule keeps functional directives (`oxlint-disable`, `@ts-expect-error`,
`/* @__PURE__ */`), licence headers, single-line `// WARNING:` comments for real recurring
footguns, and TSDoc on exported public API. Rationale goes in the pull request, the commit
message or the docs. Files synced from devkit carry their mark as a `// WARNING:` line.
