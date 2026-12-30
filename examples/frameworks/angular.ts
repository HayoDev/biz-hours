import { Component, CUSTOM_ELEMENTS_SCHEMA } from "@angular/core";
import "biz-hours/element";

const hours = JSON.stringify({
  timeZone: "Europe/Stockholm",
  week: {
    mon: ["09:00-18:00"],
    tue: ["09:00-18:00"],
    wed: ["09:00-18:00"],
    thu: ["09:00-18:00"],
    fri: ["09:00-18:00"],
    sat: ["10:00-14:00"],
  },
});

@Component({
  selector: "shop-status",
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <open-status [attr.hours]="hours" closing-soon="30">
      Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00
    </open-status>
  `,
})
export class ShopStatus {
  protected readonly hours = hours;
}
