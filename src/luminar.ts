import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Scripts are compiled once into .scpt and cached (keyed by source hash): saves ~70 ms per call
// compared with sending the source to osascript every time.
async function runScript(source: string, args: string[], timeout = 45_000): Promise<string> {
  const base =
    typeof environment.supportPath === "string" && existsSync(environment.supportPath)
      ? environment.supportPath
      : tmpdir();
  const dir = join(base, "scripts");
  const hash = createHash("sha1").update(source).digest("hex").slice(0, 12);
  const compiled = join(dir, `${hash}.scpt`);
  if (!existsSync(compiled)) {
    mkdirSync(dir, { recursive: true });
    const src = join(dir, `${hash}.applescript`);
    writeFileSync(src, source);
    await run("/usr/bin/osacompile", ["-o", compiled, src]);
  }
  try {
    const { stdout } = await run("/usr/bin/osascript", [compiled, ...args], { timeout });
    return stdout.trim();
  } catch (error) {
    const e = error as { stderr?: string; message: string };
    throw new Error(e.stderr?.trim() || e.message);
  }
}

export const LUMINAR_BUNDLE_ID = "com.skylum.luminarneo";
export const LUMINAR_APP_PATH = "/Applications/Luminar.app";

/** NOT_FOUND: Luminar showed the panel and the tool isn't in it. NO_PANEL: the panel didn't open. */
export type OpenToolResult =
  "OK" | "ALREADY_OPEN" | "BUSY" | "NO_APP" | "NO_WINDOW" | "NO_IMAGE" | "NO_PANEL" | "NOT_FOUND";

export type ToolTarget =
  /** A tool in Edit → Tools, found by the AXIdentifier of its expand button, then by its label. */
  | { kind: "tool"; axId: string; headerId: string; section: string; labels: string[]; sub?: string }
  /** A tool in Edit → Extra, found by its label. */
  | { kind: "extra"; labels: string[] };

