/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the built type definitions, so it skips itself without a build; `npm run check:docs` must
// not let it.
const dist = new URL("../dist/", import.meta.url);
const entries = ["index", "format", "schema-org", "status", "element"];
const built = entries.every((name) => existsSync(new URL(`${name}.d.mts`, dist)));

it("has a build when it is required", () => {
  if (process.env.REQUIRE_DIST) expect(built).toBe(true);
});

interface Declaration {
  name: string;
  /** The doc comment right before the declaration, or `""`. */
  doc: string;
}

/** `A` or `A as B` in the braces of an import or export: the name there and the name here. */
function specifiers(list: string): [string, string][] {
  return list.split(",").map((item) => {
    const [from = "", to = from] = item.trim().split(" as ");
    return [from, to];
  });
}

/** The declaration of a name in a file, followed through its imports. */
function find(file: string, name: string): Declaration {
  const text = readFileSync(new URL(file, dist), "utf8");
  const pattern = new RegExp(
    `^(?:export )?(?:declare )?(?:function|class|interface|type|const|enum) ${name}\\b`,
    "m",
  );
  const found = pattern.exec(text);
  if (found) {
    const before = text.slice(0, found.index).trimEnd();
    const doc = before.endsWith("*/") ? before.slice(before.lastIndexOf("/**")) : "";
    return { name, doc };
  }
  for (const [, list = "", from = ""] of text.matchAll(/^import \{(.*)\} from "\.\/(.*)";/gm)) {
    for (const [there, here] of specifiers(list.replaceAll("type ", ""))) {
      if (here === name) return find(from.replace(/\.mjs$/, ".d.mts"), there);
    }
  }
  throw new Error(`${file} exports ${name}, but its declaration was not found`);
}

/** Every declaration a built entry exports; a form of export not handled here is an error. */
function exportsOf(entry: string): Declaration[] {
  const file = `${entry}.d.mts`;
  const declarations: Declaration[] = [];
  for (const line of readFileSync(new URL(file, dist), "utf8").split("\n")) {
    if (!line.startsWith("export") || line.startsWith("export {}")) continue;
    const declared = /^export (?:declare )?(?:function|class|interface|type|const|enum) (\w+)/.exec(
      line,
    );
    const listed = /^export (?:type )?\{(.*)\};?$/.exec(line);
    if (declared?.[1]) declarations.push(find(file, declared[1]));
    else if (listed?.[1]) {
      for (const [there, here] of specifiers(listed[1].replaceAll("type ", ""))) {
        declarations.push({ ...find(file, there), name: here });
      }
    } else throw new Error(`Unrecognised export in ${file}: ${line}`);
  }
  return declarations;
}

/** Whether a comment has a summary and then an `@example` with something in it. */
function documented(doc: string): boolean {
  const text = doc.replace(/^\/\*\*|\*\/$/g, "").replace(/^\s*\* ?/gm, "");
  const [summary = "", example = ""] = text.split("@example");
  return summary.trim() !== "" && example.trim() !== "";
}

describe.skipIf(!built)("documentation of the published exports", () => {
  it.each(entries)("every export of %s has a doc comment with an example", (entry) => {
    const declarations = exportsOf(entry);
    expect(declarations.length).toBeGreaterThan(0);
    const missing = declarations.filter(({ doc }) => !documented(doc)).map(({ name }) => name);
    expect(missing).toEqual([]);
  });

  it("sees the functions, classes and types of the entries", () => {
    const names = entries.flatMap(exportsOf).map(({ name }) => name);
    expect(names).toEqual(
      expect.arrayContaining([
        "openingHours",
        "validate",
        "OpeningHoursError",
        "ScheduleDefinition",
        "formatHours",
        "formatWeek",
        "WeekLabels",
        "toSchemaOrg",
        "fromSchemaOrg",
        "OpeningHoursSpecification",
      ]),
    );
    expect(names.length).toBeGreaterThanOrEqual(25);
  });
});
