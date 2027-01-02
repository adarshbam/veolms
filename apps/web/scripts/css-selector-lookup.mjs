/**
 * Which rules a browser has to try on every element of a page, and how to
 * write them so that it does not.
 *
 * A browser does not try every rule of a stylesheet on every element. It
 * files each rule under the id, class, attribute or tag named by the last
 * part of its selector (`.card > a:hover` is filed under `a`) and, for an
 * element, only looks at the rules filed under that element's own id,
 * classes, attributes and tag. A rule whose last part names none of them
 * cannot be filed, and is tried on every element there is:
 *
 *   .courses-nav :is(button, a)        one of two tags, so neither
 *   .group:hover > :is(.a, .b)::before one of two classes, so neither
 *
 * Each such rule costs little, but there were some 460 of them on a lesson's
 * page (2 Jan 2027), and the browser works out the style of every new
 * element: every comment scrolled into view, every section opened.
 *
 * Every choice of such an `:is()` names something, though, so the selector
 * can be written once per choice, each time saying which choice it is for:
 *
 *   .courses-nav :is(button, a):where(button),
 *   .courses-nav :is(button, a):where(a)
 *
 * An element matches one of these exactly when it matched the selector
 * before: it has to be one of the choices either way. `:where()` weighs
 * nothing, so the rule wins and loses against the same rules as before. And
 * the browser now files the rule under `button` and under `a`.
 */

/** Splits at the given characters, outside brackets, quotes and escapes. */
export function splitOutside(text, separators) {
  const parts = [];
  let depth = 0;
  let current = "";
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      current += character;
      if (character === "\\") current += text[(index += 1)] ?? "";
      else if (character === quote) quote = null;
      continue;
    }
    if (character === "\\") {
      current += character + (text[(index += 1)] ?? "");
      continue;
    }
    if (character === '"' || character === "'") quote = character;
    else if (character === "(" || character === "[") depth += 1;
    else if (character === ")" || character === "]") depth -= 1;
    else if (depth === 0 && separators.includes(character)) {
      parts.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  parts.push(current);
  return parts;
}

/** Where the last part of a selector starts: after its last combinator. */
export function lastPartStart(selector) {
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let index = 0; index < selector.length; index += 1) {
    const character = selector[index];
    if (quote) {
      if (character === "\\") index += 1;
      else if (character === quote) quote = null;
    } else if (character === "\\") index += 1;
    else if (character === '"' || character === "'") quote = character;
    else if (character === "(" || character === "[") depth += 1;
    else if (character === ")" || character === "]") depth -= 1;
    else if (depth === 0 && " >+~".includes(character)) start = index + 1;
  }
  return start;
}

/** The index of the bracket that closes the one at `open`, or -1. */
function closingBracket(text, open, opening, closing) {
  let depth = 0;
  let quote = null;
  for (let index = open; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === "\\") index += 1;
      else if (character === quote) quote = null;
    } else if (character === "\\") index += 1;
    else if (character === '"' || character === "'") quote = character;
    else if (character === opening) depth += 1;
    else if (character === closing) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

const PSEUDO_ELEMENTS_WITH_ONE_COLON = [
  "before",
  "after",
  "first-line",
  "first-letter",
];

/**
 * What one part of a selector (`a.card[href]:hover::before`) is made of,
 * read at its own level only: what is inside `:is(...)` stays in `argument`.
 * `understood` is false for anything this does not know how to read, and
 * such a selector is left as it is.
 */
export function readPart(part) {
  const text = part.trim();
  const read = {
    tag: null,
    classes: [],
    ids: [],
    attributes: [],
    pseudos: [],
    /** Where the pseudo-element starts (`::before`), or -1. */
    elementAt: -1,
    understood: text.length > 0,
  };
  let index = 0;
  const name = () => {
    let found = "";
    while (index < text.length) {
      const character = text[index];
      if (character === "\\") {
        found += character + (text[index + 1] ?? "");
        index += 2;
      } else if (/[\w-]/.test(character) || character.charCodeAt(0) > 127) {
        found += character;
        index += 1;
      } else break;
    }
    return found;
  };
  if (text[0] === "*") index = 1;
  else if (/[a-zA-Z_\\-]/.test(text[0] ?? "")) read.tag = name() || null;
  while (index < text.length) {
    const character = text[index];
    if (character === ".") {
      index += 1;
      read.classes.push(`.${name()}`);
    } else if (character === "#") {
      index += 1;
      read.ids.push(`#${name()}`);
    } else if (character === "[") {
      const end = closingBracket(text, index, "[", "]");
      const attribute = /^\s*([\w-]+)/.exec(text.slice(index + 1, end));
      if (end === -1 || !attribute) {
        read.understood = false;
        break;
      }
      read.attributes.push(`[${attribute[1]}]`);
      index = end + 1;
    } else if (character === ":") {
      const at = index;
      let colons = 0;
      while (text[index] === ":") {
        colons += 1;
        index += 1;
      }
      const pseudo = name().toLowerCase();
      let argument = null;
      if (text[index] === "(") {
        const end = closingBracket(text, index, "(", ")");
        if (end === -1) {
          read.understood = false;
          break;
        }
        argument = text.slice(index + 1, end);
        index = end + 1;
      }
      const element =
        colons > 1 || PSEUDO_ELEMENTS_WITH_ONE_COLON.includes(pseudo);
      if (element && read.elementAt === -1) read.elementAt = at;
      read.pseudos.push({ name: pseudo, argument, element });
    } else {
      read.understood = false;
      break;
    }
  }
  return read;
}

