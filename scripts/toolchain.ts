#!/usr/bin/env bun
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { excludePathspecs } from "./lib/exclude";
import { LINT_BEGIN, MIN_BUN } from "./lib/managed";

const RETIRED_PACKAGE =
  /^(oxlint|oxfmt|eslint|prettier|dprint)(-.+)?$|^@(biomejs|eslint|typescript-eslint|prettier)\/|^typescript-eslint$|^@[^/]+\/(eslint|prettier)-(config|plugin)/;

const RETIRED_CONFIG =
  /^(\.(eslintrc|prettierrc|oxlintrc|oxfmtrc)(\.\w+)*|\.eslintignore|\.?(biome|dprint)\.jsonc?|(eslint|prettier|oxlint|oxfmt)\.config\.\w+)$/;

const MANIFEST_KEYS = ["eslintConfig", "eslintIgnore", "prettier"];

const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

const SHELL_PREFIX =
  /^(?:(?:\w+=(?:"[^"]*"|'[^']*'|\S*)|(?:env|exec|command|time|nice|sudo|xargs)(?:\s+-\S+)*|timeout\s+\S+|if|then|elif|else|do|while|until|!|\{)\s+)+/;

const FLAGS = String.raw`(?:\s+-\S*(?:\s+[^\s-]\S*)?)*`;

const RETIRED_COMMAND = new RegExp(
  String.raw`^(?:(?:\S*\/)?(?:bunx|npx|pnpx|yarn(?:\s+dlx)?|(?:npm|pnpm)${FLAGS}\s+(?:exec|dlx)|bun(?:${FLAGS}\s+(?:run|x))?)${FLAGS}\s+)?(?:\S*\/)?(oxlint|oxfmt|eslint|prettier|biome|dprint)(?:@\S+)?(?=$|\s)`,
);

const RETIRED_ACTION = /(oxlint|oxfmt|eslint|prettier|biome|dprint)/;

const BUN_COMMAND = /^(?:\S*\/)?bun(?:\s+(?:--cwd\s+\S+|-\S+))*\s+(lint|fmt)(?=$|\s)/;

type Manifest = Record<string, unknown> & {
  scripts?: Record<string, string>;
  packageManager?: string;
};

function isPinned(version: string) {
  return /^\d+\.\d+\.\d+$/.test(version) && Bun.semver.satisfies(version, `>=${MIN_BUN}`);
}

function commands(script: string) {
  return script
    .replace(/\\\r?\n/g, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|\s)#.*$/, ""))
    .flatMap((line) => line.split(/&&|\|\||[;|&`]|\$?\(/))
    .map((command) => command.trim().replace(SHELL_PREFIX, ""));
}

function bunCommands(script: string) {
  return commands(script).flatMap((command) => {
    const name = BUN_COMMAND.exec(command)?.[1];
    return name ? [{ name, command }] : [];
  });
}

/** Retired formatters and linters a package.json depends on, and their config files. */
export function retiredTools(pkg: Record<string, unknown>, names: string[]) {
  const packages = DEPENDENCY_FIELDS.flatMap((field) => Object.keys(pkg[field] ?? {}));
  return [
    ...new Set([
      ...packages.filter((name) => RETIRED_PACKAGE.test(name)),
      ...MANIFEST_KEYS.filter((key) => pkg[key] !== undefined).map((key) => `package.json#${key}`),
      ...names.filter((name) => RETIRED_CONFIG.test(name)),
    ]),
  ];
}

function checkScript(script: string) {
  const found: string[] = [];
  for (const command of commands(script)) {
    const tool = RETIRED_COMMAND.exec(command)?.[1];
    if (tool) found.push(`runs ${tool}: use bun lint and bun fmt`);
  }
  for (const { name, command } of bunCommands(script)) {
    if (!/\s--no-script(?=$|\s)/.test(command))
      found.push(`bun ${name} without --no-script runs a package script of that name first`);
    if (name === "lint" && !/\s--threads[=\s]\d+/.test(command))
      found.push("bun lint without --threads= takes every core and the memory for it");
  }
  return found;
}

function checkUses(uses: string, options: Record<string, unknown>, rootPinned: boolean) {
  const found: string[] = [];
  if (RETIRED_ACTION.test(uses)) found.push(`uses ${uses}: use bun lint and bun fmt`);
  const setupBun = uses.startsWith("oven-sh/setup-bun@");
  if (setupBun && !/@[0-9a-f]{40}$/.test(uses)) found.push(`${uses} is not pinned by commit SHA`);
  const version = options["bun-version"];
  if (version === undefined) {
    if (setupBun && options["bun-version-file"] === undefined && !rootPinned)
      found.push("setup-bun has no Bun version, and the root package.json has no packageManager");
  } else if (!isPinned(String(version)) && !String(version).includes("${{"))
    found.push(`bun-version ${version} is not an exact version from ${MIN_BUN}`);
  return found;
}

function checkYaml(node: unknown, rootPinned: boolean) {
  if (typeof node !== "object" || node === null) return [];
  const { run, uses, with: options } = node as Record<string, unknown>;
  const found: string[] = [];
  if (typeof run === "string") found.push(...checkScript(run));
  if (typeof uses === "string")
    found.push(...checkUses(uses, (options ?? {}) as Record<string, unknown>, rootPinned));
  for (const value of Object.values(node)) found.push(...checkYaml(value, rootPinned));
  return found;
}

function checkManifest(pkg: Manifest, bunfig: string, rootPinned: boolean) {
  const found = retiredTools(pkg, []).map((name) => `${name} is retired: remove it`);
  const pin = pkg.packageManager;
  if (pin !== undefined && !(pin.startsWith("bun@") && isPinned(pin.slice("bun@".length))))
    found.push(`packageManager ${pin} is not an exact bun@ version from ${MIN_BUN}`);
  const scripts = Object.entries(pkg.scripts ?? {});
  for (const [name, script] of scripts)
    found.push(...checkScript(script).map((message) => `script ${name}: ${message}`));

  const used = new Set(scripts.flatMap(([, script]) => bunCommands(script).map((c) => c.name)));
  if (used.size && pin === undefined && !rootPinned)
    found.push("scripts run bun lint or bun fmt, but no packageManager pins Bun");
  const settings = Bun.TOML.parse(bunfig) as Record<string, unknown>;
  for (const table of used) {
    if (settings[table] === undefined)
      found.push(
        `scripts run bun ${table}, but the bunfig.toml beside it has no [${table}]: Bun would take a parent folder's settings`,
      );
    else if (table === "lint" && !LINT_BEGIN.test(bunfig))
      found.push("scripts run bun lint, but the bunfig.toml beside it has no devkit:lint block");
  }
  return found;
}

function checkLock(text: string) {
  const { packages = {} } = Bun.JSONC.parse(text) as { packages?: Record<string, unknown> };
  return Object.keys(packages)
    .filter((name) => /(^|\/)(oxlint|oxfmt)$/.test(name))
    .map((name) => `installs ${name}: see packageExtensions in docs/standards/lint-format.md`);
}

function checkFile(path: string, read: (path: string) => string | null, rootPinned: boolean) {
  const name = basename(path);
  const text = read(path) ?? "";
  if (RETIRED_CONFIG.test(name)) return ["is retired: the settings live in bunfig.toml"];
  if (name === "package.json")
    return checkManifest(
      JSON.parse(text) as Manifest,
      read(join(dirname(path), "bunfig.toml")) ?? "",
      rootPinned,
    );
  if (name === "bun.lock") return checkLock(text);
  if (name === ".bun-version" && !isPinned(text.trim()))
    return [`${text.trim()} is not an exact version from ${MIN_BUN}`];
  if (name.endsWith(".sh")) return checkScript(text);
  if (/\.ya?ml$/.test(name) && (path.startsWith(".github/") || path.includes("lefthook")))
    return checkYaml(Bun.YAML.parse(text), rootPinned);
  return [];
}

/** Problems that would take a repo off the Bun toolchain. `read` returns null for a missing file. */
export function checkToolchain(paths: string[], read: (path: string) => string | null) {
  const root = JSON.parse(read("package.json") ?? "{}") as Manifest;
  const rootPinned = root.packageManager !== undefined;
  return paths.flatMap((path) => {
    try {
      return checkFile(path, read, rootPinned).map((message) => `${path}: ${message}`);
    } catch (err) {
      throw new Error(`${path}: ${(err as Error).message}`, { cause: err });
    }
  });
}

function git(cwd: string, args: string[]) {
  const proc = Bun.spawnSync(["git", ...args], { cwd, stderr: "pipe" });
  if (proc.exitCode !== 0) throw new Error(proc.stderr.toString().trim());
  return proc.stdout.toString();
}

export function main(argv: string[], cwd = process.cwd()) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(
      "usage: toolchain   check that the repo formats and lints with Bun only and pins its version",
    );
    return 0;
  }
  const root = git(cwd, ["rev-parse", "--show-toplevel"]).trim();
  const read = (path: string) => {
    const file = join(root, path);
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  };
  const paths = git(root, ["ls-files", "-z", "--", ".", ...excludePathspecs(root)])
    .split("\0")
    .filter((path) => path && statSync(join(root, path), { throwIfNoEntry: false })?.isFile());
  const problems = checkToolchain(paths, read);
  for (const problem of problems) console.log(problem);
  if (!problems.length) console.log(`toolchain: ${paths.length} files, no problems`);
  return problems.length ? 1 : 0;
}

if (import.meta.main) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (err) {
    console.error((err as Error).message);
    process.exit(2);
  }
}
