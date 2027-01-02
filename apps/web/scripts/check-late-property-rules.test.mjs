// Run: node --test apps/web/scripts/check-late-property-rules.test.mjs
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  checkLatePropertyRules,
  linkedStylesheets,
  registeredProperties,
} from "./check-late-property-rules.mjs";

await test("the registrations of a stylesheet are found, minified or not", () => {
  assert.deepEqual(
    registeredProperties(
      '.a{color:red}@property --x{syntax:"<number>";inherits:false;initial-value:0}\n@property  --y-z {\n  syntax: "*";\n}',
    ),
    ["--x", "--y-z"],
  );
  assert.deepEqual(registeredProperties(".a{--x:1;color:var(--x)}"), []);
});

await test("the stylesheets a page links", () => {
  assert.deepEqual(
    linkedStylesheets(
      '<link rel="stylesheet" href="/assets/styles-AbC12345.css"/><link rel="modulepreload" href="/assets/a.js"/><link rel="stylesheet" href="/assets/ocean-x.css" data-mode="dark"/>',
    ),
    ["styles-AbC12345.css", "ocean-x.css"],
  );
});

const build = async (files) => {
  const directory = await mkdtemp(path.join(tmpdir(), "late-property-"));
  await mkdir(path.join(directory, "assets"));
  await writeFile(
    path.join(directory, "__spa-fallback.html"),
    '<link rel="stylesheet" href="/assets/styles-1.css"/>',
  );
  for (const [name, css] of Object.entries(files)) {
    await writeFile(path.join(directory, "assets", name), css);
  }
  return directory;
};

await test("registrations in the page's first stylesheet pass", async () => {
  const directory = await build({
    "styles-1.css": '@property --x{syntax:"*";inherits:false}',
    "lesson-2.css": ".a{color:var(--x)}",
    "lesson-2.legacy.css": '@property --x{syntax:"*";inherits:false}',
  });
  try {
    assert.match(await checkLatePropertyRules(directory), /none in the 1 /);
  } finally {
    await rm(directory, { recursive: true });
  }
});

await test("a registration in a stylesheet that arrives later fails, by name", async () => {
  const directory = await build({
    "styles-1.css": ".a{color:red}",
    "lesson-2.css":
      '@property --fade{syntax:"<number>";inherits:true;initial-value:1}',
  });
  try {
    await assert.rejects(
      checkLatePropertyRules(directory),
      /lesson-2\.css: --fade/,
    );
  } finally {
    await rm(directory, { recursive: true });
  }
});
