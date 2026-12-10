// Remembers the addresses and names this add-on has just written to bookmarks.
//
// Writing an address or a name makes Firefox fire an edit event for the bookmark, which looks like an edit by the user.
// The edit handler asks here first, and ignores the event when it is the add-on's own write.
// Without this a rule that changes its own output (a replacement like a -> aa) would be applied again and again.
// A record is used up by the first matching event and expires after a few seconds.

export function createSelfWrites({ ttlMs = 10_000, now = () => Date.now() } = {}) {
  const entries = new Map(); // property and bookmark id -> { value, at }; only the latest write counts
  const keyOf = (id, property) => `${property} ${id}`;

  return {
    add(id, value, property = "url") {
      entries.set(keyOf(id, property), { value, at: now() });
    },

    /** True when this change of the bookmark's address (or, with property "title", its name) is the add-on's own write. */
    consume(id, value, property = "url") {
      const key = keyOf(id, property);
      const entry = entries.get(key);
      if (!entry) return false;

      entries.delete(key);
      return entry.value === value && now() - entry.at <= ttlMs;
    },
  };
}
