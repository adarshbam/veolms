import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** The custom properties a stylesheet registers with `@property`. */
export function registeredProperties(css) {
  return [...css.matchAll(/@property\s+(--[\w-]+)/g)].map((match) => match[1]);
}

/** The stylesheets a page links from the start. */
export function linkedStylesheets(html) {
  return [
    ...html.matchAll(
      /<link rel="stylesheet" href="\/assets\/([\w.-]+\.css)"/g,
    ),
  ].map((match) => match[1]);
}

/**
 * No `@property` in a stylesheet that a page does not start with.
 *
 * When a stylesheet with an `@property` in it arrives on a page that is
 * already drawn, Chrome works out the style of every element again, even
 * when the property was registered before. A route's stylesheet arrives like
 * that each time its page is opened, or warmed up from another page: the
 * lesson's stylesheet, with two registrations in it, froze a list of 150
 * courses for 0.6 s on a slow laptop, and took 0.03 s without them
 * (2027-01-02). So every registration lives in
 * src/styles/base/registered-properties.css, which is part of the styles
 * every page starts with, and this fails the build when one is written
 * anywhere else.
 */
export async function checkLatePropertyRules(clientBuildDirectory) {
  const start = linkedStylesheets(
    await readFile(
      path.join(clientBuildDirectory, "__spa-fallback.html"),
      "utf8",
    ),
  );
  if (start.length === 0) {
    throw new Error(
      "Late @property check: the app's start page links no stylesheet, so there is nothing to compare with.",
    );
  }
  const assets = path.join(clientBuildDirectory, "assets");
  const late = [];
  let checked = 0;
  for (const name of await readdir(assets)) {
    // The copies for browsers without CSS layers are made from these.
    if (!name.endsWith(".css") || name.endsWith(".legacy.css")) continue;
    if (start.includes(name)) continue;
    checked += 1;
    const properties = registeredProperties(
      await readFile(path.join(assets, name), "utf8"),
    );
    if (properties.length > 0) late.push(`${name}: ${properties.join(", ")}`);
  }
  if (late.length > 0) {
    throw new Error(
      `A stylesheet that arrives after the page is drawn registers custom properties, which makes Chrome restyle the whole page when it does. Move each @property to src/styles/base/registered-properties.css:\n  ${late.join("\n  ")}`,
    );
  }
  return `Late @property check: none in the ${checked} stylesheets that arrive after a page's first.`;
}
