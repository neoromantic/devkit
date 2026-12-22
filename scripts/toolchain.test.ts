import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkToolchain, main, retiredTools } from "./toolchain";

const SHA = "0c5077e51419868618aeaa5fe8019c62421857d6";

const LINT = "bun lint --no-script --threads=4";

const BLOCK = "[lint]\n# devkit:lint v1 (managed by devkit)\n# /devkit:lint\n";

function check(files: Record<string, string>) {
  return checkToolchain(Object.keys(files), (path) => files[path] ?? null);
}

function manifest(pkg: Record<string, unknown>) {
  return JSON.stringify({ packageManager: "bun@1.5.0", ...pkg });
}

function scripts(run: string) {
  return check({
    "package.json": manifest({ scripts: { x: run } }),
    "bunfig.toml": `[fmt]\n${BLOCK}`,
  });
}

function workflow(steps: unknown[], pkg = manifest({})) {
  return check({
    "package.json": pkg,
    ".github/workflows/ci.yml": Bun.YAML.stringify({ jobs: { a: { steps } } }),
  });
}

describe("commands", () => {
  test.each([
    LINT,
    "bun lint --threads 2 --no-script src",
    "bun fmt --no-script --check && bun run lint && tsc --noEmit",
    "bun run lint",
    "bun --filter web lint",
    "echo use oxlint or bun lint",
    "true # oxlint .",
    "bun test eslint",
  ])("allows %s", (command) => {
    expect(scripts(command)).toEqual([]);
  });

  test.each([
    ["oxlint --deny-warnings", "runs oxlint"],
    ["tsc && bunx --bun eslint .", "runs eslint"],
    ["CI=1 npx prettier@3 --write .", "runs prettier"],
    ["bun run --silent biome check", "runs biome"],
    ["bun --bun oxlint", "runs oxlint"],
    ["bun run --cwd . oxlint --threads=2 a.ts", "runs oxlint"],
    ["bun --cwd app x eslint", "runs eslint"],
    ["pnpm --filter web exec prettier .", "runs prettier"],
    ["./node_modules/.bin/oxfmt .", "runs oxfmt"],
    ["git ls-files | xargs -0 dprint check", "runs dprint"],
    ["bun lint --threads=4", "bun lint without --no-script"],
    ["bun fmt --check", "bun fmt without --no-script"],
    ["bun lint --no-script", "bun lint without --threads="],
    ["bun --cwd app lint --no-script", "bun lint without --threads="],
    ["if ! bun lint --no-script; then exit 1; fi", "bun lint without --threads="],
  ])("rejects %s", (command, message) => {
    const found = scripts(command);
    expect(found).toHaveLength(1);
    expect(found[0]).toStartWith(`package.json: script x: ${message}`);
  });

  test("reads shell scripts, workflow steps and lefthook commands, joining continued lines", () => {
    expect(
      check({
        "scripts/a.sh": `# oxlint\n${LINT.replace(" --threads", " \\\n  --threads")}\nprettier .\n`,
        ".github/actions/x/action.yml":
          "runs:\n  steps:\n    - run: |\n        set -e\n        eslint .\n",
        "lefthook.yml": "pre-commit:\n  commands:\n    fmt:\n      run: bun fmt --check\n",
        "docs/a.yml": "run: eslint .\n",
        "README.md": "eslint .\n",
      }),
    ).toEqual([
      "scripts/a.sh: runs prettier: use bun lint and bun fmt",
      ".github/actions/x/action.yml: runs eslint: use bun lint and bun fmt",
      "lefthook.yml: bun fmt without --no-script runs a package script of that name first",
    ]);
  });
});

