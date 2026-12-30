import { afterEach, expect, inject, it, vi } from "vitest";
import { FRAMEWORKS, type Mounted, putServerHtml } from "./tag/start";

// The components import the tag, which would register it at once. Held back here, so that each
// framework hydrates first. One test for all, as a tag stays registered for the whole page.
vi.mock("../../src/element", () => ({}));

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows the status in every framework when registered after hydration", async () => {
  vi.useFakeTimers({ now: new Date("2027-01-04T10:00+01:00") }); // a Monday
  const reported: unknown[] = [];
  for (const kind of ["error", "warn"] as const) {
    vi.spyOn(console, kind).mockImplementation((...args) => void reported.push(args));
  }
  const pages: { name: string; container: HTMLElement; tag: Element; mounted: Mounted }[] = [];
  for (const [name, start] of Object.entries(FRAMEWORKS)) {
    const container = document.createElement("div");
    document.body.append(container);
    putServerHtml(container, name, inject("serverHtml")[name] as string);
    const tag = container.querySelector("open-status") as Element;
    const mounted = await start({
      container,
      changing: true,
      hydrate: true,
      report: (error) => reported.push(name, error),
    });
    pages.push({ name, container, tag, mounted });
  }
  expect(customElements.get("open-status")).toBeUndefined();

  await vi.importActual("../../src/element");

  for (const { name, container, tag, mounted } of pages) {
    container.querySelector("button")?.click();
    await mounted.settle();
    expect(container.querySelector("open-status"), name).toBe(tag);
    expect(tag.shadowRoot?.textContent, name).toBe("Open · closes at 6:00 PM");
    expect(tag.textContent?.trim(), name).toBe("Other hours");
  }
  expect(reported).toEqual([]);
});
