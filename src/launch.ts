import { closeMainWindow, open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { OpenToolResult, isAccessibilityError, openTool } from "./luminar";
import { LuminarTool, displayName, toolTarget } from "./tools";

const MESSAGES: Record<Exclude<OpenToolResult, "OK" | "ALREADY_OPEN" | "NOT_FOUND">, string> = {
  NO_APP: "Luminar didn't start",
  NO_WINDOW: "Luminar has no open window",
  NO_IMAGE: "Open a photo in Luminar first",
  BUSY: "Finish the current action in Luminar first (Cancel or Save)",
  NO_PANEL: "Couldn't open Luminar's tool panel. Open a photo in Edit and try again",
};

export async function showAccessibilityHelp() {
  await showHUD("Allow Raycast in Privacy & Security → Accessibility");
  await open("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility");
}

/** Opens a tool (optionally one of its subsections, e.g. Develop → Optics) and reports problems in a HUD. */
export async function launchTool(tool: LuminarTool, sub?: string) {
  const name = displayName(tool);
  await closeMainWindow({ clearRootSearch: true });
  try {
    const target = toolTarget(tool);
    const result = await openTool(target.kind === "tool" && sub ? { ...target, sub } : target);
    // Success speaks for itself: Luminar comes to the front with the tool open.
    if (result === "NOT_FOUND") {
      // the panel was on screen and every section was checked, collapsed ones included
      await showHUD(`${name} isn't in your version of Luminar`);
    } else if (result !== "OK" && result !== "ALREADY_OPEN") {
      await showHUD(MESSAGES[result] ?? `Couldn't open ${name}`);
    }
  } catch (error) {
    if (isAccessibilityError(error)) {
      await showAccessibilityHelp();
    } else {
      await showFailureToast(error, { title: `Couldn't open ${name}` });
    }
  }
}
