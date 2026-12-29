<script lang="ts">
  // Pick an icon from three sets, chosen by chips: Emojis (every emoji, searchable by name), Doodles (the
  // hand-drawn space icons) and Icons (the whole Material Design pack the block icons come from). Doodles
  // and icons take a colour; with one already chosen, a colour recolours it straight away.
  // Values: an emoji, "name|#RRGGBB" (doodle) or "mdi:name|#RRGGBB" (icon).
  import { untrack } from "svelte";
  import { loadIcons } from "../spaces/SpaceIcon.svelte";
  import SpaceIcon from "../spaces/SpaceIcon.svelte";
  import Dialog from "./Dialog.svelte";
  import Glyph from "./Glyph.svelte";
  import { searchWords } from "./persianWords";
  import { glyphKind, loadMdi } from "./glyphs";
  import { sideScroll } from "./sideScroll";

  let { open = $bindable(false), value, onpick, title = "Choose an Icon" }: { open?: boolean; value: string; onpick: (v: string) => void; title?: string } = $props();

  type Tab = "emoji" | "doodle" | "icon";
  const TABS: [Tab, string][] = [["emoji", "Emojis"], ["doodle", "Doodles"], ["icon", "Icons"]];
  const COLORS = ["#6B8E76", "#D2791F", "#E53935", "#8E24AA", "#1E88E5", "#00897B", "#F9A825", "#6D4C41", "#546E7A", "#000000"];
  const COMMON = "💡 ⭐ ✅ ❌ ⚠️ ❗ ❓ 📌 🔥 ✨ 🎯 🚀 💬 📝 📖 📚 🔔 🔒 💎 🏆 🎉 ❤️ 💧 💊 🏋️ 🏃 🧘 🚴 🥗 🍎 😴 🧠 💻 🎸 🎨 🧴 🪥 🚿 🌱 ☀️ 🌙 📵 💰 🙏".split(" ");
  const MAX_ICONS = 240;

  let tab = $state<Tab>("emoji");
  let q = $state("");
  let color = $state(COLORS[0]);
  let category = $state("All");
  let emojiGroups = $state<[string, [string, string][]][]>([]);
  let doodleCats = $state<Record<string, string[]>>({});
  let mdi = $state<typeof import("./mdiIcons") | null>(null);

  $effect(() => {
    if (!open) return;
    untrack(() => {
      const k = glyphKind(value);
      tab = k;
      color = value.includes("|") ? (value.split("|")[1] ?? COLORS[0]) : COLORS[0];
      q = "";
      category = "All";
    });
    import("./emojiData").then((m) => (emojiGroups = m.EMOJI_GROUPS));
    loadIcons().then((m) => (doodleCats = m.ICON_CATEGORIES));
  });
  $effect(() => {
    if (open && tab === "icon" && !mdi) loadMdi().then((m) => (mdi = m));
  });
  function setTab(t: Tab) {
    tab = t;
    category = "All";
  }

  const query = $derived(q.trim().toLowerCase());
  const words = (s: string) => s.replaceAll("_", " ").replaceAll("-", " ");
  /** Every word typed appears somewhere in the name (in any order); Persian words look for their English names */
  const queryWords = $derived(query.split(/\s+/).filter(Boolean).map((w) => (/[\u0600-\u06FF]/.test(w) ? searchWords(w) : [w])));
  const matches = (text: string) => queryWords.every((alts) => alts.some((w) => text.includes(w)));

  // ---- Emojis: Common + Unicode's groups; a typed emoji is offered as it is
  const emojiShown = $derived.by(() => {
    if (!query) return [["Common", COMMON.map((e) => [e, ""])] as [string, [string, string][]], ...emojiGroups];
    const hits = emojiGroups.flatMap(([, l]) => l).filter(([, n]) => matches(n));
    return [["Results", hits] as [string, [string, string][]]];
  });
  const typedEmoji = $derived(/\p{Extended_Pictographic}/u.test(q) ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(q.trim())].at(-1)?.segment ?? "" : "");

  // ---- Doodles and icons
  const doodles = $derived(
    (category === "All" ? [...new Set(Object.values(doodleCats).flat())] : (doodleCats[category] ?? [])).filter((n) => !query || matches(words(n))),
  );
  const iconsAll = $derived(
    !mdi ? [] : (category === "All" ? Object.keys(mdi.MDI_ICONS) : (mdi.MDI_CATEGORIES[category] ?? [])).filter((n) => !query || matches(words(n) + " " + (mdi!.MDI_WORDS[n] ?? ""))),
  );
  const icons = $derived(iconsAll.slice(0, MAX_ICONS));
  const cats = $derived(tab === "doodle" ? Object.keys(doodleCats) : tab === "icon" && mdi ? Object.keys(mdi.MDI_CATEGORIES) : []);

  const current = $derived(value.replace(/^mdi:/, "").split("|")[0]);
  function setColor(c: string) {
    color = c;
    const k = glyphKind(value);
    if (k === "doodle") onpick(`${current}|${c.toUpperCase()}`);
    if (k === "icon") onpick(`mdi:${current}|${c.toUpperCase()}`);
  }
  /** An emoji closes the picker; a doodle or icon stays picked with the picker open, so a colour can follow */
  function choose(v: string) {
    onpick(v);
    if (glyphKind(v) === "emoji") open = false;
  }
</script>

