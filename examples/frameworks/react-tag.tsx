"use client";
import "biz-hours/element";
import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "open-status": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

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
const fallback = "Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00";

// A constant string, so React never touches what the tag writes. `<` is escaped so that no value
// can end the script early. Never build this from text a visitor typed.
const schedule = JSON.stringify(bikeShop).replaceAll("<", "\\u003c");
const content = { __html: `<script type="application/json">${schedule}</script>${fallback}` };

export function ShopStatusTag() {
  return (
    <open-status closing-soon="30" suppressHydrationWarning dangerouslySetInnerHTML={content} />
  );
}
