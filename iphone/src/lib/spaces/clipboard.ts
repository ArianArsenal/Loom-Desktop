// Copying whole blocks: inside Loom they travel as their JSON (any space, Home cards), and as readable
// text for other apps: tables and databases as tab-separated rows (they paste into a spreadsheet),
// everything else as Markdown.
import { parseCell, reId, normalizeBlock, type Block } from "../data/spaces";
import { toMarkdown } from "./markdown";

export const BLOCKS_MIME = "application/x-loom-blocks";
/** The last blocks copied here, for when the system clipboard drops the custom type */
let last: { text: string; json: string } | null = null;

function tableText(rows: string[][], cell: (v: string) => string) {
  return rows.map((r) => r.map((v) => cell(v).replace(/[\t\n]+/g, " ")).join("\t")).join("\n");
}
export function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if (b.type === "TABLE") return tableText(b.tableData, (v) => parseCell(v).text);
      if (b.type === "DATABASE") return tableText(b.tableData, (v) => v);
      if (b.type === "CARD") return [b.content, blocksText(b.children)].filter((t) => t.trim()).join("\n");
      return toMarkdown("", [b]).replace(/^# Untitled Workspace\n\n/, "").replace(/\n$/, "");
    })
    .join("\n");
}

export function writeBlocks(data: DataTransfer, blocks: Block[]) {
  const json = JSON.stringify(blocks);
  const text = blocksText(blocks);
  last = { text, json };
  data.setData(BLOCKS_MIME, json);
  data.setData("text/plain", text);
}

/** Blocks on the clipboard (fresh ids, ready to insert), or null when it holds something else. */
export function readBlocks(data: DataTransfer | null): Block[] | null {
  if (!data) return null;
  let json = data.getData(BLOCKS_MIME);
  if (!json && last && data.getData("text/plain") === last.text) json = last.json;
  if (!json) return null;
  try {
    const list = JSON.parse(json);
    return Array.isArray(list) && list.length ? list.map((b) => reId(normalizeBlock(b))) : null;
  } catch {
    return null;
  }
}