// Luminar has no deeplinks for tools (luminarneo:// only handles shop/membership/upgrade/update),
// so we drive the UI through the macOS Accessibility API via System Events.
//
// Everything is located by AXIdentifier, which is stable and language-independent:
//   menu item           Main.View.Edit
//   right sidebar tabs  NavigationPanel.Tab.Tools / NavigationPanel.Tab.Extra
//   tools list          AXScrollArea "NSCollectionView.GroupedEditList" (sections)
//                       AXScrollArea "NSCollectionView.NotGroupedEditList" (Layer Properties, Crop)
//     > AXList (collection) > AXList (section)
//       > AXGroup (header) > AXButton title="Essentials"
//       > AXGroup (rowGroup)    > AXGroup > AXButton id="EditExpandButton_ERASE" + AXImage + AXStaticText "Erase"
//   A rowGroup has 1 child when the tool is collapsed and 2 (header + controls) when it's open.
//
// Reading identifiers for all rowList is a single Apple Event (~0.5 s), instead of walking the tree.
// Never press a tab that is already selected: Luminar toggles the panel closed.
const SCRIPT = `
property bundleId : "${LUMINAR_BUNDLE_ID}"
-- a subsection of the tool to expand after opening it (Develop → "Optics"), or "-"
property wantedSub : "-"

-- System Events refers to a window by its title, and Luminar retitles its window when the view or
-- photo changes (Catalog: "Luminar", Edit: the file name), which breaks a reference mid-way
-- (-1728 / -1719). Then start over with a fresh one.
on run argv
	repeat with attemptNo from 1 to 3
		try
			return my attempt(argv)
		on error errMsg number errNum
			if errNum is not in {-1728, -1719} or attemptNo is 3 then error errMsg number errNum
			delay 0.3
		end try
	end repeat
end run

on attempt(argv)
	set mode to item 1 of argv
	set axId to item 2 of argv
	set headerId to item 3 of argv
	set sectionName to item 4 of argv
	set wantedSub to item 5 of argv
	set labels to {}
	if (count of argv) > 5 then set labels to items 6 thru -1 of argv

	set p to my bringUp()
	if p is missing value then return "NO_APP"
	set win to my mainWindow(p)
	if win is missing value then return "NO_WINDOW"

	-- Fast path: the wanted panel is already on screen, so we're in Edit and no modal tool is open.
	if mode is "tool" then
		set grouped to my findScrollArea(win, "NSCollectionView.GroupedEditList")
		if grouped is not missing value then return my openTool(win, grouped, axId, headerId, sectionName, labels)
	end if
	if mode is "extra" and my extraAreas(win) is not missing value then return my openExtra(win, labels)

	-- The right sidebar only exists in Edit, and not while a tool like Crop, GenErase or Panorama
	-- has taken over the window with Cancel / Save (we never touch the user's work there).
	if my findButton(win, "NavigationPanel.Tab.Tools", "sidebar") is missing value then
		if my findButton(win, "MPTopBarActionControlsCancelButton", "topbar") is not missing value then return "BUSY"
		if not my ensureEdit(p) then return "NO_IMAGE"
		repeat 20 times
			delay 0.15
			-- switching to Edit retitles the window: look it up again
			set win to my mainWindow(p)
			if win is not missing value and my findButton(win, "NavigationPanel.Tab.Tools", "sidebar") is not missing value then exit repeat
		end repeat
		if win is missing value then return "NO_WINDOW"
	end if

	if mode is "extra" then return my openExtra(win, labels)
	return my openTool(win, missing value, axId, headerId, sectionName, labels)
end attempt

-- Launch or activate Luminar and wait for its main window (up to ~30 s on a cold start).
on bringUp()
	tell application id bundleId to activate
	repeat 120 times
		set p to my findProc()
		if p is not missing value then
			if my mainWindow(p) is not missing value then
				tell application "System Events" to set frontmost of p to true
				return p
			end if
		end if
		delay 0.25
	end repeat
	return missing value
end bringUp

-- By name first (instant); the bundle-id filter walks every process (~100 ms).
on findProc()
	tell application "System Events"
		-- by name: one cheap reference ("Luminar 4" / "Luminar AI" are other names)
		try
			set p to application process "Luminar"
			if exists p then return p
		end try
		set procs to (application processes whose bundle identifier is bundleId)
		if (count of procs) > 0 then return item 1 of procs
	end tell
	return missing value
end findProc

-- The document window (subrole AXStandardWindow), not floating panels like AI Assistant.
-- Retries briefly: the window can vanish from the tree for a moment while Luminar re-lays out.
on mainWindow(p)
	repeat 6 times
		tell application "System Events"
			try
				return first window of p whose subrole is "AXStandardWindow"
			end try
		end tell
		delay 0.1
	end repeat
	return missing value
end mainWindow

-- View → Edit (Main.View.Edit), unless it's already checked. False when it's disabled (no image).
on ensureEdit(p)
	tell application "System Events"
		set mi to my menuItem(p, "Main.View.Edit")
		if mi is missing value then return true
		set markChar to missing value
		try
			set markChar to value of attribute "AXMenuItemMarkChar" of mi
		end try
		if markChar is not missing value and markChar is not "" then return true
		if not (enabled of mi) then return false
		click mi
	end tell
	return true
end ensureEdit

on menuItem(p, itemId)
	tell application "System Events"
		repeat with mbi in (menu bar items of menu bar 1 of p)
			set m to menu 1 of mbi
			set k to my indexOfId(menu items of m, itemId)
			if k > 0 then return menu item k of m
		end repeat
	end tell
	return missing value
end menuItem

-- Index of the element whose AXIdentifier is wanted, or 0.
-- One bulk read when every element has an identifier, otherwise element by element.
on indexOfId(els, wanted)
	tell application "System Events"
		try
			set ids to value of attribute "AXIdentifier" of els
			repeat with k from 1 to count of ids
				if item k of ids is wanted then return k
			end repeat
			return 0
		end try
		repeat with k from 1 to count of els
			try
				if value of attribute "AXIdentifier" of (item k of els) is wanted then return k
			end try
		end repeat
	end tell
	return 0
end indexOfId

-- A button with this AXIdentifier in a top-level group of the window. Only groups in the given
-- region are checked ("sidebar": right edge, "topbar": top-right), because most groups have buttons
-- without identifiers and have to be read one by one.
on findButton(win, wanted, region)
	tell application "System Events"
		set {wx, wy} to position of win
		set {ww, wh} to size of win
		set gs to groups of win
		set ps to position of groups of win
		repeat with k from 1 to count of gs
			set {gx, gy} to item k of ps
			if region is "sidebar" then
				set inRegion to gx > wx + ww - 120
			else
				set inRegion to gy < wy + 70 and gx > wx + ww / 2
			end if
			if inRegion then
				set g to item k of gs
				set n to my indexOfId(buttons of g, wanted)
				if n > 0 then return button n of g
			end if
		end repeat
	end tell
	return missing value
end findButton

on findScrollArea(win, saId)
	tell application "System Events"
		set k to my indexOfId(scroll areas of win, saId)
		if k > 0 then return scroll area k of win
	end tell
	return missing value
end findScrollArea

-- Wait until a scroll area appears; if it doesn't, press the tab once and wait again.
on showPanel(win, saId, tabId)
	set sa to my findScrollArea(win, saId)
	if sa is not missing value then return sa
	set tabButton to my findButton(win, tabId, "sidebar")
	if tabButton is missing value then return missing value
	tell application "System Events" to perform action "AXPress" of tabButton
	repeat 20 times
		delay 0.15
		set sa to my findScrollArea(win, saId)
		if sa is not missing value then return sa
	end repeat
	return missing value
end showPanel

-- ===== Tools =====

on openTool(win, grouped, axId, headerId, sectionName, labels)
	-- Layer Properties / Crop live in a separate, ungrouped list above the sections.
	set listIds to {"NSCollectionView.GroupedEditList", "NSCollectionView.NotGroupedEditList"}
	if grouped is missing value then set grouped to my showPanel(win, item 1 of listIds, "NavigationPanel.Tab.Tools")
	if grouped is missing value then return "NO_PANEL"
	-- only Layer Properties and Crop ("Tools") live in the ungrouped list; search it first for them
	set areas to {grouped}
	if sectionName is "Tools" then set areas to {my findScrollArea(win, item 2 of listIds), grouped}

	repeat with sa in areas
		if contents of sa is not missing value then
			set rowGroup to my findRow(contents of sa, axId, headerId, sectionName, labels)
			if rowGroup is not missing value then return my pressRow(rowGroup)
		end if
	end repeat

	-- Not there: the tool may sit in a collapsed section. Luminar drops collapsed sections from the
	-- accessibility tree entirely, so we find the gaps they leave between sections and click into them.
	-- A section that turns out not to hold the tool is collapsed back.
	set tried to 0
	repeat 8 times
		set sa to my findScrollArea(win, item 1 of listIds)
		if sa is missing value then return "NOT_FOUND"
		set known to my sectionTitles(sa)
		if not my clickGap(sa, tried + 1) then return "NOT_FOUND"
		delay 0.5
		set rowGroup to my findRow(sa, axId, headerId, sectionName, labels)
		if rowGroup is not missing value then return my pressRow(rowGroup)
		-- collapse the section we just opened
		set reopened to false
		tell application "System Events"
			repeat with sec in (lists of list 1 of sa)
				try
					if known does not contain (title of button 1 of group 1 of sec) then
						perform action "AXPress" of button 1 of group 1 of sec
						set reopened to true
						exit repeat
					end if
				end try
			end repeat
		end tell
		if not reopened then return "NOT_FOUND"
		delay 0.4
		set tried to tried + 1
	end repeat
	return "NOT_FOUND"
end openTool

on sectionTitles(sa)
	tell application "System Events"
		try
			return title of button 1 of group 1 of lists of list 1 of sa
		end try
	end tell
	return {}
end sectionTitles

-- Clicks the n-th gap (a collapsed section header) between exposed sections. False if there is none.
on clickGap(sa, n)
	tell application "System Events"
		set l to list 1 of sa
		set {lx, ly} to position of l
		set lh to item 2 of (size of l as list)
		set ys to position of lists of l
		set hs to size of lists of l
		set prevEnd to ly
		set gaps to {}
		repeat with k from 1 to count of ys
			set y to item 2 of item k of ys
			if y - prevEnd > 30 then set end of gaps to {prevEnd, y}
			set prevEnd to y + (item 2 of item k of hs)
		end repeat
		if ly + lh - prevEnd > 30 then set end of gaps to {prevEnd, ly + lh}
		if (count of gaps) < n then return false
		set g to item n of gaps
		set midOffset to ((item 1 of g) + (item 2 of g)) / 2 - ly
		-- scroll the gap into view
		set sh to item 2 of (size of sa as list)
		if lh > sh then
			set frac to (midOffset - sh / 2) / (lh - sh)
			if frac < 0 then set frac to 0
			if frac > 1 then set frac to 1
			try
				set value of scroll bar 1 of sa to frac
			end try
			delay 0.3
			set {lx, ly} to position of l
		end if
		-- must target the process: a bare System Events "click at" needs extra permissions and stalls
		set p to first application process whose bundle identifier is bundleId
		try
			tell p to click at {lx + 40, ly + midOffset}
		end try
	end tell
	return true
end clickGap

-- Returns the rowGroup group (child of a section) of the tool, or missing value.
on findRow(sa, axId, headerId, sectionName, labels)
	set cls to text 18 thru -1 of axId -- after "EditExpandButton_"
	set wantedHeaders to {"EditHeaderView_" & cls, headerId}
	tell application "System Events"
		-- 1. The tool's own section: section titles are the first row's button (1 Apple Event),
		--    then that section's row headers (1-2 more). Every row header has an identifier:
		--    EditHeaderView_<Class> or Luminar.AdjustListHeaderView.<Name>.
		try
			set titles to title of button 1 of group 1 of lists of list 1 of sa
			repeat with k from 1 to count of titles
				if item k of titles is sectionName then
					set r to my rowInSection(list k of list 1 of sa, wantedHeaders, axId, labels)
					if r is not missing value then return r
				end if
			end repeat
		end try
		-- 2. Every row header of the list at once. Fails while a tool is open: its controls contain
		--    groups without an identifier.
		try
			set hit to my locateFlat(value of attribute "AXIdentifier" of groups of groups of lists of list 1 of sa, wantedHeaders)
			if hit is not missing value then return group (item 2 of hit) of list (item 1 of hit) of list 1 of sa
		end try
	end tell
	-- 3. Everything, row by row.
	set hit to my scanRows(sa, {axId}, "id")
	if hit is missing value and (count of labels) > 0 then set hit to my scanRows(sa, labels, "label")
	if hit is missing value then return missing value
	tell application "System Events" to return group (item 2 of hit) of list (item 1 of hit) of list 1 of sa
end findRow

on rowInSection(sec, wantedHeaders, axId, labels)
	tell application "System Events"
		try
			set ids to value of attribute "AXIdentifier" of groups of groups of sec
			repeat with r from 1 to count of ids
				repeat with v in (item r of ids)
					try
						if wantedHeaders contains (contents of v) then return group r of sec
					end try
				end repeat
			end repeat
			return missing value
		end try
		-- the open tool is in this section: read only each row's header (group 1), skipping the
		-- section title row, so the tool's controls are never touched (~100 ms)
		try
			set ids to value of attribute "AXIdentifier" of group 1 of (groups 2 thru -1 of sec)
			repeat with r from 1 to count of ids
				if wantedHeaders contains (item r of ids) then return group (r + 1) of sec
			end repeat
		end try
		set rowList to groups of sec
		repeat with r from 1 to count of rowList
			try
				set hdr to group 1 of (item r of rowList)
				set v to value of attribute "AXIdentifier" of button 1 of hdr
				if v is axId then return item r of rowList
				if labels contains (value of static text 1 of hdr) then return item r of rowList
			end try
		end repeat
	end tell
	return missing value
end rowInSection

-- Slow path: the header of each row is "group 1" (button + image + label).
on scanRows(sa, wanted, what)
	tell application "System Events"
		set secs to lists of list 1 of sa
		repeat with s from 1 to count of secs
			set rowList to groups of (item s of secs)
			repeat with r from 1 to count of rowList
				try
					set hdr to group 1 of (item r of rowList)
					if what is "id" then
						set v to value of attribute "AXIdentifier" of button 1 of hdr
					else
						set v to value of static text 1 of hdr
					end if
					if wanted contains v then return {s, r}
				end try
			end repeat
		end repeat
	end tell
	return missing value
end scanRows

-- ids is nested: sections → rows → the row's inner group ids. Returns {section, row} or missing value.
on locateFlat(nested, wanted)
	repeat with s from 1 to count of nested
		set rowList to item s of nested
		repeat with r from 1 to count of rowList
			repeat with v in (item r of rowList)
				try
					if wanted contains (contents of v) then return {s, r}
				end try
			end repeat
		end repeat
	end repeat
	return missing value
end locateFlat

-- ids is nested: sections → rowList → rowGroup's inner groups → values. Returns {section, rowGroup} or missing value.
on locate(nested, wanted)
	repeat with s from 1 to count of nested
		set rowList to item s of nested
		repeat with r from 1 to count of rowList
			set inner to item r of rowList
			repeat with g in inner
				repeat with v in (contents of g)
					try
						if wanted contains (contents of v) then return {s, r}
					end try
				end repeat
			end repeat
		end repeat
	end repeat
	return missing value
end locate

on pressRow(rowGroup)
	tell application "System Events"
		-- An open tool has its controls as a second child: pressing again would close it.
		set alreadyOpen to (count of UI elements of rowGroup) > 1
		-- press first so the tool opens as early as possible, then bring it into view
		if not alreadyOpen then perform action "AXPress" of button 1 of group 1 of rowGroup
		try
			perform action "AXScrollToVisible" of rowGroup
		end try
	end tell
	if wantedSub is not "-" then my openSub(rowGroup, wantedSub)
	if alreadyOpen then return "ALREADY_OPEN"
	return "OK"
end pressRow

-- Expands a subsection of the open tool (button AdvancedSlider.NSButton.<name>) unless it is already
-- open, and scrolls so the whole subsection is in view. A closed subsection is one header tall
-- (~36 pt) up to the next header; an open one is taller.
on openSub(rowGroup, subName)
	set wantedId to "AdvancedSlider.NSButton." & subName
	tell application "System Events"
		repeat 10 times
			set ids to {}
			try
				set ids to value of attribute "AXIdentifier" of buttons of rowGroup
			end try
			set k to 0
			repeat with n from 1 to count of ids
				if item n of ids is wantedId then set k to n
			end repeat
			if k > 0 then
				set subButton to button k of rowGroup
				-- the next subsection button, if any
				set nextButton to missing value
				repeat with n from k + 1 to count of ids
					if (item n of ids) starts with "AdvancedSlider.NSButton." then
						set nextButton to button n of rowGroup
						exit repeat
					end if
				end repeat
				set y1 to item 2 of (position of subButton as list)
				if nextButton is not missing value then
					set y2 to item 2 of (position of nextButton as list)
				else
					set y2 to (item 2 of (position of rowGroup as list)) + (item 2 of (size of rowGroup as list))
				end if
				if y2 - y1 < 60 then
					perform action "AXPress" of subButton
					delay 0.3
				end if
				my revealRange(rowGroup, subButton, nextButton)
				return true
			end if
			delay 0.15 -- the tool is still laying out its controls
		end repeat
	end tell
	return false
end openSub

-- Scrolls the tools list so the subsection (from its header to the next header, or to the end of the
-- tool) is in view; if it is taller than the list, its header goes to the top. AXScrollToVisible
-- doesn't move the list for controls inside a tool, so this sets the list's scroll bar directly.
on revealRange(rowGroup, subButton, nextButton)
	tell application "System Events"
		try
			set theList to value of attribute "AXParent" of (value of attribute "AXParent" of rowGroup)
			set sa to value of attribute "AXParent" of theList
			set ly to item 2 of (position of theList as list)
			set lh to item 2 of (size of theList as list)
			set sh to item 2 of (size of sa as list)
			if lh ≤ sh then return
			set topY to (item 2 of (position of subButton as list)) - ly - 12
			if nextButton is not missing value then
				set bottomY to (item 2 of (position of nextButton as list)) - ly + 48
			else
				set bottomY to (item 2 of (position of rowGroup as list)) + (item 2 of (size of rowGroup as list)) - ly
			end if
			set scrollY to bottomY - sh
			if scrollY > topY then set scrollY to topY
			if scrollY < 0 then set scrollY to 0
			set frac to scrollY / (lh - sh)
			if frac > 1 then set frac to 1
			set value of scroll bar 1 of sa to frac
		end try
	end tell
end revealRange

on pressHeader(sec)
	tell application "System Events"
		try
			perform action "AXPress" of button 1 of group 1 of sec
		end try
	end tell
end pressHeader

-- ===== Extra =====

-- Generative tools are titled buttons; the rest are groups with a label and a full-width button.
on openExtra(win, labels)
	set saList to my showExtraPanel(win)
	if saList is missing value then return "NO_PANEL"
	tell application "System Events"
		repeat with sa in saList
			-- Generative tools: titled buttons
			set titles to {}
			try
				set titles to title of buttons of sa
			end try
			repeat with k from 1 to count of titles
				if labels contains (item k of titles) then
					perform action "AXPress" of button k of sa
					return "OK"
				end if
			end repeat
			-- the rest: groups with a label and a full-width button
			set names to {}
			try
				set names to value of static text 1 of groups of sa
			on error
				repeat with g in (groups of sa)
					set v to ""
					try
						set v to value of static text 1 of g
					end try
					set end of names to v
				end repeat
			end try
			repeat with k from 1 to count of names
				if labels contains (item k of names) then
					set g to group k of sa
					try
						perform action "AXScrollToVisible" of g
					end try
					-- collapsed rows are ~46 px tall; an open tool is much taller and pressing would close it
					if (item 2 of (size of g as list)) > 80 then return "ALREADY_OPEN"
					perform action "AXPress" of button 1 of g
					return "OK"
				end if
			end repeat
		end repeat
	end tell
	return "NOT_FOUND"
end openExtra

-- The Extra panel has no identifier; recognise it by its section titles' identifier.
on extraAreas(win)
	set found to {}
	tell application "System Events"
		repeat with sa in (scroll areas of win)
			try
				if (value of attribute "AXIdentifier" of static texts of sa) contains "MPInstrumentInfoViewControllerFileName" then set end of found to contents of sa
			end try
		end repeat
	end tell
	if (count of found) = 0 then return missing value
	return found
end extraAreas

on showExtraPanel(win)
	set found to my extraAreas(win)
	if found is not missing value then return found
	set tabButton to my findButton(win, "NavigationPanel.Tab.Extra", "sidebar")
	if tabButton is missing value then return missing value
	tell application "System Events" to perform action "AXPress" of tabButton
	repeat 20 times
		delay 0.15
		set found to my extraAreas(win)
		if found is not missing value then return found
	end repeat
	return missing value
end showExtraPanel
`;

