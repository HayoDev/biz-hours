/** @jsxImportSource preact */
import { statusText, watchStatus } from "biz-hours/status";
import { useEffect, useState } from "preact/hooks";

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
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => watchStatus(bikeShop, options, (status) => setLabel(statusText(status))), []);

  return <p>{label}</p>;
}
