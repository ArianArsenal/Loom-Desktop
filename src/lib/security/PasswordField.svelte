<script lang="ts">
  // Enter the password: checks it, says when it's wrong, and counts down while too many tries were wrong.
  import { lock } from "./lock.svelte";

  let { onok, autofocus = true }: { onok: () => void; autofocus?: boolean } = $props();
  let value = $state("");
  let error = $state("");
  let busy = $state(false);
  let now = $state(Date.now());
  const wait = $derived(Math.ceil(lock.waitLeft(now) / 1000));
  $effect(() => {
    if (wait <= 0) return;
    const id = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(id);
  });
  export async function submit() {
    if (!value || busy || wait > 0) return;
    busy = true;
    const r = await lock.verify(value);
    busy = false;
    now = Date.now();
    if (r === "ok") {
      value = "";
      error = "";
      onok();
    } else {
      error = r === "wait" ? "" : "Wrong password.";
      value = "";
    }
  }
  const focus = (el: HTMLInputElement) => {
    if (autofocus) requestAnimationFrame(() => el.focus());
  };
</script>

<input
  class="field pw"
  type="password"
  aria-label="Password"
  placeholder="Password"
  autocomplete="current-password"
  bind:value
  disabled={wait > 0}
  use:focus
  onkeydown={(e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  }} />
{#if wait > 0}
  <p class="small err" role="alert">Too many wrong tries. Try again in {wait >= 60 ? `${Math.ceil(wait / 60)} min` : `${wait} s`}.</p>
{:else if error}
  <p class="small err" role="alert">{error}</p>
{/if}

<style>
  .pw {
    width: 100%;
    box-sizing: border-box;
  }
  .err {
    color: var(--error);
    margin-top: 6px;
  }
</style>
