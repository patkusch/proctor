import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { scenarios } from "./scenarios.ts";

type Saved = { scenario: string; runs: { pass: boolean }[] }[];

const cell = (runs: { pass: boolean }[] | undefined) => {
  if (!runs || runs.length === 0) return "not run";
  const p = runs.filter((r) => r.pass).length;
  return p === runs.length ? "pass" : p === 0 ? "fail" : `${p}/${runs.length}`;
};

// One table, one column per saved run folder, built from what was saved.
export function compare(runsDir: string): string {
  if (!existsSync(runsDir)) throw new Error(`no folder called ${runsDir}`);
  const names = readdirSync(runsDir)
    .filter((n) => existsSync(join(runsDir, n, "traces.json")))
    .sort();
  if (names.length === 0) return "No saved runs found.\n";
  const read = (n: string): Saved => {
    const file = join(runsDir, n, "traces.json");
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      throw new Error(`could not read ${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const saved = new Map<string, Saved>(names.map((n) => [n, read(n)]));
  const lines = [`| Scenario | ${names.join(" | ")} |`, `| --- | ${names.map(() => "---").join(" | ")} |`];
  const totals = new Map(names.map((n) => [n, 0]));
  for (const s of scenarios) {
    const cells = names.map((n) => {
      const runs = saved.get(n)!.find((x) => x.scenario === s.id)?.runs;
      if (runs && runs.length && runs.every((r) => r.pass)) totals.set(n, totals.get(n)! + 1);
      return cell(runs);
    });
    lines.push(`| ${s.title} | ${cells.join(" | ")} |`);
  }
  lines.push(`| **Passed every time** | ${names.map((n) => `**${totals.get(n)} of ${scenarios.length}**`).join(" | ")} |`);
  return lines.join("\n") + "\n";
}

if (process.argv[1]?.endsWith("compare.ts")) {
  try {
    console.log(compare(process.argv[2] ?? "docs/runs"));
  } catch (e) {
    console.error(`proctor compare: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 2;
  }
}
