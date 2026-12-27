<script lang="ts">
  // Settings ▸ Updates: this version, the automatic check (the only thing that goes online), what's
  // new in a newer version, and updating in place.
  import { getVersion } from "@tauri-apps/api/app";
  import { invoke } from "@tauri-apps/api/core";
  import { clock, yearDateLabel } from "../dates.svelte";
  import { releasesUpTo, type Release } from "../whatsNew";
  import { updates } from "../updates.svelte";
  import Card from "./Card.svelte";

  let version = $state("");
  getVersion().then((v) => (version = v));
  let installed = $state(true);
  invoke<boolean>("is_installed").then((v) => (installed = v));

  // What's new in the version you have, and the ones before it
  const shown = $derived(version ? releasesUpTo(version) : []);

  /** "just now", "5 minutes ago", "3 hours ago", "2 days ago" (refreshes with the clock) */
  const ago = (t: number) => {
    const m = Math.max(0, Math.round((clock.now - t) / 60_000));
    if (m < 1) return "just now";
    if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
    const d = Math.round(h / 24);
    return `${d} day${d === 1 ? "" : "s"} ago`;
  };

  /** The release notes, a little Markdown made readable: ## headings, - lists, **bold**, `code` */
  const notes = $derived.by(() => {
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const inline = (t: string) =>
      esc(t)
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/`([^`]+)`/g, "<code>$1</code>");
    let html = "";
    let list = false;
    for (const raw of (updates.available?.notes ?? "").split(/\r?\n/)) {
      const line = raw.trimEnd();
      const item = line.match(/^\s*[-*]\s+(.*)$/);
      if (!item && list) {
        html += "</ul>";
        list = false;
      }
      if (item) {
        if (!list) html += "<ul>";
        list = true;
        html += `<li>${inline(item[1])}</li>`;
      } else if (/^#{1,6}\s/.test(line)) html += `<h4>${inline(line.replace(/^#+\s*/, ""))}</h4>`;
      else if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
    return html + (list ? "</ul>" : "");
  });
</script>

<div id="updates">
  <Card title="Updates">
    <label class="switch-row">
      <span>
        Check for updates automatically
        <span class="muted small sub">
          {#if updates.checking}Checking…
          {:else if updates.lastChecked}Checked {ago(updates.lastChecked)}{updates.available ? "" : " · you're up to date"}
          {:else}Asks GitHub for a newer version when Loom starts and once a day. Nothing else is ever sent.{/if}
        </span>
      </span>
      <input type="checkbox" aria-label="Check for updates automatically" checked={updates.auto} onchange={(e) => updates.setAuto(e.currentTarget.checked)} />
    </label>

    {#if updates.available}
      <div class="new" role="status">
        <div class="head">
          <span class="badge">New</span>
          <b>Loom {updates.available.version} is available</b>
          <span class="muted small">you have {version}</span>
        </div>
        {#if notes}
          <div class="notes" aria-label="What's new">{@html notes}</div>
        {/if}
        {#if updates.progress !== null}
          <div class="bar" role="progressbar" aria-label="Downloading the update" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((updates.progress ?? 0) * 100)}>
            <span style:width="{Math.round((updates.progress ?? 0) * 100)}%"></span>
          </div>
          <p class="muted small">{updates.progress >= 1 ? "Installing, Loom will restart…" : `Downloading… ${Math.round(updates.progress * 100)}%`}</p>
        {/if}
      </div>
    {/if}

    {#if updates.error}<p class="error-text small" role="alert">{updates.error}</p>{/if}

    <div class="row actions">
      {#if updates.available}
        <button class="btn" disabled={updates.installing || !installed} onclick={() => updates.install()}>{updates.installing ? "Updating…" : "Update now"}</button>
      {/if}
      <button class="btn tonal" disabled={updates.checking || updates.installing || !installed} title={installed ? undefined : "Checking and updating work in the installed app"} onclick={() => updates.checkNow()}>{updates.checking ? "Checking…" : "Check now"}</button>
      <span class="muted small spacer ver">This is Loom {version}</span>
    </div>
    {#if !installed}<p class="muted small">Checking for updates and updating work in the installed app.</p>{/if}

    {#if shown.length}
      <details class="whats-new" open>
        <summary><b>What's new in Loom {shown[0].version}</b> <span class="muted small">· {yearDateLabel(shown[0].date)}</span></summary>
        {@render release(shown[0])}
        {#if shown.length > 1}
          <details class="earlier">
            <summary>Earlier versions</summary>
            {#each shown.slice(1) as r (r.version)}
              <h4>Loom {r.version} <span class="muted small">· {yearDateLabel(r.date)}</span></h4>
              {@render release(r)}
            {/each}
          </details>
        {/if}
      </details>
    {/if}
  </Card>
</div>

{#snippet release(r: Release)}
  <p class="summary">{r.summary}</p>
  <div class="groups">
    {#each r.groups as g (g.title)}
      <section class="group" aria-label={g.title}>
        <span class="g-icon" aria-hidden="true">{g.icon}</span>
        <div>
          <b>{g.title}</b>
          <ul>
            {#each g.items as item}<li>{item}</li>{/each}
          </ul>
        </div>
      </section>
    {/each}
  </div>
{/snippet}

<style>
  .whats-new {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  summary {
    cursor: pointer;
    padding: 4px 0;
  }
  .summary {
    margin: 6px 0 10px;
  }
  .groups {
    display: grid;
    gap: 8px;
  }
  .group {
    display: flex;
    gap: 12px;
    padding: 10px 12px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary) 6%, transparent);
  }
  .g-icon {
    flex: none;
    font-size: 1.3rem;
    line-height: 1.2;
  }
  .group ul {
    margin: 4px 0 0;
    padding-left: 18px;
    font-size: 0.9rem;
  }
  .group li + li {
    margin-top: 3px;
  }
  .earlier {
    margin-top: 12px;
  }
  .earlier h4 {
    margin: 14px 0 0;
    font-size: 0.95rem;
  }
  /* As the other switches in Settings */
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
  .new {
    margin: 10px 0 4px;
    padding: 12px 14px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary) 9%, transparent);
  }
  .head {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 8px;
  }
  .badge {
    padding: 1px 8px;
    border-radius: 10px;
    background: var(--error);
    color: #fff;
    font-size: 0.72rem;
    font-weight: 700;
  }
  .notes {
    max-height: 260px;
    overflow-y: auto;
    margin-top: 8px;
    font-size: 0.88rem;
  }
  .notes :global(h4) {
    margin: 10px 0 4px;
    font-size: 0.9rem;
  }
  .notes :global(p) {
    margin: 4px 0;
  }
  .notes :global(ul) {
    margin: 4px 0;
    padding-left: 18px;
  }
  .notes :global(code) {
    font-family: var(--mono);
    font-size: 0.82rem;
  }
  .bar {
    height: 6px;
    margin-top: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--on-surface) 10%, transparent);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--primary);
    transition: width 0.2s;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
  }
  .ver {
    text-align: end;
  }
</style>
