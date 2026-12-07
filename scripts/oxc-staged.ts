#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { excludePathspecs } from "./lib/exclude.ts";

const FMT_MIN_BUN = "1.4.4";
const LINT_CONFIG = ".oxlintrc.devkit.jsonc";
const LINTABLE = /\.[cm]?[jt]sx?$/;

function git(cwd: string, args: string[]) {
  const proc = Bun.spawnSync(["git", ...args], { cwd, stderr: "pipe" });
  if (proc.exitCode !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${proc.stderr.toString().trim()}`);
  return proc.stdout.toString();
}

function formats(dir: string) {
  const path = join(dir, "bunfig.toml");
  return (
    existsSync(path) &&
    (Bun.TOML.parse(readFileSync(path, "utf8")) as { fmt?: unknown }).fmt !== undefined
  );
}

function lints(dir: string) {
  const path = join(dir, LINT_CONFIG);
  return existsSync(path) && readFileSync(path, "utf8").includes("managed by devkit");
}

function owners(root: string, files: string[], adopted: (dir: string) => boolean) {
  const groups = new Map<string, string[]>();
  for (const file of files) {
    let dir = dirname(join(root, file));
    while (!adopted(dir) && dir !== root && dir.startsWith(root)) dir = dirname(dir);
    if (!adopted(dir)) continue;
    groups.set(dir, [...(groups.get(dir) ?? []), relative(dir, join(root, file))]);
  }
  return groups;
}

function run(dir: string, command: string[]) {
  const proc = Bun.spawnSync([process.execPath, ...command], {
    cwd: dir,
    stdout: "inherit",
    stderr: "inherit",
  });
  return proc.exitCode === 0;
}

function format(dir: string, files: string[]) {
  if (!Bun.semver.satisfies(Bun.version, `>=${FMT_MIN_BUN}`)) {
    console.error(
      `bun fmt needs Bun ${FMT_MIN_BUN} or later and this is ${Bun.version}: run bun upgrade.`,
    );
    return false;
  }
  return run(dir, [
    "fmt",
    "--no-script",
    "--check",
    "--ignore-unknown",
    "--no-error-on-unmatched-pattern",
    ...files,
  ]);
}

function lint(dir: string, files: string[]) {
  if (!existsSync(join(dir, "node_modules", "oxlint", "package.json"))) {
    console.error(`oxlint is not installed in ${dir}: run bun install there. Skipped.`);
    return true;
  }
  return run(dir, ["x", "oxlint", "--deny-warnings", ...files]);
}

export function main(argv: string[], cwd = process.cwd()) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(
      "usage: oxc-staged   check staged files with bun fmt and oxlint where the repo uses the shared standard",
    );
    return 0;
  }
  const root = git(cwd, ["rev-parse", "--show-toplevel"]).trim();
  const staged = git(root, [
    "diff",
    "--cached",
    "--name-only",
    "--diff-filter=ACMR",
    "-z",
    "--",
    ".",
    ...excludePathspecs(root),
  ])
    .split("\0")
    .filter(Boolean);
  let ok = true;
  for (const [dir, files] of owners(root, staged, formats)) ok = format(dir, files) && ok;
  const scripts = staged.filter((file) => LINTABLE.test(file));
  for (const [dir, files] of owners(root, scripts, lints)) ok = lint(dir, files) && ok;
  return ok ? 0 : 1;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
