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
