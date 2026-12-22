<script lang="ts">
  // Importing a backup: "Add to my data" (per area: keep both, keep mine or use imported) or
  // "Replace everything" (a full restore). Either way a confirmation says what will happen first.
  import { backupApi, type ImportArea, type ImportChoice } from "../api";
  import Dialog from "./Dialog.svelte";

  let { path = $bindable(""), ondone }: { path: string; ondone: (message: string) => void } = $props();

  let areas = $state<ImportArea[]>([]);
  let error = $state("");
  let mode = $state<"add" | "replace">("add");
  let choices = $state<Record<string, ImportChoice>>({});
  let confirming = $state(false);
  let busy = $state(false);

  $effect(() => {
    if (!path) return;
    const p = path;
    areas = [];
    error = "";
    mode = "add";
    confirming = false;
    backupApi
      .previewImport(p)
      .then((a) => {
        if (p !== path) return;
        areas = a;
        choices = Object.fromEntries(a.map((x) => [x.key, "both"]));
      })
      .catch((e) => (error = String(e)));
  });

  const CHOICES: [ImportChoice, string][] = [
    ["both", "Keep both"],
    ["mine", "Keep mine"],
    ["theirs", "Use imported"],
  ];
  const inFile = $derived(areas.filter((a) => a.file > 0));
  const notInFile = $derived(areas.filter((a) => a.file === 0));
  const name = (file: string) => file.split(/[\\/]/).pop();

  /** Each area's things, singular and plural */
  const NOUNS: Record<string, [string, string]> = {
    tasks: ["task", "tasks"],
    habits: ["habit", "habits"],
    workouts: ["logged exercise", "logged exercises"],
    library: ["exercise", "exercises"],
    routines: ["routine", "routines"],
    days: ["day or food", "days and foods"],
    skincare: ["skincare item", "skincare items"],
    diary: ["entry", "entries"],
    spaces: ["space", "spaces"],
    birthdays: ["birthday", "birthdays"],
    fasting: ["fast", "fasts"],
    settings: ["setting", "settings"],
  };
  const of = (n: number, key: string) => `${n} ${(NOUNS[key] ?? ["item", "items"])[n === 1 ? 0 : 1]}`;
  /** "is" or "are" (stay/stays…) for a count */
  const verb = (n: number, one: string, many: string) => (n === 1 ? one : many);

  /** What each area's choice will do, in plain words */
  function outcome(a: ImportArea): { text: string; warn?: boolean } {
    const c = choices[a.key];
    const yours = of(a.mine, a.key);
    const theirs = of(a.file, a.key);
    const out = `the file's ${theirs} ${verb(a.file, "is", "are")} left out`;
    const added = `the file's ${theirs} ${verb(a.file, "is", "are")} added`;
    if (c === "mine") return { text: a.mine ? `your ${yours} ${verb(a.mine, "stays", "stay")} as ${verb(a.mine, "it is", "they are")}; ${out}.` : `nothing is imported; ${out}.` };
    if (c === "theirs") return a.mine ? { text: `your ${yours} ${verb(a.mine, "is", "are")} removed and ${added} instead.`, warn: true } : { text: `${added}.` };
    if (a.key === "settings") return { text: `settings you don't have yet are added; your ${yours} keep their values.` };
    return { text: a.mine ? `what's new among the file's ${theirs} is added to your ${yours}.` : `${added}.` };
  }
  const anyBothShared = $derived(areas.some((a) => a.file > 0 && a.mine > 0 && choices[a.key] === "both" && a.key !== "settings"));
  const anyReplace = $derived(inFile.some((a) => choices[a.key] === "theirs" && a.mine > 0));

  async function run() {
    busy = true;
    try {
      if (mode === "replace") {
        ondone(await backupApi.importFrom(path));
      } else {
        const r = await backupApi.mergeImport(path, $state.snapshot(choices));
        const parts = [
          r.added && `${r.added} added`,
          r.combined && `${r.combined} combined`,
          r.replaced && `${r.replaced} replaced`,
          r.skipped && `${r.skipped} already here`,
        ].filter(Boolean);
        ondone(`Imported: ${parts.join(", ") || "nothing new"}`);
      }
      confirming = false;
      path = "";
    } catch (e) {
      ondone(String(e));
    } finally {
      busy = false;
    }
  }
