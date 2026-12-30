# Live status in a framework

The `<open-status>` tag from `biz-hours/element` is written the same way in every framework: the
schedule as JSON text in `hours`, and your plain opening hours inside the tag. The hours are part of
server-rendered HTML, so the status shows as soon as the script has run, also before the framework
has started. Until then, and without JavaScript, visitors see the plain hours.

Each example below is run in Chromium by the tests of this package. The tests also render the tag on
the server in each framework, hydrate it with the tag registered before and after, and let the
framework replace what is inside the tag. They use Angular 22, Preact 11, React 19, Solid 2,
Svelte 5 and Vue 3.5.

Want your own markup, or the status as data? Go to [a label of your own](#a-label-of-your-own).

The tag never changes what is inside it, so you can put any markup of the framework there.

A page that is rendered in the browser only can also set the `hours` property to the schedule as an
object. Do not do that with server rendering: HTML holds only text, and React and Preact do not set
the property when they hydrate, so the tag would stay on the plain hours. Use `JSON.stringify`.

## Angular

`CUSTOM_ELEMENTS_SCHEMA` tells Angular that the tag is not a component of its own.

```ts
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
```

## Astro

The hours are worked out when the page is built or rendered, and the script keeps the label current
in the browser. No framework component is needed. Tried by hand with Astro 7.5.

```astro
---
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
---

<open-status hours={hours} closing-soon="30">
  Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00
</open-status>

<script>
  import "biz-hours/element";
</script>
```

## Preact

The `declare module` part is for TypeScript only.

```tsx
import "biz-hours/element";
import type { HTMLAttributes } from "preact";

declare module "preact" {
  namespace JSX {
    interface IntrinsicElements {
      "open-status": HTMLAttributes<HTMLElement> & { hours?: string; "closing-soon"?: string };
    }
  }
}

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

export function ShopStatus() {
  return (
    <open-status hours={hours} closing-soon="30">
      Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00
    </open-status>
  );
}
```

## React

The `declare module` part is for TypeScript only. The tag sets its `state` attribute itself, and
`suppressHydrationWarning` keeps React from warning about that when it hydrates server HTML.

```tsx
"use client";
import "biz-hours/element";
import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "open-status": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        hours?: string;
        "closing-soon"?: string;
      };
    }
  }
}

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

export function ShopStatus() {
  return (
    <open-status hours={hours} closing-soon="30" suppressHydrationWarning>
      Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00
    </open-status>
  );
}
```

### Next.js

The component above works as it is, in a page of the `app` folder. `"use client"` is needed, as the
import registers the tag in the browser; the tag and its hours are still in the HTML from the
server. Tried by hand with Next.js 16.5.

### React Router and Remix

The component above works as it is, without `"use client"`. Tried by hand with React Router 8.5 in
framework mode, which is what became of Remix 2. Remix 3 does not use React and has not been tried.

## Solid

For Solid 2. The `declare module` part is for TypeScript only. An object goes in `prop:hours`; a
plain `hours` sets an attribute, which takes text only.

```tsx
import type { JSX } from "@solidjs/web";
import "biz-hours/element";

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "open-status": JSX.HTMLAttributes<HTMLElement> & { hours?: string; "closing-soon"?: string };
    }
  }
}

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

export function ShopStatus() {
  return (
    <open-status hours={hours} closing-soon="30">
      Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00
    </open-status>
  );
}
```

## Svelte

For Svelte 5.

```svelte
<script lang="ts">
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
</script>

<open-status {hours} closing-soon="30">
  Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00
</open-status>
```

## Vue

Tell the template compiler that the tag is not a Vue component, or Vue warns that it cannot resolve
it. With Vite that is
`vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "open-status" } } })`.

```vue
<script setup lang="ts">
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
</script>

<template>
  <open-status :hours="hours" closing-soon="30">
    Opening hours: Monday to Friday 09:00–18:00, Saturday 10:00–14:00
  </open-status>
</template>
```

### Nuxt

The component is the same. The setting goes in `nuxt.config.ts`. Tried by hand with Nuxt 4.7.

```ts
export default defineNuxtConfig({
  vue: { compilerOptions: { isCustomElement: (tag) => tag === "open-status" } },
});
```

## A label of your own

To write the label yourself, or to use the status as data, call `watchStatus` from
`biz-hours/status` when the component is in the page, and the function it returns when the component
is removed. In React:

```tsx
"use client";
import { statusText, watchStatus } from "biz-hours/status";
import { useEffect, useState } from "react";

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
```

`status` also has the parts, for markup of your own: `state` (such as `"closing-soon"`), `isOpen`, and
`change`, with the `type` and the moment (`at`) of the next opening or closing.

The label is empty on the server and in the first browser render, so a cached page never shows a
wrong status and hydration matches. The schedule and the options are constants outside the component;
restart the watch if yours change.

The same component for [Angular](../examples/own-label/angular.ts),
[Preact](../examples/own-label/preact.tsx), [Solid](../examples/own-label/solid.tsx),
[Svelte](../examples/own-label/svelte.svelte) and [Vue](../examples/own-label/vue.vue) is in the
repository.
