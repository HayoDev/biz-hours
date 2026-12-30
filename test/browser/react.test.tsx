import { act, type ReactNode, StrictMode, useState } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShopStatus } from "../../examples/frameworks/react";
import { ShopStatusTag } from "../../examples/frameworks/react-tag";
import { OpenStatusElement } from "../../src/element";
import { bikeShopDef } from "../fixtures";

const OPEN = "Open · closes at 6:00 PM";
const json = JSON.stringify(bikeShopDef);
declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

/** What React reported: console errors, and errors it recovered from. */
let reported: unknown[];
let root: Root | undefined;
let container: HTMLDivElement;

async function mount(node: ReactNode): Promise<void> {
  await act(async () => {
    root = createRoot(container);
    root.render(node);
  });
}

/** Puts the server rendering of `node` in the page, then hydrates it. */
async function hydrate(node: ReactNode): Promise<void> {
  container.innerHTML = renderToString(node);
  await act(async () => {
    root = hydrateRoot(container, node, {
      onRecoverableError: (error) => reported.push(error),
    });
  });
}

/** The text of the element, without the schedule of a tag. */
const shown = (selector: string): string =>
  [...(container.querySelector(selector) as Element).childNodes]
    .filter((node) => node.nodeName !== "SCRIPT")
    .map((node) => node.textContent)
    .join("");

let rerender: () => void;

/** A parent that renders its child again when its state changes. */
function Parent({ child }: { child: (renders: number) => ReactNode }): ReactNode {
  const [renders, setRenders] = useState(0);
  rerender = () => setRenders((count) => count + 1);
  return <div data-renders={renders}>{child(renders)}</div>;
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: new Date("2027-01-04T10:00+01:00") }); // a Monday
  reported = [];
  vi.spyOn(console, "error").mockImplementation((...args) => void reported.push(args));
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the React example", () => {
  it("renders nothing on the server, and hydrates to the status", async () => {
    expect(renderToString(<ShopStatus />)).toBe("<p></p>");

    await hydrate(<ShopStatus />);

    expect(shown("p")).toBe(OPEN);
    expect(reported).toEqual([]);
  });

  it("follows the clock, and leaves no timer once unmounted", async () => {
    await mount(<ShopStatus />);
    expect(shown("p")).toBe(OPEN);

    await act(async () => {
      vi.advanceTimersByTime(8 * 3_600_000); // 18:00
    });
    expect(shown("p")).toBe("Closed · opens tomorrow at 9:00 AM");

    await act(async () => root?.unmount());
    expect(vi.getTimerCount()).toBe(0);
    expect(reported).toEqual([]);
  });

  it("has one timer under StrictMode", async () => {
    await mount(
      <StrictMode>
        <ShopStatus />
      </StrictMode>,
    );

    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("the React tag example", () => {
  it("keeps the label when its parent renders again", async () => {
    await mount(<Parent child={() => <ShopStatusTag />} />);
    expect(shown("open-status")).toBe(OPEN);

    await act(async () => rerender());

    expect(shown("open-status")).toBe(OPEN);
    expect(reported).toEqual([]);
  });

  it("hydrates server HTML that the tag has already rewritten", async () => {
    await hydrate(<Parent child={() => <ShopStatusTag />} />);
    await act(async () => rerender());

    expect(shown("open-status")).toBe(OPEN);
    expect(reported).toEqual([]);
  });

  it("puts the plain hours in the server HTML", () => {
    expect(renderToString(<ShopStatusTag />)).toContain("</script>Opening hours: Monday to Friday");
  });
});

// Why the example hands React the content as HTML: what happens with ordinary JSX children.
describe("the tag with JSX children in React", () => {
  const children = (renders: number): ReactNode => (
    <open-status>
      <script type="application/json">{json}</script>
      {renders === 0 && <span>Opening hours</span>}
    </open-status>
  );

  it("keeps the label while React has nothing to change in the tag", async () => {
    await mount(
      <Parent
        child={() => (
          <open-status>
            <script type="application/json">{json}</script>
            Opening hours
          </open-status>
        )}
      />,
    );

    await act(async () => rerender());

    expect(shown("open-status")).toBe(OPEN);
    expect(reported).toEqual([]);
  });

  it("fails when React removes a child that the tag has taken out", async () => {
    await mount(<Parent child={children} />);

    await expect(act(async () => rerender())).rejects.toThrow("removeChild");
  });

  it("reports a hydration mismatch when the tag is registered first", async () => {
    expect(customElements.get("open-status")).toBe(OpenStatusElement);

    await hydrate(<Parent child={() => children(0)} />);

    expect(String(reported[0])).toContain("Hydration failed");
  });
});
