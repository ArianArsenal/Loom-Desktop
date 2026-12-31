// Markdown in and out of a space (port of ui/sandbox/MarkdownUtils.kt, the same format both ways, and
// more of it): text styles, numbered and nested lists, tables, toggles and equations read as Markdown;
// interactive blocks travel as JSON in ```loom-TYPE fences so nothing is lost.
import { encodeCell, newBlock, normalizeBlock, parseCell, reId, type Block, type TextFormatSpan } from "../data/spaces";

/** Blocks with no Markdown form: kept whole as JSON (a card with everything inside it too) */
const FENCED = [
  "CHART", "KANBAN", "CALENDAR", "SKETCH", "PROGRESS", "DATABASE", "TIMELINE", "GALLERY", "TIMER", "COUNTDOWN", "BOOKMARK", "SPACE", "TOC", "CARD",
];
const MARKS: Record<string, [string, string]> = {
  BOLD: ["**", "**"], ITALIC: ["*", "*"], STRIKE: ["~~", "~~"], UNDERLINE: ["<u>", "</u>"], HIGHLIGHT: ["==", "=="],
};

/** A line's text with its bold, italic, struck, underlined and highlighted parts marked up. */
export function inlineMarkdown(text: string, formats: TextFormatSpan[] = []): string {
  const spans = formats.filter((f) => MARKS[f.type] && f.end > f.start).map((f) => ({ ...f, end: Math.min(f.end, text.length) }));
  if (!spans.length) return text;
  let out = "";
  const open: typeof spans = [];
  for (let i = 0; i <= text.length; i++) {
    // Close what ends here (innermost first), then open what starts here
    const closing = open.filter((s) => s.end === i).reverse();
    for (const s of closing) out += MARKS[s.type][1];
    for (const s of closing) open.splice(open.indexOf(s), 1);
    for (const s of spans.filter((x) => x.start === i && x.end > i)) {
      out += MARKS[s.type][0];
      open.push(s);
    }
    if (i < text.length) out += text[i];
  }
  return out;
}

const tableHasStyle = (b: Block) => b.tableData.flat().some((c) => ((x) => !!x.colorHex || !!x.formats?.length)(parseCell(c)));
const fence = (b: Block, ind: string) => `${ind}\`\`\`loom-${b.type}\n${ind}${JSON.stringify(b)}\n${ind}\`\`\`\n`;

export function toMarkdown(title: string, blocks: Block[]): string {
  let out = `# ${title || "Untitled Workspace"}\n\n`;
  const walk = (list: Block[], ind = "") => {
    let n = 0;
    for (const b of list) {
      n = b.type === "NUMBER" ? n + 1 : 0;
      const t = inlineMarkdown(b.content, b.textFormats);
      switch (b.type) {
        case "HEADING": out += `${ind}# ${t}\n`; break;
        case "HEADING_2": out += `${ind}## ${t}\n`; break;
        case "HEADING_3": out += `${ind}### ${t}\n`; break;
        case "HEADING_4": out += `${ind}#### ${t}\n`; break;
        case "BULLET": out += `${ind}- ${t}\n`; break;
        case "TODO": out += `${ind}- [${b.isChecked ? "x" : " "}] ${t}\n`; break;
        case "NUMBER": out += `${ind}${n}. ${t}\n`; break;
        case "QUOTE": out += `${ind}> ${t}\n`; break;
        case "CALLOUT": out += `${ind}> ${b.icon && !b.icon.includes("|") ? b.icon + " " : ""}${t}\n`; break;
        case "DIVIDER": out += `${ind}---\n`; break;
        case "TOGGLE":
          out += `${ind}<details><summary>${t}</summary>\n\n`;
          walk(b.children, ind);
          out += `${ind}</details>\n`;
          break;
        case "LINK": out += `${ind}[${b.content || b.url}](${b.url})\n`; break;
        case "IMAGE": out += `${ind}![${b.content || "Image"}](${b.url})\n`; break;
        case "VIDEO": out += `${ind}[Video: ${b.content || "Attached File"}](${b.url})\n`; break;
        case "AUDIO": out += `${ind}[Audio: ${b.content || "Attached File"}](${b.url})\n`; break;
        case "FILE": out += `${ind}[File: ${b.content || "Attached File"}](${b.url})\n`; break;
        case "CODE": out += `${ind}\`\`\`\n${b.content}\n${ind}\`\`\`\n`; break;
        case "MATH": out += `${ind}$$${b.content}$$\n`; break;
        case "TABLE":
          // A plain table reads as a Markdown table; one with colours or styles keeps them in a fence
          if (tableHasStyle(b) || !b.tableData.length) out += fence(b, ind);
          else {
            const rows = b.tableData.map((r) => r.map((c) => parseCell(c).text.replace(/\|/g, "\\|").replace(/\n/g, " ")));
            const cols = Math.max(...rows.map((r) => r.length));
            const line = (r: string[]) => `${ind}| ${Array.from({ length: cols }, (_, i) => r[i] ?? "").join(" | ")} |\n`;
            out += line(rows[0]) + `${ind}|${" --- |".repeat(cols)}\n` + rows.slice(1).map(line).join("");
          }
          break;
        default:
          if (FENCED.includes(b.type)) out += fence(b, ind);
          else if (b.content.trim()) out += `${ind}${t}\n`;
      }
    }
  };
  walk(blocks);
  return out;
}

