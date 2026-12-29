<script lang="ts">
  // The Sync window: the code (first time), waiting for the phone, choosing between the two versions
  // of anything changed on both, and what happened. Closing it stops listening.
  import UiIcon from "../ui/UiIcon.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { refreshAll } from "../launch";
  import { sync, fieldName, shown, counts, listDiff, type Choice, type Conflict, type Part } from "./sync.svelte";

  let { open = $bindable(false) }: { open?: boolean } = $props();

  let picks = $state<Record<number, Choice>>({});
  let sending = $state(false);
  let refreshed = $state(false);
  const st = $derived(sync.status);
  const conflicts = $derived(st.conflicts ?? []);
  const left = $derived(conflicts.filter((c) => !picks[c.id]).length);
  const lastPick = $derived.by(() => {
    const done = conflicts.filter((c) => picks[c.id]);
    return done.length ? picks[done[done.length - 1].id] : null;
  });

  $effect(() => {
    if (open) {
      picks = {};
      refreshed = false;
      sync.open();
    }
  });
  // Show the new data everywhere once the sync is saved
  $effect(() => {
    if (st.stage === "done" && !refreshed) {
      refreshed = true;
      refreshAll();
    }
  });

  function close() {
    sync.close();
    open = false;
  }
  function pick(c: Conflict, choice: Choice) {
    picks = { ...picks, [c.id]: choice };
  }
  /** The same choice for everything not chosen yet ("both" only where it can be) */
  function rest(choice: Choice) {
    const next = { ...picks };
    for (const c of conflicts) if (!next[c.id]) next[c.id] = choice === "both" && !c.canKeepBoth ? "laptop" : choice;
    picks = next;
  }
  async function save() {
    sending = true;
    try {
      await sync.choose(picks);
    } finally {
      sending = false;
    }
  }
  const pickName = (c: Choice) => (c === "phone" ? "Keep phone's" : c === "laptop" ? "Keep laptop's" : "Keep both");
  const spaced = (code: string) => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);
  const wide = $derived(st.stage === "choosing" ? 720 : 480);
</script>