export async function openTool(target: ToolTarget): Promise<OpenToolResult> {
  const args =
    target.kind === "tool"
      ? [target.kind, target.axId, target.headerId, target.section, target.sub ?? "-", ...target.labels]
      : [target.kind, "-", "-", "-", "-", ...target.labels];
  const result = await runScript(SCRIPT, args);
  return result.trim() as OpenToolResult;
}

export type MenuResult = "OK" | "ALREADY" | "DISABLED" | "NOT_FOUND" | "NO_APP";

/**
 * select     – View items: leave a checked item alone (AI Assistant etc. are toggles).
 * click      – bring Luminar to the front and click.
 * background – click without activating Luminar (items that only open the browser).
 */
export type MenuMode = "select" | "click" | "background";

// Menu bar position of each identifier prefix in Luminar 1.29.1 (Apple menu = 1). Tried first; the
// whole menu bar is scanned only if the item isn't there (≈35 ms vs ≈155 ms).
const MENU_INDEX: Record<string, number> = { "Main.LuminarNeo": 2, "Main.View": 6, "Main.Account": 7, "Main.Help": 9 };

// Clicks a Luminar menu item by its AXIdentifier (e.g. Main.View.Edit, Main.Account.UpgradePlan).
const MENU_SCRIPT = `
property bundleId : "${LUMINAR_BUNDLE_ID}"

on run argv
	set itemId to item 1 of argv
	set mode to item 2 of argv
	set hint to (item 3 of argv) as integer
	if mode is not "background" then tell application id bundleId to activate
	set p to missing value
	repeat 120 times
		set p to my findProc()
		if p is not missing value then
			tell application "System Events" to if (count of windows of p) > 0 then exit repeat
		end if
		delay 0.25
	end repeat
	if p is missing value then return "NO_APP"
	tell application "System Events"
		if mode is not "background" then set frontmost of p to true
		set mbis to menu bar items of menu bar 1 of p
	end tell
	set mi to missing value
	if hint > 0 and hint ≤ (count of mbis) then set mi to my findIn(item hint of mbis, itemId)
	if mi is missing value then
		repeat with mbi in mbis
			set mi to my findIn(mbi, itemId)
			if mi is not missing value then exit repeat
		end repeat
	end if
	if mi is missing value then return "NOT_FOUND"
	tell application "System Events"
		if mode is "select" then
			set markChar to missing value
			try
				set markChar to value of attribute "AXMenuItemMarkChar" of mi
			end try
			if markChar is not missing value and markChar is not "" then return "ALREADY"
		end if
		if not (enabled of mi) then return "DISABLED"
		click mi
	end tell
	return "OK"
end run

on findIn(mbi, itemId)
	tell application "System Events"
		try
			set m to menu 1 of mbi
			set ids to value of attribute "AXIdentifier" of menu items of m
			repeat with k from 1 to count of ids
				if item k of ids is itemId then return menu item k of m
			end repeat
		end try
	end tell
	return missing value
end findIn

on findProc()
	tell application "System Events"
		-- by name: one cheap reference ("Luminar 4" / "Luminar AI" are other names)
		try
			set p to application process "Luminar"
			if exists p then return p
		end try
		set procs to (application processes whose bundle identifier is bundleId)
		if (count of procs) > 0 then return item 1 of procs
	end tell
	return missing value
end findProc
`;

