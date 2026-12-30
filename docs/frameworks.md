# Live status in a framework

`openStatus`, `statusText` and `watchStatus` from `biz-hours/status` are plain functions, so each
framework needs only a few lines. Every `ShopStatus` component below shows the label in a `<p>`,
renders it empty on the server and in the first browser render, so a cached page never shows a wrong
status and hydration matches, and stops its timer when it is removed.

The schedule and the options are constants outside the component. Keep it that way for a schedule
of your own, or restart the watch when it changes.

The `<open-status>` tag from `biz-hours/element` works inside each of these frameworks too, with
the schedule given as its `hours` property. How to write that differs, so each section ends with a
note on it. Those notes are about rendering in the browser; only React was tested with
server-rendered HTML.

## Angular

```ts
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
```

### The `<open-status>` tag in Angular

Import `biz-hours/element`, add `CUSTOM_ELEMENTS_SCHEMA` to the `schemas` of the component, and
bind the schedule as a property: `<open-status [hours]="bikeShop">Opening hours: …</open-status>`.
Angular removes a `<script>` from a template and from `[innerHTML]`, so the JSON child is not an
option here.

This was tried once with Angular 22 in Chromium and is not part of the test suite: the label stayed
when the component rendered again, also when Angular replaced the fallback.

## Preact

```tsx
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
```

### The `<open-status>` tag in Preact

Import `biz-hours/element` and pass the schedule as a prop, which Preact sets as the property:
`<open-status hours={bikeShop}>Opening hours: …</open-status>`. Tested with Preact 11 in Chromium:
the label stays when the component renders again, also when Preact replaces the fallback.

## React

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

### The `<open-status>` tag in React

The tag writes into its own children, and React must not manage the same nodes. Hand it the content
as one constant HTML string, as below. This was tested with React 19 in Chromium: the label stays
when the parent renders again, and server-rendered HTML hydrates without errors, also when the tag
has already rewritten it.

```tsx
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
```

Do not write the script and the fallback as JSX children. In the same tests, with JSX children:

- A static fallback kept the label when rendered in the browser only.
- A fallback that React removes later, such as `{open && <span>…</span>}`, threw on `removeChild`.
- Hydrating server-rendered HTML after the tag was registered reported a hydration mismatch.

For the tag in the other frameworks, see the note at the end of each section.

## Solid

For Solid 2. With Solid 1, use `onMount(() => onCleanup(watchStatus(…)))` in place of the
`onSettled` call, with `onMount` and `onCleanup` imported from `solid-js`.

```tsx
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
```

### The `<open-status>` tag in Solid

Import `biz-hours/element` and set the property with the `prop:` prefix:
`<open-status prop:hours={bikeShop}>Opening hours: …</open-status>`. A plain `hours={bikeShop}`
sets an attribute, and the tag then logs that it has no schedule.

This was tried once with Solid 2 in Chromium and is not part of the test suite: the label stayed
when a signal changed, also when Solid replaced the fallback.

## Svelte

For Svelte 5.

```svelte
<script module lang="ts">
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
</script>

<script lang="ts">
  import { statusText, watchStatus } from "biz-hours/status";

  let label = $state("");

  // Effects run in the browser only; the returned function runs when the component is removed.
  $effect(() =>
    watchStatus(bikeShop, options, (status) => {
      label = statusText(status);
    }),
  );
</script>

<p>{label}</p>
```

### The `<open-status>` tag in Svelte

Import `biz-hours/element` and pass the schedule, which Svelte sets as the property:
`<open-status hours={bikeShop}>Opening hours: …</open-status>`. Tested with Svelte 5 in Chromium:
the label stays when the component renders again, also when Svelte replaces the fallback.

## Vue

```vue
<script lang="ts">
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
</script>

<script setup lang="ts">
import { statusText, watchStatus } from "biz-hours/status";
import { onMounted, onUnmounted, ref } from "vue";

const label = ref("");
let stop: (() => void) | undefined;

onMounted(() => {
  stop = watchStatus(bikeShop, options, (status) => {
    label.value = statusText(status);
  });
});
onUnmounted(() => stop?.());
</script>

<template>
  <p>{{ label }}</p>
</template>
```

### The `<open-status>` tag in Vue

Import `biz-hours/element` and bind the schedule as a property:
`<open-status :hours="bikeShop">Opening hours: …</open-status>`. Tell the template compiler that the
tag is not a Vue component, or Vue warns that it cannot resolve it. With Vite that is
`vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "open-status" } } })`.

Keep the fallback fixed. Tested with Vue 3.5 in Chromium: the label stays when the component
renders again, but a fallback that Vue replaces later, such as one with `v-if`, throws on
`insertBefore`.
