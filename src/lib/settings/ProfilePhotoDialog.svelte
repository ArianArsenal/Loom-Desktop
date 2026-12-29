<script lang="ts">
  // Picks a profile picture from the computer, then lets it be moved (drag, or the arrow keys) and zoomed
  // (the slider, the mouse wheel, or + and −) inside a circle. Saving keeps a 320×320 copy in Loom's media
  // folder (so it goes into backups with the other photos) and sets "profile_photo" to it.
  import { backupApi } from "../api";
  import { prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  const V = 240; // the circle on screen
  const OUT = 320; // the saved picture
  const MAX_ZOOM = 4;

  let input: HTMLInputElement | undefined = $state();
  let open = $state(false);
  let src = $state("");
  let img: HTMLImageElement | undefined = $state();
  let nat = $state({ w: 0, h: 0 });
  let zoom = $state(1);
  let pos = $state({ x: 0, y: 0 });
  let saving = $state(false);

  const base = $derived(nat.w && nat.h ? V / Math.min(nat.w, nat.h) : 1);
  const size = $derived({ w: nat.w * base * zoom, h: nat.h * base * zoom });
  const clamp = (p: { x: number; y: number }, s = size) => ({ x: Math.min(0, Math.max(V - s.w, p.x)), y: Math.min(0, Math.max(V - s.h, p.y)) });

  /** Opens the computer's file picker */
  export function pick() {
    input?.click();
  }
  function chosen(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    (e.currentTarget as HTMLInputElement).value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) return snackbar.show("That file isn't a picture.");
    if (src) URL.revokeObjectURL(src);
    src = URL.createObjectURL(f);
    nat = { w: 0, h: 0 };
    zoom = 1;
    open = true;
  }
  function loaded() {
    nat = { w: img!.naturalWidth, h: img!.naturalHeight };
    pos = clamp({ x: (V - size.w) / 2, y: (V - size.h) / 2 });
  }
  /** Zooms around the circle's middle, so what's in the middle stays there */
  function setZoom(z: number) {
    const next = Math.min(MAX_ZOOM, Math.max(1, z));
    const k = next / zoom;
    const s = { w: size.w * k, h: size.h * k };
    const c = V / 2;
    pos = clamp({ x: c - (c - pos.x) * k, y: c - (c - pos.y) * k }, s);
    zoom = next;
  }
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const start = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    const move = (ev: PointerEvent) => (pos = clamp({ x: ev.clientX - start.x, y: ev.clientY - start.y }));
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 30 : 8;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) pos = clamp({ x: pos.x + moves[e.key][0], y: pos.y + moves[e.key][1] });
    else if (e.key === "+" || e.key === "=") setZoom(zoom + 0.2);
    else if (e.key === "-") setZoom(zoom - 0.2);
    else return;
    e.preventDefault();
  }
  async function save() {
    if (!img || !nat.w) return;
    saving = true;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = OUT;
      const ctx = canvas.getContext("2d")!;
      const k = OUT / V;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, pos.x * k, pos.y * k, size.w * k, size.h * k);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("The picture couldn't be made");
      const url = await backupApi.mediaAddBytes(await blob.arrayBuffer(), "jpg");
      await prefs.set("profile_photo", "string", url);
      open = false;
    } catch (err) {
      snackbar.show(String(err));
    } finally {
      saving = false;
    }
  }
  $effect(() => () => {
    if (src) URL.revokeObjectURL(src);
  });
</script>

<input bind:this={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden aria-label="Choose a profile picture" onchange={chosen} />

<Dialog bind:open title="Profile picture" confirmText={saving ? "Saving…" : "Save"} confirmEnabled={!!nat.w && !saving} onconfirm={save} width={360}>
  <p class="small muted">Drag to move it, and zoom with the slider or the mouse wheel.</p>
  <div
    class="frame"
    style:width="{V}px"
    style:height="{V}px"
    role="slider"
    tabindex="0"
    aria-label="Picture position (arrow keys move it, + and − zoom)"
    aria-valuenow={Math.round(zoom * 100)}
    aria-valuemin={100}
    aria-valuemax={MAX_ZOOM * 100}
    onpointerdown={down}
    onkeydown={key}
    onwheel={(e) => {
      e.preventDefault();
      setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    }}>
    {#if src}
      <img bind:this={img} {src} alt="" draggable="false" onload={loaded}
        style:width="{size.w}px" style:height="{size.h}px" style:transform="translate({pos.x}px, {pos.y}px)" />
    {/if}
    <span class="ring" aria-hidden="true"></span>
  </div>
  <label class="zoom small">
    <span>Zoom</span>
    <input type="range" min="1" max={MAX_ZOOM} step="0.01" aria-label="Zoom" value={zoom} oninput={(e) => setZoom(+e.currentTarget.value)} />
  </label>
</Dialog>

<style>
  .frame {
    position: relative;
    margin: 12px auto;
    border-radius: 50%;
    overflow: hidden;
    cursor: grab;
    touch-action: none;
    background: var(--surface-container-high);
  }
  .frame:active {
    cursor: grabbing;
  }
  .frame:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 3px;
  }
  img {
    position: absolute;
    top: 0;
    left: 0;
    max-width: none;
    user-select: none;
    pointer-events: none;
  }
  .ring {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--on-surface) 25%, transparent);
    pointer-events: none;
  }
  .zoom {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .zoom input {
    flex: 1;
  }
</style>
