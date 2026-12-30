// The template is compiled in the browser, which needs the compiler loaded first.
import "@angular/compiler";
import "../../../src/element";
import {
  type ApplicationRef,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  type EnvironmentProviders,
  type Provider,
  signal,
} from "@angular/core";
import { type BootstrapContext, bootstrapApplication } from "@angular/platform-browser";
import { bikeShopDef, bikeShopJson } from "../../fixtures";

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
        <open-status [attr.hours]="renders() < 2 ? json : null">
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
    readonly json = bikeShopJson;
    readonly renders = signal(0);

    again(): void {
      this.renders.update((count) => count + 1);
    }
  },
);

interface Start {
  providers?: (Provider | EnvironmentProviders)[];
  /** Given by the server renderer. */
  context?: BootstrapContext;
}

/** Starts the component in the `<shop-tag>` element of the page. */
export function startShopTag(
  changing: boolean,
  { providers = [], context }: Start = {},
): Promise<ApplicationRef> {
  settings.changing = changing;
  return bootstrapApplication(ShopTag, { providers }, context);
}