export async function clickMenu(itemId: string, mode: MenuMode = "click"): Promise<MenuResult> {
  const hint = MENU_INDEX[itemId.split(".").slice(0, 2).join(".")] ?? 0;
  return (await runScript(MENU_SCRIPT, [itemId, mode, String(hint)])) as MenuResult;
}

// ===== Discovery =====
//
// Reads which tools this Luminar actually has, straight from its panels. Read-only: no clicks, no
// activation, Luminar isn't launched. Tools: only when Edit → Tools is on screen. Extra: only when
// Edit → Extra is on screen. Collapsed sections are invisible to accessibility, so their tools can't
// be seen; AXRowCount tells how many sections that is.
//
// Output, one per line, fields separated by tabs:
//   S <section title>            a visible section of the Tools panel ("" for the ungrouped top list)
//   T <section> <button id> <label>
//   C <number of collapsed sections>
//   X <label>                    a tool in the Extra panel
const DISCOVER_SCRIPT = `
property bundleId : "${LUMINAR_BUNDLE_ID}"

on run
	set out to {}
	tell application "System Events"
		set p to missing value
		try
			set p to application process "Luminar"
			if not (exists p) then set p to missing value
		end try
		if p is missing value then
			set procs to (application processes whose bundle identifier is bundleId)
			if (count of procs) = 0 then return "NO_APP"
			set p to item 1 of procs
		end if
		set win to missing value
		try
			set win to first window of p whose subrole is "AXStandardWindow"
		end try
		if win is missing value then return "NO_WINDOW"
		set areas to scroll areas of win
		repeat with sa in areas
			set saId to ""
			try
				set saId to value of attribute "AXIdentifier" of sa
			end try
			if saId is "NSCollectionView.NotGroupedEditList" then
				set end of out to "S" & tab & ""
				repeat with sec in (lists of list 1 of sa)
					set out to out & my sectionRows(sec, "", 1)
				end repeat
			else if saId is "NSCollectionView.GroupedEditList" then
				try
					set rowCount to value of attribute "AXRowCount" of list 1 of sa
					set end of out to "C" & tab & ((rowCount - (count of lists of list 1 of sa)) as text)
				end try
				repeat with sec in (lists of list 1 of sa)
					set secTitle to ""
					try
						set secTitle to title of button 1 of group 1 of sec
					end try
					set end of out to "S" & tab & secTitle
					set out to out & my sectionRows(sec, secTitle, 2)
				end repeat
			else
				-- Extra panel: titled generative buttons + one-label groups
				set isExtra to false
				try
					set isExtra to (value of attribute "AXIdentifier" of static texts of sa) contains "MPInstrumentInfoViewControllerFileName"
				end try
				if isExtra then
					try
						repeat with t in (title of buttons of sa)
							if t is not missing value and t is not "" then set end of out to "X" & tab & t
						end repeat
					end try
					repeat with g in (groups of sa)
						try
							if (count of static texts of g) is 1 and (count of buttons of g) > 0 then set end of out to "X" & tab & (value of static text 1 of g)
						end try
					end repeat
				end if
			end if
		end repeat
	end tell
	set AppleScript's text item delimiters to linefeed
	return out as text
end run

-- Row headers of a section from row startRow on (2 skips the section title row): button id + label,
-- two Apple Events per section.
on sectionRows(sec, secTitle, startRow)
	set found to {}
	tell application "System Events"
		try
			set ids to value of attribute "AXIdentifier" of button 1 of group 1 of (groups startRow thru -1 of sec)
			set labels to value of static text 1 of group 1 of (groups startRow thru -1 of sec)
			repeat with k from 1 to count of ids
				set end of found to "T" & tab & secTitle & tab & (item k of ids) & tab & (item k of labels)
			end repeat
		end try
	end tell
	return found
end sectionRows
`;

