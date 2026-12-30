// The template is compiled in the browser, which needs the compiler loaded first.
import "@angular/compiler";
import "../../../src/element";
import { type ApplicationRef, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { bikeShopDef } from "../../fixtures";

/** Read by each new component; a bootstrapped root component takes no inputs. */
const settings = { changing: false };

// The decorator, called as the function it is: the tests are not built with decorator syntax.
const ShopTag = Component({
  selector: "shop-tag",
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <div [attr.data-renders]="renders()">
      <button type="button" (click)="again()">Again</button>
      @if (changing) {
        <open-status [hours]="hours">
          @if (renders() === 0) {
            <span>Opening hours</span>
          } @else {
            <b>Other hours</b>
          }
        </open-status>
      } @else {
        <open-status [hours]="hours" closing-soon="30" [attr.data-renders]="renders()">
          Opening hours
        </open-status>
      }
    </div>
  `,
})(
  class {
    readonly changing = settings.changing;
    readonly hours = bikeShopDef;
    readonly renders = signal(0);

    again(): void {
      this.renders.update((count) => count + 1);
    }
  },
);

/** Starts the component in the `<shop-tag>` element of the page. */
export function startShopTag(changing: boolean): Promise<ApplicationRef> {
  settings.changing = changing;
  return bootstrapApplication(ShopTag);
}
