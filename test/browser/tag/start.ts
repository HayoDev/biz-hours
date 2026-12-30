// The templates of Angular are compiled on the fly, which needs the compiler loaded first.
import "@angular/compiler";
import { provideClientHydration } from "@angular/platform-browser";
import { hydrate as hydrateSolid, render as renderSolid } from "@solidjs/web";
import { h, hydrate as hydratePreact, render as renderPreact } from "preact";
import { createElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { createComponent } from "solid-js";
import { flushSync, hydrate as hydrateSvelte, mount, unmount } from "svelte";
import { vi } from "vitest";
import { createApp, createSSRApp, nextTick } from "vue";
import { ShopTag as PreactTag } from "./ShopTag.preact";
import { ShopTag as ReactTag } from "./ShopTag.react";
import { ShopTag as SolidTag } from "./ShopTag.solid";
import SvelteTag from "./ShopTag.svelte";
import VueTag from "./ShopTag.vue";
import { startShopTag as startAngularTag } from "./shop-tag.angular";

// Starts the test component of each framework, with fake timers running. With `hydrate`, the
// container already holds the server HTML of the component.

export interface Mounted {
  /** Waits until the framework has rendered. */
  settle: () => Promise<void>;
  unmount: () => Promise<void>;
}

export interface Start {
  container: HTMLElement;
  /** Whether the framework replaces the fallback of the tag on the next render. */
  changing: boolean;
  hydrate?: boolean;
  /** Takes the errors that the framework catches. */
  report: (error: unknown) => void;
}

/** Lets the timers that a framework renders with run. */
const tick = async (): Promise<void> => void (await vi.advanceTimersByTimeAsync(50));

/** What a framework needs to be waited for, given how it unmounts. */
const ticking = (stop: () => void): Mounted => ({
  settle: tick,
  unmount: async () => {
    stop();
    await tick();
  },
});

export const FRAMEWORKS: Record<string, (start: Start) => Promise<Mounted>> = {
  Angular: async ({ container, changing, hydrate }) => {
    if (!hydrate) container.append(document.createElement("shop-tag"));
    const starting = startAngularTag(changing, {
      providers: hydrate ? [provideClientHydration()] : [],
    });
    await tick();
    const app = await starting;
    await tick();
    return ticking(() => app.destroy());
  },
  Preact: async ({ container, changing, hydrate }) => {
    (hydrate ? hydratePreact : renderPreact)(h(PreactTag, { changing }), container);
    await tick();
    return ticking(() => renderPreact(null, container));
  },
  React: async ({ container, changing, hydrate, report }) => {
    const options = { onRecoverableError: report, onUncaughtError: report };
    const node = createElement(ReactTag, { changing });
    const root = hydrate ? hydrateRoot(container, node, options) : createRoot(container, options);
    if (!hydrate) root.render(node);
    await tick();
    return ticking(() => root.unmount());
  },
  Solid: async ({ container, changing, hydrate }) => {
    // What the hydration script of Solid sets up in the page.
    if (hydrate) {
      Object.assign(globalThis, {
        _$HY: { events: [], completed: new WeakSet(), r: {}, fe: () => {} },
      });
    }
    const start = hydrate ? hydrateSolid : renderSolid;
    const dispose = start(() => createComponent(SolidTag, { changing }), container);
    await tick();
    return ticking(dispose);
  },
  Svelte: async ({ container, changing, hydrate }) => {
    const component = (hydrate ? hydrateSvelte : mount)(SvelteTag, {
      target: container,
      props: { changing },
    });
    flushSync();
    return {
      settle: async () => flushSync(),
      unmount: async () => {
        unmount(component);
        flushSync();
      },
    };
  },
  Vue: async ({ container, changing, hydrate, report }) => {
    const app = (hydrate ? createSSRApp : createApp)(VueTag, { changing });
    app.config.errorHandler = report;
    app.mount(container);
    await nextTick();
    // Vue's development build waits this long for its browser extension, with a timer of its own.
    vi.advanceTimersByTime(3000);
    return { settle: nextTick, unmount: async () => app.unmount() };
  },
};

/** Puts the server HTML of a framework in the container, as a page from a server has it. */
export function putServerHtml(container: HTMLElement, name: string, html: string): void {
  container.innerHTML = html;
  // Angular looks for this comment at the very start of the body.
  if (name === "Angular") document.body.prepend(document.createComment("nghm"));
}
