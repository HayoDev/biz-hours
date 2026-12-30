/** @jsxImportSource react */
import "../../../src/element";
import { type DetailedHTMLProps, type HTMLAttributes, useState } from "react";
import type { ScheduleDefinition } from "../../../src/index";
import { bikeShopDef, bikeShopJson } from "../../fixtures";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "open-status": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        hours?: string | ScheduleDefinition | null;
        "closing-soon"?: string;
      };
    }
  }
}

export function ShopTag({ changing }: { changing?: boolean }) {
  const [renders, setRenders] = useState(0);
  return (
    <div data-renders={renders}>
      <button type="button" onClick={() => setRenders(renders + 1)}>
        Again
      </button>
      {changing ? (
        <open-status hours={renders < 2 ? bikeShopJson : null} suppressHydrationWarning>
          {renders === 0 ? <span>Opening hours</span> : <b>Other hours</b>}
        </open-status>
      ) : (
        <open-status hours={bikeShopDef} closing-soon="30" data-renders={renders}>
          Opening hours
        </open-status>
      )}
    </div>
  );
}
