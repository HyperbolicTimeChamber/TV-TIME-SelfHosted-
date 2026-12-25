/**
 * Runs the app's / functions' unit tests: compile (typechecks; only what changed since the last run), then
 * node --test, one process per file on every CPU core. Called by `npm test` in app/ and functions/.
 *
 *   npm test                          all
 *   npm run test:changed              only tests that reach a file changed since origin/development
 *   npm run test:changed -- <ref>     … since another ref
 *   npm run test:watch                on every save, the tests that reach the saved files
 *   npm run test:emulator             test/emulator, inside `firebase emulators:exec` (functions)
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, ".test-build");
const TEST_DIR = fs.existsSync(path.join(ROOT, "tests")) ? "tests" : "test";
const DEFAULT_BASE = "origin/development";
/** The code's progress logs, off except in watch mode; warnings and errors stay */
const QUIET = "data:text/javascript,console.log=console.info=console.debug=()=>{}";
/** A change here can affect any test */
const AFFECTS_ALL = /(^|\/)(package(-lock)?\.json|tsconfig[^/]*\.json|unit-tests\.mjs)$/;

const require = createRequire(path.join(ROOT, "package.json"));
const [mode, ref] = process.argv.slice(2);

const walk = (dir) =>
	fs.existsSync(dir)
		? fs
				.readdirSync(dir, { recursive: true, withFileTypes: true })
				.filter((e) => e.isFile())
				.map((e) => path.join(e.parentPath, e.name))
		: [];

function compile() {
	// Output of a deleted / moved source would still run
	for (const file of walk(OUT)) {
		const source = path.join(ROOT, path.relative(OUT, file)).replace(/\.jsx?$/, "");
		if (/\.jsx?$/.test(file) && ![".ts", ".tsx"].some((ext) => fs.existsSync(source + ext))) fs.rmSync(file);
	}
	const tsc = require.resolve("typescript/bin/tsc");
	const buildInfo = path.join(OUT, ".tsbuildinfo");
	const args = [tsc, "-p", "tsconfig.test.json", "--incremental", "--tsBuildInfoFile", buildInfo];
	return spawnSync(process.execPath, args, { stdio: "inherit" }).status === 0;
}

const testFiles = (dir) =>
	fs
		.readdirSync(path.join(OUT, dir))
		.filter((f) => f.endsWith(".test.js"))
		.map((f) => path.join(OUT, dir, f));

/** Compiled files a test loads, itself included */
function reach(test) {
	const seen = new Set();
	const queue = [test];
	while (queue.length) {
		const file = queue.pop();
		if (seen.has(file)) continue;
		seen.add(file);
		if (!file.endsWith(".js")) continue;
		for (const [, id] of fs.readFileSync(file, "utf8").matchAll(/require\("(\.[^"]+)"\)/g)) {
			try {
				queue.push(require.resolve(path.resolve(path.dirname(file), id)));
			} catch {
				// Only in a comment / string
			}
		}
	}
	return seen;
}

/** Tests that load one of `changed` (paths from the package), or read source files themselves */
function affected(tests, changed) {
	if (changed.some((f) => AFFECTS_ALL.test(f))) return tests;
	const compiled = new Set(changed.map((f) => path.join(OUT, f.replace(/\.tsx?$/, ".js"))));
	return tests.filter(
		(test) =>
			/require\("(node:)?fs"\)/.test(fs.readFileSync(test, "utf8")) ||
			[...reach(test)].some((f) => compiled.has(f)),
	);
}

function changedSince(base) {
	const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);
	const [top] = git("rev-parse", "--show-toplevel");
	const [mergeBase] = git("merge-base", base, "HEAD");
	const files = [...git("diff", "--name-only", mergeBase), ...git("ls-files", "--others", "--exclude-standard", "--full-name", top)];
	return files.map((f) => path.relative(ROOT, path.join(top, f)));
}

function run(tests, workers = os.availableParallelism()) {
	if (!tests.length) {
		console.log("No unit test is affected.");
		return 0;
	}
	const quiet = mode === "--watch" ? [] : ["--import", QUIET];
	const args = [...quiet, "--test", `--test-concurrency=${workers}`, ...tests];
	return spawnSync(process.execPath, args, { stdio: "inherit" }).status ?? 1;
}

if (!compile()) process.exit(1);
// One at a time: they share the emulator's database
if (mode === "--emulator") process.exit(run(testFiles(path.join(TEST_DIR, "emulator")), 1));
if (mode === "--changed") process.exit(run(affected(testFiles(TEST_DIR), changedSince(ref ?? DEFAULT_BASE))));
if (mode !== "--watch") process.exit(run(testFiles(TEST_DIR)));

const saved = new Set();
let timer;
for (const dir of ["src", TEST_DIR]) {
	fs.watch(path.join(ROOT, dir), { recursive: true }, (_event, file) => {
		if (!file || !/\.(tsx?|json)$/.test(file)) return;
		saved.add(path.join(dir, file));
		clearTimeout(timer);
		timer = setTimeout(() => {
			const files = [...saved];
			saved.clear();
			console.clear();
			if (compile()) run(affected(testFiles(TEST_DIR), files));
		}, 150);
	});
}
console.log("Watching. Save a file to run the tests that use it.");
