import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { index: "src/index.ts", format: "src/format.ts" },
  format: ["esm", "cjs"],
  // Carries isolatedDeclarations, which the test files are not held to.
  tsconfig: "tsconfig.src.json",
  dts: true,
  exports: true,
});
