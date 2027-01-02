import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import postcss from "postcss";
import { selectorListPerChoice } from "./css-selector-lookup.mjs";

/**
 * Rewrites, in every built stylesheet, the selectors a browser would have to
 * try on every element of a page (see css-selector-lookup.mjs for which, and
 * why what they match and what they outweigh stays the same).
 *
 * Measured 2 Jan 2027 on a lesson's page with 3,000 comments: the style of a
 * newly shown comment took 34 microseconds an element before and 28 after,
 * on every page and for everything that is added to one.
 *
 * Runs first of the steps after the build, so that the styles put into the
 * pages themselves and the copies for older browsers are made from these.
 * Those copies are not read here: they do not exist yet, and a later run on
 * the same folder finds nothing left to change in what it already rewrote.
 */
export async function fileCssSelectors(clientBuildDirectory) {
  const assets = path.join(clientBuildDirectory, "assets");
  const names = (await readdir(assets)).filter(
    (name) => name.endsWith(".css") && !name.endsWith(".legacy.css"),
  );
  let selectors = 0;
  let stylesheets = 0;
  let addedBytes = 0;
  for (const name of names) {
    const file = path.join(assets, name);
    const css = await readFile(file, "utf8");
    // Nothing to look for: most route stylesheets.
    if (!css.includes(":is(") && !css.includes(":where(")) continue;
    const root = postcss.parse(css, { from: file });
    let changedHere = 0;
    root.walkRules((rule) => {
      const parent = rule.parent;
      // A step of an animation is not a selector, and a nested rule's
      // selector is only the end of one.
      if (parent?.type === "rule") return;
      if (parent?.type === "atrule" && /keyframes$/i.test(parent.name)) return;
      const perChoice = selectorListPerChoice(rule.selector);
      if (perChoice === null) return;
      rule.selector = perChoice;
      changedHere += 1;
    });
    if (changedHere === 0) continue;
    const written = root.toString();
    await writeFile(file, written);
    selectors += changedHere;
    stylesheets += 1;
    addedBytes += Buffer.byteLength(written) - Buffer.byteLength(css);
  }
  console.log(
    `Style lookup: ${selectors} rules in ${stylesheets} stylesheets no longer have to be tried on every element (${(addedBytes / 1024).toFixed(1)} KB more before compression).`,
  );
  return { selectors, stylesheets, addedBytes };
}
