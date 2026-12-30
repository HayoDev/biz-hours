import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";
import { playwright } from "@vitest/browser-playwright";
import solid from "vite-plugin-solid";
import { configDefaults, defineConfig } from "vitest/config";

const source = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["test/**/*.test.ts"],
          exclude: [...configDefaults.exclude, "test/browser/**"],
        },
      },
      {
        // The Solid, Svelte and Vue files are compiled for their mount tests.
        plugins: [
          // Only the Solid files: the other `.tsx` files are React and Preact.
          // Compiled so that it can also hydrate server HTML.
          solid({
            include: ["test/browser/tag/*.solid.tsx", "examples/frameworks/solid.tsx"],
            refresh: false,
            solid: { generate: "dom", hydratable: true },
          }),
          svelte({ configFile: false }),
          // Without this, Vue takes `<open-status>` for a component of its own and warns.
          vue({
            template: { compilerOptions: { isCustomElement: (tag) => tag === "open-status" } },
          }),
        ],
        // The framework examples import the package by name; here that is the source.
        resolve: {
          alias: {
            "biz-hours/status": source("./src/status.ts"),
            "biz-hours/element": source("./src/element.ts"),
          },
        },
        test: {
          name: "browser",
          include: ["test/browser/**/*.test.{ts,tsx}"],
          globalSetup: ["test/browser/server-html.ts"],
          browser: {
            enabled: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
            headless: true,
          },
        },
      },
    ],
  },
});