<Dialog bind:open {title} confirmText={null} dismissText="Done" width={640}>
  <!-- The icon in use, kept as it is: a colour only recolours it -->
  <div class="now" role="status" aria-label="Current icon">
    <span class="now-icon"><Glyph value={value || "✅"} size={30} /></span>
    <span class="small muted">
      {#if glyphKind(value) === "emoji"}Your current icon. Pick another below, or a doodle or icon to colour.
      {:else}Your current icon. Click a colour to recolour it, pick another below, then Done.{/if}
    </span>
  </div>
  <div class="chips tabs" role="tablist" aria-label="Icon sets">
    {#each TABS as [k, label]}
      <button type="button" role="tab" aria-selected={tab === k} class={["chip", { selected: tab === k }]} onclick={() => setTab(k)}>{label}</button>
    {/each}
  </div>
  <input class="field" type="search" aria-label="Search icons" placeholder={tab === "emoji" ? "Search emojis (e.g. water, run, book)… or paste one" : tab === "doodle" ? "Search doodles…" : "Search 7,000+ icons…"} bind:value={q} />

  {#if tab !== "emoji"}
    <div class="colors" role="radiogroup" aria-label="Icon colour">
      {#each COLORS as c}
        <button type="button" role="radio" aria-checked={color.toLowerCase() === c.toLowerCase()} aria-label="Colour {c}" class={{ on: color.toLowerCase() === c.toLowerCase() }} style:background={c} onclick={() => setColor(c)}></button>
      {/each}
      <input type="color" aria-label="Any colour" value={color} onchange={(e) => setColor(e.currentTarget.value)} />
    </div>
    <div class="chips cats" {@attach sideScroll}>
      {#each ["All", ...cats] as c}
        <button type="button" class={["chip", { selected: category === c }]} onclick={() => (category = c)}>{c}</button>
      {/each}
    </div>
  {/if}

  <div class="body">
    {#if tab === "emoji"}
      {#if typedEmoji}
        <div class="grid emojis"><button type="button" aria-label="Emoji {typedEmoji}" onclick={() => choose(typedEmoji)}>{typedEmoji}</button></div>
      {/if}
      {#each emojiShown as [name, list] (name)}
        {#if list.length}
          <p class="small muted head">{name}</p>
          <div class="grid emojis">
            {#each list as [e, n] (e)}
              <button type="button" aria-label="Emoji {e}" title={n} class={{ on: e === value }} onclick={() => choose(e)}>{e}</button>
            {/each}
          </div>
        {/if}
      {/each}
      {#if query && !emojiShown[0][1].length && !typedEmoji}<p class="muted small">No emoji matches “{q.trim()}”.</p>{/if}
    {:else if tab === "doodle"}
      <div class="grid" role="listbox" aria-label="Doodles">
        {#each doodles as n (n)}
          <button type="button" role="option" aria-selected={glyphKind(value) === "doodle" && current === n} title={words(n)} aria-label={words(n)} onclick={() => choose(`${n}|${color.toUpperCase()}`)}>
            <SpaceIcon icon="{n}|{color}" size={26} />
          </button>
        {/each}
      </div>
      {#if !doodles.length}<p class="muted small">No doodle matches “{q.trim()}”.</p>{/if}
    {:else}
      {#if !mdi}
        <p class="muted small">Loading icons…</p>
      {:else}
        <div class="grid" role="listbox" aria-label="Icons">
          {#each icons as n (n)}
            <button type="button" role="option" aria-selected={glyphKind(value) === "icon" && current === n} title={words(n)} aria-label={words(n)} onclick={() => choose(`mdi:${n}|${color.toUpperCase()}`)}>
              <svg viewBox="0 0 24 24" width="26" height="26" style:color aria-hidden="true"><path d={mdi.MDI_ICONS[n]} fill="currentColor" /></svg>
            </button>
          {/each}
        </div>
        {#if iconsAll.length > MAX_ICONS}
          <p class="muted small">Showing {MAX_ICONS} of {iconsAll.length.toLocaleString()}: search or pick a category to find more.</p>
        {:else if !iconsAll.length}
          <p class="muted small">No icon matches “{q.trim()}”.</p>
        {/if}
      {/if}
    {/if}
  </div>
</Dialog>

<style>
  .now {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 10px;
    padding: 8px 12px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary) 8%, transparent);
  }
  .now-icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: var(--surface-container-highest);
  }
  .tabs {
    display: flex;
    gap: 6px;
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
  /* One line of categories that scrolls sideways; it never shrinks in a short window (its chips were cut off) */
  .cats {
    display: flex;
    flex-wrap: nowrap;
    gap: 6px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    padding-bottom: 8px;
    min-height: 46px;
  }
  .now,
  .tabs,
  .colors,
  .cats,
  .field {
    flex-shrink: 0;
  }
  .cats > * {
    flex: none;
  }
  .body {
    height: min(340px, 45vh);
    min-height: 160px;
    overflow-y: auto;
  }
  .head {
    margin: 8px 4px 2px;
    font-weight: 700;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(46px, 1fr));
    gap: 4px;
  }
  .grid.emojis {
    grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
    gap: 2px;
  }
  .grid button {
    height: 46px;
    border: none;
    border-radius: 10px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.35rem;
  }
  .grid.emojis button {
    height: 40px;
  }
  .grid button:hover,
  .grid button.on,
  .grid button[aria-selected="true"] {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
  }
</style>