export type Discovery = {
  /** Luminar version the data was read from */
  version: string;
  /** null when the Tools panel wasn't on screen */
  tools: { section: string; ax: string; label: string }[] | null;
  /** visible sections of the Tools panel, in order ("" = the ungrouped top list) */
  sections: string[];
  /** sections hidden because they are collapsed */
  collapsed: number;
  /** null when the Extra panel wasn't on screen */
  extra: string[] | null;
};

export async function discover(): Promise<Omit<Discovery, "version"> | null> {
  const out = await runScript(DISCOVER_SCRIPT, [], 20_000);
  if (out === "NO_APP" || out === "NO_WINDOW") return null;
  const result: Omit<Discovery, "version"> = { tools: null, sections: [], collapsed: 0, extra: null };
  for (const line of out.split("\n")) {
    const [kind, ...f] = line.split("\t");
    if (kind === "S") result.sections.push(f[0] ?? "");
    if (kind === "C") result.collapsed = Number(f[0]) || 0;
    if (kind === "T" && f[1]?.startsWith("EditExpandButton_")) {
      (result.tools ??= []).push({
        section: f[0] ?? "",
        ax: f[1].slice("EditExpandButton_".length),
        label: f[2] ?? "",
      });
    }
    if (kind === "X" && f[0]) (result.extra ??= []).push(f[0]);
  }
  return result;
}

/** CFBundleShortVersionString of the installed Luminar, or "" */
export async function luminarVersion(): Promise<string> {
  try {
    const { stdout } = await run("/usr/bin/defaults", [
      "read",
      `${LUMINAR_APP_PATH}/Contents/Info`,
      "CFBundleShortVersionString",
    ]);
    return stdout.trim();
  } catch {
    return "";
  }
}

export function isAccessibilityError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /assistive access|not allowed to send keystrokes|-1719|-25211|-1743|not authori[sz]ed/i.test(message);
}
