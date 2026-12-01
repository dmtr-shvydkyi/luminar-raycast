-- Dumps Luminar's accessibility tree so we can see how tools are exposed.
-- Run: osascript scripts/dump-ax.applescript > ax-dump.txt
property bundleId : "com.skylum.luminarneo"
property maxDepth : 30
property maxChildren : 400
property dumpLines : {}

on run
	set dumpLines to {}
	tell application "System Events"
		set p to first application process whose bundle identifier is bundleId
		set end of dumpLines to "process: " & (name of p)
		set ws to windows of p
		set end of dumpLines to "windows: " & (count of ws)
		repeat with k from 1 to count of ws
			set w to item k of ws
			set sr to ""
			try
				set sr to subrole of w as text
			end try
			set end of dumpLines to "## window " & k & " | name=" & my s(name of w) & " | subrole=" & sr & " | pos=" & my s(position of w) & " | size=" & my s(size of w) & " | children=" & (count of UI elements of w)
		end repeat
		repeat with k from 1 to count of ws
			set end of dumpLines to ""
			set end of dumpLines to "######## TREE window " & k
			my dump(item k of ws, 0)
		end repeat
		set end of dumpLines to ""
		set end of dumpLines to "######## MENU BAR"
		repeat with mbi in (menu bar items of menu bar 1 of p)
			try
				set itemNames to name of menu items of menu 1 of mbi
				set AppleScript's text item delimiters to " | "
				set end of dumpLines to "[" & (name of mbi) & "] " & (itemNames as text)
				set AppleScript's text item delimiters to ""
			end try
		end repeat
	end tell
	set AppleScript's text item delimiters to linefeed
	return dumpLines as text
end run

on dump(node, depth)
	if depth > maxDepth then return
	tell application "System Events"
		set kids to {}
		try
			set kids to UI elements of node
		end try
		set n to count of kids
		if n = 0 then return
		set pad to ""
		repeat depth times
			set pad to pad & "  "
		end repeat
		if n > maxChildren then
			set end of dumpLines to pad & "… " & n & " children skipped"
			return
		end if
		set rs to my bulk(node, "role", n)
		set ns to my bulk(node, "name", n)
		set vs to my bulk(node, "value", n)
		set ds to my bulk(node, "description", n)
		set ps to my bulk(node, "position", n)
		repeat with i from 1 to n
			set end of dumpLines to pad & my s(item i of rs) & " | name=" & my s(item i of ns) & " | value=" & my s(item i of vs) & " | desc=" & my s(item i of ds) & " | pos=" & my s(item i of ps)
			my dump(item i of kids, depth + 1)
		end repeat
	end tell
end dump

on bulk(node, propName, n)
	tell application "System Events"
		try
			if propName is "role" then
				set r to role of UI elements of node
			else if propName is "name" then
				set r to name of UI elements of node
			else if propName is "value" then
				set r to value of UI elements of node
			else if propName is "description" then
				set r to description of UI elements of node
			else
				set r to position of UI elements of node
			end if
			if (count of r) = n then return r
		end try
	end tell
	set blank to {}
	repeat n times
		set end of blank to missing value
	end repeat
	return blank
end bulk

on s(v)
	if v is missing value then return "-"
	try
		set AppleScript's text item delimiters to ","
		set t to v as text
		set AppleScript's text item delimiters to ""
		if (length of t) > 80 then set t to (text 1 thru 80 of t) & "…"
		return t
	on error
		return "?"
	end try
end s
