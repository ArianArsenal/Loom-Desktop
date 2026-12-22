<script lang="ts">
  // Loom opened with "Ask for the password when Loom opens": nothing shows until it's entered.
  import { lock } from "./lock.svelte";
  import PasswordField from "./PasswordField.svelte";

  let field: PasswordField | undefined = $state();
</script>

<div class="lock-screen" role="dialog" aria-modal="true" aria-label="Loom is locked">
  <div class="box">
    <img src="/favicon.png" alt="" width="56" height="56" />
    <h1>Loom is locked</h1>
    <p class="small muted">Enter your password to open it.</p>
    <PasswordField bind:this={field} onok={() => {}} />
    <button type="button" class="btn" onclick={() => field?.submit()}>Unlock</button>
  </div>
</div>

<style>
  .lock-screen {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--surface);
  }
  .box {
    width: 320px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
  }
  h1 {
    font-size: 1.4rem;
    font-weight: 800;
  }
  .btn {
    width: 100%;
  }
</style>
