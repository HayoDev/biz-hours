import { defineConfig } from "tsdown";

export default defineConfig({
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
});
