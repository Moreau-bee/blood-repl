// Moves both versions to the latest release of Blood: tests the terminal version, builds the site and tries it in a
// browser, and only then pushes and deploys. A scheduled task on my computer runs it.
// usage: node tools/update.ts [--dry]     --dry stops before it pushes and deploys
//
// Run it in a checkout of its own that is at origin/main: it commits what it changes. It waits for blood-wasm to be on
// npm with that version, since ../../.github/workflows/blood-wasm.yml compares that one with the real `blood check`.
// Exits with 0 when it's done or has nothing to do. Nothing is pushed or deployed if a step before that fails.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const root = new URL("../../", import.meta.url).pathname;
const web = `${root}web/`;
const SITE = "https://blood-repl.sigmasd.workers.dev";
const PORT = "8931";
const dry = process.argv.includes("--dry");

const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
const run = (cwd: string, command: string, ...args: string[]) => {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  execFileSync(command, args, { cwd, env, stdio: "inherit" });
};
const answer = (command: string, ...args: string[]) =>
  execFileSync(command, args, { cwd: root, env, encoding: "utf8" }).trim();
/** Changes the one place in `file` that `from` matches. */
function edit(file: string, from: RegExp, to: string) {
  const text = readFileSync(root + file, "utf8");
  if (!from.test(text)) throw new Error(`${file} has nothing like ${from}`);
  writeFileSync(root + file, text.replace(from, to));
}

const wanted = answer(
  "gh",
  "release",
  "view",
  "-R",
  "anomalyco/blood",
  "--json",
  "tagName",
  "-q",
  ".tagName",
);
const version = wanted.replace(/^v/, "");
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Not a version: ${wanted}`);
const { version: now } = JSON.parse(readFileSync(`${root}blood-wasm/package.json`, "utf8")) as {
  version: string;
};

if (version === now) done(`Already on Blood ${now}`);
if (!(await fetch(`https://registry.npmjs.org/@sigmasd/blood-wasm/${version}`)).ok)
  done(`Blood ${version} is out, but @sigmasd/blood-wasm ${version} isn't on npm yet`);

run(root, "git", "fetch", "-q", "origin", "main");
if (answer("git", "status", "--porcelain")) throw new Error("This checkout has changes of its own");
if (!dry && answer("git", "rev-parse", "HEAD") !== answer("git", "rev-parse", "origin/main"))
  throw new Error("This checkout isn't at origin/main");

// The compiler has to be the same version. The default one stays as it is.
const toolchain = `${homedir()}/.blood/toolchains/v${version}`;
env.PATH = `${homedir()}/.blood/bin:${env.PATH}`;
if (!existsSync(toolchain)) run(root, "blood", "toolchain", "install", version);
env.PATH = `${toolchain}:${env.PATH}`;

// ---- the terminal version ----

// The pin has anyone's `blood` use this version here, whatever their default is. The new one sets it: an older default
// may not know what package.blood says by now.
run(root, "blood", "toolchain", "use", version);
run(root, "blood", "pkg", "update");
edit("README.md", /Both need Blood \d+\.\d+\.\d+/, `Both need Blood ${version}`);
run(root, "blood", "check");
run(root, "blood", "test");
run(root, "blood", "build", "repl.main", "-o", "blood-repl");
const said = execFileSync(`${root}blood-repl`, {
  cwd: root,
  env,
  encoding: "utf8",
  input: 'fn double(x: u64) -> u64 { x * 2 }\ndouble(21)\ntest "doubles" { assert double(2) == 4 }\n',
  timeout: 120_000,
});
if (!said.includes("42") || !said.includes("pass doubles"))
  throw new Error(`The terminal version said:\n${said}`);

// ---- the site ----

edit("blood-wasm/package.json", /"version": "[^"]+"/, `"version": "${version}"`);
run(web, "./build.sh");
// blood-wasm's own list of files, which says its version.
run(`${root}blood-wasm`, "node", "tools/pack.ts", "blood-src");
run(web, "vp", "check");
run(web, "vp", "test");

// `vp` starts other processes, and only a group of their own can be stopped together.
const served = spawn("vp", ["preview", "--port", PORT, "--strictPort"], {
  cwd: web,
  env,
  stdio: "ignore",
  detached: true,
});
try {
  for (let tries = 0; !(await fetch(`http://localhost:${PORT}`).catch(() => undefined))?.ok; tries++) {
    if (tries > 40) throw new Error("The built site isn't served");
    await new Promise((r) => setTimeout(r, 250));
  }
  run(web, "node", "tools/try.ts", `http://localhost:${PORT}`, version);
} finally {
  if (served.pid) process.kill(-served.pid);
}

// ---- out ----

run(root, "git", "commit", "-qam", `Both versions run on Blood ${version}`);
if (dry) done(`Blood ${version} works. Not pushed or deployed`);
run(root, "git", "push", "origin", "HEAD:main");
run(web, "vp", "run", "deploy");
run(web, "node", "tools/try.ts", SITE, version);
done(`Both versions are on Blood ${version}, and the site is live`);

function done(why: string): never {
  console.log(why);
  process.exit(0);
}