describe("packages and configs", () => {
  test("names retired packages, manifest keys and config files, and keeps what is still in use", () => {
    const pkg = {
      dependencies: { "@interfere/landmines": "0.1.0", knip: "6.0.0" },
      devDependencies: {
        oxlint: "1.0.0",
        "@biomejs/biome": "2.0.0",
        "eslint-plugin-react": "7.0.0",
        "@vercel/eslint-config": "1.0.0",
      },
      prettier: {},
    };
    const names = [".oxlintrc.devkit.jsonc", "eslint.config.js", ".prettierignore", "bunfig.toml"];
    expect(retiredTools(pkg, names)).toEqual([
      "oxlint",
      "@biomejs/biome",
      "eslint-plugin-react",
      "@vercel/eslint-config",
      "package.json#prettier",
      ".oxlintrc.devkit.jsonc",
      "eslint.config.js",
    ]);
    expect(check({ "package.json": manifest(pkg), "app/.prettierrc": "{}" })).toHaveLength(6);
  });

  test("rejects an installed oxlint in bun.lock and allows an optional peer", () => {
    const lock = (packages: Record<string, unknown>) =>
      check({ "bun.lock": JSON.stringify({ packages }) });
    expect(
      lock({ "@interfere/landmines": [{ optionalPeers: ["oxlint"] }], "@oxlint/plugins": [] }),
    ).toEqual([]);
    expect(lock({ "@interfere/landmines/oxlint": [] })[0]).toContain("packageExtensions");
  });

  test("wants the settings beside the package that runs the command", () => {
    const files = {
      "package.json": manifest({}),
      "bunfig.toml": BLOCK,
      "app/package.json": JSON.stringify({ scripts: { lint: LINT } }),
    };
    expect(check(files)[0]).toContain(
      "app/package.json: scripts run bun lint, but the bunfig.toml",
    );
    expect(check({ ...files, "app/bunfig.toml": "[test]\n" })).toHaveLength(1);
    expect(check({ ...files, "app/bunfig.toml": "[lint]\n" })).toEqual([
      "app/package.json: scripts run bun lint, but the bunfig.toml beside it has no devkit:lint block",
    ]);
    expect(check({ ...files, "app/bunfig.toml": BLOCK })).toEqual([]);
  });
});

describe("Bun version", () => {
  test.each(["bun@1.4.5", "bun@^1.5.0", "bun@latest", "npm@11.0.0"])(
    "rejects packageManager %s",
    (packageManager) => {
      expect(check({ "package.json": manifest({ packageManager }) })).toEqual([
        `package.json: packageManager ${packageManager} is not an exact bun@ version from 1.5.0`,
      ]);
    },
  );

  test("wants a pin where scripts run bun lint, and an exact .bun-version", () => {
    const found = check({
      "plugin/package.json": JSON.stringify({ scripts: { lint: LINT } }),
      "plugin/bunfig.toml": BLOCK,
      ".bun-version": "1.5\n",
    });
    expect(found).toEqual([
      "plugin/package.json: scripts run bun lint or bun fmt, but no packageManager pins Bun",
      ".bun-version: 1.5 is not an exact version from 1.5.0",
    ]);
  });

  test("accepts setup-bun with a SHA and a version from any pinned source", () => {
    const uses = `oven-sh/setup-bun@${SHA}`;
    expect(
      workflow([
        { uses },
        { uses, with: { "bun-version": "1.5.0" } },
        { uses, with: { "bun-version-file": "package.json" } },
        { uses, with: { "bun-version": "${{ steps.bun.outputs.version }}" } },
      ]),
    ).toEqual([]);
  });

  test("rejects setup-bun by tag, a floating version, no version and actions of retired tools", () => {
    expect(
      workflow(
        [
          { uses: "oven-sh/setup-bun@v2", with: { "bun-version": "1.5.0" } },
          { uses: `oven-sh/setup-bun@${SHA}`, with: { "bun-version": "latest" } },
          { uses: `oven-sh/setup-bun@${SHA}` },
          { uses: `biomejs/setup-biome@${SHA}` },
        ],
        "{}",
      ),
    ).toEqual([
      ".github/workflows/ci.yml: oven-sh/setup-bun@v2 is not pinned by commit SHA",
      ".github/workflows/ci.yml: bun-version latest is not an exact version from 1.5.0",
      ".github/workflows/ci.yml: setup-bun has no Bun version, and the root package.json has no packageManager",
      `.github/workflows/ci.yml: uses biomejs/setup-biome@${SHA}: use bun lint and bun fmt`,
    ]);
  });
});

describe("main", () => {
  test("checks tracked files outside .devkit-exclude, skipping links to folders", async () => {
    const dir = await mkdtemp(join(tmpdir(), "devkit-toolchain-test-"));
    try {
      const git = (...args: string[]) =>
        expect(Bun.spawnSync(["git", ...args], { cwd: dir }).exitCode).toBe(0);
      git("init", "--quiet");
      await Bun.write(join(dir, ".devkit-exclude"), "private\n");
      await Bun.write(join(dir, "private", ".eslintrc.json"), "{}\n");
      await Bun.write(join(dir, "package.json"), manifest({}));
      await symlink("private", join(dir, "skills"));
      git("add", ".");
      await Bun.write(join(dir, ".prettierrc"), "{}\n");
      const untracked = main([], dir);
      git("add", ".");
      expect([untracked, main([], dir)]).toEqual([0, 1]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
