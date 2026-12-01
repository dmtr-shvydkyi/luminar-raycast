// One-off: opens every tool of the Tools panel in the running Luminar and records the names of its
// subsections and controls (sliders, checkboxes, buttons) into src/controls.json, so Search Luminar
// can find "lens distortion" → Develop → Optics. Expands collapsed subsections to read them and
// collapses them back. Needs a photo open in Edit.
//   npm run harvest-controls
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openTool } from "../src/luminar";
import { TOOLS, displayName, toolTarget } from "../src/tools";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clean = (s: string) => s.replace(/[:：]\s*$/, "").trim();
const junk = (s: string) => !s || /^[-+]?[\d.,\s%°]+$/.test(s) || s.length > 40;

(async () => {
  const result: Record<string, Record<string, string[]>> = {};
  for (const tool of TOOLS.filter((t) => t.panel === "Tools")) {
    const r = await openTool(toolTarget(tool));
    await sleep(900);
    let out = "";
    try {
      out = execFileSync("osascript", [join(process.cwd(), "scripts/harvest-row.applescript")], {
        encoding: "utf8",
        timeout: 120_000,
      });
    } catch (e) {
      out = "";
    }
    const subs: Record<string, string[]> = {};
    for (const line of out.split("\n")) {
      const [sub, raw] = line.split("\t");
      const label = clean(raw ?? "");
      if (junk(label) || label === displayName(tool)) continue;
      (subs[sub ?? ""] ??= []).includes(label) || subs[sub ?? ""].push(label);
    }
    result[tool.ax!] = subs;
    const n = Object.values(subs).flat().length;
    console.log(`${r.padEnd(13)} ${displayName(tool).padEnd(18)} ${Object.keys(subs).filter(Boolean).length} sections, ${n} controls`);
  }
  writeFileSync(join(process.cwd(), "src/controls.json"), JSON.stringify(result, null, 2) + "\n");
})();
