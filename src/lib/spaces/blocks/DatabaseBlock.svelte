<script lang="ts">
  // Database: rows (tableData) under typed columns (the schema in secondaryContent): text, number, tick,
  // date, select, multi-select, status, progress, formula, link, photo and space. Sort, filter and
  // column totals are saved in the schema, exactly as on the phone.
  import UiIcon from "../../ui/UiIcon.svelte";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { backupApi } from "../../api";
  import { jalaliOf, type Block } from "../../data/spaces";
  import { yearDateLabel } from "../../dates.svelte";
  import DatePicker from "../../ui/DatePicker.svelte";
  import DateSystemToggle from "../DateSystemToggle.svelte";
  import { number } from "../../data/workouts";
  import Dialog from "../../ui/Dialog.svelte";
  import MediaImage from "../../ui/MediaImage.svelte";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { rightClick } from "../../ui/rightClick.svelte";
  import { useEditor } from "../editorState.svelte";
  import { calculate, dbDate, DEFAULT_STATUSES, fmt, FORMULA_KEY, formulaValue, getSchema, newProperty, PROPERTY_TYPES, rowOrder, type Property, type PropertyType, type Schema } from "../dataBlocks";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  /** Locked: the cells can still be filled in, but rows and properties stay as they are */
  const use = $derived(ed.canUse(block.id));
  const schema = $derived(getSchema(block));
  const rows = $derived(block.tableData);
  const order = $derived(rowOrder(schema, rows));
  const names = $derived(schema.properties.map((p) => p.name));
  const TYPE_LABEL: Record<PropertyType, string> = { TEXT: "Text", NUMBER: "Number", CHECKBOX: "Checkbox", DATE: "Date", SELECT: "Select", MULTI_SELECT: "Multi-select", STATUS: "Status", PROGRESS: "Progress", FORMULA: "Formula", URL: "URL", MEDIA: "Media", SPACE: "Space" };
  const TYPE_ICON: Record<PropertyType, string> = {
    TEXT: "format-text", NUMBER: "pound", CHECKBOX: "checkbox-marked-outline", DATE: "calendar-blank-outline", SELECT: "chevron-down-circle-outline", MULTI_SELECT: "format-list-bulleted",
    STATUS: "progress-check", PROGRESS: "progress-helper", FORMULA: "function-variant", URL: "link-variant", MEDIA: "image-outline", SPACE: "view-grid-outline",
  };
  const OPTION_COLORS = ["#9E9E9E", "#F44336", "#FF9800", "#FFC107", "#4CAF50", "#2196F3", "#9C27B0", "#E91E63", "#795548"];

  const saveSchema = (s: Schema, extra: Partial<Block> = {}) => ed.update(block.id, { secondaryContent: JSON.stringify(s), ...extra });
  const setCell = (r: number, c: number, v: string, group?: string) =>
    ed.update(block.id, (b) => ({ ...b, tableData: b.tableData.map((row, i) => (i === r ? Object.assign([...row, ...Array(Math.max(0, c + 1 - row.length)).fill("")], { [c]: v }) : row)) }), group);
  function addRow() {
    ed.update(block.id, (b) => ({ ...b, tableData: [...b.tableData, schema.properties.map(() => "")] }));
  }
  function addProperty() {
    saveSchema({ ...schema, properties: [...schema.properties, newProperty()] }, { tableData: rows.map((r) => [...r, ""]), colWidths: [...block.colWidths, 150] });
  }

  // ---- Column settings
  let editingIndex = $state(-1);
  let draft = $state<Property | null>(null);
  let optDraft = $state("");
  function editProperty(i: number) {
    editingIndex = i;
    draft = structuredClone($state.snapshot(schema.properties[i])) as Property;
  }
  const choices = $derived(draft ? Object.entries(draft.options).filter(([k]) => k !== FORMULA_KEY) : []);
  $effect(() => {
    if (draft?.type === "STATUS" && !choices.length) draft.options = { ...draft.options, ...DEFAULT_STATUSES };
  });
  function saveProperty() {
    const p = draft!;
    p.name = p.name.trim() || "Untitled";
    if (p.type !== "FORMULA") delete p.options[FORMULA_KEY];
    saveSchema({ ...schema, properties: schema.properties.map((x, i) => (i === editingIndex ? $state.snapshot(p) : x)) as Property[] });
    draft = null;
  }
  function deleteProperty() {
    const at = editingIndex;
    const shift = (c: number) => (c === at ? -1 : c > at ? c - 1 : c);
    const calcs = Object.fromEntries(Object.entries(schema.calculations).filter(([k]) => +k !== at).map(([k, v]) => [String(+k > at ? +k - 1 : +k), v]));
    saveSchema(
      { ...schema, properties: schema.properties.filter((_, i) => i !== at), calculations: calcs, sortColumn: shift(schema.sortColumn), filterColumn: shift(schema.filterColumn) },
      { tableData: rows.map((r) => r.filter((_, i) => i !== at)), colWidths: block.colWidths.filter((_, i) => i !== at) },
    );
    draft = null;
  }
  function addOption() {
    const n = optDraft.trim();
    if (!n || n === FORMULA_KEY) return;
    draft!.options = { ...draft!.options, [n]: OPTION_COLORS[choices.length % OPTION_COLORS.length] };
    optDraft = "";
  }

  // ---- Sort and filter
  let sortOpen = $state(false);
  let filterOpen = $state(false);
  let filterCol = $state(0);
  let filterText = $state("");

  // ---- Cells
  let choosing = $state<{ r: number; c: number } | null>(null);
  const statuses = (p: Property) => {
    const own = Object.entries(p.options).filter(([k]) => k !== FORMULA_KEY);
    return own.length ? own : Object.entries(DEFAULT_STATUSES);
  };
  const isoOf = (v: string) => {
    const t = Date.parse(v + " UTC");
    return Number.isNaN(t) ? "" : new Date(t).toISOString().slice(0, 10);
  };
  const full = (u: string) => (u.includes("://") ? u : `https://${u}`);
  async function pickPhoto(r: number, c: number) {
    const path = await pickFile({ multiple: false, filters: [{ name: "Photos", extensions: ["jpg", "jpeg", "png", "gif", "webp", "bmp"] }] });
    if (typeof path === "string") setCell(r, c, await backupApi.mediaAdd(path));
  }
  function deleteRow(r: number) {
    const before = rows;
    ed.update(block.id, { tableData: rows.filter((_, i) => i !== r) });
    snackbar.undo("Row deleted", () => ed.update(block.id, { tableData: before }));
  }
  const numbersOf = (c: number) =>
    order.map((i) => (schema.properties[c].type === "FORMULA" ? formulaValue(schema.properties[c], rows[i], names, schema.properties) : number(rows[i][c] ?? ""))).filter((n): n is number => n !== null);
  let calcFor = $state(-1);
  const jalali = $derived(jalaliOf(block));
  const hasDates = $derived(schema.properties.some((p) => p.type === "DATE"));
  let datePick = $state<{ r: number; c: number; value: string } | null>(null);
