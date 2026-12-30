"use client";
import "biz-hours/element";

const hours = JSON.stringify({
  timeZone: "Europe/Stockholm",
  week: { mon: ["09:00-18:00"], sat: ["10:00-14:00"] },
});

export function ShopStatus() {
  return (
    <open-status hours={hours} closing-soon="30" suppressHydrationWarning>
      Opening hours: Monday 09:00–18:00, Saturday 10:00–14:00
    </open-status>
  );
}
