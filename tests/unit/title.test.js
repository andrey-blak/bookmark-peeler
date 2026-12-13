import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { removeEmoji, replaceInName } from "../../src/core/title.js";
import { cleanTitle } from "../../src/core/engine.js";
import { normalizeRule, validateRule } from "../../src/core/schema.js";
import { createSelfWrites } from "../../src/background/self-writes.js";
import { handleBookmarkCreated, handleBookmarkChanged, applyBookmarkChanges } from "../../src/background/handler.js";
import { planClean, cleanChanges, undoChanges, nameDiffSegments } from "../../src/options/bulk.js";
import { addAction, actionSummary } from "../../src/options/editor-model.js";
import { testRules } from "../../src/options/tester.js";

const rule = { id: "e", scope: { type: "all" }, actions: [{ type: "remove-emoji" }] };
const URL_ = "https://example.com/p";

describe("removeEmoji", () => {
  test("removes every kind of emoji", () => {
    for (const emoji of ["🔥", "✅", "❤️", "©️", "👍🏽", "☝🏽", "👨‍👩‍👧‍👦", "🏳️‍🌈", "❤️‍🔥", "🇺🇦", "🏴󠁧󠁢󠁳󠁣󠁴󠁿", "1️⃣", "#️⃣", "🔥🔥🔥"]) {
      assert.equal(removeEmoji(`a ${emoji} b`), "a b", emoji);
    }
  });

  test("keeps symbols, digits and text in any alphabet", () => {
    const text = "★ ✓ ✔ → ❤ © ® ™ # * 0123456789 ‼ Привет 漢字 ▶ ☺";
    assert.equal(removeEmoji(text), text);
  });

  test("tidies the spaces around removed emoji only", () => {
    assert.equal(removeEmoji("🔥 Title 🔥"), "Title");
    assert.equal(removeEmoji("a🔥b"), "ab");
    assert.equal(removeEmoji("a 🔥b"), "a b");
    assert.equal(removeEmoji("Wow 🔥!"), "Wow!");
    assert.equal(removeEmoji("a 🔥 ✨ b"), "a b");
    assert.equal(removeEmoji("two  spaces 🔥"), "two  spaces");
    assert.equal(removeEmoji("  no emoji  "), "  no emoji  ");
  });

  test("a name made only of emoji is kept", () => {
    assert.equal(removeEmoji("🔥 ✨"), "🔥 ✨");
    assert.equal(removeEmoji(""), "");
  });
});

describe("the remove-emoji action", () => {
  test("is a valid action that survives normalising", () => {
    assert.deepEqual(normalizeRule(rule).actions, rule.actions);
    assert.deepEqual(validateRule(rule), []);
  });

  test("applies only where the rule applies", () => {
    assert.equal(cleanTitle("🔥 a", URL_, [rule]), "a");
    assert.equal(cleanTitle("🔥 a", URL_, [{ ...rule, enabled: false }]), "🔥 a");
    assert.equal(cleanTitle("🔥 a", URL_, [{ ...rule, scope: { type: "host", hosts: ["example.org"] } }]), "🔥 a");
    assert.equal(cleanTitle("🔥 a", "place:sort=8", [rule]), "🔥 a");
  });
});

function setup({ cleanOnEdit = true, excludedSites = [], bookmark = { url: URL_ } } = {}) {
  const updates = [];
  const deps = {
    selfWrites: createSelfWrites(),
    loadStored: async () => ({ schemaVersion: 1, settings: { cleanOnEdit, excludedSites }, rules: [rule] }),
    getBookmark: async () => bookmark,
    updateBookmark: async (id, changes) => { updates.push(changes); },
  };
  return { deps, updates };
}

describe("names in the background", () => {
  test("a new bookmark's name is cleaned, whatever the setting for edits", async () => {
    const { deps, updates } = setup({ cleanOnEdit: false });
    await handleBookmarkCreated({ id: "b", url: URL_, title: "🔥 a" }, deps);
    assert.deepEqual(updates, [{ title: "a" }]);
  });

  test("a folder is left alone", async () => {
    const { deps, updates } = setup({ bookmark: { title: "🔥 a" } });
    await handleBookmarkCreated({ id: "f", title: "🔥 a" }, deps);
    await handleBookmarkChanged("f", { title: "🔥 a" }, deps);
    assert.deepEqual(updates, []);
  });

  test("an edited name is cleaned only when the setting is on", async () => {
    const on = setup();
    await handleBookmarkChanged("b", { title: "🔥 a" }, on.deps);
    assert.deepEqual(on.updates, [{ title: "a" }]);

    const off = setup({ cleanOnEdit: false });
    await handleBookmarkChanged("b", { title: "🔥 a" }, off.deps);
    assert.deepEqual(off.updates, []);
  });

  test("an edited name on an excluded site is left alone", async () => {
    const { deps, updates } = setup({ excludedSites: ["example.com"] });
    await handleBookmarkChanged("b", { title: "🔥 a" }, deps);
    assert.deepEqual(updates, []);
  });

  test("the add-on's own write of a name is ignored", async () => {
    const { deps, updates } = setup();
    deps.selfWrites.add("b", "🔥 a", "title");
    await handleBookmarkChanged("b", { title: "🔥 a" }, deps);
    assert.deepEqual(updates, []);
  });
});

