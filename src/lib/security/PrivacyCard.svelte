<script lang="ts">
  // Settings ▸ Privacy: the in-app password (set, change, remove), "ask when Loom opens", and Lock now.
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { lock } from "./lock.svelte";
  import PasswordField from "./PasswordField.svelte";
  import { laptop } from "../prefs.svelte";
  import { resealAll, vault } from "./vault";

  type Step = "set" | "change-old" | "change-new" | "remove";
  let step = $state<Step | null>(null);
  let pw = $state("");
  let again = $state("");
  let field: PasswordField | undefined = $state();
  const newOk = $derived(pw.length >= 4 && pw === again);
  function start(s: Step) {
    pw = "";
    again = "";
    step = s;
  }
  async function saveNew() {
    if (!newOk) return;
    await lock.setPassword(pw);
    snackbar.show(step === "set" ? "Password set" : "Password changed");
    step = null;
  }
  // ---- Encryption (laptop only, opt-in, with a clear warning first)
  let encAsk = $state(false);
  let encSure = $state(false);
  let encBusy = $state(false);
  async function setEncryption(on: boolean) {
    if (!(await lock.require(on ? "Enter your password to encrypt private things." : "Enter your password to turn encryption off."))) return;
    if (!vault.ready) return void snackbar.show("Lock and unlock once (Lock now, then open something private), then try again");
    encBusy = true;
    try {
      if (on) await laptop.set("enc_private", "bool", true);
      await resealAll(on);
      if (!on) await laptop.set("enc_private", "bool", false);
      snackbar.show(on ? "Private entries and spaces are encrypted" : "Encryption off: private things are stored as plain text again");
    } catch (e) {
      snackbar.show(String(e));
    } finally {
      encBusy = false;
      encAsk = false;
    }
  }
  async function afterOld() {
    if (step === "remove") {
      await lock.removePassword();
      snackbar.show("Password removed");
      step = null;
    } else start("change-new");
  }
</script>

<div id="privacy">
  <Card title="Privacy">
    <p class="muted">
      A password for this computer: private spaces and private diary entries ask for it before they open. Once entered, they stay open until Loom closes.
    </p>
    {#if lock.hasPassword}
      <label class="switch-row">
        <span>
          Ask for it when Loom opens
          <span class="muted small sub">Nothing shows until the password is entered</span>
        </span>
        <input type="checkbox" aria-label="Ask for the password when Loom opens" checked={lock.onStart} onchange={(e) => lock.setOnStart(e.currentTarget.checked)} />
      </label>
      <div class="row actions">
        <button class="btn tonal" onclick={() => start("change-old")}>Change password</button>
        <button class="btn text" onclick={() => { lock.lockNow(); snackbar.show("Locked"); }}>Lock now</button>
        <span class="spacer"></span>
        <button class="btn text danger" onclick={() => start("remove")}>Remove password</button>
      </div>
      <label class="switch-row">
        <span>
          Encrypt private entries and spaces
          <span class="muted small sub">{vault.enabled ? "On: they're stored encrypted with your password (AES-256)" : "Off: the password keeps them out of sight, but they're stored as plain text"}</span>
        </span>
        <input type="checkbox" aria-label="Encrypt private entries and spaces" checked={vault.enabled} disabled={encBusy} onchange={(e) => { const on = e.currentTarget.checked; e.currentTarget.checked = vault.enabled; if (on) { encSure = false; encAsk = true; } else setEncryption(false); }} />
      </label>
      <p class="muted small">Forgot it? Removing it needs the old one.{vault.enabled ? " With encryption on, a forgotten password means the private things can't be opened by anyone." : ""}</p>
    {:else}
      <div class="row actions">
        <button class="btn" onclick={() => start("set")}>Set a password</button>
      </div>
    {/if}
  </Card>
</div>

<Dialog bind:open={encAsk} title="Encrypt private things?" confirmText="Encrypt" destructive confirmEnabled={encSure && !encBusy} onconfirm={() => setEncryption(true)} width={480}>
  <p><b>Read this first.</b> Private diary entries and private spaces will be stored encrypted with your password.</p>
  <ul class="warn">
    <li><b>Forget the password and they're gone.</b> Nobody can open them, not even with a backup.</li>
    <li><b>The phone can't read them.</b> Backups and phone sync carry them encrypted; on the phone they show as scrambled text. Don't edit them there.</li>
    <li>Things made private while Loom is locked are encrypted the next time you unlock it.</li>
    <li>You can turn it off again here (with the password).</li>
  </ul>
  <label class="row small"><input type="checkbox" bind:checked={encSure} /> I understand: a forgotten password can't be recovered</label>
</Dialog>

{#if step === "set" || step === "change-new"}
  <Dialog open title={step === "set" ? "Set a password" : "New password"} confirmText="Save" confirmEnabled={newOk} onclose={() => (step = null)} onconfirm={saveNew} width={400}>
    <label class="field-label" for="pw-new">Password (at least 4 characters)</label>
    <input id="pw-new" class="field full" type="password" autocomplete="new-password" bind:value={pw} />
    <label class="field-label" for="pw-again">The same again</label>
    <input id="pw-again" class="field full" type="password" autocomplete="new-password" bind:value={again} />
    {#if again && pw !== again}<p class="small err">They don't match.</p>{/if}
  </Dialog>
{:else if step === "change-old" || step === "remove"}
  <Dialog open title={step === "remove" ? "Remove the password?" : "Current password"} confirmText={step === "remove" ? "Remove" : "Next"} destructive={step === "remove"} onclose={() => (step = null)} onconfirm={() => field?.submit()} width={400}>
    <p class="small muted">{step === "remove" ? "Private spaces and entries will open without asking. Enter the current password to remove it." : "Enter the current password first."}</p>
    <PasswordField bind:this={field} onok={afterOld} />
  </Dialog>
{/if}

<style>
  .warn {
    margin: 8px 0;
    padding-inline-start: 1.2em;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 44px;
    cursor: pointer;
  }
  .switch-row input[type="checkbox"] {
    flex: none;
    width: 20px;
    height: 20px;
    accent-color: var(--primary);
  }
  .sub {
    display: block;
  }
  .actions {
    gap: 8px;
    flex-wrap: wrap;
  }
  .full {
    width: 100%;
    box-sizing: border-box;
    margin-bottom: 8px;
  }
  .err {
    color: var(--error);
  }
</style>
