#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { excludePathspecs } from "./lib/exclude.ts";
import { LINT_BEGIN, MIN_BUN } from "./lib/managed.ts";

const LINTABLE = /\.[cm]?[jt]sx?$/;

function git(cwd: string, args: string[]) {
  const proc = Bun.spawnSync(["git", ...args], { cwd, stderr: "pipe" });
  if (proc.exitCode !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${proc.stderr.toString().trim()}`);
  return proc.stdout.toString();
}

function bunfig(dir: string) {
  const path = join(dir, "bunfig.toml");
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

function formats(dir: string) {
  return (Bun.TOML.parse(bunfig(dir)) as { fmt?: unknown }).fmt !== undefined;
}

function lints(dir: string) {
  return LINT_BEGIN.test(bunfig(dir));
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

const STAGED_FLAGS = ["--no-script", "--no-error-on-unmatched-pattern"];

function format(dir: string, files: string[]) {
  return run(dir, ["fmt", ...STAGED_FLAGS, "--check", "--ignore-unknown", ...files]);
}

function lint(dir: string, files: string[]) {
  if (!existsSync(join(dir, "node_modules", "@interfere", "landmines", "package.json"))) {
    console.error(
      `@interfere/landmines is not installed in ${dir}: run bun install there. Skipped.`,
    );
    return true;
  }
  return run(dir, [
    "lint",
    ...STAGED_FLAGS,
    "--threads=4",
    "--deny-warnings",
    "--no-warn-ignored",
    ...files,
  ]);
}

export function main(argv: string[], cwd = process.cwd()) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(
      "usage: staged-check   check staged files with bun fmt and bun lint where the repo uses the shared standard",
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
  const toFormat = owners(root, staged, formats);
  const toLint = owners(
    root,
    staged.filter((file) => LINTABLE.test(file)),
    lints,
  );
  if (!toFormat.size && !toLint.size) return 0;
  if (!Bun.semver.satisfies(Bun.version, `>=${MIN_BUN}`)) {
    console.error(
      `bun fmt and bun lint need Bun ${MIN_BUN} or later and this is ${Bun.version}: run bun upgrade.`,
    );
    return 1;
  }
  let ok = true;
  for (const [dir, files] of toFormat) ok = format(dir, files) && ok;
  for (const [dir, files] of toLint) ok = lint(dir, files) && ok;
  return ok ? 0 : 1;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
