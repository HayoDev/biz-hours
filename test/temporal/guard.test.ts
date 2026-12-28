import { expect, it } from "vitest";

// The comparisons skip themselves without Temporal; `npm run test:temporal` must not let them.
it("has Temporal when it is required", () => {
  if (process.env.REQUIRE_TEMPORAL) expect(typeof Temporal).toBe("object");
});
