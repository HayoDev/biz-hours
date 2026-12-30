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
  "astro.astro",
  "preact.tsx",
  "react.tsx",
  "solid.tsx",
  "svelte.svelte",
  "vue.vue",
  "../nuxt/nuxt.config.ts",
  "../own-label/react.tsx",
];

describe("framework examples", () => {
  it.each([
    ["svelte.svelte", "client"],
    ["svelte.svelte", "server"],
    ["../own-label/svelte.svelte", "client"],
    ["../own-label/svelte.svelte", "server"],
  ] as const)("%s compiles for the %s", (name, generate) => {
    const result = compile(example(name), { filename: "ShopStatus.svelte", generate });
    expect(result.warnings).toEqual([]);
  });

  it.each([
    ["vue.vue", false],
    ["vue.vue", true],
    ["../own-label/vue.vue", false],
    ["../own-label/vue.vue", true],
  ] as const)("%s compiles (server: %s)", (name, ssr) => {
    const filename = "ShopStatus.vue";
    const { descriptor, errors } = parse(example(name), { filename });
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

  it("are shown word for word in the README", () => {
    const blocks = [...read("../README.md").matchAll(/^```tsx\n([\s\S]*?)^```$/gm)];
    expect(blocks.map((match) => match[1])).toEqual([example("react-short.tsx")]);
  });

  it("are linked to by a heading that is there", () => {
    const page = read("../docs/frameworks.md");
    const slugs = [...page.matchAll(/^#+ (.*)$/gm)].map((match) =>
      (match[1] ?? "")
        .toLowerCase()
        .replace(/[^\w -]/g, "")
        .replaceAll(" ", "-"),
    );
    const links = [...read("../README.md").matchAll(/docs\/frameworks\.md#([\w-]+)/g)];
    expect(links.length).toBeGreaterThan(0);
    for (const [, slug] of links) expect(slugs).toContain(slug);
  });

  it("are listed by framework in alphabetical order, then the label of your own", () => {
    const headings = [...read("../docs/frameworks.md").matchAll(/^## (.*)$/gm)];
    expect(headings.map((match) => match[1])).toEqual([
      "Angular",
      "Astro",
      "Preact",
      "React",
      "Solid",
      "Svelte",
      "Vue",
      "A label of your own",
    ]);
  });
});
