import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { ShopStatusTag } from "../../examples/frameworks/react-tag";

// The example imports the tag, which would register it at once. Held back here, so that React
// hydrates first; a file of its own, as a tag stays registered for the whole page.
vi.mock("../../src/element", () => ({}));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

let root: Root | undefined;
let container: HTMLDivElement;

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("hydrates server HTML before the tag is registered", async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: new Date("2027-01-04T10:00+01:00") }); // a Monday
  const reported: unknown[] = [];
  vi.spyOn(console, "error").mockImplementation((...args) => void reported.push(args));
  container = document.createElement("div");
  document.body.append(container);
  container.innerHTML = renderToString(<ShopStatusTag />);

  await act(async () => {
    root = hydrateRoot(container, <ShopStatusTag />, {
      onRecoverableError: (error) => reported.push(error),
    });
  });
  expect(customElements.get("open-status")).toBeUndefined();
  expect(container.textContent).toContain("Opening hours: Monday to Friday");

  await act(async () => {
    await vi.importActual("../../src/element");
  });

  const shown = [...(container.querySelector("open-status") as Element).childNodes]
    .filter((node) => node.nodeName !== "SCRIPT")
    .map((node) => node.textContent)
    .join("");
  expect(shown).toBe("Open · closes at 6:00 PM");
  expect(reported).toEqual([]);
});
