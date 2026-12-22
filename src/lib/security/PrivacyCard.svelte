<script lang="ts">
  // Settings ▸ Privacy: the in-app password (set, change, remove), "ask when Loom opens", and Lock now.
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { lock } from "./lock.svelte";
  import PasswordField from "./PasswordField.svelte";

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
      <p class="muted small">Forgot it? Removing it needs the old one. Your data itself isn't encrypted: the password keeps private things out of sight on this computer.</p>
    {:else}
      <div class="row actions">
        <button class="btn" onclick={() => start("set")}>Set a password</button>
      </div>
    {/if}
  </Card>
</div>

{#if step === "set" || step === "change-new"}
  <Dialog open title={step === "set" ? "Set a password" : "New password"} confirmText="Save" confirmEnabled={newOk} onclose={() => (step = null)} onconfirm={saveNew} width={400}>
    <label class="field-label" for="pw-new">Password (at least 4 characters)</label>
    <input id="pw-new" class="field full" type="password" autocomplete="new-password" bind:value={pw} />
    <label class="field-label" for="pw-again">The same again</label>
    <input id="pw-again" class="field full" type="password" autocomplete="new-password" bind:value={again} onkeydown={(e) => e.key === "Enter" && saveNew()} />
    {#if again && pw !== again}<p class="small err">They don't match.</p>{/if}
  </Dialog>
{:else if step === "change-old" || step === "remove"}
  <Dialog open title={step === "remove" ? "Remove the password?" : "Current password"} confirmText={step === "remove" ? "Remove" : "Next"} destructive={step === "remove"} onclose={() => (step = null)} onconfirm={() => field?.submit()} width={400}>
    <p class="small muted">{step === "remove" ? "Private spaces and entries will open without asking. Enter the current password to remove it." : "Enter the current password first."}</p>
    <PasswordField bind:this={field} onok={afterOld} />
  </Dialog>
{/if}

<style>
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
