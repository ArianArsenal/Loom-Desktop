<script lang="ts">
  import { prefs } from "$lib/prefs.svelte";
  import { clock, homeDateLabel } from "$lib/dates.svelte";
</script>

<div style="padding: 24px 32px">
  <h1>Hello{prefs.str("user_name") ? `, ${prefs.str("user_name")}` : ""}</h1>
  <p class="muted">{homeDateLabel(clock.today)}</p>
</div>
