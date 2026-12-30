// The templates of Angular are compiled on the fly, which needs the compiler loaded first.
import "@angular/compiler";
import { provideClientHydration } from "@angular/platform-browser";
import { provideServerRendering, renderApplication } from "@angular/platform-server";
import { renderToString as renderSolid } from "@solidjs/web";
import { h } from "preact";
import { renderToString as renderPreact } from "preact-render-to-string";
import { createElement } from "react";
import { renderToString as renderReact } from "react-dom/server";
import { createComponent } from "solid-js";
import { render as renderSvelte } from "svelte/server";
import { createSSRApp } from "vue";
import { renderToString as renderVue } from "vue/server-renderer";
import { ShopTag as PreactTag } from "./ShopTag.preact";
import { ShopTag as ReactTag } from "./ShopTag.react";
import { ShopTag as SolidTag } from "./ShopTag.solid";
import SvelteTag from "./ShopTag.svelte";
import VueTag from "./ShopTag.vue";
import { startShopTag } from "./shop-tag.angular";

const props = { changing: true };

async function renderAngular(): Promise<string> {
  const providers = [provideServerRendering(), provideClientHydration()];
  const page = await renderApplication((context) => startShopTag(true, { providers, context }), {
    document: "<html><head></head><body><shop-tag></shop-tag></body></html>",
    url: "/",
  });
  return /<body>([\s\S]*)<\/body>/.exec(page)?.[1] ?? "";
}

/** The server HTML of each test component, with the fallback that changes. */
export async function renderAll(): Promise<Record<string, string>> {
  return {
    Angular: await renderAngular(),
    Preact: renderPreact(h(PreactTag, props)),
    React: renderReact(createElement(ReactTag, props)),
    Solid: renderSolid(() => createComponent(SolidTag, props)),
    Svelte: (await renderSvelte(SvelteTag, { props })).body,
    Vue: await renderVue(createSSRApp(VueTag, props)),
  };
}
