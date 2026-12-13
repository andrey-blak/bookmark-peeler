# Tests

## Automated tests

```bash
scripts/test.sh
```

They run with the project-local Node (see [development.md](development.md)) and use Node's built-in runner.
The tests are in `tests/unit/`, one file per module:

- `src/core/`: query parsing, scope matching, actions, the cleaning engine, the stored schema and its validation.
- `src/background/`: what happens when a bookmark is created or edited (including the guard against the add-on's own writes) and the bulk changes, with a fake browser.
- `src/storage/` has the store, tested with two storage areas in memory.
- `src/options/`: the logic of the rule list and of selecting several rules, the rule editor, the "Try it" panel, import and export, the presets, and the scan and undo of "Clean existing bookmarks", without DOM.
- The texts: `src/strings.js` has every key the code asks for and no unused one, and the forms of a plural take the same values.
- The manifest: permissions, background page, options page and icons.

Not covered by them: the pages as drawn in Firefox (layout, focus, drag and drop, dialogs) and the real bookmark events.
Those are checked by the manual tests below.

## Manual tests

Load the add-on first, as described in [development.md](development.md#trying-the-add-on-in-firefox).
Repeat the tests after a change in the area they cover.
A temporary add-on, and its stored rules, are gone after Firefox restarts.

Several tests put rules into storage from the add-on's own console (in `about:debugging#/runtime/this-firefox` click "Inspect" next to Bookmark Peeler).
The settings live in `storage.sync` and the rules in `storage.local`, see [storage.md](storage.md).
Paste this helper into the console once; it replaces all rules with the ones you give it:

```js
async function seed(rules, settings = { cleanOnEdit: false }) {
  await browser.storage.sync.set({ schemaVersion: 1, settings });
  await browser.storage.local.set({
    schemaVersion: 1,
    rules: rules.map((r, i) => ({ id: "r" + i, ...r }))
  });
}
```

### Background wiring

The unit tests cover the logic with a fake browser; this checks it in Firefox.
To try this without the editor, put a rule into storage from the add-on's own console:

1. In `about:debugging#/runtime/this-firefox` click "Inspect" next to Bookmark Peeler and open the Console, and paste the `seed` helper from above.
2. Run:

   ```js
   await seed([{
     scope: { type: "host", hosts: ["example.com"] },
     actions: [{ type: "remove", parameter: "pp" }]
   }])
   ```

3. Bookmark `https://www.example.com/video?v=Hn4xT9sBq2L&pp=qvRtLd8aWk%3D%3D` in each of these ways:
   - Ctrl+D, and the star button in the address bar.
   - Dragging the page icon from the address bar onto the bookmarks toolbar.
   - Dragging a link to that URL onto the bookmarks toolbar, and onto a folder in the Library window.
   - "Bookmark All Tabs".
4. Open the Library (Ctrl+Shift+O), select each bookmark and check its Location: `pp` must be gone and `v=Hn4xT9sBq2L` must stay.
5. Errors, if any, show in the add-on's Console as `Bookmark Peeler: ...`.

### Main page: the rule list

The icons (chevrons, trash, gear, plus, drop-down arrow) are black in a light theme and white in a dark one, like the text next to them.

To get several rules quickly, put them into storage from the add-on's console with the `seed` helper (the editor can add them too, see the next section):

```js
await seed([
  { name: "Tracking parameters", scope: { type: "all" }, actions: [{ type: "remove", parameter: "utm_*" }] },
  { name: "Example", scope: { type: "host", host: "example.com", path: "/video" }, actions: [{ type: "remove", parameter: "pp" }] },
  { name: "Has an error", scope: { type: "host", hosts: [""] }, actions: [{ type: "remove", parameter: "x" }] },
  { name: "Switched off", enabled: false, scope: { type: "host", hosts: ["example.org"], subdomains: false }, actions: [] },
  { scope: { type: "host", hosts: ["news.example.com"] }, actions: [{ type: "remove", parameter: "ref" }] }
])
```

Reload the main page after seeding.

Click the toolbar button: the main page must open in its own tab. Then check:

1. The list shows the five rules. The rule without a name is titled with its domain. "Has an error" has a red mark and "Switched off" a yellow one; hovering a mark shows the reason.
2. The switch of a rule saves at once: reload the page, the state stays.
3. Click a rule: it is highlighted. Up and Down select the previous and next rule, and stop at the ends. Ctrl+Up and Ctrl+Down move the selected rule and keep the focus on it. Reload: the order stays.
4. Drag a rule by its handle (or anywhere on the row) between two others: a line shows where it lands. Reload: the order stays.
5. Delete a rule with its trash button (small and grey, red on hover, with a "Delete rule" tooltip): an Undo message appears for a few seconds, and the next rule is selected. Undo puts the rule back at its old position; after the message goes away the rule stays deleted.
6. Open the main page in two tabs and change the list in one: the other tab follows.
7. Switch the system between light and dark: colours follow, and fonts are the system's.
8. Keyboard, with the focus on a rule (click it or use Up and Down):
   - Enter and Space switch the rule on or off, whether the focus is on its name or on its switch (Space on the switch must not toggle twice). On the trash button they delete instead.
   - Delete deletes the rule and moves the focus to the next one.
   - Ctrl+Z, while the Undo message is visible, restores the last deleted rule at its old position and focuses it. After the message has gone, Ctrl+Z does nothing.
9. The page does not print the shortcuts anywhere.

The shortcuts, for reference: Up and Down select a rule, Ctrl+Up and Ctrl+Down move it, Delete deletes it, Enter and Space switch it on or off, Ctrl+Z undoes the last delete, `[` collapses or expands the list.

### Main page: the rule editor

Start with the rules from the previous section, or an empty list.

1. Add rule: the editor opens with an empty Name, Scope "Domain" and an empty "Domains, one per line" box showing the `example.com` placeholder. The list gets an italic "New rule" row. No error or warning is visible yet, as long as the Try it URL field is empty.
2. Type `example.com` in the Domains box: the row gets a • (unsaved changes). Open the "Add action…" menu: it offers only "Remove parameter", "Replace" and "Keep only these parameters", and nothing that does nothing. Choose the replace action: a card appears with the focus in the Find box of "Parameter name", and no message yet.
3. Fill in Find `^visibility$` under "Parameter name", leave "Replace with" unticked there, and under "Parameter value" Find `^public$` and, with "Replace with" ticked, `private`. Then type `(` in the Find box of the value: a red message about the regular expression appears under it, the field is outlined, and the line next to Save says "1 error. The rule isn't applied until the error is fixed." Fix the pattern.
4. Untick "Replace with" under "Parameter value": a warning "Nothing is replaced..." appears; tick it again: the replacement field is enabled and empty.
5. Press Save (and, in another rule, Ctrl+S while typing in a field: Firefox's "Save page" must not open). The row gets the name, or the domains when the name is empty, the • goes, and "Saved." is shown. Reload the page: the rule is there and opens with the same values.
6. With a saved rule open, change a field and press Revert: the stored values come back. On a new rule, Revert clears the form.
7. Scope: "All sites" hides the domain fields, Include subdomains and Path; going back to "Domain" brings the domains back; "Domain + path" shows Path and a hint about `*` and `**`. Enter `/new` and save.
8. Add a "Remove parameter" action with `utm_*`, then delete it with its trash button; the focus moves to the Add action menu. Delete an action that is not the last one: the actions after it move up and keep their values.
9. Unsaved changes: change a field of a rule, then click another rule. A dialog offers Save, Discard and Cancel. Cancel (or Esc) stays; Discard switches and drops the changes; Save stores them and then switches. The same happens for Add rule and Duplicate, and with Up and Down in the list.
10. Duplicate: a new unsaved row appears, the Name is "<name> copy" (empty when the rule had none), and the scope and actions are the same. Changing the copy does not change the original.
11. With unsaved changes, reload the page or close the tab: Firefox asks for confirmation.
12. Delete the open rule from the list: the next rule opens in the editor (or the editor empties when it was the last). Ctrl+Z brings it back.
13. Switch a rule off in the list while it is open in the editor, then Save an edit: the rule stays off.
14. Open the page in two tabs: save a change in one; the other tab, if it has no unsaved changes, shows it.
15. Messages on opening a stored rule: a rule without actions shows "This rule has no actions, so it does nothing." under "Actions" as soon as it is opened. Save a new rule without actions, select another rule and come back: the warning is still there. "Has an error" shows "Enter a domain." under the Domains box at once. After changing a field of a stored rule and pressing Revert, the messages are still shown. A new rule shows no message until you type in it.
16. Domain and path fields: the Path placeholder is `video` and its hint shows `albums/*` and `a/**`, with no leading slash. Typing `*.example.com` in Domain (with "Domain + path") shows "Wildcards aren't supported in the domain. Tick “Include subdomains” to cover subdomains." A path without the leading slash (`new`) still matches `/new`.
17. End to end: create "Remove pp" for `example.com`, action Remove parameter `pp`, and Save. Bookmark an example.com URL with `&pp=...`: the saved bookmark has no `pp`.
18. A stored rule that you have just opened has both greyed out. Change a field: both become active, and Ctrl+S saves. Change it back to what it was: both are greyed out again. Save: Save and Revert are greyed out, and "Saved." is shown. With Save greyed out, Ctrl+S does nothing, and the browser's own "Save page" dialog does not open either.
19. A new rule from Add rule, Duplicate or a preset has Save active at once, so a preset or a copy can be saved as it is. Revert is greyed out until you change something, and then clears the form. After Save, the rule is stored and both buttons are greyed out. Switching a rule on or off in the list does not make Save active.
20. A new rule that is not stored yet (from Add rule, Duplicate, a preset or the invitation) has a Cancel button the footer. Stored rules do not have it. Cancel on an untouched new rule closes the editor at once, and its row disappears from the list. Change something in the new rule and press Cancel: a dialog offers Save, Discard and Cancel. Discard closes the editor without storing anything, Save stores the rule and closes the editor, and Cancel in the dialog keeps the editor open. After closing, with no rules the invitation is shown, otherwise the usual "Select a rule to edit it, or add a new one." line, and nothing is selected in the list.

### Main page: "Try it"

Have a few rules, for example "Tracking" (all sites, remove `utm_*`) and the Example visibility rule from the editor test, and open one of them.
If the page looks unstyled or shows an old version after a change, reload the add-on in `about:debugging` and reload the page with Ctrl+Shift+R, so Firefox does not use a cached stylesheet.

1. "Try it" is at the bottom of the editor, above Save, with clear space above it. Before anything is typed it says "Paste a URL to see what the rule does." "All rules | Current rule" is on the same line as the heading "Try it", right after it, not at the right edge.
2. Paste `https://example.com/new?owner=me&visibility=public&utm_source=x`. With "All rules" selected (the default) the result is `https://example.com/new?owner=me&visibility=private`, with `visibility=private` in blue, the colour of the ↔ in "What changed", and not bold. The result is in its own lightly shaded box, with clear space between the URL field and the box.
3. "What changed (2)" is collapsed, below a divider line under the result. Open it: a blue ↔ and `Changed: visibility: public → private`, with the grey second line `Rule: Example visibility`, and a red ✕ and `Removed: utm_source=x`, with the second line `Rule: Tracking`. There is no coloured background. Reload the page: the list is collapsed again.
4. Choose "Current rule": the result keeps `utm_source=x`, only the open rule's change is listed, and the lines have no `Rule:` line.
5. The result follows what you type, in the URL field and in the rule's fields, without saving. Change the replacement to `internal`: the result changes at once, and Revert brings the old result back.
6. Open another rule in the list: the URL you typed is still in the URL field, and the result is for that rule. Choose "Current rule", then reload the page: the "Current rule" choice is kept.
7. Notes: test `https://example.net/new?visibility=public` with the Example rule: "This rule doesn't apply to this URL: the domain doesn't match." Give the rule a path `/settings` and test the Example URL: "...the path doesn't match." Put an invalid regex in a pattern: "This rule has errors, so it isn't applied." Switch the rule off in the list and use "All rules": "This rule is switched off in the list, so it isn't applied."
8. A URL that is not http or https (`example.com/new`, `ftp://...`) shows "Enter a full URL starting with http:// or https://." A URL with no matching parameters shows the URL and "No changes."
9. With "All rules" selected, switch the open rule off with its switch in the list: "This rule is switched off in the list, so it isn't applied." appears at once, and the result shows the URL unchanged. Switch it on: the note disappears and the result shows the rule's changes, without reopening the rule or touching the URL field.

### Main page: the collapsible rule list

1. Collapse the list with the left chevron button next to the "Rules" heading: it becomes a narrow strip with one square per rule showing its initial, with the right chevron at the top to expand and a plus button for Add rule below it. The two buttons have the same height, and the chevron stays in the top right corner of the list in both states. The selected rule is highlighted, a rule with an error has a red border, and clicking a square opens that rule. Reload: it stays collapsed.
2. Press `[` with the focus on a rule or on the page: the list expands again. Typing `[` in a text field (for example in a regex) must not collapse it.
3. In the collapsed list, Up and Down, Ctrl+Up and Ctrl+Down, Delete, Enter and Space still work on the focused square.

### Main page: Import, Export and Presets

Have two or three rules, for example "Tracking parameters" and the Example visibility rule, and one rule with an error.

1. The header has Presets, Import… and Export buttons on the right, and the rule list has no import or export buttons.
2. Export: a dialog has the checkboxes "Rules" and "Settings", both ticked, and the buttons Export and Cancel. Export downloads `bookmark-peeler.json`. Open it: it holds `schemaVersion`, `settings` and all the rules, indented. With only "Rules" ticked the file is `bookmark-peeler-rules.json` and has no `settings`; with only "Settings" it is `bookmark-peeler-settings.json` and has no `rules`. With neither ticked, Export is disabled. Cancel, or Esc, downloads nothing.
3. Import…: the file chooser shows JSON files by default. Choose the file with both parts: a dialog says how many rules it holds and that it has settings, how many rules have errors, and how many already exist. It has the checkboxes "Settings" and "Rules", both ticked. Under "Rules" are the choices "Replace my rules" and "Add to my rules" (chosen).
4. Import with "Add to my rules" and "Settings" unticked: the imported rules are appended, the existing ones stay, and none has the id of another (open the exported file and the stored data to compare if you wish). The settings stay as they were. An Undo message "Imported N rules." appears; Undo (or Ctrl+Z) removes the added rules again.
5. Change a setting and the Excluded sites list, then import the file with "Replace my rules" and "Settings" ticked: the rules and the settings, the excluded sites included, are those of the file. The message says "Imported N rules and the settings.", and Undo brings back the previous rules and the previous settings.
6. Untick "Rules": the choices Replace and Add disappear, and the settings are imported alone. With both unticked, Import is disabled. A file made with only "Rules" has no "Settings" checkbox. A file made with only "Settings" shows no dialog: the settings are replaced at once with the message "Imported the settings.", and Undo brings the old ones back.
7. Cancel, or Esc, in the dialog imports nothing. With unsaved changes in the editor, choosing Import asks Save, Discard or Cancel first.
8. Files that must be refused, each with a short message at the bottom of the page that disappears by itself after a few seconds, nothing left above the list, and no change: a text file, a file with `{ broken`, a JSON file such as `[]` or `{}` or `{"schemaVersion": 1}`, and a file with `"schemaVersion": 2`.
9. A file saved by an earlier version, with `schemaVersion`, `settings` and `rules`, imports like the file with both parts.
10. Presets opens a menu with "Tracking parameters", "YouTube share parameters" and "Emoji in names", each with a one-line description. It closes with Esc and with a click elsewhere. Choosing one opens it in the editor as a new unsaved rule, named like the preset, with its actions; Save stores it. With unsaved changes in the editor, the usual Save, Discard or Cancel prompt appears.
11. Try the tracking preset in "Try it" with `https://example.com/?a=1&utm_source=x&fbclid=y`: the result is `https://example.com/?a=1`.

### Clean when edited

1. In the add-on's console, switch the setting on and add the Example rule from "Background wiring":
   `await seed([{ scope: { type: "host", hosts: ["example.com"] }, actions: [{ type: "remove", parameter: "pp" }] }], { cleanOnEdit: true })`
2. Make a bookmark of any other page. Open its Properties (Library, or right-click, Edit Bookmark…), and set its Location to `https://www.example.com/video?v=Hn4xT9sBq2L&pp=qvRtLd8aWk%3D%3D`. After saving, the Location shows no `pp`.
3. Change only the title of a bookmark that has such an URL: the URL is not touched (only what was edited is cleaned).
4. Switch the setting off (`cleanOnEdit: false`) and repeat step 2: the URL keeps its `pp`.
5. No loop: switch the setting on, make a rule that changes its own output (all sites, Replace, Value pattern `$`, replacement `x`), and edit a bookmark's URL to `https://example.com/?a=1`. The URL ends as `https://example.com/?a=1x`, once, not `1xxxx…`, and the Library does not flicker.

### Emoji in names

Save the "Emoji in names" preset.

1. Bookmark a page whose title has an emoji: the saved name has no emoji and no leftover spaces. Symbols such as `★` or `→` stay.
2. Bookmark a page with the star button, and close the panel without editing the name: the name stays cleaned.
3. A bookmark named only with emoji keeps its name. A new folder with an emoji in its name keeps it.
4. With "Also clean a bookmark when its URL or name is edited" ticked, add an emoji to a bookmark's name: it is removed. Untick it and repeat: the emoji stays.
5. "Clean existing bookmarks…" lists the old and the new name. Clean, then Undo: the old names are back.
6. In "Try it", enter `https://example.com/` and the name `🔥 Example video`: the result shows "Name: Example video".

### Replace in name

Open a new rule with scope All sites and add the action "Replace in name".

1. The card has Find, "Replace with", and the checkboxes "Regular expression", "Case sensitive" and "Whole word", all unticked. With Find empty, Save shows "Enter the text to find."
2. Find `cat`, replace with `dog`. In "Try it", with `https://example.com/` and the name `Cat concat`, the name is `dog condog`. Tick "Case sensitive": `Cat condog`. Untick it and tick "Whole word": `dog concat`.
3. Tick "Regular expression": "Whole word" disappears, and comes back as it was when unticked. With it ticked, Find ` - YouTube$`, replacement empty: the name `Song - YouTube` becomes `Song`. Find `(`: an error about the regular expression is shown.
4. Save, run "Clean existing bookmarks…": the preview marks the replaced text in the old and the new name.

### Several domains

1. A rule with scope "Domain" has the box "Domains, one per line". Enter `example.com` and `example.org` and remove `utm_*`: in "Try it", `utm_source` is removed on both, and not on `example.net`. "Include subdomains" applies to both.
2. The list shows the domains separated by commas under the name, cut with an ellipsis when they do not fit. An unnamed rule has them as its title.
3. A bad line shows a message naming it; the same domain twice shows a warning.
4. Switch to "Domain + path": the Domain field has the first domain. Switch back to "Domain": both are there.

### Settings and "Clean existing bookmarks"

Have some bookmarks with tracking parameters (for example `https://example.com/?a=1&utm_source=x`) and the "Tracking parameters" preset saved.

1. The header has a Settings button with a gear icon before the word. It opens a panel in place of the editor, titled "Settings", without a back button; pressing the Settings button again, clicking a rule in the list, or Add rule goes back to the editor. The button looks pressed while the panel is open.
2. The checkbox "Also clean a bookmark when its URL or name is edited" is off by default. Tick it, reload the page: it stays ticked, and `await browser.storage.sync.get("settings")` shows `cleanOnEdit: true`. Untick it again.
3. "Clean existing bookmarks…" opens a dialog: first "Looking at your bookmarks…", then "N of M bookmarks would change." The changes are in a "Show the changes (N)" list that is open when the dialog appears (click its arrow to collapse it): each shows the title, and under it two columns, Before and After, with the old and the new URL. Parameters that were removed or rewritten are marked red in Before, and the new or rewritten ones green in After, in the text colour and not bold. A switch above the list, "Text colour" | "Background", changes how they are marked (the choice is remembered; it is there to compare the two). With more than 50 changes the list shows 50 and a "Show more… (K left)" button that adds the next 50.
4. Cancel (or Esc) changes nothing. With no matching bookmark the dialog says "No bookmark would change" and has only Close.
5. "Clean N bookmarks": a message "Cleaning…", then "Cleaned N bookmarks." with Undo. Check a few bookmarks in the Library: the tracking parameters are gone. Folders, separators and non-web bookmarks (for example `place:` queries) are untouched.
6. Undo, or Ctrl+Z while the message is shown: the old URLs are back. Clean again, wait until the message has gone, and open Settings: "Restore the last cleaned bookmarks" with "N bookmarks, until you close this page." Press it: they are restored, and the button goes away.
7. Clean, then edit one cleaned bookmark's URL by hand, then restore: that bookmark is left as you edited it, and the message says how many were left.
8. With "Also clean when edited" ticked, clean existing bookmarks with a rule that changes its own output (see "Clean when edited" step 5): each bookmark is changed once.
9. Reload the page after a clean: the "Restore" button is gone (it only lasts while the page is open).

### Main page: selecting several rules

Have six rules, A to F, in that order, some enabled and some switched off.

1. Click B, then Shift+click D: B, C and D are highlighted and the editor says "3 rules selected." Text in the list is not selected by Shift+click.
2. Ctrl+click F: it is added. Ctrl+click C: it is removed, leaving B, D and F. Ctrl+click D and F again until only B is left: the editor opens B. Ctrl+click B: nothing is selected, and the editor shows the usual invitation.
3. Click C, then Shift+Down twice: C, D and E are selected and the focus is on E. Shift+Up once: C and D. Shift+Up three more times: the selection crosses over C and grows upwards to A and B, and stops at the top. A plain Up or Down selects a single rule again.
4. With C, D and E selected: Ctrl+Up moves all three up by one, as a block, and the focus stays on the rule it was on. Ctrl+Down twice moves them down. At the top or the bottom of the list the block stops, and pressing again changes nothing.
5. With A and D selected (Ctrl+click): Ctrl+Up leaves A at the top and moves D up one place at a time until it is next to A; then nothing moves.
6. With rules selected, Delete removes them all. The next rule after the first deleted one is opened, and the message says "Deleted 3 rules." Undo, or Ctrl+Z, restores all of them at their old positions, including rules that were not next to each other.
7. With several rules selected, Enter or Space on the focused one gives all of them the opposite of its state: if it was on, all are switched off. Click the switch of one rule in the selection: only that rule changes.
8. The trash button of a selected rule deletes only that rule, and the switch of a row changes only that row. Dragging a rule that is not part of the selection moves only that rule.
9. With unsaved changes in the editor, Ctrl+click or Shift+click on another rule asks Save, Discard or Cancel. Cancel keeps the selection and the editor as they were.
10. In the collapsed list the same clicks and keys work on the squares.
11. Dragging several rules: select B and C (or B and E with Ctrl+click) and drag one of them over the list. All selected rules are shown as being dragged, and a line shows where they will land. Drop them between D and E: they land together in their order (B, C, or B, E). Dropping them on one of the selected rules, or on themselves, does nothing and shows no line. The selection stays after the drop. Reload: the order stays.

### Main page: reordering the actions of a rule

Open a rule with three actions, for example Remove `a`, Replace (Parameter `^b$` renamed to `c`), and Remove `c`, and put a URL such as `https://example.com/?a=1&b=2` in "Try it".

1. Each action card has a drag handle (⋮⋮), Move up (↑), Move down (↓) and a trash button in its header, after a collapse arrow. On the first card Move up is greyed out, and on the last card Move down is.
2. Press Move down on the first card: it goes to second place and the card keeps its fields. The focus stays on the Move down button of that card, now at its new place. The result in "Try it" changes at once, because actions run top to bottom. The row in the list shows the unsaved mark.
3. Move the last card up with its Move up button until it is first: when it reaches the end, the focus jumps to the other move button of that card, which is still enabled.
4. Ctrl+Alt+Up and Ctrl+Alt+Down with the focus in a field of a card move that card, and the focus and the text cursor stay in the same field. On the first card Ctrl+Alt+Up, and on the last Ctrl+Alt+Down, does nothing.
5. Drag a card by its handle over another: a line shows where it will land (above or below, by the half of the card you are over). Drop it: the cards are reordered. Dropping on the dragged card itself shows no line and changes nothing. Drag the whole card by a text field: nothing moves (only the handle drags).
6. Messages follow the card: give the card with the invalid regex an error, move it, and the red message and the outlined field are on the moved card, not on the card that took its place.
7. Revert brings the old order back; Save stores the new order, and after a reload the actions are in it.

### Main page: the empty rule list

1. With no rules, the right side shows the heading "No rules yet", the sentence "Bookmark Peeler cleans the URL of a bookmark when you save it, using rules you create.", and an Add rule button, and no Presets. The left side shows no rules, and the usual editor invitation ("Select a rule to edit it, or add a new one.") is not shown.
2. The same happens after you delete every rule: the invitation appears as soon as the last rule is gone. Undo (or Ctrl+Z) brings the rule back and the invitation goes away.
3. Add rule opens a new rule in the editor, and the invitation is gone. Save it: the list has one rule. Open a new rule again with Add rule and press Cancel: the editor closes and, with no rules, the invitation comes back.
4. The Settings button still shows the settings; going back shows the invitation again when there are still no rules. Import a file with rules: the invitation goes away.
6. With some rules in the list but none selected, the editor invitation ("Select a rule to edit it, or add a new one.") is shown, not the empty one.

### Where the data is stored

1. Add a rule in the main page and save it. In the add-on's console, `await browser.storage.local.get(null)` shows `schemaVersion` and `rules`, with the rule in it, and `await browser.storage.sync.get(null)` shows `schemaVersion` and `settings`, and no rules.
2. Change a rule and save: only `storage.local` is written. Tick "Also clean a bookmark when its URL or name is edited": only `storage.sync` is written.
3. This works with Firefox Sync switched off, and with "Add-ons" not selected in Firefox Sync settings: everything is stored and read as usual.
4. With two Firefox profiles signed in to the same account, "Add-ons" selected in Firefox Sync settings and the add-on loaded in both: change a setting in one profile and use "Sync Now". The setting changes in the other profile, and its main page, if open, shows it without a reload. The rules do not move.
5. Many rules are no problem: import a file with several hundred rules, each with its own `id`. They are all saved, and the page still works.
6. Settings that are too large are refused: paste about 500 different domains into "Excluded sites" in Settings and leave the box. A message says the settings are too large to be saved and to shorten the list of excluded sites. After a reload the box has the last saved list.
7. The main page and the background page read both areas: with rules in `storage.local` and a rule that removes `utm_*`, bookmark a page with `?utm_source=x` without opening the main page. The parameter is removed.
8. If the main page is open in two tabs, a change of a rule in one tab shows in the other.

### Rule names

1. The Name field in the editor stops accepting characters at 64. Pasting a longer text keeps the first 64 characters.
2. Delete a rule that has a 64-character name: the message at the bottom shows the first 40 characters of the name followed by "…", for example "Deleted “…”.", and not the whole name. A shorter name is shown in full.
3. Import a file in which a rule has a name of several hundred characters: the rule is imported and its name is cut to 64 characters. The same happens to such a name already in storage when the page loads.
4. In the list, a 64-character name is shown with an ellipsis where it does not fit, as before.

### Keep only these parameters

Open a rule and add the action from the Add action menu. Put `https://example.com/video?v=Hn4xT9sBq2L&si=abc&feature=share&utm_source=x` in "Try it".

1. The card is titled "Keep only these parameters" and has a text box and the hint "One per line. * = any characters", under the line "Removes all parameters not listed." Its header has the drag handle, the collapse arrow, ↑, ↓ and the trash button, like the other actions. The focus is in the text box.
2. Nothing is shown at first. Type `v` and press Enter, then type `t`: the result in "Try it" is `https://example.com/video?v=Hn4xT9sBq2L`, and "What changed" lists `si`, `feature` and `utm_source` as removed. Add the line `utm_*`: `utm_source=x` stays.
3. Blank lines and spaces around a name do not matter: add a blank line, and spaces before and after `v`. The result does not change, and the rule does not count as changed (Save stays inactive if that was all you changed).
4. An empty text box, or one with only blank lines, shows the error "Enter at least one parameter." once you have typed in it, and the rule is not applied. Remove all the text: the error is back and the rule shows the error mark in the list.
5. Parameters match like in Remove: `V` does not keep `v`; a parameter without a value (`?fbclid`) is kept by name; every occurrence of a repeated parameter is kept.
6. A URL with a stray `&&` (for example `https://example.com/p?a=1&&b=2` with `a` and `b` listed): the result is `https://example.com/p?a=1&b=2`.
7. Put the keep action first and a Replace action after it: the replace only works on the parameters that were kept. Move the cards with ↑ and ↓: the result changes with the order. Save, reload the page and open the rule: the list is as you typed it, without blank lines.
8. With the rule saved, bookmark `https://example.com/video?v=Hn4xT9sBq2L&si=abc&feature=share` for the domain: the bookmark keeps only `v`. "Clean existing bookmarks" previews the same change.

### Error messages of a new rule

Clear the Try it URL field (reload the page) and open a new rule with Add rule.

1. Add a Remove action and leave the parameter empty. It shows no error messages. Add a Replace aciton and leave it empty. Adding an action reveals the errors of the action above it, "Enter a parameter name.". Add a Keep action and type `v` in it. Now Remove action has error "Enter a pattern for the parameter or the value.".
2. Start with a fresh new rule and add one empty Remove action. Put `https://example.com/video?v=Hn4xT9sBq2L&si=abc` in "Try it": every message in the rule shows at once, including the empty Domains box ("Enter a domain.") and the empty Remove card, and the note "This rule has errors, so it isn't applied." now has red messages to point at. The line next to Save counts the errors.
3. Clear the URL: the messages stay. Then open another new rule with Add rule: its messages are hidden again. Fill in the Try it URL, then open another new rule with Add rule (the URL stays): its messages show at once, including those of an empty action you add. Clearing the URL in that rule does not hide them.

### Stray & signs in "What changed"

Use a rule with the action "Keep only these parameters" listing `a` and `b`, and put `https://example.com/p?a=1&&b=2&&&&&` in "Try it" with "Current rule" selected.

1. The result is `https://example.com/p?a=1&b=2`. "What changed (1)" lists one line, `✕ Removed: &`, and no empty lines. The count is 1 whether the URL has one stray `&` or five.
2. Add `c=3` to the URL: the list has two lines, `✕ Removed: &` and `✕ Removed: c=3`, and the count is 2.
3. Use a rule with a Remove action with the parameter `*` instead: with `https://example.com/p?a=1&&b=2&&`, the lines are `a=1`, `&` and `b=2`, with `&` where the first stray one was. A Remove with `utm_*` does not list `&`.
4. With "All rules" selected, the `&` line names the rule that removed it, like the other lines.

### Excluded sites

Have a rule that removes `utm_*` on all sites, and bookmarks on `example.com`, `www.example.com` and `example.org` that have `?utm_source=x`.

1. The Settings panel has a section "Excluded sites" with a text box, the label "Domains, one per line", the placeholder `example.com`, and the hint "The add-on does nothing on these sites. Subdomains are included."
2. Type `example.com` and click outside the text box. Reload the page: the text box still has `example.com`. Settings changes made in the console, `await browser.storage.sync.get("settings")`, show `excludedSites: ["example.com"]`.
3. Bookmark `https://example.com/p?utm_source=x`, and `https://www.example.com/p?utm_source=x`: both keep `utm_source`. Bookmark `https://example.org/p?utm_source=x`: it loses it.
4. With "Also clean a bookmark when its URL or name is edited" ticked, edit the Location of a bookmark to `https://example.com/p?utm_source=x`: it keeps `utm_source`. Edit it to `https://example.org/p?utm_source=x`: it is cleaned.
5. "Clean existing bookmarks…": the bookmarks on `example.com` and `www.example.com` are not in the list of changes, and the total of looked-at bookmarks still counts them.
6. Open a rule and put `https://example.com/p?utm_source=x` in "Try it" with "All rules" selected: the URL is unchanged, "What changed" is empty, and the note says "This site is in the Excluded sites list, so nothing would be cleaned." With "Current rule" selected: the URL is changed by the open rule, and the same note is shown. `https://www.example.com/p?utm_source=x` gives the same, and `https://example.org/p?utm_source=x` gives no such note.
7. Change the list in Settings and go back to a rule: the note appears or disappears at once for the URL in "Try it".
8. Blank lines and spaces around a domain are ignored, and the text box shows the list without them after you leave it. Type `*.example.com` or `example.com/path` or `example.com:8080`: a red message under the box names the entry and says what is wrong: "Wildcards aren't supported. Subdomains are included automatically." for the wildcard, and "Enter just the domain, without a path, port or spaces." for the others. Leave the box with a good entry in the list too, such as `example.org`: the good entries are saved, and the bad ones are not. After a reload the box has only the good ones.
9. Type `example.com` on two lines, or `Example.com` below `example.com`: a message under the box names the repeat and says "Already in the list.", on its own line in the list of messages and in order of the lines. The repeat is not an error: both lines stay in the box and in storage. A subdomain such as `www.example.com` below `example.com` is not reported. Uppercase works: `EXAMPLE.com` excludes `example.com`. A domain in non-ASCII letters excludes the matching site.
10. Export the rules, add a site to the list, and import the file with "Replace my rules": the list is back to what the file has. "Add to my rules" keeps the current list.
11. While typing in the text box, nothing else on the page changes it. If the page is open in two tabs, a change saved in one shows in the other once its text box is not focused.

### Excluded sites of a rule

Have a rule for all sites that removes `utm_*`, and bookmarks on `example.com`, `www.example.com` and `example.org` that have `?utm_source=x`.

1. In "Applies to", below the Scope, domain, Include subdomains and Path fields, there is a closed section "Excluded sites" with an arrow, for All sites, Domain and Domain + path. Open it: a text box labelled "Domains, one per line" with the placeholder `example.com`, and the hint "The rule does nothing on these sites. Subdomains are included." A rule that has excluded sites opens with the section already open; a rule without any opens it closed, and stays as the user left it while the rule is open. The text box has two lines when empty, and grows with its text.
2. Type `example.com`: the rule is now unsaved (the • mark, Save is active). Save and reload the page: the text box still has `example.com`.
3. Bookmark `https://example.com/p?utm_source=x` and `https://www.example.com/p?utm_source=x`: both keep `utm_source`. Bookmark `https://example.org/p?utm_source=x`: it loses it.
4. Put `https://example.com/p?utm_source=x` in "Try it": the URL is unchanged, "What changed" is empty, and the note says "This rule doesn't apply to this URL: the site is in its exceptions." This is the same with "All rules" and with "Current rule" selected. A URL on `example.org` is changed and has no such note.
5. Another rule without the exception still cleans `https://example.com/p?utm_source=x` when "All rules" is selected.
6. Change the scope to Domain `example.com` and put `shop.example.com` in the text box: `https://www.example.com/p?utm_source=x` is cleaned, and `https://shop.example.com/p?utm_source=x` and `https://a.shop.example.com/p?utm_source=x` are not. Switch the scope to All sites and back: the text box keeps its lines.
7. Blank lines and spaces around a domain are ignored, and do not make Save active on their own.
8. Type `*.example.com`, `example.com/path` or `example.com:8080` on a line: a red message under the text box names the entry and says what is wrong ("Wildcards aren't supported. Subdomains are included automatically." for the wildcard, "Enter just the domain, without a path, port or spaces." for the others), the text box is outlined, and the rule has the error mark in the list and is not applied: with Try it, the note says the rule has errors. Fix the line and the message goes away. Type the same domain on two lines: the text box is outlined as usual but the message is a warning, not an error: the list shows the warning mark and not the error mark, "1 warning." is next to Save, and the rule still applies.
9. Duplicate the rule: the copy has the same excluded sites. Export the rules and import the file: the excluded sites of the rule are there.

### Undo time

1. The Settings panel, in "Bookmarks" under the checkbox, has a number box between the words "Show Undo for" and "seconds", with 8 in it.
2. Delete a rule: the Undo message goes away after about 8 seconds.
3. Type `3` and click outside the box. Delete a rule: the message goes away after about 3 seconds. Reload the page: the box has 3. In the console, `await browser.storage.sync.get("settings")` shows `undoSeconds: 3`.
4. Type `0`, `61`, `2.5`, `abc` or nothing, and click outside the box: the box goes back to the last saved number, and nothing is stored.
5. `1` and `60` are accepted.
6. The time applies to the Undo message of an import and of "Clean existing bookmarks…" too.

### Header, rule list and Settings: look

1. In the header, "Presets" has a clear gap before its drop-down arrow, and "Settings" has a gear before it.
2. Each rule's switch shows the tooltip "Enable or disable this rule", whether it is on or off.
3. The rule list has the heading "Rules" with the left chevron at its right, and below it the "Add rule" button with a plus icon. Collapsing keeps the chevron in the top right corner and puts the plus below it, and nothing else moves.
4. The trash button of a rule is small and grey, and turns red, with a light red background, on hover and on keyboard focus.
5. In Settings, the Excluded sites box starts two lines high and cannot be made smaller than that. It grows while you type, up to ten lines, and then scrolls. It can still be resized by hand. With a long list saved, it has its full height when you open Settings.

### Rule editor: fields

1. "Applies to" is one column, each field with its label above it and the same space between all of them: Scope, the domain field, the checkbox "Include subdomains", and, for "Domain + path", Path with its hint. A message about a field appears right under that field.
2. The rule's Excluded sites box starts two lines high, cannot be made smaller, and grows with its text up to ten lines, then scrolls. It can be resized by hand. Open another rule and come back: a long list has its full height at once.
3. The Scope menu is only as wide as its text, not the whole width, and its text is as large as the text in the Name and domain boxes. The "Add action…" menu has the same text size.

### Action cards: look and collapsing

Use a rule with three actions: Remove `utm_*`, Replace (parameter name `visi` → `sivi`, value `public` → `private`), and Keep `list`, `v`.

1. Each card has a title, a grey line under it that describes the action ("Removes matching query parameters.", "Replaces matching parameter names or values.", "Removes all parameters not listed."), and its fields. The Remove card has the label "Parameter" above its box and the hint "* = any characters".
2. The Replace card has two groups, "Parameter name — Rename a parameter." and "Parameter value — Replace a value.". Each has "Find" and "Replace with" side by side with an arrow between them, both labels above their boxes; "Replace with" is the checkbox that enables its box. Below them are "Case sensitive" and the hint "Empty = any parameter. Supports regex. Use ^ and $ for exact matches."
3. The space is the same everywhere: 12px from a card's title to its first field, 4px from a label to its box, 12px between groups of fields, 8px between cards. The labels are above their boxes in every card.
4. Open the rule: with three actions every card is collapsed and shows its title and a one-line summary in monospace after it: `utm_*`, `name: visi → sivi; value: public → private`, `list, v`. A long summary is cut with an ellipsis. A rule with one action opens with its card expanded.
5. The arrow button at the left of the title expands and collapses a card (down arrow when collapsed, up arrow when expanded, with the tooltips "Expand" and "Collapse"). Clicking anywhere on a collapsed card, on its title, its summary or the empty space, expands it too; clicking an expanded card does nothing, and the buttons and the drag handle keep their own meaning. Expanding shows the line under the title and the fields; the focus stays on the button, and Space or Enter work on it.
6. ↑, ↓, drag and Ctrl+Alt+Up or Down move a collapsed card, and its collapsed state goes with it. Deleting a card keeps the others as they were. A new action from "Add action…" is expanded, and the others keep their state.
7. Expand a card, empty its Parameter and collapse it: the summary says `(empty)`, and a red "!" mark follows it, because a stored rule shows all its errors at once. Save the rule: the card with the error opens by itself.
8. Revert, and opening another rule, set the cards back to their starting state (collapsed with several actions).

### Texts

1. The pages look and read as before: header, rule list, editor, Settings, the dialogs, the messages at the bottom, the Presets menu. Nothing shows a key such as `rule.untitled` or a `{value}` in braces.
2. Change a text in `src/strings.js` (for example `"list.add"` to `"New rule"`), reload the add-on: both Add buttons and the tooltip show it. Change `"bookmarks"` to `{ one: "{count} link", other: "{count} links" }`: "Clean existing bookmarks…" and its messages say "link" and "links", with 1 as "1 link".
3. Put a rule with two errors and one warning in the editor: the line next to Save reads "2 errors and 1 warning. The rule isn't applied until the errors are fixed." With one error and no warning: "1 error. The rule isn't applied until the error is fixed."
