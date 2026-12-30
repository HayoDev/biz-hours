/// <reference types="node" />
import { readFileSync } from "node:fs";
import { compile } from "svelte/compiler";
import { describe, expect, it } from "vitest";
import { compileScript, compileTemplate, parse } from "vue/compiler-sfc";

// `tsc -p examples/frameworks` checks the TypeScript examples. Here the two other kinds are compiled,
// and the page is held to the files.

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");
const example = (name: string): string => read(`../examples/frameworks/${name}`);

/** The examples in the order the page shows them. */
const SHOWN = [
  "angular.ts",
  "preact.tsx",
  "react.tsx",
  "solid.tsx",
  "svelte.svelte",
  "vue.vue",
  "own-label.tsx",
];

describe("framework examples", () => {
  it.each(["client", "server"] as const)("the Svelte one compiles for the %s", (generate) => {
    const result = compile(example("svelte.svelte"), { filename: "ShopStatus.svelte", generate });
    expect(result.warnings).toEqual([]);
  });

  it.each([false, true])("the Vue one compiles (server: %s)", (ssr) => {
    const filename = "ShopStatus.vue";
    const { descriptor, errors } = parse(example("vue.vue"), { filename });
    expect(errors).toEqual([]);
    const script = compileScript(descriptor, { id: "shop" });
    const template = compileTemplate({
      source: descriptor.template?.content ?? "",
      filename,
      id: "shop",
      ssr,
      ssrCssVars: [],
      compilerOptions: {
        bindingMetadata: script.bindings,
        isCustomElement: (tag) => tag === "open-status",
      },
    });
    expect(template.errors).toEqual([]);
    expect(template.tips).toEqual([]);
  });

  it("are shown word for word in docs/frameworks.md", () => {
    const blocks = [...read("../docs/frameworks.md").matchAll(/^```\w+\n([\s\S]*?)^```$/gm)];
    // The pragma picks the JSX types for the check here; a project sets that in its own config.
    const files = SHOWN.map((name) => example(name).replace(/^\/\*\* @jsxImportSource .*\n/, ""));
    expect(blocks.map((match) => match[1])).toEqual(files);
  });

  it("are listed by framework in alphabetical order, then the label of your own", () => {
    const headings = [...read("../docs/frameworks.md").matchAll(/^## (.*)$/gm)];
    expect(headings.map((match) => match[1])).toEqual([
      "Angular",
      "Preact",
      "React",
      "Solid",
      "Svelte",
      "Vue",
      "A label of your own",
    ]);
  });
});
