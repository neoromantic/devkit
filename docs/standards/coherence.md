# Coherence mirrors standard

[PostHog Coherence](https://github.com/PostHog/coherence) reads a TypeScript or JavaScript repo
for values and lists written twice: a constant typed again, a list that repeats a union type, a
regular expression copied into a second file. devkit uses one part of it, the mirror reading, as
advice to the agent before a pull request. Nothing here blocks a merge.

## Where it goes

Only into a repo whose history shows repeats its own checks miss. Before adopting, read past
merges with the tool from a scratch folder,
`coherence query mirrors --no-history --json --rev <merge> --base <merge>^`, and look at
`.base.born`; adopt it where it found real repeats. The mirror reading parses TypeScript,
JavaScript and Markdown. In 1.18.0 it does not read Python, Go, Rust or Ruby code; for Python it
only reports import migrations. Repos without TypeScript don't adopt it.

## Setup

The tool lives in its own folder, outside the repo's install, check and CI:

1. `tools/coherence/package.json`:

   ```json
   {
     "name": "coherence-tool",
     "private": true,
     "devDependencies": {
       "@posthog/coherence": "1.18.0",
       "typescript": "5.9.3"
     }
   }
   ```

   Then `bun install --cwd tools/coherence --omit=optional --ignore-scripts` writes
   `tools/coherence/bun.lock`; commit both files. The mirror reading parses with the
   TypeScript 5 compiler API, which TypeScript 7 doesn't have, so the folder pins its own
   `typescript`. A repo whose root installs `typescript` 5.x can leave it out. With
   `--omit=optional` the folder holds three packages, about 44 MB; Coherence's optional
   language servers (about 100 MB) are not needed for this reading.

2. `/.coherence/` in `.gitignore`. The CLI writes `.coherence/` in the folder it runs in on every
   run, hooks or not. A repo that doesn't ignore `node_modules/` everywhere also adds
   `/tools/coherence/node_modules/`.

3. A `mirrors` script in `package.json`:

   ```json
   "mirrors": "bun install --cwd tools/coherence --frozen-lockfile --omit=optional --ignore-scripts >/dev/null && base=$(git merge-base origin/main HEAD) && DO_NOT_TRACK=1 COHERENCE_NO_UPDATE_CHECK=1 tools/coherence/node_modules/.bin/coherence query mirrors --no-history --json --base $base | jq -e --arg changed \"$(git diff --name-only $base HEAD)\" '.base.born | map(select(any(.sites[]; .file as $f | $changed | split(\"\\n\") | index($f))))'"
   ```

   It installs the tool from the lockfile, reads the branch against its merge base with
   `origin/main` and keeps the repeats that have a copy in a file the branch changed. A
   `package.json` below the root starts the script with `cd ..` to the repo root: Coherence
   reads the folder it runs in, and `git diff` names files from the root. A repo whose Knip config
   includes `binaries` adds `"ignoreBinaries": ["jq"]`.

   A new worktree needs no setup: the first run installs the tool, from Bun's cache or the npm
   registry, in about a second, and later runs only check the lockfile. When the install fails,
   Bun's error is printed and the script exits non-zero; it never skips the reading quietly.

4. `coherence.config.json` only for noise the repo has seen, with `ignore` for folders that are
   not the repo's own source: a committed bundle (`"ignore": ["dist"]`), or templates that
   ship to other repos (devkit ignores `templates`).

Pin an exact version and read the docs at its tag
([v1.18.0](https://github.com/PostHog/coherence/tree/v1.18.0)). Coherence's `main` documents
features the published package doesn't have yet.

## Reading the output

The shared agent rule runs `bun run mirrors` after committing a TypeScript change, before the
pull request. It compares the branch's commits with their base, not uncommitted edits, and prints
a JSON array:

- `[]`: the branch's commits added no repeat the reading can see.
- Each item has a `kind` (`constant`, `copy`, `subset`, `rule`, `drift`), the `value`, the
  `sites` (`file`, `line`, `name`) and a `source`: where the one definition should live.
- A failed reading prints no array and exits non-zero. That is not the same as `[]`.

Fix a repeat when the copies mean the same thing and must change together. In devkit, the
managed lint config's file name was typed in `init` and again in the pre-commit hook; renaming
it in one place would have stopped the hook from linting without an error. The fix keeps one
export in `scripts/lib/managed.ts` and imports it. The same change written with the import gives
`[]`.

Keep a copy when the values only look alike: a common word (`sha256`), a sort order
(`asc`, `desc`), a product name that is also a skill name, or a file that must stand alone, such
as a single-file client copied into other repos. Say why in the pull request. If the same
copy keeps coming back, add a narrow `ignore`.

## Limits

- `born` compares values with the base. A new copy of a value the base already repeats is not
  reported, so it doesn't find every new copy, and `[]` after a commit doesn't replace a check
  before it. Before committing a new or changed TypeScript or JavaScript file, compare by hand
  what the diff adds with the definition it repeats, such as a list of keys.
- An existing pair can be reported again when an unrelated change reclassifies it; the script
  drops repeats with no copy in a file the branch changed.
- It needs `origin/main` fetched. `--base` takes a revision as given, hence the merge base.
- The CLI runs on Node 22.18 or later on macOS (Apple Silicon) or Linux; it fails under the Bun
  runtime. On Windows Bun skips the package.
- Coherence's per-file advice (`coherence query mirrors advice --file`) is not part of this setup,
  and devkit hasn't checked that it reliably compares an uncommitted file with `HEAD`. Use the
  hand check above. If you use it on your own, an empty answer may only mean a missing or stale
  index: in 1.18.0 `query mirrors --refresh` can exit 0 without a current index, and
  `indexPresent` can be `true` for an old one. Read an empty answer as "no advice" only if, after
  the refresh, `.coherence/mirrors/advice.json` exists, the commit it records equals the current
  `HEAD`, and loading it reports `indexPresent: true`. Otherwise the result is unknown.
- devkit installs no Coherence hooks and no Coherence CI job. Its `ci install --mode comment`
  posts a pull request comment and can still fail the job, and `--mode fail` blocks the merge.

## Network, license and cost

- In 1.18.0 no module `query mirrors` loads opens a connection. Coherence's telemetry is off until a user opts in, and
  `DO_NOT_TRACK=1` refuses it. The daily npm update check runs only from Coherence's
  session-start hook, which devkit doesn't install; `COHERENCE_NO_UPDATE_CHECK=1` turns it off
  explicitly. Its 37 MB embedding model downloads only on `coherence lexicon model --download`.
- MIT license, published to npm with provenance.
- About one second per run on repos with a few hundred TypeScript files. No model inference.

## Turning it off

Delete `tools/coherence/`, the `mirrors` script, `coherence.config.json` and the `.gitignore`
line. The agent rule applies only where a `mirrors` script exists, so it stops with the script.
