// What happens when a bookmark is created or edited.
// Kept free of browser APIs: the storage read and the bookmark update are passed in, so it can be unit-tested.

import { cleanUrl, cleanTitle } from "../core/engine.js";
import { readConfig, usableRules } from "../core/schema.js";
import { isExcluded } from "../core/exclusions.js";

// Writes the changed properties of a bookmark, and records them as the add-on's own.
async function write(id, changes, { updateBookmark, selfWrites }) {
  for (const [property, value] of Object.entries(changes)) selfWrites?.add(id, value, property);
  await updateBookmark(id, changes);
}

/**
 * Cleans the URL and the name of a newly created bookmark.
 *
 * @param bookmark a bookmarks.BookmarkTreeNode; folders and separators have no url and are ignored
 * @param deps.loadStored async () => the stored { schemaVersion, settings, rules }
 * @param deps.updateBookmark async (id, { url?, title? }) => void
 * @param deps.selfWrites optional, see self-writes.js: what is written is recorded there
 *
 * Rules are read from storage on every call, so a change made in the options page applies to the next bookmark.
 * Errors from the dependencies are passed on to the caller.
 */
export async function handleBookmarkCreated(bookmark, deps) {
  if (!bookmark.url) return;

  const loaded = readConfig(await deps.loadStored());
  if (loaded.status !== "ok") return;
  if (isExcluded(bookmark.url, loaded.config.settings.excludedSites)) return;

  const rules = usableRules(loaded.config.rules);
  const changes = {};

  const url = cleanUrl(bookmark.url, rules);
  if (url !== bookmark.url) changes.url = url;

  if (bookmark.title) {
    const title = cleanTitle(bookmark.title, url, rules);
    if (title !== bookmark.title) changes.title = title;
  }

  if (Object.keys(changes).length > 0) await write(bookmark.id, changes, deps);
}

/**
 * Cleans a bookmark whose address or name was edited, when the setting "clean when edited" is on.
 * Only what was edited is cleaned. Moves, folders and the add-on's own writes are ignored.
 *
 * @param id the bookmark's id
 * @param changeInfo from bookmarks.onChanged: only the properties that changed
 * @param deps.getBookmark async (id) => { url } | null; used for a change of the name, which comes without the address
 */
export async function handleBookmarkChanged(id, changeInfo, deps) {
  const edited = property => changeInfo[property] !== undefined && !deps.selfWrites?.consume(id, changeInfo[property], property);
  const urlEdited = edited("url");
  const titleEdited = edited("title");
  if (!urlEdited && !titleEdited) return;

  const loaded = readConfig(await deps.loadStored());
  if (loaded.status !== "ok" || !loaded.config.settings.cleanOnEdit) return;

  const url = changeInfo.url ?? (await deps.getBookmark(id))?.url;
  if (!url || isExcluded(url, loaded.config.settings.excludedSites)) return;

  const rules = usableRules(loaded.config.rules);
  const changes = {};

  const cleaned = cleanUrl(url, rules);
  if (urlEdited && cleaned !== url) changes.url = cleaned;

  if (titleEdited) {
    const title = cleanTitle(changeInfo.title, changes.url ?? url, rules);
    if (title !== changeInfo.title) changes.title = title;
  }

  if (Object.keys(changes).length > 0) await write(id, changes, deps);
}

/**
 * Sets the address and/or name of several bookmarks, for "Clean existing bookmarks" and its undo.
 * It runs here, not in the page, so that every write can be recorded in selfWrites.
 *
 * @param changes [{ id, url?, title?, expect?, expectTitle? }]: with `expect` (an address) or `expectTitle`
 *   a bookmark is changed only while it still has that address or name
 * @param deps.getBookmark async (id) => { url, title } | null
 * Returns { updated, skipped, failed }: lists of bookmark ids. One failure does not stop the others.
 */
export async function applyBookmarkChanges(changes, deps) {
  const result = { updated: [], skipped: [], failed: [] };

  for (const { id, url, title, expect, expectTitle } of changes) {
    if (expect !== undefined || expectTitle !== undefined) {
      let current = null;
      try {
        current = await deps.getBookmark(id);
      } catch {
        // The bookmark is gone.
      }
      if (!current || (expect !== undefined && current.url !== expect) || (expectTitle !== undefined && current.title !== expectTitle)) {
        result.skipped.push(id);
        continue;
      }
    }

    const update = {};
    if (url !== undefined) update.url = url;
    if (title !== undefined) update.title = title;

    try {
      await write(id, update, deps);
      result.updated.push(id);
    } catch {
      result.failed.push(id);
    }
  }

  return result;
}