describe("names in Clean existing bookmarks", () => {
  const { changes } = planClean([{ id: "b", title: "🔥 a", url: URL_ }], [rule]);

  test("lists a change of the name alone", () => {
    assert.deepEqual(changes, [{ id: "b", title: "🔥 a", url: URL_, newUrl: URL_, newTitle: "a" }]);
  });

  test("cleaning and undo swap the names", () => {
    assert.deepEqual(cleanChanges(changes), [{ id: "b", expect: URL_, title: "a", expectTitle: "🔥 a" }]);
    assert.deepEqual(undoChanges(changes, ["b"]), [{ id: "b", expect: URL_, title: "🔥 a", expectTitle: "a" }]);
  });

  test("a name edited since is skipped", async () => {
    const { deps, updates } = setup({ bookmark: { url: URL_, title: "edited" } });
    const result = await applyBookmarkChanges(cleanChanges(changes), deps);
    assert.deepEqual(result.skipped, ["b"]);
    assert.deepEqual(updates, []);
  });
});

describe("names in Try it", () => {
  test("returns the cleaned name when one is given", () => {
    const options = { draft: rule, rules: [], mode: "current" };
    assert.equal(testRules(URL_, { ...options, name: "🔥 a" }).name, "a");
    assert.equal("name" in testRules(URL_, options), false);
  });
});

describe("replaceInName", () => {
  const run = (title, find, replace = "", options = {}) => replaceInName(title, { type: "replace-name", find, replace, ...options });

  test("by default finds plain text, in any case, everywhere", () => {
    assert.equal(run("Cat cat concat", "cat", "dog"), "dog dog condog");
    assert.equal(run("a.b (c) a+b /d", ".b (c) a+b /", "-"), "a-d");
  });

  test("plain text is replaced literally", () => {
    assert.equal(run("price", "price", "$& $1"), "$& $1");
  });

  test("case sensitive", () => {
    assert.equal(run("Cat cat", "cat", "dog", { matchCase: true }), "Cat dog");
  });

  test("whole word, in any alphabet", () => {
    assert.equal(run("cat concat cats cat.", "cat", "dog", { wholeWord: true }), "dog concat cats dog.");
    assert.equal(run("кот котик кот", "кот", "пёс", { wholeWord: true }), "пёс котик пёс");
  });

  test("regular expression, with groups", () => {
    assert.equal(run("Song - YouTube", " - youtube$", "", { regex: true }), "Song");
    assert.equal(run("John Smith", "(\\w+) (\\w+)", "$2, $1", { regex: true }), "Smith, John");
  });

  test("whole word is ignored with a regular expression", () => {
    assert.equal(run("cat concat", "cat", "dog", { regex: true, wholeWord: true }), "dog condog");
  });

  test("spaces are not tidied", () => {
    assert.equal(run("a big dog", "big"), "a  dog");
  });

  test("a name that would be empty or blank is kept", () => {
    assert.equal(run("cat", "cat"), "cat");
    assert.equal(run("cat cat", "cat"), "cat cat");
  });

  test("an empty find or an invalid regex changes nothing and is an error", () => {
    for (const action of [{ find: "" }, { find: "(", regex: true }, { find: "a)(b", regex: true }]) {
      const full = { type: "replace-name", replace: "x", ...action };
      assert.equal(replaceInName("a(b", full), "a(b");
      assert.equal(validateRule({ ...rule, actions: [full] })[0].severity, "error");
    }
  });
});

describe("the replace-name action", () => {
  test("a new one has every checkbox off", () => {
    const [action] = addAction({ actions: [] }, "replace-name").actions;
    assert.deepEqual(action, { type: "replace-name", find: "", replace: "", regex: false, matchCase: false, wholeWord: false });
    assert.deepEqual(normalizeRule({ ...rule, actions: [action] }).actions, [action]);
    assert.equal(actionSummary({ ...action, find: "a" }), "a → (nothing)");
  });

  test("name actions run in order", () => {
    const actions = [{ type: "remove-emoji" }, { type: "replace-name", find: "^a", replace: "b", regex: true }];
    assert.equal(cleanTitle("🔥 a", URL_, [{ ...rule, actions }]), "b");
  });
});

describe("nameDiffSegments", () => {
  test("marks the replaced words", () => {
    assert.deepEqual(nameDiffSegments("my cat here", "my dog here"), {
      before: [{ text: "my ", changed: false }, { text: "cat", changed: true }, { text: " here", changed: false }],
      after: [{ text: "my ", changed: false }, { text: "dog", changed: true }, { text: " here", changed: false }],
    });
  });

  test("marks removed text", () => {
    assert.deepEqual(nameDiffSegments("Song - YouTube", "Song"), {
      before: [{ text: "Song", changed: false }, { text: " - YouTube", changed: true }],
      after: [{ text: "Song", changed: false }],
    });
  });
});
