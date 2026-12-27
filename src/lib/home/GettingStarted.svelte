<script lang="ts">
  // Home's "Getting started" checklist for a new user: each step ticks itself when it's done, and the
  // card goes once everything is ticked (or when hidden).
  import { list, versions } from "../data/live.svelte";
  import { profileSet } from "../data/body";
  import { laptop } from "../prefs.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { home } from "./homeData.svelte";

  let counts = $state({ diary: 0, spaces: 0, meals: false });
  $effect(() => {
    versions.of("diary_notes");
    versions.of("notion_spaces");
    versions.of("daily_records");
    Promise.all([list("diary_notes", { limit: 1 }), list("notion_spaces", { limit: 1 }), list<{ calories: number; waterIntakeMl: number }>("daily_records", { limit: 5 })]).then(
      ([d, s, r]) => (counts = { diary: d.length, spaces: s.length, meals: r.some((x) => x.calories > 0 || x.waterIntakeMl > 0) }),
    );
  });
  const steps = $derived([
    { done: profileSet(), label: "Set your profile for calorie and water targets", href: "/settings" },
    { done: home.habits.length > 0, label: "Add your first habit", href: "/habits" },
    { done: counts.meals, label: "Log a meal or a glass of water", href: "/health" },
    { done: counts.diary > 0, label: "Write about your day", href: "/diary" },
    { done: counts.spaces > 0, label: "Make a space for notes or a project", href: "/spaces" },
  ]);
  const show = $derived(laptop.bool("onboarding_done") && !laptop.bool("getting_started_hidden") && laptop.bool("getting_started_on") && steps.some((s) => !s.done));
</script>

{#if show}
  <Card title="Getting started" menu={() => [{ label: "Hide this card", run: () => laptop.set("getting_started_hidden", "bool", true) }]}>
    {#snippet action()}
      <button class="btn text" onclick={() => laptop.set("getting_started_hidden", "bool", true)}>Hide</button>
    {/snippet}
    <p class="small muted">{steps.filter((s) => s.done).length} of {steps.length} done</p>
    {#each steps as s}
      <a class={["step", { done: s.done }]} href={s.href}>
        <Icon name={s.done ? "checkCircle" : "circle"} size={18} />
        <span>{s.label}</span>
      </a>
    {/each}
  </Card>
{/if}

<style>
  .step {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 4px;
    border-radius: 10px;
    color: var(--on-surface);
    text-decoration: none;
  }
  .step:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .step :global(svg) {
    color: var(--primary);
    flex: none;
  }
  .step.done span {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
</style>