</script>

<Dialog open={!!path && !confirming} title="Import a backup" width={640} confirmText="Import…" confirmEnabled={!!areas.length && !error} onclose={() => { if (!confirming) path = ""; }} onconfirm={() => { confirming = true; }}>
  <p class="muted small file" title={path}>{name(path)}</p>
  {#if error}
    <p class="error-text" role="alert">{error}</p>
  {:else if !areas.length}
    <p class="muted">Reading the backup…</p>
  {:else}
    <div class="modes" role="radiogroup" aria-label="How to import">
      <button type="button" role="radio" aria-checked={mode === "add"} class={["mode", { on: mode === "add" }]} onclick={() => (mode = "add")}>
        <b>Add to my data</b>
        <span class="small muted">Choose for each part. Nothing of yours is lost unless you pick "Use imported".</span>
      </button>
      <button type="button" role="radio" aria-checked={mode === "replace"} class={["mode", { on: mode === "replace" }]} onclick={() => (mode = "replace")}>
        <b>Replace everything</b>
        <span class="small muted">A full restore: this computer gets exactly the backup's data.</span>
      </button>
    </div>
    {#if mode === "add"}
      <div class="areas">
        {#each inFile as a (a.key)}
          <div class="area">
            <span class="what">
              <b>{a.label}</b>
              <span class="small muted">You have {a.mine} · the file has {a.file}</span>
            </span>
            <div class="seg" role="radiogroup" aria-label={a.label}>
              {#each CHOICES as [c, label]}
                <button type="button" role="radio" aria-checked={choices[a.key] === c} class={{ on: choices[a.key] === c, warn: c === "theirs" }} onclick={() => (choices[a.key] = c)}>{label}</button>
              {/each}
            </div>
          </div>
        {/each}
      </div>
      {#if notInFile.length}
        <p class="small muted">Not in this file, so left as they are: {notInFile.map((a) => a.label).join(", ")}.</p>
      {/if}
    {/if}
  {/if}
</Dialog>

<Dialog open={confirming} title={mode === "replace" ? "Replace all data?" : "Import into your data?"} width={560} confirmText={busy ? "Importing…" : "Confirm"} confirmEnabled={!busy} destructive={mode === "replace" || anyReplace} onclose={() => (confirming = false)} onconfirm={run}>
  {#if mode === "replace"}
    <p>Everything on this computer is replaced with the backup: every task, log, entry, space and setting you have now is removed.</p>
  {:else}
    <p>If you confirm:</p>
    <ul class="effects">
      {#each inFile as a (a.key)}
        {@const ef = outcome(a)}
        <li class={{ warn: ef.warn }}><b>{a.label}:</b> {ef.text}</li>
      {/each}
    </ul>
    {#if anyBothShared}
      <p class="small">With "Keep both", exact duplicates are skipped, and things in both (the same day, habit, section or exercise) are combined rather than doubled.</p>
    {/if}
  {/if}
  <p class="small muted">A safety copy of everything is saved first, so you can import it back if this wasn't what you wanted.</p>
</Dialog>

<style>
  .file {
    margin-top: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .modes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 12px;
  }
  .mode {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px;
    border: 1.5px solid color-mix(in srgb, var(--on-surface) 15%, transparent);
    border-radius: 12px;
    background: transparent;
    text-align: start;
    color: var(--on-surface);
  }
  .mode.on {
    border-color: var(--primary);
    background: color-mix(in srgb, var(--primary) 10%, transparent);
  }
  .areas {
    display: flex;
    flex-direction: column;
    max-height: 48vh;
    overflow-y: auto;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .area {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 2px;
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .seg {
    display: flex;
    flex: none;
    border-radius: 9px;
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
    padding: 2px;
  }
  .seg button {
    border: none;
    background: transparent;
    padding: 5px 9px;
    border-radius: 7px;
    font-size: 0.8rem;
    color: var(--on-surface);
    white-space: nowrap;
  }
  .seg button.on {
    background: var(--primary);
    color: var(--on-primary);
  }
  .seg button.on.warn {
    background: var(--error);
    color: var(--on-error, #fff);
  }
  .effects {
    margin: 0 0 10px;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .effects li.warn {
    color: var(--error);
  }
</style>
