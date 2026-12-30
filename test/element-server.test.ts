import { expect, it } from "vitest";

it("can be imported where there is no HTMLElement, as on a server", async () => {
  expect("HTMLElement" in globalThis).toBe(false);
  const { OpenStatusElement } = await import("../src/element");
  expect(typeof OpenStatusElement).toBe("function");
});
