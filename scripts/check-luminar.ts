// Opens every tool in the running Luminar through the extension's real code path and prints the result.
// Needs a photo open in Luminar, and Accessibility access for the terminal.
//   npm run check-luminar                 all tools
//   npm run check-luminar -- Erase Clone  only these
//   FROM=Mood npm run check-luminar       resume from a tool
// Tools that take over the window (GenErase…) are cancelled right after opening.
import { TOOLS, displayName, toolTarget } from "../src/tools";
import { runAppleScript } from "@raycast/utils";
import { clickMenu, openTool } from "../src/luminar";
const CANCEL = `tell application "System Events"
set win to first window of (first application process whose bundle identifier is "com.skylum.luminarneo") whose subrole is "AXStandardWindow"
repeat with g in (groups of win)
repeat with b in (buttons of g)
try
if value of attribute "AXIdentifier" of b is "MPTopBarActionControlsCancelButton" then
perform action "AXPress" of b
return "cancelled"
end if
end try
end repeat
end repeat
return "-"
end tell`;
(async () => {
  const only = process.argv.slice(2);
  const from = process.env.FROM;
  let started = !from;
  for (const t of TOOLS) {
    if (from && displayName(t) === from) started = true;
    if (!started) continue;
    if (only.length && !only.includes(displayName(t))) continue;
    const t0 = Date.now();
    let r: string;
    try {
      r = await openTool(toolTarget(t));
    } catch (e) {
      r = "ERROR " + (e as Error).message.slice(0, 200);
    }
    const ms = Date.now() - t0;
    await new Promise((res) => setTimeout(res, 1200));
    const c = await runAppleScript(CANCEL).catch(() => "-");
    console.log(
      `${r.padEnd(13)} ${String(ms).padStart(5)} ms  ${t.panel}/${displayName(t)}${c === "cancelled" ? "  (modal → cancelled)" : ""}`,
    );
    if (c === "cancelled") await new Promise((res) => setTimeout(res, 1500));
  }
  if (!only.length) console.log("menu View → Edit:", await clickMenu("Main.View.Edit", "select"));
})();
