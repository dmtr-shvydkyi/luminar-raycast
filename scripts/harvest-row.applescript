-- Reads the controls of the tool that is open in Luminar's Tools panel, subsection by subsection.
-- Collapsed subsections (AdvancedSlider.NSButton.<Name>) are expanded to read them, then collapsed back.
-- Output lines: <subsection or "">\t<control label>
on run
	tell application "System Events"
		set win to first window of application process "Luminar" whose subrole is "AXStandardWindow"
		set theRow to missing value
		repeat with sa in scroll areas of win
			set saId to ""
			try
				set saId to value of attribute "AXIdentifier" of sa
			end try
			if saId is in {"NSCollectionView.GroupedEditList", "NSCollectionView.NotGroupedEditList"} then
				repeat with sec in lists of list 1 of sa
					repeat with r in (groups of sec)
						try
							if (count of UI elements of r) > 1 then set theRow to contents of r
						end try
					end repeat
				end repeat
			end if
		end repeat
		if theRow is missing value then return "NO_OPEN_TOOL"
		-- expand collapsed subsections
		set toRestore to {}
		set kids to UI elements of theRow
		set subIds to {}
		repeat with k from 1 to count of kids
			try
				set i to value of attribute "AXIdentifier" of item k of kids
				if i starts with "AdvancedSlider.NSButton." then
					set end of subIds to i
					set isOpen to false
					if k < (count of kids) then
						-- open: controls follow; closed: the next header's icon or the masking block follows
						set nextKid to item (k + 1) of kids
						set nextRole to role of nextKid
						set isOpen to nextRole is not "AXImage"
						if nextRole is "AXGroup" then
							try
								if value of attribute "AXIdentifier" of UI element 1 of nextKid is "MaskingSectionAddMaskButton" then set isOpen to false
							end try
						end if
					end if
					if not isOpen then set end of toRestore to i
				end if
			end try
		end repeat
		repeat with i in toRestore
			repeat with c in (buttons of theRow)
				try
					if value of attribute "AXIdentifier" of c is (contents of i) then
						perform action "AXPress" of c
						exit repeat
					end if
				end try
			end repeat
			delay 0.35
		end repeat
		-- read everything in order
		set out to {}
		set curSub to ""
		set subNames to {}
		repeat with i in subIds
			set end of subNames to text 25 thru -1 of i
		end repeat
		repeat with kid in (UI elements of theRow)
			set r to role of kid
			set i to ""
			try
				set i to value of attribute "AXIdentifier" of kid
			end try
			set labels to {}
			if i starts with "AdvancedSlider.NSButton." then
				set curSub to text 25 thru -1 of i
			else if i starts with "Luminar.AdjustListHeaderView" or i starts with "EditHeaderView" or i is "MaskingSectionAddMaskButton" then
				-- tool header / masking
			else if r is "AXSlider" then
				try
					set labels to value of static texts of group 1 of kid
				end try
			else if r is "AXStaticText" then
				try
					set labels to {value of kid}
				end try
			else if r is in {"AXCheckBox", "AXPopUpButton", "AXRadioButton", "AXButton", "AXMenuButton"} then
				try
					set labels to {title of kid}
				end try
			else if r is "AXGroup" then
				try
					repeat with e in (entire contents of kid)
						try
							set er to role of e
							if er is "AXStaticText" then
								set ei to ""
								try
									set ei to value of attribute "AXIdentifier" of e
								end try
								if ei does not start with "Value." then set end of labels to value of e
							else if er is in {"AXCheckBox", "AXPopUpButton", "AXRadioButton", "AXButton"} then
								set end of labels to title of e
							end if
						end try
					end repeat
				end try
			end if
			repeat with lbl in labels
				set lbl to contents of lbl
				if lbl is not missing value and lbl is not "" and subNames does not contain lbl then set end of out to curSub & tab & lbl
			end repeat
		end repeat
		-- collapse back what we expanded
		repeat with i in toRestore
			repeat with c in (buttons of theRow)
				try
					if value of attribute "AXIdentifier" of c is (contents of i) then
						perform action "AXPress" of c
						exit repeat
					end if
				end try
			end repeat
			delay 0.2
		end repeat
	end tell
	set AppleScript's text item delimiters to linefeed
	return out as text
end run
