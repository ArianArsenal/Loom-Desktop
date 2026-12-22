<script lang="ts">
  // "Enter your password" when something private is opened (one prompt for the whole app).
  import Dialog from "../ui/Dialog.svelte";
  import { lock } from "./lock.svelte";
  import PasswordField from "./PasswordField.svelte";

  let field: PasswordField | undefined = $state();
</script>

{#if lock.asking}
  <Dialog open title="Enter your password" confirmText="Unlock" onclose={() => lock.answer(false)} onconfirm={() => field?.submit()} width={400}>
    <p class="small muted">{lock.asking.reason}</p>
    <PasswordField bind:this={field} onok={() => lock.answer(true)} />
  </Dialog>
{/if}
