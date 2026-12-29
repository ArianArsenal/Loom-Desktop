<script lang="ts">
  // A table: editable cells (stored as the phone's cell JSON), an optional bold header row, per-cell
  // colour, column widths and row heights, add a row or column, and delete a cell, row or column.
  // Wide tables scroll sideways.
  import UiIcon from "../../ui/UiIcon.svelte";
  import { autosize } from "$lib/ui/autosize";
  import { encodeCell, parseCell, type Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { useEditor } from "../editorState.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  /** Locked: the cells can still be filled in, but rows and properties stay as they are */
  const use = $derived(ed.canUse(block.id));
  const rows = $derived(block.tableData.length ? block.tableData : [["", "", ""]]);
  const cols = $derived(rows[0]?.length ?? 3);
  const widths = $derived(block.colWidths.length === cols ? block.colWidths : Array(cols).fill(120));
  const heights = $derived(block.rowHeights.length === rows.length ? block.rowHeights : Array(rows.length).fill(48));
  // Phone sizes are in dp; a little larger here reads better on a laptop
  const SCALE = 1.25;
  /** Row heights are the phone's; one line of text needs less room here */
  const ROW_SCALE = 0.8;

  const setTable = (data: string[][], extra: Partial<Block> = {}, group = "") => ed.update(block.id, { tableData: data, ...extra }, group);
  function setCell(r: number, c: number, patch: Partial<ReturnType<typeof parseCell>>, group = "") {
    setTable(rows.map((row, i) => (i !== r ? row : row.map((cell, j) => (j !== c ? cell : encodeCell({ ...parseCell(cell), ...patch }))))), {}, group);
  }
  const addRow = () => setTable([...rows, Array(cols).fill(encodeCell({ text: "" }))], { rowHeights: [...heights, 48] });
  const addCol = () => setTable(rows.map((row) => [...row, encodeCell({ text: "" })]), { colWidths: [...widths, 120] });

  let menuOpen = $state(false);
  let cellAt = $state<[number, number] | null>(null);
  const cell = $derived(cellAt ? parseCell(rows[cellAt[0]]?.[cellAt[1]] ?? "") : null);
  // Closes when the table changes under it (Undo, a row removed)
  $effect(() => {
    if (cellAt && (cellAt[0] >= rows.length || cellAt[1] >= cols)) cellAt = null;
  });
  /** Runs an edit of the open cell, then closes its settings (the cell's row and column are read first). */
  function closeAfter(edit: () => void) {
    edit();
    cellAt = null;
  }
  /** Dark or light text, whichever reads on the cell's colour */
  const textOn = (hex: string | null | undefined) => {
    if (!hex || !/^#[0-9a-f]{6}/i.test(hex)) return undefined;
    const n = parseInt(hex.slice(1, 7), 16);
    const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return l > 0.55 ? "#1b1b1b" : "#ffffff";
  };
  function deleteRow(r: number) {
    const before = { tableData: rows, rowHeights: heights };
    setTable(rows.filter((_, i) => i !== r), { rowHeights: heights.filter((_, i) => i !== r) });
    snackbar.undo("Row deleted", () => ed.update(block.id, before));
  }
  function deleteCol(c: number) {
    const before = { tableData: rows, colWidths: widths };
    setTable(rows.map((row) => row.filter((_, j) => j !== c)), { colWidths: widths.filter((_, j) => j !== c) });
    snackbar.undo("Column deleted", () => ed.update(block.id, before));
  }
  const COLORS = ["", "#FFCDD2", "#FFE0B2", "#FFF9C4", "#C8E6C9", "#BBDEFB", "#E1BEE7", "#CFD8DC"];
</script>

<div class="table-block">
  <div class="bar">
    <span class="small muted">{rows.length} × {cols}</span>
    {#if !locked}
      <div class="menu-wrap">
        <button type="button" class="icon-btn mini" aria-label="Table options" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}>⋯</button>
        {#if menuOpen}
          <div class="menu-pop" role="menu">
            <button type="button" role="menuitemcheckbox" aria-checked={block.isChecked} onclick={() => ((menuOpen = false), ed.update(block.id, { isChecked: !block.isChecked }))}>
              <span class="check">{#if block.isChecked}<UiIcon name="check" size={16} />{/if}</span>Header row
            </button>
            <button type="button" role="menuitem" class="danger" onclick={() => ((menuOpen = false), snackbar.undo("Table deleted", ed.removeWithUndo(block.id)))}>Delete Table</button>
          </div>
        {/if}
      </div>
    {/if}
  </div>
  <div class="scroll">
    <!-- Columns keep their set widths as a minimum and share any spare room, so a table fills the line -->
    <div class="grid" role="table" aria-label="Table" style:grid-template-columns={widths.map((w) => `minmax(${Math.round(w * SCALE)}px, 1fr)`).join(" ")}>
      {#each rows as row, r}
        {#each row as raw, c}
          {@const v = parseCell(raw)}
          <div
            class={["cell", { head: block.isChecked && r === 0, gone: v.isDeleted }]}
            role="cell"
            tabindex="-1"
            style:min-height="{Math.round(heights[r] * ROW_SCALE)}px"
            style:background={v.colorHex || undefined}
            style:color={v.isDeleted ? undefined : textOn(v.colorHex)}
            data-own-menu
            oncontextmenu={(e) => {
              if (locked) return;
              e.preventDefault();
              cellAt = [r, c];
            }}>
            {#if !v.isDeleted}
              <textarea
                rows="1"
                aria-label="Row {r + 1}, column {c + 1}"
                use:autosize={v.text}
                value={v.text}
                readonly={!use}
                dir="auto"
                oninput={(e) => setCell(r, c, { text: e.currentTarget.value }, `cell:${block.id}:${r}:${c}`)}></textarea>
            {/if}
            {#if !locked}<button type="button" class="opts" aria-label="Cell options, row {r + 1}, column {c + 1}" onclick={() => (cellAt = [r, c])}>⋯</button>{/if}
          </div>
        {/each}
      {/each}
    </div>
  </div>
  {#if !locked}
    <div class="adds">
      <button type="button" class="btn text small-btn" onclick={addRow}>+ Add Row</button>
      <button type="button" class="btn text small-btn" onclick={addCol}>+ Add Column</button>
    </div>
  {/if}
</div>

<Dialog open={cellAt !== null} onclose={() => (cellAt = null)} title="Cell Settings" confirmText={null} dismissText="Close">
  {#if cellAt && cell}
    {@const [r, c] = cellAt}
    <p class="field-label">Cell Color</p>
    <div class="swatches">
      {#each COLORS as hex}
        <button type="button" class={{ on: (cell.colorHex ?? "") === hex }} style:background={hex || "transparent"} aria-label={hex ? `Colour ${hex}` : "No colour"} onclick={() => setCell(r, c, { colorHex: hex || null })}>{hex ? "" : "⊘"}</button>
      {/each}
      <input type="color" aria-label="Any colour" value={cell.colorHex?.slice(0, 7) || "#ffffff"} onchange={(e) => setCell(r, c, { colorHex: e.currentTarget.value.toUpperCase() })} />
    </div>
    <p class="field-label">Dimensions</p>
    <label class="dim">Width: {Math.round(widths[c])}
      <input type="range" min="60" max="400" step="10" value={widths[c]} oninput={(e) => ed.update(block.id, { colWidths: widths.map((w, i) => (i === c ? Number(e.currentTarget.value) : w)) }, `w:${block.id}`)} />
    </label>
    <label class="dim">Height: {Math.round(heights[r])}
      <input type="range" min="36" max="300" step="4" value={heights[r]} oninput={(e) => ed.update(block.id, { rowHeights: heights.map((h, i) => (i === r ? Number(e.currentTarget.value) : h)) }, `h:${block.id}`)} />
    </label>
    <div class="dangers">
      {#if cell.isDeleted}
        <button type="button" class="btn text" onclick={() => closeAfter(() => setCell(r, c, { isDeleted: false }))}>Restore Cell</button>
      {:else}
        <button type="button" class="btn text" onclick={() => closeAfter(() => setCell(r, c, { text: "", isDeleted: true }))}>Delete Cell (Leave Blank)</button>
      {/if}
      {#if rows.length > 1}
        <button type="button" class="btn text danger" onclick={() => closeAfter(() => deleteRow(r))}>Delete Entire Row</button>
      {/if}
      {#if cols > 1}
        <button type="button" class="btn text danger" onclick={() => closeAfter(() => deleteCol(c))}>Delete Entire Column</button>
      {/if}
    </div>
  {/if}
</Dialog>

<style>
  .table-block {
    margin: 6px 0;
    padding: 4px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 10px;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 4px;
  }
  .icon-btn.mini {
    width: 28px;
    height: 24px;
  }
  .menu-wrap {
    position: relative;
  }
  .menu-pop {
    position: absolute;
    right: 0;
    top: 26px;
    z-index: 20;
    min-width: 160px;
    padding: 4px;
    border-radius: 12px;
    background: var(--surface-container-highest);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .menu-pop button {
    display: flex;
    gap: 8px;
    width: 100%;
    padding: 8px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
  }
  .menu-pop button:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .menu-pop .danger {
    color: var(--error);
  }
  .check {
    width: 14px;
    color: var(--primary);
  }
  /* A long table scrolls inside itself, so its header row stays in view */
  .scroll {
    overflow: auto;
    max-height: 70vh;
  }
  .grid {
    display: grid;
    width: max-content;
    min-width: 100%;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
    border-left: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
  }
  .cell {
    position: relative;
    display: flex;
    border-right: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
  }
  .cell.gone {
    background: transparent;
  }
  textarea {
    flex: 1;
    min-width: 0;
    resize: none;
    field-sizing: content;
    border: none;
    background: transparent;
    padding: 8px;
    font: inherit;
    font-size: 0.9rem;
    color: inherit;
    outline: none;
  }
  .head textarea {
    font-weight: 700;
  }
  .cell.head {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--surface-container);
  }
  .cell:focus-within {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  .opts {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 22px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: var(--surface-container-highest);
    font-size: 0.7rem;
    opacity: 0;
  }
  .cell:hover .opts,
  .cell:focus-within .opts {
    opacity: 1;
  }
  .adds {
    display: flex;
    justify-content: space-between;
  }
  .small-btn {
    min-height: 30px;
    font-size: 0.8rem;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .swatches button {
    width: 30px;
    height: 30px;
    border-radius: 8px;
    border: 2px solid color-mix(in srgb, var(--on-surface) 15%, transparent);
  }
  .swatches button.on {
    border-color: var(--primary);
  }
  .swatches input {
    width: 36px;
    height: 32px;
    border: none;
    background: transparent;
  }
  .dim {
    display: flex;
    flex-direction: column;
    font-size: 0.85rem;
    margin: 4px 0;
  }
  .dim input {
    accent-color: var(--primary);
  }
  .dangers {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin-top: 8px;
  }
</style>
