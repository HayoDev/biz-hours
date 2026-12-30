import "../../../src/element";
import { h } from "preact";
import { useState } from "preact/hooks";
import { bikeShopDef, bikeShopJson } from "../../fixtures";

export function ShopTag({ changing }: { changing?: boolean }) {
  const [renders, setRenders] = useState(0);
  const tag = changing
    ? h(
        "open-status",
        { hours: renders < 2 ? bikeShopJson : null },
        renders === 0 ? h("span", null, "Opening hours") : h("b", null, "Other hours"),
      )
    : h(
        "open-status",
        { hours: bikeShopDef, "closing-soon": "30", "data-renders": renders },
        "Opening hours",
      );
  return h(
    "div",
    { "data-renders": renders },
    h("button", { type: "button", onClick: () => setRenders(renders + 1) }, "Again"),
    tag,
  );
}