</script>

<div class="db">
  <div class="tools">
    <b class="spacer">Database</b>
    {#if hasDates}<DateSystemToggle {block} />{/if}
    <button type="button" class="btn text small-btn" onclick={() => (sortOpen = !sortOpen)}>Sort{schema.sortColumn >= 0 ? `: ${names[schema.sortColumn]} ${schema.sortDesc ? "↓" : "↑"}` : ""}</button>
    <button type="button" class="btn text small-btn" onclick={() => ((filterCol = Math.max(0, schema.filterColumn)), (filterText = schema.filterText), (filterOpen = true))}>Filter{schema.filterColumn >= 0 && schema.filterText ? `: ${names[schema.filterColumn]} ∋ "${schema.filterText}"` : ""}</button>
    {#if sortOpen}
      <div class="menu" role="menu">
        <button type="button" role="menuitem" onclick={() => ((sortOpen = false), saveSchema({ ...schema, sortColumn: -1 }))}>As entered</button>
        {#each schema.properties as p, i}
          <button type="button" role="menuitem" onclick={() => ((sortOpen = false), saveSchema({ ...schema, sortColumn: i, sortDesc: false }))}>{p.name} ↑</button>
          <button type="button" role="menuitem" onclick={() => ((sortOpen = false), saveSchema({ ...schema, sortColumn: i, sortDesc: true }))}>{p.name} ↓</button>
        {/each}
      </div>
    {/if}
  </div>
  <div class="scroll">
    <table>
      <thead>
        <tr>
          {#each schema.properties as p, i (p.id)}
            <th style:min-width="{Math.max(110, block.colWidths[i] ?? 150)}px">
              <button type="button" class="th" disabled={locked} onclick={() => editProperty(i)} title="Edit property"
                {@attach rightClick(() => locked ? [] : [{ label: "Edit property", run: () => editProperty(i) }], `${p.name} options`)}><span class="ti"><UiIcon name={TYPE_ICON[p.type] ?? "format-text"} tone="muted" size={15} /></span> {p.name}</button>
            </th>
          {/each}
          {#if !locked}<th class="addcol"><button type="button" class="th muted" onclick={addProperty}>+ New Property</button></th>{/if}
          <th class="rowtools"></th>
        </tr>
      </thead>
      <tbody>
        {#each order as r (r)}
          <tr {@attach rightClick(() => locked ? [] : [
            { label: "Duplicate row", run: () => ed.update(block.id, { tableData: [...rows.slice(0, r + 1), [...rows[r]], ...rows.slice(r + 1)] }) },
            { label: "Delete row", danger: true, run: () => deleteRow(r) },
          ], `Row ${r + 1} options`)}>
            {#each schema.properties as p, c (p.id)}
              {@const v = rows[r][c] ?? ""}
              <td>
                {#if p.type === "CHECKBOX"}
                  <input type="checkbox" aria-label="{p.name} row {r + 1}" checked={v === "true"} disabled={!use} onchange={(e) => setCell(r, c, String(e.currentTarget.checked))} />
                {:else if p.type === "DATE"}
                  <div class="row">
                    <button type="button" class="cell date" aria-label="{p.name} row {r + 1}: {isoOf(v) ? yearDateLabel(isoOf(v), jalali) : 'empty'}" disabled={!use} onclick={() => (datePick = { r, c, value: isoOf(v) })}>{isoOf(v) ? yearDateLabel(isoOf(v), jalali) : v || (use ? "Pick a date" : "")}</button>
                    {#if v && use}<button type="button" class="x" aria-label="Clear date" onclick={() => setCell(r, c, "")}><UiIcon name="close" size={16} /></button>{/if}
                  </div>
                {:else if p.type === "SELECT" || p.type === "MULTI_SELECT"}
                  {@const picked = v.split(",").filter((x) => x.trim())}
                  <button type="button" class="chips" aria-label="{p.name} row {r + 1}: {picked.join(', ') || 'empty'}" disabled={!use} onclick={() => (choosing = choosing?.r === r && choosing.c === c ? null : { r, c })}>
                    {#each picked as t}<span class="chip" style:--c={p.options[t] ?? "#808080"}>{t}</span>{:else}<span class="muted small">Empty</span>{/each}
                  </button>
                  {#if choosing?.r === r && choosing.c === c}
                    <div class="menu opts" role="menu">
                      {#each Object.entries(p.options).filter(([k]) => k !== FORMULA_KEY) as [name, hex]}
                        {@const on = picked.includes(name)}
                        <button type="button" role="menuitemcheckbox" aria-checked={on} onclick={() => {
                          if (p.type === "SELECT") {
                            setCell(r, c, on ? "" : name);
                            choosing = null;
                          } else setCell(r, c, (on ? picked.filter((x) => x !== name) : [...picked, name]).join(","));
                        }}><span class="chip" style:--c={hex}>{name}</span>{#if on}<UiIcon name="check" size={16} />{/if}</button>
                      {:else}
                        <span class="small muted pad">No options yet. Click the column name to add some.</span>
                      {/each}
                    </div>
                  {/if}
                {:else if p.type === "STATUS"}
                  {@const list = statuses(p)}
                  {@const cur = list.find(([n]) => n === v) ?? list[0]}
                  <select class="status" style:--c={cur[1]} aria-label="{p.name} row {r + 1}" value={cur[0]} disabled={!use} onchange={(e) => setCell(r, c, e.currentTarget.value)}>
                    {#each list as [n]}<option value={n}>{n}</option>{/each}
                  </select>
                {:else if p.type === "PROGRESS"}
                  {@const pv = Math.min(1, Math.max(0, number(v) ?? 0))}
                  <label class="prog"><input type="range" min="0" max="1" step="0.05" aria-label="{p.name} row {r + 1}" value={pv} disabled={!use} oninput={(e) => setCell(r, c, fmt(+e.currentTarget.value), `dbp:${r}:${c}`)} /> <span class="small">{Math.round(pv * 100)}%</span></label>
                {:else if p.type === "FORMULA"}
                  {@const fv = formulaValue(p, rows[r], names, schema.properties)}
                  <span class={["formula", { err: fv === null }]}>{fv === null ? "Error" : fmt(fv)}</span>
                {:else if p.type === "MEDIA"}
                  {#if v}
                    <button type="button" class="thumb" aria-label="Replace photo" disabled={!use} onclick={() => pickPhoto(r, c)}><MediaImage url={v} alt="" /></button>
                  {:else if use}
                    <button type="button" class="btn text small-btn" onclick={() => pickPhoto(r, c)}>+ Photo</button>
                  {/if}
                {:else if p.type === "SPACE"}
                  {@const sp = ed.spaces.find((s) => s.id === v && !s.isDeleted)}
                  <div class="row">
                    {#if use}
                      <select class="cell" aria-label="{p.name} row {r + 1}" value={v} onchange={(e) => setCell(r, c, e.currentTarget.value)}>
                        <option value="">Empty</option>
                        {#each ed.spaces.filter((s) => s.id !== ed.spaceId && !s.isDeleted) as s}<option value={s.id}>{s.title || "Untitled"}</option>{/each}
                      </select>
                    {/if}
                    {#if sp}<button type="button" class="btn text small-btn" onclick={() => ed.openSpace?.(sp.id)}>{use ? "Open" : sp.title} ↗</button>{/if}
                  </div>
                {:else}
                  <div class="row">
                    <input class="cell" aria-label="{p.name} row {r + 1}" value={v} readonly={!use} dir="auto" inputmode={p.type === "NUMBER" ? "decimal" : undefined} placeholder={p.type === "URL" ? "http://" : ""}
                      oninput={(e) => setCell(r, c, e.currentTarget.value, `db:${r}:${c}`)} />
                    {#if p.type === "URL" && v}<button type="button" class="btn text small-btn" aria-label="Open link" onclick={() => backupApi.openExternal(full(v)).catch((e) => snackbar.show(String(e)))}>↗</button>{/if}
                  </div>
                {/if}
              </td>
            {/each}
            {#if !locked}<td></td>{/if}
            <td class="rowtools">{#if !locked}<button type="button" class="x" aria-label="Delete row {r + 1}" title="Delete row" onclick={() => deleteRow(r)}><UiIcon name="close" size={16} /></button>{/if}</td>
          </tr>
        {:else}
          <tr><td colspan={schema.properties.length + 2} class="small muted">{rows.length ? "No rows match the filter" : "No rows yet"}</td></tr>
        {/each}
      </tbody>
      {#if schema.properties.some((p) => p.type === "NUMBER" || p.type === "FORMULA") || Object.keys(schema.calculations).length}
        <tfoot>
          <tr>
            {#each schema.properties as p, c (p.id)}
              {@const kind = schema.calculations[String(c)]}
              <td>
                {#if kind}
                  <button type="button" class="calc" disabled={locked} title="Remove Calculation" onclick={() => {
                    const { [String(c)]: _, ...rest } = schema.calculations;
                    saveSchema({ ...schema, calculations: rest });
                  }}>{kind}: {fmt(calculate(kind, numbersOf(c)))}</button>
                {:else if (p.type === "NUMBER" || p.type === "FORMULA") && !locked}
                  {#if calcFor === c}
                    <span class="row">{#each ["SUM", "AVG", "MIN", "MAX"] as k}<button type="button" class="btn text small-btn" onclick={() => ((calcFor = -1), saveSchema({ ...schema, calculations: { ...schema.calculations, [String(c)]: k } }))}>{k}</button>{/each}</span>
                  {:else}
                    <button type="button" class="calc muted" onclick={() => (calcFor = c)}>Calculate</button>
                  {/if}
                {/if}
              </td>
            {/each}
          </tr>
        </tfoot>
      {/if}
    </table>
  </div>
  {#if !locked}<button type="button" class="btn text" onclick={addRow}>+ New Row</button>{/if}
</div>

<Dialog bind:open={filterOpen} title="Filter" confirmText="Apply" onconfirm={() => {
  saveSchema({ ...schema, filterColumn: filterText.trim() ? filterCol : -1, filterText: filterText.trim() });
  filterOpen = false;
}}>
  <p class="small">Show rows where</p>
  <div class="row wrap">
    {#each schema.properties as p, i}<button type="button" class={["pick", { on: filterCol === i }]} onclick={() => (filterCol = i)}>{p.name}</button>{/each}
  </div>
  <label class="lab">contains<input class="field" bind:value={filterText} dir="auto" /></label>
  {#snippet extra()}
    <button type="button" class="btn text" onclick={() => ((filterOpen = false), saveSchema({ ...schema, filterColumn: -1, filterText: "" }))}>Clear filter</button>
  {/snippet}
</Dialog>

{#if draft}
  <Dialog open title="Edit Property" onclose={() => (draft = null)} onconfirm={saveProperty} width={520}>
    <label class="lab">Name<input class="field" bind:value={draft.name} dir="auto" /></label>
    <p class="small muted">Type</p>
    <div class="row wrap">
      {#each PROPERTY_TYPES as t}<button type="button" class={["pick", { on: draft.type === t }]} onclick={() => (draft!.type = t)}><UiIcon name={TYPE_ICON[t]} tone="muted" size={16} /> {TYPE_LABEL[t]}</button>{/each}
    </div>
    {#if draft.type === "FORMULA"}
      <label class="lab">Formula
        <input class="field mono" placeholder="e.g. {'{Price}'} * {'{Qty}'}" value={draft.options[FORMULA_KEY] ?? ""} oninput={(e) => (draft!.options = { ...draft!.options, [FORMULA_KEY]: e.currentTarget.value })} />
      </label>
      <p class="small muted">Use + − × ÷ and brackets; click a column to add it. Empty adds up the row's numbers. {"Also round(x, 2), min, max, sum, avg, abs, if({A} > 5, 1, 0), len({Text}), days({From}, {To}) and days({Date}, today)"} (on this computer; the phone shows these as Error).</p>
      <div class="row wrap">
        {#each names.filter((_, i) => i !== editingIndex) as n}<button type="button" class="pick" onclick={() => (draft!.options = { ...draft!.options, [FORMULA_KEY]: (draft!.options[FORMULA_KEY] ?? "") + `{${n}}` })}>{n}</button>{/each}
      </div>
    {/if}
    {#if draft.type === "SELECT" || draft.type === "MULTI_SELECT" || draft.type === "STATUS"}
      <p class="small muted">{draft.type === "STATUS" ? "Statuses" : "Options"}</p>
      {#each choices as [name, hex] (name)}
        <div class="row">
          <input type="color" aria-label="Colour of {name}" value={hex} oninput={(e) => (draft!.options = { ...draft!.options, [name]: e.currentTarget.value.toUpperCase() })} />
          <span class="chip spacer" style:--c={hex}>{name}</span>
          <button type="button" class="x" aria-label="Remove {name}" onclick={() => {
            const { [name]: _, ...rest } = draft!.options;
            draft!.options = rest;
          }}><UiIcon name="close" size={16} /></button>
        </div>
      {/each}
      <div class="row">
        <input class="field spacer" placeholder="New Tag Name..." bind:value={optDraft} dir="auto" onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), addOption())} />
        <button type="button" class="btn tonal" disabled={!optDraft.trim()} onclick={addOption}>{draft.type === "STATUS" ? "Add Status" : "Add Tag"}</button>
      </div>
    {/if}
    {#snippet extra()}
      {#if schema.properties.length > 1}<button type="button" class="btn text danger" onclick={deleteProperty}>Delete</button>{/if}
    {/snippet}
  </Dialog>
{/if}

{#if datePick}
  <DatePicker open title="Pick a date" {jalali} value={datePick.value} onclose={() => (datePick = null)} onpick={(d) => { const p = datePick!; datePick = null; setCell(p.r, p.c, dbDate(new Date(d + "T00:00:00Z"))); }} />
{/if}

<style>
  .db {
    margin: 6px 0;
  }
  .tools {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    margin-bottom: 4px;
  }
  .small-btn {
    min-height: 28px;
    font-size: 0.8rem;
  }
  .menu {
    position: absolute;
    z-index: 30;
    top: 100%;
    right: 0;
    display: flex;
    flex-direction: column;
    max-height: 300px;
    overflow: auto;
    padding: 4px;
    border-radius: 10px;
    background: var(--surface);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .menu button {
    border: none;
    background: transparent;
    text-align: start;
    padding: 6px 12px;
    border-radius: 6px;
    white-space: nowrap;
  }
  .menu button:hover {
    background: color-mix(in srgb, var(--primary) 10%, transparent);
  }
  .opts {
    left: 0;
    right: auto;
    min-width: 180px;
  }
  .pad {
    padding: 6px 10px;
  }
  .scroll {
    overflow-x: auto;
    border: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
    border-radius: 12px;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 8%, transparent);
    border-right: 1px solid color-mix(in srgb, var(--on-surface) 8%, transparent);
    padding: 2px 6px;
    text-align: start;
    vertical-align: middle;
    position: relative;
  }
  th {
    background: color-mix(in srgb, var(--on-surface) 4%, transparent);
  }
  .th {
    border: none;
    background: transparent;
    font-weight: 700;
    padding: 8px 2px;
    width: 100%;
    text-align: start;
    color: var(--on-surface);
    white-space: nowrap;
  }
  .ti {
    color: var(--on-surface-variant);
    font-weight: 400;
    font-size: 0.8rem;
  }
  .addcol {
    min-width: 130px;
  }
  .rowtools {
    width: 28px;
    border-right: none;
  }
  .cell.date {
    text-align: start;
    cursor: pointer;
  }
  .cell {
    width: 100%;
    min-width: 90px;
    border: none;
    background: transparent;
    padding: 6px 2px;
    color: var(--on-surface);
    outline: none;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .wrap {
    flex-wrap: wrap;
    margin-bottom: 8px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    border: none;
    background: transparent;
    padding: 4px 0;
    min-height: 28px;
    width: 100%;
    text-align: start;
  }
  .chip {
    display: inline-block;
    padding: 1px 8px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--c) 25%, transparent);
    color: var(--on-surface);
    font-size: 0.8rem;
  }
  .status {
    border: none;
    border-radius: 10px;
    padding: 2px 8px;
    background: color-mix(in srgb, var(--c) 22%, transparent);
    color: var(--on-surface);
    font-weight: 700;
    font-size: 0.8rem;
  }
  .prog {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .prog input {
    width: 90px;
  }
  .formula {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .err {
    color: var(--error);
  }
  .thumb {
    padding: 0;
    border: none;
    background: transparent;
    width: 40px;
    height: 40px;
    border-radius: 4px;
    overflow: hidden;
  }
  .thumb :global(img) {
    width: 40px;
    height: 40px;
    object-fit: cover;
  }
  .x {
    border: none;
    background: transparent;
    color: var(--on-surface-variant);
    opacity: 0.5;
  }
  tr:hover .x {
    opacity: 1;
  }
  .calc {
    border: none;
    background: transparent;
    padding: 6px 2px;
    font-weight: 700;
    font-size: 0.8rem;
    color: var(--primary);
  }
  .calc.muted {
    font-weight: 400;
    color: var(--on-surface-variant);
  }
  .pick {
    padding: 4px 10px;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 18%, transparent);
    background: transparent;
    font-size: 0.82rem;
  }
  .pick.on {
    background: var(--primary);
    color: var(--on-primary);
    border-color: var(--primary);
  }
  .lab {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
    font-size: 0.85rem;
  }
  .mono {
    font-family: var(--mono);
  }
</style>