/** "**bold** and *italic*" -> the plain text and its format spans (links keep their text and address). */
export function parseInline(md: string): { content: string; textFormats: TextFormatSpan[] } {
  const formats: TextFormatSpan[] = [];
  let content = "";
  const open: Record<string, number> = {};
  const tokens: [string, string][] = [
    ["**", "BOLD"], ["__", "BOLD"], ["~~", "STRIKE"], ["==", "HIGHLIGHT"], ["<u>", "UNDERLINE"], ["</u>", "UNDERLINE"], ["*", "ITALIC"], ["_", "ITALIC"],
  ];
  const word = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (let i = 0; i < md.length; ) {
    if (md[i] === "\\" && i + 1 < md.length) {
      content += md[i + 1];
      i += 2;
      continue;
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(md.slice(i));
    if (link) {
      content += link[1] === link[2] ? link[1] : `${link[1]} (${link[2]})`;
      i += link[0].length;
      continue;
    }
    const tok = tokens.find(([t]) => md.startsWith(t, i));
    if (tok) {
      const [t, type] = tok;
      const closer = t === "<u>" ? "</u>" : t;
      // A closing mark follows text, an opening one comes before text ("2 * 3" has neither)
      if (open[type] !== undefined && t !== "<u>" && (t === "</u>" || !/\s/.test(md[i - 1] ?? " "))) {
        if (content.length > open[type]) formats.push({ start: open[type], end: content.length, type, value: "" });
        delete open[type];
        i += t.length;
        continue;
      }
      // Only a mark with a partner later on counts ("2 * 3" or snake_case stay as typed)
      const inWord = t === "_" && word(md[i - 1]) && word(md[i + t.length]);
      if (open[type] === undefined && !inWord && t !== "</u>" && !/\s/.test(md[i + t.length] ?? " ") && md.indexOf(closer, i + t.length + 1) > i) {
        open[type] = content.length;
        i += t.length;
        continue;
      }
    }
    content += md[i++];
  }
  return { content, textFormats: formats };
}

export function fromMarkdown(md: string): Block[] {
  return parseLines(md.replace(/\r/g, "").split("\n"), true);
}

function parseLines(lines: string[], top: boolean): Block[] {
  const blocks: Block[] = [];
  const text = (type: string, s: string, extra: Partial<Block> = {}) => blocks.push(newBlock(type, { ...parseInline(s), ...extra }));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    // The first "# " line is the space's own title
    if (!trimmed || (top && line.startsWith("# ") && !blocks.length)) continue;
    if (trimmed.startsWith("```loom-")) {
      let json = "";
      while (++i < lines.length && !lines[i].trimStart().startsWith("```")) json += lines[i].trimStart();
      try {
        blocks.push(reId(normalizeBlock(JSON.parse(json))));
      } catch {
        blocks.push(newBlock("TEXT", { content: "[Error parsing interactive block]" }));
      }
      continue;
    }
    if (trimmed.startsWith("```")) {
      const code: string[] = [];
      while (++i < lines.length && !lines[i].trimStart().startsWith("```")) code.push(lines[i]);
      blocks.push(newBlock("CODE", { content: code.join("\n").trimEnd() }));
      continue;
    }
    // A toggle: <details><summary>title</summary> … </details> (nested ones too)
    const details = /^<details>\s*(?:<summary>(.*?)<\/summary>)?(.*)$/i.exec(trimmed);
    if (details) {
      const inner: string[] = [];
      let depth = 1;
      if (details[2].trim() && !/<\/details>/i.test(details[2])) inner.push(details[2]);
      while (++i < lines.length) {
        const l = lines[i].trim();
        if (/^<details>/i.test(l)) depth++;
        if (/^<\/details>/i.test(l) && --depth === 0) break;
        inner.push(lines[i]);
      }
      blocks.push(newBlock("TOGGLE", { ...parseInline(details[1] ?? ""), children: parseLines(inner, false), isExpanded: true }));
      continue;
    }
    // An equation: $$…$$ on one line, or $$ … $$ over several
    if (trimmed.startsWith("$$")) {
      let body = trimmed.slice(2);
      if (body.length >= 2 && body.endsWith("$$")) body = body.slice(0, -2);
      else {
        const more: string[] = [body];
        while (++i < lines.length && !lines[i].includes("$$")) more.push(lines[i].trim());
        if (i < lines.length) more.push(lines[i].trim().replace(/\$\$.*$/, ""));
        body = more.filter(Boolean).join(" ");
      }
      blocks.push(newBlock("MATH", { content: body.trim() }));
      continue;
    }
    // A table: | a | b | rows (the |---| line under the header is skipped)
    if (trimmed.startsWith("|")) {
      const rows: string[][] = [];
      for (; i < lines.length && lines[i].trim().startsWith("|"); i++) {
        const row = lines[i].trim().replace(/^\|/, "").replace(/\|$/, "");
        if (/^[\s:|-]+$/.test(row)) continue;
        rows.push(row.split(/(?<!\\)\|/).map((c) => encodeCell({ text: c.trim().replace(/\\\|/g, "|") })));
      }
      i--;
      if (!rows.length) continue;
      const cols = Math.max(...rows.map((r) => r.length));
      blocks.push(newBlock("TABLE", { tableData: rows.map((r) => Array.from({ length: cols }, (_, k) => r[k] ?? encodeCell({ text: "" }))) }));
      continue;
    }
    // Lists keep their kind at any depth (only toggles and cards hold other blocks here)
    const body = line.replace(/^\s+/, "");
    const rules: [RegExp, string, Partial<Block>?][] = [
      [/^#### /, "HEADING_4"], [/^### /, "HEADING_3"], [/^## /, "HEADING_2"], [/^# /, "HEADING"],
      [/^[-*+] \[[xX]\]\s*/, "TODO", { isChecked: true }], [/^[-*+] \[ \]\s*/, "TODO"], [/^[-*+] /, "BULLET"], [/^\d+[.)] /, "NUMBER"], [/^> ?/, "QUOTE"],
    ];
    const rule = rules.find(([re]) => re.test(body));
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(newBlock("DIVIDER"));
    } else if (rule) {
      text(rule[1], body.replace(rule[0], ""), rule[2] ?? {});
    } else if (/^!\[.*\]\(.*\)$/.test(trimmed)) {
      blocks.push(newBlock("IMAGE", { content: trimmed.slice(2, trimmed.indexOf("](")), url: trimmed.slice(trimmed.indexOf("](") + 2, -1) }));
    } else if (/^\[[^\]]*\]\([^)]*\)$/.test(trimmed)) {
      const label = trimmed.slice(1, trimmed.indexOf("]("));
      const url = trimmed.slice(trimmed.indexOf("](") + 2, -1);
      const kind = (["Video", "Audio", "File"] as const).find((k) => label.startsWith(`${k}: `));
      blocks.push(newBlock(kind ? kind.toUpperCase() : "LINK", { content: kind ? label.slice(kind.length + 2) : label, url }));
    } else {
      text("TEXT", body);
    }
  }
  return top && !blocks.length ? [newBlock("TEXT")] : blocks;
}
