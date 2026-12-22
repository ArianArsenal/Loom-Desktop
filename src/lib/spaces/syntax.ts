// Code colours (port of the phone's util/SyntaxHighlighter.kt, same colours): keywords, numbers, strings
// and comments. One pass, so a keyword inside a string or comment stays the string's colour. Each
// language adds its own keywords to the phone's list; "#" starts a comment only where it does.
const BASE = [
  "public", "private", "protected", "class", "interface", "fun", "def", "var", "val", "int", "float", "double", "string", "void",
  "static", "final", "const", "if", "else", "for", "while", "return", "import", "using", "namespace", "struct",
];
const EXTRA: Record<string, string[]> = {
  Kotlin: ["object", "when", "is", "in", "null", "true", "false", "override", "data", "sealed", "suspend", "this", "package", "try", "catch", "throw", "as", "enum", "companion", "lateinit", "Boolean", "String", "Int"],
  Java: ["new", "null", "true", "false", "this", "extends", "implements", "package", "try", "catch", "throw", "throws", "boolean", "char", "long", "enum", "switch", "case", "break", "continue", "String"],
  Python: ["from", "as", "in", "is", "not", "and", "or", "None", "True", "False", "elif", "lambda", "with", "try", "except", "finally", "raise", "pass", "break", "continue", "yield", "self", "global", "async", "await", "print"],
  JavaScript: ["let", "function", "new", "null", "undefined", "true", "false", "this", "export", "from", "async", "await", "try", "catch", "throw", "typeof", "of", "in", "switch", "case", "break", "continue", "default", "extends"],
  TypeScript: ["let", "function", "new", "null", "undefined", "true", "false", "this", "export", "from", "async", "await", "try", "catch", "throw", "typeof", "type", "of", "in", "number", "boolean", "any", "enum", "readonly", "switch", "case", "break", "default", "extends", "implements"],
  C: ["char", "long", "short", "unsigned", "signed", "sizeof", "typedef", "enum", "switch", "case", "break", "continue", "NULL", "include", "define"],
  "C++": ["char", "long", "bool", "auto", "new", "delete", "nullptr", "true", "false", "this", "template", "typename", "std", "switch", "case", "break", "virtual", "include", "define"],
  "C#": ["new", "null", "true", "false", "this", "bool", "char", "long", "var", "async", "await", "try", "catch", "throw", "switch", "case", "break", "override", "virtual", "get", "set"],
  Go: ["func", "package", "type", "map", "chan", "go", "defer", "range", "nil", "true", "false", "switch", "case", "break", "select", "bool", "error"],
  Rust: ["fn", "let", "mut", "impl", "trait", "enum", "match", "pub", "use", "mod", "self", "Self", "true", "false", "Some", "None", "Ok", "Err", "loop", "in", "as", "where", "crate"],
  Swift: ["func", "let", "init", "self", "nil", "true", "false", "guard", "switch", "case", "in", "extension", "protocol", "enum", "try", "catch", "throws"],
  SQL: ["select", "from", "where", "insert", "into", "values", "update", "set", "delete", "create", "table", "drop", "alter", "join", "left", "right", "inner", "on", "and", "or", "not", "null", "order", "by", "group", "having", "limit", "as", "distinct", "primary", "key"],
  HTML: ["html", "head", "body", "div", "span", "script", "style", "link", "meta", "title", "class", "id", "href", "src"],
  CSS: ["color", "background", "display", "flex", "grid", "margin", "padding", "border", "width", "height", "font", "position", "important"],
  JSON: ["true", "false", "null"],
  Shell: ["echo", "cd", "ls", "export", "then", "fi", "do", "done", "in", "case", "esac", "function", "local", "sudo"],
};
const HASH_COMMENTS = new Set(["", "Plain text", "Python", "Shell"]);
const CASELESS = new Set(["SQL", "HTML", "CSS"]);
export const CODE_COLORS = { keyword: "#C678DD", string: "#98C379", number: "#D19A66", comment: "#5C6370" };

export type Token = { text: string; kind: keyof typeof CODE_COLORS | null };

export function tokenize(code: string, language = ""): Token[] {
  const words = [...new Set([...BASE, ...(EXTRA[language] ?? [])])].sort((a, b) => b.length - a.length);
  const comment = HASH_COMMENTS.has(language) ? String.raw`\/\/.*|#.*` : String.raw`\/\/.*|\/\*[\s\S]*?(?:\*\/|$)` + (language === "SQL" ? String.raw`|--.*` : "");
  const re = new RegExp(String.raw`(${comment})|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|\x60[^\x60]*\x60?)|\b(${words.join("|")})\b|\b(\d+(?:\.\d+)?)\b`, CASELESS.has(language) ? "gi" : "g");
  const out: Token[] = [];
  let last = 0;
  for (const m of code.matchAll(re)) {
    if (!m[0]) continue;
    if (m.index! > last) out.push({ text: code.slice(last, m.index), kind: null });
    out.push({ text: m[0], kind: m[1] ? "comment" : m[2] ? "string" : m[3] ? "keyword" : "number" });
    last = m.index! + m[0].length;
  }
  if (last < code.length) out.push({ text: code.slice(last), kind: null });
  return out;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Coloured HTML for the code (a trailing newline keeps the last empty line's height). */
export const highlight = (code: string, language = "") =>
  tokenize(code, language)
    .map((t) => (t.kind ? `<span style="color:${CODE_COLORS[t.kind]}">${esc(t.text)}</span>` : esc(t.text)))
    .join("") + "\n";
