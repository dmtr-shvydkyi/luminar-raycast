// Runs every non-tool item of Search Luminar (views, account, store, help) through the extension's own
// code path, measures it, and reports what actually happened in Luminar. Cleans up after each item:
// closes the window/dialog it opened and switches back to Edit.
//   npm run check-items                  all
//   npm run check-items -- "My Plan"     only these
// Help items that open the browser will open real tabs.
import { runAppleScript } from "@raycast/utils";
import { ITEMS } from "../src/items";
import { clickMenu } from "../src/luminar";

const OBSERVE = `
tell application "System Events"
	set frontApp to name of first application process whose frontmost is true
	set p to first application process whose bundle identifier is "com.skylum.luminarneo"
	set wins to {}
	repeat with w in windows of p
		try
			set end of wins to (subrole of w) & ":" & (item 1 of (size of w as list)) & "x" & (item 2 of (size of w as list))
		end try
	end repeat
	set marks to {}
	repeat with mi in menu items of menu 1 of menu bar item "View" of menu bar 1 of p
		try
			if value of attribute "AXMenuItemMarkChar" of mi is not missing value then set end of marks to name of mi
		end try
	end repeat
	set AppleScript's text item delimiters to ","
	return frontApp & "|" & (wins as text) & "|" & (marks as text)
end tell`;

// Close anything that is not the main window or the floating AI Assistant button, then back to Edit.
const CLEANUP = `
tell application "System Events"
	set p to first application process whose bundle identifier is "com.skylum.luminarneo"
	set frontmost of p to true
	repeat 3 times
		repeat with w in windows of p
			try
				set sz to size of w
				if subrole of w is not "AXStandardWindow" and not ((item 1 of sz) < 300 and (item 2 of sz) < 60) then
					set closed to false
					repeat with b in buttons of w
						try
							if subrole of b is "AXCloseButton" or name of b is in {"OK", "Close", "Cancel", "Done", "Not Now"} then
								click b
								set closed to true
								exit repeat
							end if
						end try
					end repeat
					if not closed then key code 53
				end if
			end try
		end repeat
		delay 0.4
	end repeat
end tell`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const observe = () => runAppleScript(OBSERVE).catch((e) => `ERR ${String(e).slice(0, 80)}`);

(async () => {
  const only = process.argv.slice(2);
  for (const item of ITEMS) {
    if (item.kind === "tool") continue;
    if (only.length && !only.includes(item.title)) continue;
    const before = await observe();
    const t0 = Date.now();
    let result: string;
    try {
      result = await clickMenu(item.menuId, item.mode);
    } catch (e) {
      result = "ERROR " + String(e).slice(0, 120);
    }
    const ms = Date.now() - t0;
    await sleep(1500);
    const after = await observe();
    console.log(`${item.title.padEnd(22)} ${result.padEnd(9)} ${String(ms).padStart(5)} ms`);
    console.log(`    before: ${before}`);
    console.log(`    after:  ${after}`);
    await runAppleScript(CLEANUP).catch(() => undefined);
    if (item.kind === "menu" && item.mode !== "select")
      await clickMenu("Main.View.Edit", "select").catch(() => undefined);
    await sleep(600);
  }
})();
