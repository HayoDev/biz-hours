/** @jsxImportSource @solidjs/web */
import "../../../src/element";
import { createSignal, Show } from "solid-js";
import type { ScheduleDefinition } from "../../../src/index";
import { bikeShopDef, bikeShopJson } from "../../fixtures";

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "open-status": HTMLAttributes<HTMLElement> & {
        hours?: string;
        "prop:hours"?: ScheduleDefinition;
        "closing-soon"?: string;
      };
    }
  }
}

export function ShopTag(props: { changing?: boolean }) {
  const [renders, setRenders] = createSignal(0);
  return (
    <div data-renders={renders()}>
      <button type="button" onClick={() => setRenders(renders() + 1)}>
        Again
      </button>
      <Show
        when={props.changing}
        fallback={
          <open-status prop:hours={bikeShopDef} closing-soon="30" data-renders={renders()}>
            Opening hours
          </open-status>
        }
      >
        <open-status hours={renders() < 2 ? bikeShopJson : undefined}>
          <Show when={renders() === 0} fallback={<b>Other hours</b>}>
            <span>Opening hours</span>
          </Show>
        </open-status>
      </Show>
    </div>
  );
}
