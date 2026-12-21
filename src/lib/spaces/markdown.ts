// Markdown in and out of a space (port of ui/sandbox/MarkdownUtils.kt, the same format both ways):
// interactive blocks travel as JSON in ```loom-TYPE fences so nothing is lost.
import { newBlock, normalizeBlock, reId, type Block } from "../data/spaces";

const FENCED = ["CHART", "KANBAN", "CALENDAR", "TABLE", "SKETCH", "MATH", "PROGRESS"];

export function toMarkdown(title: string, blocks: Block[]): string {
  let out = `# ${title || "Untitled Workspace"}\n\n`;
  const walk = (b: Block, ind = "") => {
    const t = b.content;
    switch (b.type) {
      case "HEADING": out += `${ind}# ${t}\n`; break;
      case "HEADING_2": out += `${ind}## ${t}\n`; break;
      case "HEADING_3": out += `${ind}### ${t}\n`; break;
      case "HEADING_4": out += `${ind}#### ${t}\n`; break;
      case "BULLET": out += `${ind}- ${t}\n`; break;
      case "TODO": out += `${ind}- [${b.isChecked ? "x" : " "}] ${t}\n`; break;
      case "NUMBER": out += `${ind}1. ${t}\n`; break;
      case "QUOTE": out += `${ind}> ${t}\n`; break;
      case "DIVIDER": out += `${ind}---\n`; break;
      case "TOGGLE":
        out += `${ind}<details><summary>${t}</summary>\n`;
        b.children.forEach((c) => walk(c, ind + "  "));
        out += `${ind}</details>\n`;
        break;
      case "LINK": out += `${ind}[${t || b.url}](${b.url})\n`; break;
      case "IMAGE": out += `${ind}![${t || "Image"}](${b.url})\n`; break;
      case "VIDEO": out += `${ind}[Video: ${t || "Attached File"}](${b.url})\n`; break;
      case "AUDIO": out += `${ind}[Audio: ${t || "Attached File"}](${b.url})\n`; break;
      case "FILE": out += `${ind}[File: ${t || "Attached File"}](${b.url})\n`; break;
      case "CODE": out += `${ind}\`\`\`\n${t}\n${ind}\`\`\`\n`; break;
      default:
        if (FENCED.includes(b.type)) out += `${ind}\`\`\`loom-${b.type}\n${ind}${JSON.stringify(b)}\n${ind}\`\`\`\n`;
        else if (t.trim()) out += `${ind}${t}\n`;
    }
  };
  blocks.forEach((b) => walk(b));
  return out;
}

export function fromMarkdown(md: string): Block[] {
  const blocks: Block[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    // The first "# " line is the space's own title
    if (!line.trim() || (line.startsWith("# ") && !blocks.length)) continue;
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
    const rules: [RegExp, string, Partial<Block>?][] = [
      [/^#### /, "HEADING_4"], [/^### /, "HEADING_3"], [/^## /, "HEADING_2"], [/^# /, "HEADING"],
      [/^- \[x\]\s*/i, "TODO", { isChecked: true }], [/^- \[ \]\s*/, "TODO"], [/^- /, "BULLET"], [/^1\. /, "NUMBER"], [/^> /, "QUOTE"],
    ];
    const rule = rules.find(([re]) => re.test(line));
    if (rule) {
      blocks.push(newBlock(rule[1], { content: line.replace(rule[0], ""), ...(rule[2] ?? {}) }));
    } else if (line.startsWith("---")) {
      blocks.push(newBlock("DIVIDER"));
    } else if (/^!\[.*\]\(.*\)$/.test(line)) {
      blocks.push(newBlock("IMAGE", { content: line.slice(2, line.indexOf("](")), url: line.slice(line.indexOf("](") + 2, -1) }));
    } else if (/^\[.*\]\(.*\)$/.test(line)) {
      const text = line.slice(1, line.indexOf("]("));
      const url = line.slice(line.indexOf("](") + 2, -1);
      const kind = (["Video", "Audio", "File"] as const).find((k) => text.startsWith(`${k}: `));
      blocks.push(newBlock(kind ? kind.toUpperCase() : "LINK", { content: kind ? text.slice(kind.length + 2) : text, url }));
    } else {
      blocks.push(newBlock("TEXT", { content: line }));
    }
  }
  return blocks.length ? blocks : [newBlock("TEXT")];
}
