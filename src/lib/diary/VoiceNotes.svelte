<script lang="ts">
  // Voice notes of a diary day (laptop only, kept by day in laptop settings; the files are in Loom's
  // media folder): record, play, rename, remove.
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { backupApi } from "../api";
  import { laptop } from "../prefs.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  let { dateId }: { dateId: string } = $props();
  type Note = { url: string; name: string };
  const all = $derived(laptop.json<Record<string, Note[]>>("diary_voice", {}));
  const mine = $derived(all[dateId] ?? []);
  const setMine = (list: Note[]) => laptop.setJson("diary_voice", { ...laptop.json<Record<string, Note[]>>("diary_voice", {}), [dateId]: list });

  let srcs = $state<Record<string, string>>({});
  $effect(() => {
    for (const n of mine)
      if (!srcs[n.url]) backupApi.mediaPath(n.url).then((p) => p && (srcs = { ...srcs, [n.url]: convertFileSrc(p) }));
  });

  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let recording = $state(false);
  let seconds = $state(0);
  let tick: ReturnType<typeof setInterval> | undefined;
  async function record() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
      recorder = rec;
      chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = rec.mimeType || chunks[0]?.type || "audio/webm";
        const ext = mime.includes("mp4") || mime.includes("aac") ? "m4a" : "webm";
        const url = await backupApi.mediaAddKindBytes(await new Blob(chunks, { type: mime }).arrayBuffer(), ext, "audio");
        await setMine([...mine, { url, name: `Voice note ${new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` }]);
      };
      rec.start();
      recording = true;
      seconds = 0;
      tick = setInterval(() => seconds++, 1000);
    } catch {
      snackbar.show("The microphone isn't available. Check Windows Settings ▸ Privacy ▸ Microphone.");
    }
  }
  function stop() {
    clearInterval(tick);
    recording = false;
    recorder?.stop();
    recorder = null;
  }
  $effect(() => () => {
    if (recording) stop();
  });
  async function del(n: Note) {
    await setMine(mine.filter((x) => x.url !== n.url));
    snackbar.undo("Voice note removed", () => setMine([...(laptop.json<Record<string, Note[]>>("diary_voice", {})[dateId] ?? []), n]));
  }
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
</script>

<div class="voice">
  {#each mine as n (n.url)}
    <div class="vn">
      <input class="name" value={n.name} aria-label="Voice note name" dir="auto"
        onchange={(e) => setMine(mine.map((x) => (x.url === n.url ? { ...x, name: e.currentTarget.value.trim() || x.name } : x)))} />
      {#if srcs[n.url]}<audio controls preload="metadata" src={srcs[n.url]}></audio>{:else}<span class="small muted">Not on this computer</span>{/if}
      <button type="button" class="icon-btn" aria-label="Remove {n.name}" onclick={() => del(n)}>✕</button>
    </div>
  {/each}
  {#if recording}
    <button type="button" class="btn danger" onclick={stop}>● Stop ({mmss(seconds)})</button>
  {:else}
    <button type="button" class="btn text" onclick={record}>🎙 Record a voice note</button>
  {/if}
</div>

<style>
  .voice {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 10px;
  }
  .vn {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .name {
    border: none;
    background: transparent;
    color: var(--on-surface);
    font-weight: 600;
    min-width: 120px;
  }
  audio {
    height: 34px;
    flex: 1;
    min-width: 200px;
  }
</style>
