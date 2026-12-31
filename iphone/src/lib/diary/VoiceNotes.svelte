<script lang="ts">
  // Voice notes of a diary day (laptop only, see voice.ts): small players under the title. Recording is
  // started and stopped from the mic in the entry's top bar (toggle()).
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { backupApi } from "../api";
  import { snackbar } from "../ui/snackbar.svelte";
  import Icon from "../ui/Icon.svelte";
  import { setVoice, voiceOf, type VoiceNote } from "./voice";
  import { thisDevice } from "$lib/flavor";

  let {
    dateId,
    recording = $bindable(false),
    seconds = $bindable(0),
    onadded,
  }: { dateId: string; recording?: boolean; seconds?: number; onadded?: () => void } = $props();

  const mine = $derived(voiceOf(dateId));

  let srcs = $state<Record<string, string>>({});
  let unplayable = $state<Record<string, boolean>>({});
  $effect(() => {
    for (const n of mine)
      if (!srcs[n.url]) backupApi.mediaPath(n.url).then((p) => p && (srcs = { ...srcs, [n.url]: convertFileSrc(p) }));
  });

  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let tick: ReturnType<typeof setInterval> | undefined;
  // The entry was deleted while recording: the recording is thrown away
  let dropIt = false;
  async function record() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/mp4", "audio/webm;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
      const day = dateId;
      recorder = rec;
      chunks = [];
      dropIt = false;
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (dropIt) return;
        const mime = rec.mimeType || chunks[0]?.type || "audio/webm";
        const ext = mime.includes("mp4") || mime.includes("aac") ? "m4a" : "webm";
        try {
          const url = await backupApi.mediaAddKindBytes(await new Blob(chunks, { type: mime }).arrayBuffer(), ext, "audio");
          await setVoice(day, [...voiceOf(day), { url, name: `Voice note ${new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` }]);
          onadded?.();
        } catch (err) {
          snackbar.show(`The voice note couldn't be saved: ${err}`);
        }
      };
      rec.start();
      recording = true;
      seconds = 0;
      tick = setInterval(() => seconds++, 1000);
    } catch {
      snackbar.show("The microphone isn't available. Allow it when asked, or in Settings ▸ Safari ▸ Microphone.");
    }
  }
  function stop() {
    clearInterval(tick);
    recording = false;
    recorder?.stop();
    recorder = null;
  }
  /** The mic button: starts or stops recording */
  export const toggle = () => (recording ? stop() : record());
  /** Stops a recording without keeping it */
  export function discard() {
    if (!recording) return;
    dropIt = true;
    stop();
  }
  $effect(() => () => {
    if (recording) stop();
  });
  async function del(n: VoiceNote) {
    await setVoice(dateId, mine.filter((x) => x.url !== n.url));
    const day = dateId;
    snackbar.undo("Voice note removed", () => setVoice(day, [...voiceOf(day), n]));
  }
</script>

{#if mine.length}
  <div class="voice" aria-label="Voice notes">
    {#each mine as n (n.url)}
      <div class="vn">
        <Icon name="mic" size={16} />
        <input class="name" value={n.name} aria-label="Voice note name" dir="auto"
          onchange={(e) => setVoice(dateId, mine.map((x) => (x.url === n.url ? { ...x, name: e.currentTarget.value.trim() || x.name } : x)))} />
        {#if unplayable[n.url]}<span class="small muted">This recording's format can't play on {thisDevice}</span>
        {:else if srcs[n.url]}<audio controls preload="metadata" src={srcs[n.url]} onerror={() => (unplayable = { ...unplayable, [n.url]: true })}></audio>
        {:else}<span class="small muted">Not on {thisDevice}</span>{/if}
        <button type="button" class="icon-btn x" aria-label="Remove {n.name}" title="Remove" onclick={() => del(n)}><Icon name="close" size={16} /></button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .voice {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 2px 0 10px;
  }
  .vn {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 4px 2px 10px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
    color: var(--on-surface-variant);
    max-width: 100%;
  }
  .name {
    border: none;
    background: transparent;
    color: var(--on-surface);
    font-size: 0.85rem;
    font-weight: 600;
    width: 120px;
    min-width: 0;
  }
  audio {
    height: 32px;
    width: 240px;
    max-width: 100%;
  }
  .x {
    width: 28px;
    height: 28px;
  }
</style>
