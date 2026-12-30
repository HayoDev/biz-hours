import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: {
      index: "src/index.ts",
      format: "src/format.ts",
      "schema-org": "src/schema-org.ts",
      status: "src/status.ts",
      element: "src/element.ts",
    },
    format: ["esm", "cjs"],
    // Carries isolatedDeclarations, which the test files are not held to.
    tsconfig: "tsconfig.src.json",
    dts: true,
    // The declarations of the tag use DOM types, and the reference in the source is not carried over.
    banner: ({ fileName }) =>
      fileName.startsWith("element.d.") ? { dts: '/// <reference lib="dom" />' } : undefined,
    exports: true,
  },
  // One file with the tag and the core inside, for a script tag from a CDN.
  {
    entry: { "open-status": "src/element.ts" },
    format: ["iife"],
    platform: "browser",
    // Browsers run this file as it is, so its syntax level does not follow `engines.node`.
    target: "es2022",
    tsconfig: "tsconfig.src.json",
    minify: true,
    dts: false,
    exports: false,
    // The first build cleans `dist` for both.
    clean: false,
    // Without the name it would be `open-status.iife.js`. ASCII, as a server may send the file
    // without a charset to a page that is not UTF-8.
    outputOptions: { entryFileNames: "[name].js", charset: "ascii" },
    // The file sets no global name, so there is none to give for the exports of the entry.
    inputOptions: { checks: { missingNameOptionForIifeExport: false } },
  },
]);