{#snippet items(parts: Part[], on: boolean)}
  <ul class={["val", "items", { on }]}>
    {#each parts as part, i (i)}
      <li class={part.mark} title={part.mark === "only" ? "Only on this side" : part.mark === "changed" ? "Different on the other side" : undefined}>
        {part.text}{#if part.mark === "only"}<span class="tag">only here</span>{:else if part.mark === "changed"}<span class="tag">differs</span>{/if}
        {#if part.detail}<span class="detail">{part.detail}</span>{/if}
      </li>
    {:else}
      <li class="none">(none)</li>
    {/each}
  </ul>
{/snippet}


<Dialog bind:open title={st.stage === "choosing" ? "Changed on both" : "Sync with your phone"} width={wide} onclose={close}>
  {#if st.stage === "waiting" || st.stage === "pairing" || st.stage === ""}
    {#if st.phone}
      <p>On <b>{st.phone}</b>, open Loom ▸ Settings ▸ <b>Sync with laptop</b> and press Sync.</p>
      {#if st.message}<p class="small warn">{st.message}</p>{/if}
      <div class="wait" aria-live="polite"><span class="dot"></span> {st.stage === "pairing" ? st.message : "Waiting for your phone…"}</div>
      <details class="small muted">
        <summary>Pairing a different phone?</summary>
        <p>Type this code on it: <b class="code-sm" data-testid="sync-code">{spaced(st.code)}</b></p>
      </details>
    {:else}
      <p>On your phone, open Loom ▸ Settings ▸ <b>Sync with laptop</b>, then type this code:</p>
      <div class="code" data-testid="sync-code" aria-label="Pairing code">{spaced(st.code)}</div>
      {#if st.message}<p class="small warn">{st.message}</p>{/if}
      <div class="wait" aria-live="polite"><span class="dot"></span> {st.stage === "pairing" ? st.message : "Waiting for your phone…"}</div>
      <p class="small muted">You need the code only once: after that, pressing Sync on both is enough.</p>
    {/if}
    {#if st.addresses.length}
      <p class="small muted">Phone can't find this laptop? Both must be on the same Wi-Fi (or the phone's hotspot). You can also type this address on the phone: <b class="mono">{st.addresses.join(", ")}</b></p>
    {/if}
  {:else if st.stage === "syncing"}
    <div class="wait" aria-live="polite"><span class="dot"></span> {st.message || "Syncing…"}</div>
    <p class="small muted">Keep both devices on this screen until it's done.</p>
  {:else if st.stage === "choosing"}
    <p class="muted">{st.message} Nothing is saved on either device until you've chosen.</p>
    <div class="list">
      {#each conflicts as c (c.id)}
        <section class={["conflict", { chosen: picks[c.id] }]} data-testid="conflict">
          <h3>{c.label}</h3>
          {#if c.what === "edit"}
            <div class="grid">
              <span></span><span class="col">On your phone</span><span class="col">On this laptop</span>
              {#each c.fields as f (f.field)}
                {@const diff = listDiff(f.phone, f.laptop)}
                <span class="fname">{fieldName(f.field)}</span>
                {#if diff}
                  {@render items(diff.phone, picks[c.id] === "phone" || picks[c.id] === "both")}
                  {@render items(diff.laptop, picks[c.id] === "laptop" || picks[c.id] === "both")}
                {:else}
                  <span class={["val", { on: picks[c.id] === "phone" || picks[c.id] === "both" }]}>{shown(f.field, f.phone)}</span>
                  <span class={["val", { on: picks[c.id] === "laptop" || picks[c.id] === "both" }]}>{shown(f.field, f.laptop)}</span>
                {/if}
              {/each}
            </div>
            <div class="row picks">
              <button type="button" class={["btn", picks[c.id] === "phone" ? "" : "tonal"]} onclick={() => pick(c, "phone")}>Keep phone's</button>
              <button type="button" class={["btn", picks[c.id] === "laptop" ? "" : "tonal"]} onclick={() => pick(c, "laptop")}>Keep laptop's</button>
              {#if c.canKeepBoth}
                <button type="button" class={["btn", picks[c.id] === "both" ? "" : "tonal"]} onclick={() => pick(c, "both")}>Keep both</button>
              {/if}
            </div>
          {:else}
            <p class="small">{c.what === "phoneDeleted" ? "Deleted on your phone, but changed on this laptop since the last sync." : "Deleted on this laptop, but changed on your phone since the last sync."}</p>
            <div class="row picks">
              <button type="button" class={["btn", picks[c.id] === (c.what === "phoneDeleted" ? "phone" : "laptop") ? "" : "tonal"]} onclick={() => pick(c, c.what === "phoneDeleted" ? "phone" : "laptop")}>Delete it</button>
              <button type="button" class={["btn", picks[c.id] === (c.what === "phoneDeleted" ? "laptop" : "phone") ? "" : "tonal"]} onclick={() => pick(c, c.what === "phoneDeleted" ? "laptop" : "phone")}>Keep it</button>
            </div>
          {/if}
        </section>
      {/each}
    </div>
  {:else if st.stage === "done"}
    <p class="ok" data-testid="sync-done"><UiIcon name="check-circle" size={18} /> Synced</p>
    {#if st.summary}
      <p>On your phone: {counts(st.summary.phone)}.<br />On this laptop: {counts(st.summary.laptop)}.</p>
      {#if st.summary.filesIn || st.summary.filesOut}
        <p class="small muted">Photos and files: {st.summary.filesIn} came from the phone, {st.summary.filesOut} went to it.</p>
      {/if}
    {/if}
  {:else if st.stage === "error"}
    <p class="err" data-testid="sync-error">{st.message}</p>
    <p class="small muted">Nothing was changed. {st.open ? "Press Sync on your phone to try again." : "Get a new code, then press Sync on your phone."}</p>
  {:else if st.stage === "closed"}
    <p>{st.message || "Stopped listening for your phone."}</p>
  {/if}

  {#snippet actions()}
    {#if st.stage === "choosing"}
      {#if left > 0 && lastPick}
        <button type="button" class="btn text" onclick={() => rest(lastPick)}>{pickName(lastPick)} for the other {left}</button>
      {/if}
      <div class="spacer"></div>
      <button type="button" class="btn text" onclick={close}>Cancel sync</button>
      <button type="button" class="btn" disabled={left > 0 || sending} onclick={save}>{left > 0 ? `${left} left to choose` : "Save on both"}</button>
    {:else}
      <div class="spacer"></div>
      {#if st.stage === "closed"}<button type="button" class="btn tonal" onclick={() => sync.open()}>Listen again</button>{/if}
      {#if st.stage === "error" && !st.open}<button type="button" class="btn tonal" onclick={() => sync.open()}>Get a new code</button>{/if}
      <button type="button" class={["btn", st.stage === "done" ? "" : "text"]} onclick={close}>{st.stage === "done" ? "Done" : "Close"}</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .code {
    font-size: 2.6rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-align: center;
    padding: 12px;
    border-radius: 16px;
    background: var(--surface-container-highest, var(--surface-container));
    font-variant-numeric: tabular-nums;
  }
  .code-sm,
  .mono {
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.04em;
  }
  .wait {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--on-surface-variant);
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--primary);
    animation: pulse 1.4s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.25;
    }
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-height: 56vh;
    overflow: auto;
    padding-right: 4px;
  }
  .conflict {
    border-radius: 16px;
    padding: 14px 16px;
    background: var(--surface-container);
    border: 1px solid transparent;
  }
  .conflict.chosen {
    border-color: var(--outline-variant, var(--outline));
    opacity: 0.85;
  }
  h3 {
    font-size: 1rem;
    font-weight: 600;
    margin-bottom: 8px;
  }
  .grid {
    display: grid;
    grid-template-columns: max-content 1fr 1fr;
    gap: 6px 12px;
    align-items: start;
    font-size: 0.9rem;
  }
  .col {
    font-weight: 600;
    color: var(--on-surface-variant);
    font-size: 0.8rem;
  }
  .fname {
    color: var(--on-surface-variant);
  }
  .val {
    word-break: break-word;
    padding: 2px 6px;
    border-radius: 6px;
  }
  .val.on {
    background: color-mix(in srgb, var(--primary) 18%, transparent);
  }
  .items {
    list-style: none;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .items li.only,
  .items li.changed {
    font-weight: 600;
  }
  .items li.none {
    color: var(--on-surface-variant);
  }
  .detail {
    display: block;
    font-weight: 400;
    font-size: 0.8rem;
    color: var(--on-surface-variant);
  }
  .tag {
    font-size: 0.7rem;
    font-weight: 500;
    margin-left: 6px;
    padding: 1px 6px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--primary) 25%, transparent);
    white-space: nowrap;
  }
  .picks {
    gap: 8px;
    margin-top: 10px;
    flex-wrap: wrap;
  }
  .ok {
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--primary);
  }
  .err {
    color: var(--error);
  }
  .warn {
    color: var(--error);
  }
</style>
