<script setup lang="ts">
import "biz-hours/element";
import { ref } from "vue";
import { bikeShopDef, bikeShopJson } from "../../fixtures";

defineProps<{ changing?: boolean }>();
const renders = ref(0);
</script>

<template>
  <div :data-renders="renders">
    <button type="button" @click="renders++">Again</button>
    <open-status v-if="changing" :hours="renders < 2 ? bikeShopJson : null">
      <span v-if="renders === 0">Opening hours</span>
      <b v-else>Other hours</b>
    </open-status>
    <open-status v-else :hours="bikeShopDef" closing-soon="30" :data-renders="renders">
      Opening hours
    </open-status>
  </div>
</template>
