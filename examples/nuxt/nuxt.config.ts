export default defineNuxtConfig({
  vue: { compilerOptions: { isCustomElement: (tag) => tag === "open-status" } },
});
