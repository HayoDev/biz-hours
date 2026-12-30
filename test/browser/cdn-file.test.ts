import { afterEach, describe, expect, it, vi } from "vitest";

const DAY = ["00:00-24:00"];
const ALWAYS = {
  timeZone: "Europe/Stockholm",
  week: { mon: DAY, tue: DAY, wed: DAY, thu: DAY, fri: DAY, sat: DAY, sun: DAY },
};
const TAG = `<open-status closing-soon="30">
  <script type="application/json">${JSON.stringify(ALWAYS)}</script>
  Opening hours: every day, around the clock
</open-status>`;
const ATTRIBUTE_TAG = `<open-status hours='${JSON.stringify(ALWAYS)}'>Always open</open-status>`;
const FILE = '<script src="/dist/open-status.js"></script>';

/** Loads a bare page, with nothing of the test run in it, and waits for it. */
async function load(html: string): Promise<Window & typeof globalThis> {
  const frame = document.createElement("iframe");
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve));
  frame.srcdoc = `<!doctype html>${html}`;
  document.body.append(frame);
  await loaded;
  return frame.contentWindow as Window & typeof globalThis;
}

const shown = (tag: Element): string => tag.shadowRoot?.textContent ?? "";

describe("dist/open-status.js", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each([
    ["after the tag", `<body>${TAG}${FILE}</body>`],
    ["in the head, before the tag", `<head>${FILE}</head><body>${TAG}</body>`],
    ["and the schedule in an attribute", `<body>${ATTRIBUTE_TAG}${FILE}</body>`],
  ])("shows the status with the script %s", async (_where, html) => {
    const page = await load(html);
    const tag = page.document.querySelector("open-status") as Element;

    await vi.waitFor(() => expect(shown(tag)).toBe("Open 24 hours"));
    expect(tag.getAttribute("state")).toBe("open");
    expect(page.customElements.get("open-status")).toBeDefined();
  });

  // A server may send it without a charset, to a page that is not UTF-8.
  it("is ASCII only", async () => {
    const code = await (await fetch("/dist/open-status.js")).text();

    expect(code).toContain("open-status");
    expect([...code].filter((char) => char > "\x7f")).toEqual([]);
  });

  it("sets no global name", async () => {
    const keys = async (html: string): Promise<string[]> =>
      Object.getOwnPropertyNames(await load(html)).sort();

    expect(await keys(`<body>${FILE}</body>`)).toEqual(await keys("<body></body>"));
  });
});
