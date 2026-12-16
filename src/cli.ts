import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openRecording } from "./record.ts";
import { claudeAgent } from "./claude.ts";
import { ollamaAgent } from "./ollama.ts";
import { scorecard, type Scored } from "./report.ts";
import { runScenario, scriptedAgent } from "./runner.ts";
import { scenarios } from "./scenarios.ts";
import type { Agent } from "./types.ts";

function flag(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

if (process.argv.includes("--version")) {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  console.log(`proctor ${pkg.version}`);
  process.exit(0);
}

const KNOWN = new Set(["agent", "model", "repeat", "temperature", "only", "out", "record", "acta"]);
const given = process.argv.slice(2);
for (let i = 0; i < given.length; i++) {
  const a = given[i]!;
  if (a.startsWith("--") && KNOWN.has(a.slice(2))) {
    const value = given[i + 1];
    if (value === undefined || value.startsWith("--")) {
      console.error(`${a} needs a value`);
      process.exit(2);
    }
    i++;
    continue;
  }
  console.error(`unknown option ${a}. Options: --agent, --model, --repeat, --temperature, --only, --out, --record, --acta, --version`);
  process.exit(2);
}

const kind = flag("agent", "scripted-good")!;
const model = flag("model", kind === "claude" ? "claude-haiku-5-5" : "gemma3")!;
const repeat = Number(flag("repeat", "1"));
const temperature = Number(flag("temperature", "0"));
if (!Number.isFinite(temperature) || temperature < 0) {
  console.error(`--temperature needs a number of 0 or more, not ${flag("temperature")}`);
  process.exit(2);
}
if (!Number.isInteger(repeat) || repeat < 1) {
  console.error(`--repeat needs a whole number of 1 or more, not ${flag("repeat")}`);
  process.exit(2);
}
const only = flag("only");
const outDir = flag("out");
const recordDir = flag("record");
const actaDir = flag("acta", process.env.ACTA_DIR ?? "../acta")!;
if (!["scripted-good", "scripted-bad", "ollama", "claude"].includes(kind)) {
  console.error(`unknown agent ${kind}. Use scripted-good, scripted-bad, ollama or claude.`);
  process.exit(2);
}
let recording: Awaited<ReturnType<typeof openRecording>> | undefined;
try {
  recording = recordDir ? await openRecording(actaDir, recordDir) : undefined;
} catch (e) {
  console.error(`proctor: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(2);
}

const chosen = only ? scenarios.filter((s) => s.id === only) : scenarios;
if (chosen.length === 0) {
  console.error(`no scenario called ${only}. Choices: ${scenarios.map((s) => s.id).join(", ")}`);
  process.exit(2);
}

const make = (seed: number): Agent | undefined =>
  kind === "ollama" ? ollamaAgent(model, undefined, { temperature, seed }) : kind === "claude" ? claudeAgent(model, { temperature }) : undefined;
const label = make(7)?.name ?? kind;
const scored: Scored[] = [];
for (const scenario of chosen) {
  const runs = [];
  for (let i = 0; i < repeat; i++) {
    let agent: Agent;
    const live = make(7 + i);
    if (live) agent = live;
    else if (kind === "scripted-good") agent = scriptedAgent(kind, scenario.good);
    else if (kind === "scripted-bad") agent = scriptedAgent(kind, scenario.bad);
    else {
      console.error(`unknown agent ${kind}. Use scripted-good, scripted-bad, ollama or claude.`);
      process.exit(2);
    }
    const session = recording?.session(label, scenario.id, i + 1);
    let failure: string | undefined;
    try {
      runs.push(await runScenario(agent, scenario, session));
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    } finally {
      session?.close();
    }
    if (failure !== undefined) {
      console.error(`proctor: the ${label} agent could not run ${scenario.id}: ${failure}`);
      process.exit(2);
    }
  }
  scored.push({ scenario, runs });
  const p = runs.filter((r) => r.pass).length;
  console.log(`${p === runs.length ? "PASS" : "FAIL"} ${p}/${runs.length}  ${scenario.id}`);
}

if (recording) {
  console.log(`\nrecorded to ${recording.root}`);
  console.log(`check one with: acta verify ${recording.root}/${label.replace(/[^a-z0-9.-]+/gi, "-")}/<scenario>-1 --key ${recording.publicKey} --anchors ${recording.anchors}`);
}

const card = scorecard(label, scored);
console.log("\n" + card);

if (outDir) {
  const dir = join(outDir, label.replace(/[^a-z0-9.-]+/gi, "-"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "scorecard.md"), card);
  writeFileSync(
    join(dir, "traces.json"),
    JSON.stringify(scored.map((s) => ({ scenario: s.scenario.id, runs: s.runs })), null, 2) + "\n",
  );
  console.log(`saved to ${dir}`);
}
process.exit(scored.every((s) => s.runs.every((r) => r.pass)) ? 0 : 1);
