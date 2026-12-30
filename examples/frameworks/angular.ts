import { afterNextRender, Component, DestroyRef, inject, signal } from "@angular/core";
import { statusText, watchStatus } from "biz-hours/status";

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

@Component({
  selector: "shop-status",
  template: "<p>{{ label() }}</p>",
})
export class ShopStatus {
  protected readonly label = signal("");

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Runs in the browser only, so the server renders no status.
    afterNextRender(() => {
      destroyRef.onDestroy(
        watchStatus(bikeShop, options, (status) => this.label.set(statusText(status))),
      );
    });
  }
}
