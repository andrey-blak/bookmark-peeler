// The actions that change a bookmark's name: removing emoji, and find and replace. No browser API here.
//
// replace-name: { type: "replace-name", find, replace, regex: false, matchCase: false, wholeWord: false }
//   Every match is replaced; nothing else in the name is tidied.
//   wholeWord is ignored with regex.
//   With regex the replacement supports the String.replace patterns ($1, $& and so on); without it both texts are literal.
//   A name that would end up empty or blank is returned unchanged.
//
// Only what is displayed as an emoji counts: characters such as ★, ✓, →, ©, ® or a plain ❤ are text and stay.
// The same characters followed by the emoji variation selector (❤️, ©️) are emoji.

const TAGS = "(?:[\\u{E0020}-\\u{E007E}]+\\u{E007F})?";
// What can be joined to an emoji with a zero-width joiner, as in a family or a rainbow flag.
const JOINED = "(?:\\u200D\\p{Extended_Pictographic}\\uFE0F?\\p{Emoji_Modifier}?)";

const EMOJI = [
  "[#*0-9]\\uFE0F?\\u20E3", // keycaps
  "\\p{Regional_Indicator}{2}", // flags of countries
  "(?:" + [
    "\\p{Emoji_Presentation}(?!\\uFE0E)\\uFE0F?", // emoji by default, unless asked to be shown as text
    "(?![#*0-9])\\p{Emoji}\\uFE0F", // text by default, asked to be shown as emoji
    "\\p{Emoji_Modifier_Base}(?=\\p{Emoji_Modifier})", // followed by a skin tone
    "\\p{Extended_Pictographic}(?=\\u200D\\p{Extended_Pictographic})", // the start of a joined sequence
  ].join("|") + ")\\p{Emoji_Modifier}?" + TAGS + JOINED + "*",
].join("|");

// A run of emoji together with the white space around and between them.
const RUN = new RegExp(`\\s*(?:${EMOJI})(?:\\s*(?:${EMOJI}))*\\s*`, "gu");

/**
 * The name without its emoji.
 * Where there was white space next to a removed emoji, one space is left, but none at either end or before punctuation.
 * A name that would end up empty is returned unchanged.
 */
export function removeEmoji(title) {
  const result = title.replace(RUN, (run, offset) => {
    const end = offset + run.length;
    if (offset === 0 || end === title.length || /^[,.;:!?)\]}]/.test(title.slice(end))) return "";
    return /^\s|\s$/.test(run) ? " " : "";
  });

  return result === "" ? title : result;
}

// A letter, digit or underscore of any alphabet: what a whole word must not touch.
const WORD = "[\\p{L}\\p{M}\\p{N}_]";

/** The regular expression that finds the matches of a replace-name action. Throws when its regex is invalid. */
export function nameFinder({ find, regex, matchCase, wholeWord }) {
  let source = regex ? find : find.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
  // Whole word is only for plain text: a regular expression says itself where a match may start and end.
  if (wholeWord && !regex) source = `(?<!${WORD})(?:${source})(?!${WORD})`;

  return new RegExp(source, matchCase ? "gu" : "giu");
}

/** The name after a replace-name action. An action without a find, or with an invalid regex, changes nothing. */
export function replaceInName(title, action) {
  if (typeof action.find !== "string" || action.find === "") return title;

  let finder;
  try {
    finder = nameFinder(action);
  } catch {
    return title;
  }

  const replacement = typeof action.replace === "string" ? action.replace : "";
  const result = title.replace(finder, action.regex ? replacement : () => replacement);

  return result.trim() === "" ? title : result;
}
