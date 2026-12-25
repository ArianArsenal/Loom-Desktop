<script lang="ts">
  // Choose a space's icon: an emoji (the same picker as callouts), or one of the phone's drawings (by
  // category) and its colour. With a drawing already chosen, a colour recolours it straight away.
  // Saved as the emoji, or as "name|#RRGGBB" like the phone.
  import { untrack } from "svelte";
  import Dialog from "../ui/Dialog.svelte";
  import EmojiPicker from "./EmojiPicker.svelte";
  import { loadIcons } from "./SpaceIcon.svelte";
  import SpaceIcon from "./SpaceIcon.svelte";

  let { open = $bindable(false), icon, onpick }: { open?: boolean; icon: string; onpick: (icon: string) => void } = $props();
  const COLORS = ["#6B8E76", "#D2791F", "#E53935", "#8E24AA", "#1E88E5", "#00897B", "#F9A825", "#6D4C41", "#546E7A", "#000000"];
  let color = $state(COLORS[0]);
  let category = $state("All");
  let q = $state("");
  let cats = $state<Record<string, string[]>>({});
  let emojiOpen = $state(false);
  $effect(() => {
    if (!open) return;
    untrack(() => {
      const parts = icon.includes("|") ? icon.split("|") : null;
      color = parts?.[1] ?? COLORS[0];
      q = "";
    });
    loadIcons().then((m) => (cats = m.ICON_CATEGORIES));
  });
  /** The drawing in use (not an emoji) */
  const drawing = $derived(icon.includes("|") ? icon.split("|")[0] : null);
  function setColor(c: string) {
    color = c;
    if (drawing) onpick(`${drawing}|${c.toUpperCase()}`);
  }
  const names = $derived(
    (category === "All" ? [...new Set(Object.values(cats).flat())] : (cats[category] ?? [])).filter((n) => !q.trim() || n.replaceAll("_", " ").includes(q.trim().toLowerCase())),
  );
  function choose(value: string) {
    onpick(value);
    open = false;
  }
</script>

<Dialog bind:open title="Select Icon" confirmText={null} dismissText="Done" width={620}>
  <div class="row top">
    <button type="button" class="btn tonal emoji-btn" onclick={() => (emojiOpen = true)}>
      <span class="now">{drawing ? "🙂" : icon || "🙂"}</span> Choose an emoji…
    </button>
    <input class="field" type="search" placeholder="Search icons" aria-label="Search icons" bind:value={q} />
  </div>
  <div class="colors" role="radiogroup" aria-label="Icon colour">
    {#each COLORS as c}
      <button type="button" role="radio" aria-checked={color.toLowerCase() === c.toLowerCase()} aria-label="Colour {c}" class={{ on: color.toLowerCase() === c.toLowerCase() }} style:background={c} onclick={() => setColor(c)}></button>
    {/each}
    <input type="color" aria-label="Any colour" value={color} onchange={(e) => setColor(e.currentTarget.value)} />
    {#if drawing}<span class="small muted">Click a colour to recolour the icon.</span>{/if}
  </div>
  <div class="cats">
    {#each ["All", ...Object.keys(cats)] as c}
      <button type="button" class={["chip", { selected: category === c }]} onclick={() => (category = c)}>{c}</button>
    {/each}
  </div>
  <div class="grid" role="listbox" aria-label="Icons">
    {#each names as n (n)}
      <button type="button" role="option" aria-selected={drawing === n} title={n.replaceAll("_", " ")} aria-label={n.replaceAll("_", " ")} onclick={() => choose(`${n}|${color.toUpperCase()}`)}>
        <SpaceIcon icon="{n}|{color}" size={26} />
      </button>
    {/each}
  </div>
</Dialog>
<EmojiPicker bind:open={emojiOpen} value={drawing ? "" : icon} onpick={(e) => choose(e)} />

<style>
  .top {
    gap: 8px;
  }
  .emoji-btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .emoji-btn .now {
    font-size: 1.2rem;
  }
  .colors {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .colors button {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border: 2px solid transparent;
  }
  .colors button.on {
    border-color: var(--on-surface);
  }
  .colors input {
    width: 34px;
    height: 30px;
    border: none;
    background: transparent;
  }
  .cats {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding-bottom: 4px;
  }
  .cats > * {
    flex: none;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(46px, 1fr));
    gap: 4px;
    max-height: 300px;
    overflow-y: auto;
  }
  .grid button {
    height: 46px;
    border: none;
    border-radius: 10px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .grid button:hover,
  .grid button[aria-selected="true"] {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
  }
</style>
