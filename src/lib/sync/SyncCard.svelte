<script lang="ts">
  // Settings ▸ Sync: the paired phone, the last sync, Sync now and Unpair.
  import { page } from "$app/state";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import SyncDialog from "./SyncDialog.svelte";
  import { sync } from "./sync.svelte";
  import { isTestApp } from "../flavor";

  // /settings?pair=1 (from the first-run dialog) opens the Sync window straight away
  let open = $state(page.url.searchParams.get("pair") === "1");
  let askUnpair = $state(false);
  $effect(() => {
    sync.refresh();
  });
  // The card's own facts (the window's status also carries them)
  const phone = $derived(sync.status.phone);
  const last = $derived(sync.status.lastSync);
  function ago(ms: number): string {
    const min = Math.round((Date.now() - ms) / 60000);
    if (min < 1) return "just now";
    if (min < 60) return `${min} min ago`;
    const h = Math.round(min / 60);
    if (h < 24) return `${h} h ago`;
    return new Date(ms).toLocaleDateString();
  }
  async function unpair() {
    await sync.unpair();
    askUnpair = false;
    snackbar.show("Unpaired");
  }
</script>

<div id="sync">
  <Card title="Sync with your phone">
    <p class="muted">
      Over your Wi-Fi, without the internet. New things, edits and deletions go both ways; if something changed on both, you choose which to keep.
      Settings and goals stay on each device.
    </p>
    {#if phone}
      <p class="small" data-testid="sync-paired">Paired with <b>{phone}</b>{#if last} · last synced {ago(last)}{/if}</p>
    {/if}
    {#if isTestApp}<p class="small error-text">Sync is off in Loom Test Features, so test data never reaches your phone.</p>{/if}
    <div class="row actions">
      <button class="btn" disabled={isTestApp} onclick={() => (open = true)}>{phone ? "Sync now" : "Pair your phone"}</button>
      {#if phone}
        <span class="spacer"></span>
        <button class="btn text danger" onclick={() => (askUnpair = true)}>Unpair</button>
      {/if}
    </div>
    <p class="muted small">Loom only listens while the Sync window is open, so it uses no battery or data otherwise.</p>
  </Card>
</div>

<SyncDialog bind:open />

{#if askUnpair}
  <Dialog open title="Unpair {phone}?" confirmText="Unpair" destructive onclose={() => (askUnpair = false)} onconfirm={unpair} width={420}>
    <p class="small muted">Your data stays on both. To sync again, you'll pair with a new code.</p>
  </Dialog>
{/if}

<style>
  .actions {
    gap: 8px;
    flex-wrap: wrap;
  }
</style>