/**
 * Everything an element must have one of to match this part (`.card`, `a`,
 * `[href]`), or null when the part names nothing: an `:is()` with a choice
 * that names nothing, a bare `:hover`, `*`.
 */
export function namesOf(part, depth = 0) {
  const read = readPart(part);
  if (!read.understood) return null;
  // The same order a browser prefers: the rarer the better.
  const own =
    read.ids[0] ?? read.classes[0] ?? read.attributes[0] ?? read.tag ?? null;
  if (own) return [own];
  if (depth > 3) return null;
  for (const pseudo of read.pseudos) {
    if (pseudo.element) break;
    if (pseudo.name !== "is" && pseudo.name !== "where") continue;
    if (pseudo.argument === null) continue;
    const choices = splitOutside(pseudo.argument, [","])
      .map((choice) => choice.trim())
      .filter(Boolean);
    const names = [];
    for (const choice of choices) {
      // A choice may be a whole selector (`.a:hover .b`): the element is
      // what its last part says.
      const found = namesOf(choice.slice(lastPartStart(choice)), depth + 1);
      if (!found) {
        names.length = 0;
        break;
      }
      names.push(...found);
    }
    if (names.length > 0) return [...new Set(names)];
  }
  return null;
}

/** Pseudo-classes a browser keeps lists of its own for. */
const FILED_PSEUDO_CLASSES = new Set([
  "root",
  "host",
  "focus",
  "focus-visible",
  "link",
  "visited",
  "any-link",
]);

/**
 * Whether a browser can already file a rule that ends in this part: it names
 * something itself, or through an `:is()` of one choice, which a browser
 * reads as if the choice stood there (of two choices it reads neither, even
 * when both name the same class).
 */
export function canBeFiled(part, depth = 0) {
  const read = readPart(part);
  if (!read.understood) return false;
  if (read.ids[0] || read.classes[0] || read.attributes[0] || read.tag) {
    return true;
  }
  return read.pseudos.some((pseudo) => {
    if (pseudo.element) return false;
    if (FILED_PSEUDO_CLASSES.has(pseudo.name)) return true;
    if (pseudo.name !== "is" && pseudo.name !== "where") return false;
    if (pseudo.argument === null || depth > 3) return false;
    const choices = splitOutside(pseudo.argument, [","]);
    if (choices.length !== 1) return false;
    const only = choices[0].trim();
    return canBeFiled(only.slice(lastPartStart(only)), depth + 1);
  });
}

/** Past this many choices the stylesheet grows more than the lookup saves. */
const MOST_CHOICES = 16;

/**
 * One selector, written once for each thing its last part may be, or null
 * when it is filed already or cannot be helped (`.list > *` names nothing).
 */
export function selectorPerChoice(selector) {
  const text = selector.trim();
  // A nested rule's `&` stands for a selector this cannot see.
  if (/(^|[^\\])&/.test(text)) return null;
  const start = lastPartStart(text);
  const part = text.slice(start);
  if (canBeFiled(part)) return null;
  const read = readPart(part);
  if (!read.understood) return null;
  // `::before` stays last: nothing but a pseudo-class may follow it.
  const beforeElement =
    read.elementAt === -1 ? part : part.slice(0, read.elementAt);
  const element = read.elementAt === -1 ? "" : part.slice(read.elementAt);
  const names = namesOf(beforeElement);
  if (!names || names.length > MOST_CHOICES) return null;
  return names.map(
    (name) =>
      `${text.slice(0, start)}${beforeElement}:where(${name})${element}`,
  );
}

/**
 * A rule's whole selector list, with every selector that could not be filed
 * written once per choice. Null when nothing changes.
 */
export function selectorListPerChoice(selectorList) {
  let changed = false;
  const selectors = [];
  for (const selector of splitOutside(selectorList, [","])) {
    const perChoice = selectorPerChoice(selector);
    if (perChoice) {
      changed = true;
      selectors.push(...perChoice);
    } else {
      selectors.push(selector);
    }
  }
  return changed ? selectors.join(",") : null;
}
