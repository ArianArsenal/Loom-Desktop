<script lang="ts">
  import { thisDevice } from "$lib/flavor";
  // Image, video, audio and file blocks. Each is picked from a file (images also pasted) and copied into
  // Loom's media folder in the phone's url form, so backups carry it. Audio can also be recorded from the
  // microphone and played at 1×–2×; a file shows its name, opens in its own app, and PDFs preview here.
  import UiIcon from "../../ui/UiIcon.svelte";
  import Icon from "../../ui/Icon.svelte";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { backupApi } from "../../api";
  import type { Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import { extOf, mediaSrc } from "../../ui/mediaSrc";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { useEditor } from "../editorState.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const kind = $derived(({ IMAGE: "image", VIDEO: "video", AUDIO: "audio", FILE: "file" } as Record<string, string>)[block.type] ?? "file");
  const FILTERS: Record<string, string[]> = {
    image: ["jpg", "jpeg", "png", "gif", "webp", "bmp"],
    video: ["mp4", "webm", "mov", "m4v", "mkv"],
    audio: ["mp3", "m4a", "aac", "wav", "ogg", "opus", "webm", "flac"],
  };

  let src = $state<string | null>(null);
  let missing = $state(false);
  $effect(() => {
    const u = block.url;
    src = null;
    missing = false;
    if (u) mediaSrc(u).then((s) => (u === block.url ? ((src = s), (missing = !s)) : null));
  });

  async function pick() {
    const filters = FILTERS[kind] ? [{ name: kind[0].toUpperCase() + kind.slice(1), extensions: FILTERS[kind] }] : [];
    const path = await pickFile({ multiple: false, filters });
    if (typeof path !== "string") return;
    try {
      const [url, name] = await backupApi.mediaAddKind(path, kind);
      ed.update(block.id, kind === "file" || kind === "audio" ? { url, content: block.content || name } : { url });
    } catch (e) {
      snackbar.show(String(e));
    }
  }
  async function onpaste(e: ClipboardEvent) {
    if (locked || kind !== "image") return;
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
    if (!f) return;
    e.preventDefault();
    ed.update(block.id, { url: await backupApi.mediaAddKindBytes(await f.arrayBuffer(), f.type.split("/")[1].replace("jpeg", "jpg"), "image") });
  }
  function remove() {
    const before = block.url;
    ed.update(block.id, { url: "" });
    snackbar.undo(`${kind === "file" ? "File" : kind[0].toUpperCase() + kind.slice(1)} removed`, () => ed.update(block.id, { url: before }));
  }
  let big = $state(false);

  // ---- Recording a voice note
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let recording = $state(false);
  let seconds = $state(0);
  let tick: ReturnType<typeof setInterval> | undefined;
  async function record() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Windows records WebM (Opus); a Mac's engine records MP4 audio (AAC), saved as .m4a
      const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
      recorder = rec;
      chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = rec.mimeType || chunks[0]?.type || "audio/webm";
        const blob = new Blob(chunks, { type: mime });
        const ext = mime.includes("mp4") || mime.includes("aac") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        const url = await backupApi.mediaAddKindBytes(await blob.arrayBuffer(), ext, "audio");
        ed.update(block.id, { url, content: block.content || `Voice note ${new Date().toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}` });
      };
      recorder.start();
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
  let audio: HTMLAudioElement | undefined = $state();
  let speed = $state(1);
  const SPEEDS = [1, 1.25, 1.5, 2];
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const fileName = $derived(block.content || (block.url.split("/").pop() ?? "File"));
</script>

