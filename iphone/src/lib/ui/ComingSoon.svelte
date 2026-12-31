<script lang="ts">
  let { title, phase }: { title: string; phase: number } = $props();
</script>

<div class="soon">
  <h1>{title}</h1>
  <p class="muted">Coming in phase {phase}. Your {title.toLowerCase()} data is already here once you import a backup.</p>
</div>

<style>
  .soon {
    padding: 24px 32px;
  }
  h1 {
    font-size: 1.6rem;
    margin-bottom: 8px;
  }
</style>
