<script lang="ts">
  import { isWeb, thisDevice } from "$lib/flavor";
  // The first time Loom opens on a fresh install: three short steps (your name and calendar, bringing
  // your data over, a few tips). Anyone who already has data never sees it.
  import { goto } from "$lib/nav";
  import { invoke } from "@tauri-apps/api/core";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { list } from "../data/live.svelte";
  import { laptop, prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";

  let open = $state(false);
  let step = $state(0);
  let name = $state("");
  let jalali = $state(false);
  // Under the end-to-end tests it opens only when a test asks (fresh test data would show it every time)
  (window as any).__loomOnboarding = () => ((step = 0), (open = true));
  // Checked once when Loom opens (not again after Erase all, which would cover its Undo: it shows next time)
  let checked = false;
  $effect(() => {
    if (checked) return;
    checked = true;
    if (laptop.bool("onboarding_done")) return;
    invoke<boolean>("test_mode").then((testing) => !testing && firstRun());
  });
  function firstRun() {
    // Existing data (a name, habits or any logged day): not a first run
    Promise.all([list("habits"), list("daily_records", { limit: 1 }), list("diary_notes", { limit: 1 })]).then(([h, r, d]) => {
      if (prefs.str("user_name") || h.length || r.length || d.length) laptop.set("onboarding_done", "bool", true);
      else open = true;
    });
  }
  async function finish(next?: string) {
    if (name.trim()) await prefs.set("user_name", "string", name.trim());
    await prefs.set("calendar_system", "string", jalali ? "Jalali" : "Gregorian");
    await laptop.set("onboarding_done", "bool", true);
    await laptop.set("getting_started_on", "bool", true);
    open = false;
    if (next) goto(next);
  }
  // Safari only opens the file chooser right on a tap: it opens here, and Settings gets the chosen backup
  async function importBackup() {
    const path = await pickFile({ multiple: false, filters: [{ name: "Loom backup", extensions: ["zip", "json"] }] });
    if (typeof path !== "string") return;
    (window as any).__loomPendingImport = path;
    finish("/settings?import=1");
  }
  const TITLES = ["Welcome to Loom", "Bring your data", "You're set"];
</script>

<Dialog
  bind:open
  title={TITLES[step]}
  width={480}
  confirmText={step === 2 ? "Start" : "Next"}
  dismissText="Skip"
  onclose={async () => {
    await laptop.set("onboarding_done", "bool", true);
    await laptop.set("getting_started_on", "bool", true);
  }}
  onconfirm={() => {
    if (step < 2) step++;
    else return finish();
  }}>
  {#snippet extra()}
    {#if step > 0}<button type="button" class="btn text" onclick={() => step--}>Back</button>{/if}
  {/snippet}
  {#if step === 0}
    <div class="step">
      <p class="intro">Habits, health, tasks, a journal and your notes in one place. Two quick things first.</p>
      <div class="group">
        <label class="field-label" for="ob-name">Your name</label>
        <input id="ob-name" class="field" bind:value={name} dir="auto" placeholder="What should Loom call you?" />
        <span class="small muted">Used for the greeting on Home.</span>
      </div>
      <label class="option">
        <span class="opt-text">
          <b>Jalali calendar</b>
          <span class="small muted">Dates in the Solar Hijri calendar, weeks starting on Saturday</span>
        </span>
        <input type="checkbox" class="toggle" aria-label="Jalali calendar" bind:checked={jalali} />
      </label>
      <p class="small muted foot">Everything stays on {thisDevice}. You can change these any time in Settings.</p>
    </div>
  {:else if step === 1}
    <p>{isWeb ? "Already use Loom on a computer or an Android phone? Bring everything over, or start fresh." : "Already use Loom on your phone? Bring everything over, or start fresh."}</p>
    <div class="choices">
      <button type="button" class="choice" onclick={importBackup}><b>Import a backup</b><span class="small muted">{isWeb ? "A Loom backup ZIP from your computer, Android phone or another iPhone" : "A Loom backup ZIP from your phone or another computer"}</span></button>
      {#if !isWeb}<button type="button" class="choice" onclick={() => finish("/settings?pair=1")}><b>Pair my phone</b><span class="small muted">Sync over Wi-Fi with Loom on your phone</span></button>{/if}
      <button type="button" class="choice" onclick={() => step++}><b>Start fresh</b><span class="small muted">Begin with an empty Loom</span></button>
    </div>
  {:else}
    <ul class="tips">
      <li><b>Press and hold</b> anything to edit, move or delete it.</li>
      <li><b>Ctrl 1–6</b> opens Home, Health, Calendar, Journal, Spaces and Settings; <b>Ctrl K</b> finds anything; <b>?</b> lists every shortcut.</li>
      <li>The <b>Getting started</b> card on Home lists a few first steps; hide it any time.</li>
    </ul>
  {/if}
</Dialog>

<style>
  .step {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .intro {
    margin: 0;
    line-height: 1.5;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .group .field-label {
    margin: 0;
  }
  .option {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 14px;
    cursor: pointer;
  }
  .opt-text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    line-height: 1.4;
  }
  .toggle {
    flex: none;
    width: 20px;
    height: 20px;
    accent-color: var(--primary);
  }
  .foot {
    margin: 0;
  }
  .choices {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .choice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 14px;
    background: transparent;
    color: var(--on-surface);
    text-align: start;
  }
  .choice:hover {
    border-color: var(--primary);
    background: color-mix(in srgb, var(--primary) 8%, transparent);
  }
  .tips {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>
