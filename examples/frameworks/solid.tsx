/** @jsxImportSource @solidjs/web */
import { statusText, watchStatus } from "biz-hours/status";
import { createSignal, onSettled } from "solid-js";

const bikeShop = {
  timeZone: "Europe/Stockholm",
  week: {
    mon: ["09:00-18:00"],
    tue: ["09:00-18:00"],
    wed: ["09:00-18:00"],
    thu: ["09:00-18:00"],
    fri: ["09:00-18:00"],
    sat: ["10:00-14:00"],
  },
} as const;
const options = { closingSoon: { minutes: 30 } };

export function ShopStatus() {
  const [label, setLabel] = createSignal("");

  // Runs in the browser only; the returned function runs when the component is removed.
  onSettled(() => watchStatus(bikeShop, options, (status) => setLabel(statusText(status))));

  return <p>{label()}</p>;
}
