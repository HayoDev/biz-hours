# Live status in a framework

`openStatus`, `statusText` and `watchStatus` from `biz-hours/status` are plain functions, so each
framework needs only a few lines. Every `ShopStatus` component below shows the label in a `<p>`,
renders it empty on the server and in the first browser render, so a cached page never shows a wrong
status and hydration matches, and stops its timer when it is removed.

The schedule and the options are constants outside the component. Keep it that way for a schedule
of your own, or restart the watch when it changes.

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

The tag has not been tested inside the other frameworks on this page; use their examples.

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
