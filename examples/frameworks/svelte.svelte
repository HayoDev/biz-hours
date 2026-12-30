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