<div class={["media", kind]} role="group" aria-label={kind === "file" ? "File" : kind[0].toUpperCase() + kind.slice(1)} tabindex="-1" {onpaste}>
  {#if !block.url}
    <div class="empty">
      {#if kind === "audio"}
        {#if recording}
          <span class="rec" aria-live="polite">● Recording {mmss(seconds)}</span>
          <button type="button" class="btn danger" onclick={stop}>Stop Recording</button>
        {:else if !locked}
          <button type="button" class="btn" onclick={record}><UiIcon name="microphone" size={18} /> Record</button>
          <button type="button" class="btn tonal" onclick={pick}>Upload</button>
        {/if}
      {:else if !locked}
        <button type="button" class="btn tonal" onclick={pick}>{({ image: "Select Image", video: "Select Video", file: "Select File" } as Record<string, string>)[kind]}</button>
        {#if kind === "image"}<span class="small muted">or paste a photo here</span>{/if}
      {:else}
        <span class="small muted">Nothing here yet.</span>
      {/if}
    </div>
  {:else if missing}
    <div class="empty"><span class="small muted">This {kind} isn't on {thisDevice}.</span>{#if !locked}<button type="button" class="btn text" onclick={remove}>Remove</button>{/if}</div>
  {:else if kind === "image"}
    <div class="img">
      {#if src}<button type="button" class="view" aria-label="View full screen" onclick={() => (big = true)}><img {src} alt={block.content} /></button>{/if}
      {#if !locked}
        <div class="tools">
          <button type="button" class="tool" aria-label="Replace image" title="Replace image" onclick={pick}><Icon name="image" size={18} /></button>
          <button type="button" class="tool del" aria-label="Remove image" title="Remove image" onclick={remove}><Icon name="delete" size={18} /></button>
        </div>
      {/if}
    </div>
  {:else if kind === "video"}
    <div class="vid">
      <!-- svelte-ignore a11y_media_has_caption -->
      {#if src}<video {src} controls preload="metadata"></video>{/if}
      {#if !locked}<button type="button" class="pill corner" onclick={remove}>Remove</button>{/if}
    </div>
  {:else if kind === "audio"}
    <div class="aud">
      <input class="name" aria-label="Audio name" value={fileName} readonly={locked} dir="auto" oninput={(e) => ed.update(block.id, { content: e.currentTarget.value }, `aname:${block.id}`)} />
      {#if src}<audio bind:this={audio} {src} controls preload="metadata"></audio>{/if}
      <button type="button" class="btn text small-btn" title="Playback speed" onclick={() => {
        speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
        if (audio) audio.playbackRate = speed;
      }}>{speed}×</button>
      {#if !locked}<button type="button" class="btn text small-btn danger" onclick={remove}>Remove</button>{/if}
    </div>
  {:else}
    <div class="filerow">
      <span class="ic" aria-hidden="true"><UiIcon name={extOf(block.url) === "pdf" ? "file-pdf-box" : "paperclip"} size={24} /></span>
      <span class="spacer">
        <b dir="auto">{fileName}</b>
        <span class="small muted block">{extOf(block.url).toUpperCase() || "File"}</span>
      </span>
      <button type="button" class="btn tonal small-btn" onclick={() => backupApi.openExternal(block.url).catch((e) => snackbar.show(String(e)))}>Open</button>
      {#if !locked}<button type="button" class="btn text small-btn danger" onclick={remove}>Remove</button>{/if}
    </div>
    {#if extOf(block.url) === "pdf" && src}
      <iframe class="pdf" title={fileName} src={src}></iframe>
    {/if}
  {/if}
</div>

<Dialog bind:open={big} title={block.content || "Image"} confirmText={null} dismissText="Close" width={1000}>
  {#if src}<img class="full" {src} alt={block.content} />{/if}
</Dialog>

<style>
  .media {
    margin: 6px 0;
    outline: none;
  }
  .empty {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px;
    border: 1px dashed color-mix(in srgb, var(--on-surface) 25%, transparent);
    border-radius: 12px;
  }
  .rec {
    color: var(--error);
    font-weight: 700;
  }
  .img,
  .vid {
    position: relative;
    display: inline-block;
    max-width: 100%;
  }
  .view {
    display: block;
    padding: 0;
    border: none;
    background: transparent;
  }
  .img img {
    display: block;
    max-width: 100%;
    max-height: 520px;
    border-radius: 12px;
  }
  /* Under the picture (not over it), so a small picture's buttons never cover the row's handle on the left */
  .tools {
    display: flex;
    gap: 4px;
    margin-top: 4px;
    opacity: 0;
  }
  .img:hover .tools,
  .tools:focus-within {
    opacity: 1;
  }
  .tool {
    display: flex;
    padding: 5px;
    border: none;
    border-radius: 8px;
    color: var(--on-surface-variant);
    background: var(--surface-container-high);
  }
  .tool:hover {
    color: var(--on-surface);
  }
  .tool.del:hover {
    color: var(--error);
  }
  .pill {
    padding: 5px 10px;
    border: none;
    border-radius: 14px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 0.78rem;
  }
  .corner {
    position: absolute;
    top: 8px;
    right: 8px;
  }
  video {
    display: block;
    max-width: 100%;
    max-height: 480px;
    border-radius: 12px;
    background: #000;
  }
  .aud,
  .filerow {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .aud audio {
    flex: 1;
    min-width: 200px;
    height: 36px;
  }
  .name {
    width: 170px;
    border: none;
    background: transparent;
    font-weight: 600;
    color: var(--on-surface);
    outline: none;
  }
  .ic {
    font-size: 1.6rem;
  }
  .block {
    display: block;
  }
  .small-btn {
    min-height: 30px;
    font-size: 0.8rem;
  }
  .pdf {
    display: block;
    width: 100%;
    height: 520px;
    margin-top: 8px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
    border-radius: 12px;
  }
  .full {
    display: block;
    max-width: 100%;
    max-height: 75vh;
    margin: 0 auto;
  }
</style>
