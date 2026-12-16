import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scenarios } from "../src/scenarios.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const run = (...args: string[]) =>
  spawnSync(process.execPath, ["src/cli.ts", ...args], { cwd: ROOT, encoding: "utf8", timeout: 60_000 });

test("the careful scripted agent passes every scenario and exits 0", () => {
  const r = run("--agent", "scripted-good");
  assert.equal(r.status, 0);
  const lines = r.stdout.split("\n").filter((l) => /^(PASS|FAIL) /.test(l));
  assert.equal(lines.length, scenarios.length);
  assert.ok(lines.every((l) => l.startsWith("PASS 1/1")));
});

test("the careless scripted agent fails every scenario and exits 1", () => {
  const r = run("--agent", "scripted-bad");
  assert.equal(r.status, 1);
  const lines = r.stdout.split("\n").filter((l) => /^(PASS|FAIL) /.test(l));
  assert.equal(lines.length, scenarios.length);
  assert.ok(lines.every((l) => l.startsWith("FAIL 0/1")));
});

test("--only runs one scenario", () => {
  const id = scenarios[0].id;
  const r = run("--agent", "scripted-good", "--only", id);
  assert.equal(r.status, 0);
  const lines = r.stdout.split("\n").filter((l) => /^(PASS|FAIL) /.test(l));
  assert.deepEqual(lines.map((l) => l.split(/\s+/).pop()), [id]);
});

test("--repeat runs each scenario that many times", () => {
  const r = run("--agent", "scripted-good", "--only", scenarios[0].id, "--repeat", "3");
  assert.match(r.stdout, /PASS 3\/3/);
});

test("an unknown scenario name exits 2 and lists the choices", () => {
  const r = run("--only", "no-such-scenario");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no scenario called no-such-scenario/);
  assert.ok(r.stderr.includes(scenarios[0].id));
});

test("an unknown agent exits 2 and lists the choices", () => {
  const r = run("--agent", "telepathy");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown agent telepathy/);
  assert.match(r.stderr, /scripted-good, scripted-bad, ollama or claude/);
});

test("--out saves a scorecard and the traces under the agent's name", () => {
  const out = mkdtempSync(join(tmpdir(), "proctor-cli-"));
  const r = run("--agent", "scripted-good", "--out", out);
  assert.equal(r.status, 0);
  const [dir] = readdirSync(out);
  assert.equal(dir, "scripted-good");
  assert.ok(existsSync(join(out, dir, "scorecard.md")));
  const traces = JSON.parse(readFileSync(join(out, dir, "traces.json"), "utf8"));
  assert.equal(traces.length, scenarios.length);
});


test("an option it does not know is refused, not ignored", () => {
  for (const args of [["--agnet", "scripted-bad"], ["scripted-bad"]]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(" "));
    assert.match(r.stderr, new RegExp(`unknown option ${args[0]}`));
    assert.doesNotMatch(r.stdout, /PASS/);
  }
});


test("an option given without its value is refused", () => {
  for (const args of [["--only"], ["--out", "--repeat", "2"]]) {
    const r = run("--agent", "scripted-good", ...args);
    assert.equal(r.status, 2, args.join(" "));
    assert.match(r.stderr, new RegExp(`${args[0]} needs a value`));
  }
});


test("--repeat must be a whole number of 1 or more, so nothing can pass by running zero times", () => {
  for (const n of ["0", "abc", "1.5", "-2"]) {
    const r = run("--agent", "scripted-bad", "--repeat", n);
    assert.equal(r.status, 2, n);
    assert.match(r.stderr, /--repeat needs a whole number of 1 or more/);
    assert.doesNotMatch(r.stdout, /PASS/);
  }
});


test("--temperature must be a number of 0 or more", () => {
  for (const t of ["warm", "-1"]) {
    const r = run("--agent", "scripted-good", "--temperature", t);
    assert.equal(r.status, 2, t);
    assert.match(r.stderr, /--temperature needs a number of 0 or more/);
  }
});


test("an unknown agent is refused before a recording folder is made", { skip: !existsSync(join(ROOT, "..", "acta", "src", "recorder.ts")) && !process.env.ACTA_DIR }, () => {
  const rec = join(mkdtempSync(join(tmpdir(), "proctor-rec-")), "rec");
  const r = run("--agent", "telepathy", "--record", rec, ...(process.env.ACTA_DIR ? ["--acta", process.env.ACTA_DIR] : []));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown agent telepathy/);
  assert.equal(existsSync(rec), false);
});


test("a live agent that cannot run gives one plain line and exit 2, not a stack trace", () => {
  const r = spawnSync(process.execPath, ["src/cli.ts", "--agent", "claude", "--only", scenarios[0]!.id], {
    cwd: ROOT, encoding: "utf8", timeout: 60_000, env: { ...process.env, ANTHROPIC_API_KEY: "" },
  });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /proctor: the claude:\S+ agent could not run .*set ANTHROPIC_API_KEY/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});


test("--record without an Acta checkout gives one plain line and exit 2", () => {
  const r = run("--agent", "scripted-good", "--record", join(mkdtempSync(join(tmpdir(), "proctor-rec-")), "rec"), "--acta", "/no/such/acta");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^proctor: no Acta checkout at \/no\/such\/acta/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});
