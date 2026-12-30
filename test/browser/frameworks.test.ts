import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import SvelteStatus from "../../examples/frameworks/svelte.svelte";
import VueStatus from "../../examples/frameworks/vue.vue";

// `tsc` does not read these two kinds of file, so they are run: a change to `watchStatus` or
// `statusText` that breaks them shows here.

const OPEN = "Open · closes at 6:00 PM";
let container: HTMLDivElement;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-04T10:00+01:00") }); // a Monday
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(() => {
  container.remove();
  vi.useRealTimers();
});

describe("the Svelte example", () => {
  it("shows the status, and leaves no timer once unmounted", () => {
    const component = mount(SvelteStatus, { target: container });
    flushSync();

    expect(container.textContent).toBe(OPEN);
    expect(vi.getTimerCount()).toBe(1);

    unmount(component);
    flushSync();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the Vue example", () => {
  it("shows the status, and leaves no timer once unmounted", async () => {
    const app = createApp(VueStatus);
    app.mount(container);
    await nextTick();
    // Vue's development build waits this long for its browser extension, with a timer of its own.
    vi.advanceTimersByTime(3000);

    expect(container.textContent).toBe(OPEN);
    expect(vi.getTimerCount()).toBe(1);

    app.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
