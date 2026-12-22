<script lang="ts">
  // Pick an emoji: a grid of common ones by group, or type / paste any emoji (Win + . opens Windows'
  // own emoji panel). Used for callout icons.
  import Dialog from "../ui/Dialog.svelte";

  let { open = $bindable(false), value, onpick }: { open?: boolean; value: string; onpick: (emoji: string) => void } = $props();
  const GROUPS: Record<string, string> = {
    Common: "💡 ⭐ ✅ ❌ ⚠️ ❗ ❓ 📌 📍 🔥 ✨ 🎯 🚀 💬 📝 📖 📚 🔔 🔒 🔑 💎 🏆 🎉 ❤️ 💙 💚 💛 🧡 💜 🖤",
    Faces: "😀 😃 😄 😁 😆 😅 😂 🙂 😉 😊 😇 🥰 😍 🤩 😎 🤓 🧐 🤔 😐 😴 😌 😢 😭 😤 😡 🤯 😱 🥳 🤗 🙃",
    Hands: "👍 👎 👏 🙌 👋 🤝 🙏 ✌️ 🤞 👌 💪 ✍️ 👉 👈 👆 👇",
    Objects: "📅 📆 ⏰ ⌛ 💻 📱 ⌨️ 🖥️ 📷 🎧 🎵 🎮 📦 🧰 🔧 🔨 🧪 💊 🩺 💰 💳 🛒 🎁 🏠 🚗 ✈️ 🗺️ 🧭",
    Nature: "🌱 🌿 🍀 🌸 🌻 🌙 ☀️ ⛅ 🌧️ ❄️ 🌊 🌍 🐶 🐱 🦊 🐻 🐼 🦁 🐢 🦋",
    Food: "🍎 🍌 🍓 🥑 🥕 🍞 🧀 🥚 🍗 🍕 🍔 🍜 🍣 🍰 🍫 ☕ 🍵 🥤 💧",
    Activity: "🏋️ 🏃 🚴 🧘 🏊 ⚽ 🏀 🎾 🥊 🧗 🎨 🎬 🎤 🎸 📸 🧩",
    Symbols: "➕ ➖ ✖️ ➗ 💯 ♻️ ⭕ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🔺 🔻 🔷 🔶 ▶️ ⏸️ ⏹️ 🔁 ℹ️ 🆕 🆗",
  };
  let typed = $state("");
  $effect(() => {
    if (open) typed = value;
  });
  function choose(e: string) {
    onpick(e);
    open = false;
  }
  /** The last emoji typed (a few code points, so flags and skin tones stay whole) */
  const lastEmoji = (t: string) => {
    const segs = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(t.trim())].map((s) => s.segment);
    return segs.at(-1) ?? "";
  };
</script>

<Dialog bind:open title="Choose an Emoji" confirmText="Use it" confirmEnabled={!!lastEmoji(typed)} onconfirm={() => choose(lastEmoji(typed))} width={520}>
  <div class="row top">
    <input class="field typed" aria-label="Type an emoji" placeholder="🙂" bind:value={typed} />
    <span class="small muted">Type or paste any emoji, or press Win + . for all of them.</span>
  </div>
  <div class="groups">
    {#each Object.entries(GROUPS) as [name, list]}
      <p class="small muted head">{name}</p>
      <div class="grid">
        {#each list.split(" ") as e}
          <button type="button" aria-label="Emoji {e}" class={{ on: e === value }} onclick={() => choose(e)}>{e}</button>
        {/each}
      </div>
    {/each}
  </div>
</Dialog>

<style>
  .top {
    gap: 10px;
    align-items: center;
  }
  .typed {
    width: 80px;
    flex: none;
    font-size: 1.3rem;
    text-align: center;
  }
  .groups {
    max-height: 360px;
    overflow-y: auto;
  }
  .head {
    margin: 8px 4px 2px;
    font-weight: 700;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
    gap: 2px;
  }
  .grid button {
    height: 40px;
    border: none;
    border-radius: 10px;
    background: transparent;
    font-size: 1.35rem;
  }
  .grid button:hover,
  .grid button.on {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
  }
</style>
