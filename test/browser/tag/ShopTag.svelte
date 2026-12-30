<script lang="ts">
  import "biz-hours/element";
  import { bikeShopDef, bikeShopJson } from "../../fixtures";

  let { changing = false }: { changing?: boolean } = $props();
  let renders = $state(0);
</script>

<div data-renders={renders}>
  <button type="button" onclick={() => renders++}>Again</button>
  {#if changing}
    <open-status hours={renders < 2 ? bikeShopJson : null}>
      {#if renders === 0}<span>Opening hours</span>{:else}<b>Other hours</b>{/if}
    </open-status>
  {:else}
    <open-status hours={bikeShopDef} closing-soon="30" data-renders={renders}>
      Opening hours
    </open-status>
  {/if}
</div>
