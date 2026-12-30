// What the bundler makes of a `.vue` file. Svelte ships the same for `.svelte` files itself.
declare module "*.vue" {
  import type { Component } from "vue";

  const component: Component;
  export default component;
}
