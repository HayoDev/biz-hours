/// <reference types="node" />
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";
import { createServer } from "vite";
import solid from "vite-plugin-solid";
import type { TestProject } from "vitest/node";

// Renders the test component of each framework on the server, once before the browser tests, which
// get the HTML with `inject("serverHtml")`.

declare module "vitest" {
  export interface ProvidedContext {
    serverHtml: Record<string, string>;
  }
}

const root = fileURLToPath(new URL("../../", import.meta.url));

export default async function setup(project: TestProject): Promise<void> {
  const server = await createServer({
    root,
    configFile: false,
    // A cache of its own, as the browser tests use the default one at the same time.
    cacheDir: "node_modules/.vite-server-html",
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    resolve: { alias: { "biz-hours/element": `${root}src/element.ts` } },
    plugins: [
      solid({ ssr: true, refresh: false, include: "test/browser/tag/*.solid.tsx" }),
      svelte({ configFile: false }),
      vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "open-status" } } }),
    ],
  });
  try {
    const { renderAll } = await server.ssrLoadModule("/test/browser/tag/render.server.ts");
    project.provide("serverHtml", await renderAll());
  } finally {
    await server.close();
  }
}
