/**
 * Takes what could identify a person out of text learners wrote, before any
 * of it is sent to an AI provider: email addresses, links, @mentions, phone
 * numbers and the names of the people in the discussion.
 *
 * Best effort: a name nobody in the discussion carries (a friend a learner
 * mentions) is not known here and stays. The summary's instructions and a
 * second pass over the AI's answer cover that case.
 */

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const LINK = /https?:\/\/[^\s<>"']+/giu;
const MENTION = /@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*/gu;
/** An optional +, then 9 digits or more with spaces or dashes between. */
const PHONE = /\+?\d(?:[ -]?\d){8,}/gu;

/** Part of a word in any script: a name is replaced only as a whole word. */
const WORD = "[\\p{L}\\p{N}\\p{M}_]";
const MIN_NAME_CHARS = 3;

function escapeForRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/** Every name and each of its parts, longest first, short ones left out. */
function nameTokens(names: readonly string[]) {
  const tokens = new Set<string>();
  for (const name of names) {
    const whole = name.trim().replace(/\s+/gu, " ");
    for (const token of [whole, ...whole.split(" ")]) {
      if (token.length >= MIN_NAME_CHARS) tokens.add(token.toLowerCase());
    }
  }
  return [...tokens].sort((left, right) => right.length - left.length);
}

export function scrubLearnerText(
  text: string,
  names: readonly string[],
): string {
  let clean = text
    .replace(EMAIL, "[email]")
    .replace(LINK, "[link]")
    .replace(MENTION, "[name]")
    .replace(PHONE, "[phone]");

  const tokens = nameTokens(names);
  if (tokens.length > 0) {
    const pattern = new RegExp(
      `(?<!${WORD})(?:${tokens.map(escapeForRegex).join("|")})(?!${WORD})`,
      "giu",
    );
    clean = clean.replace(pattern, "[name]");
  }
  return clean;
}
