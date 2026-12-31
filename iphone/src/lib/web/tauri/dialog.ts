// Stand-in for @tauri-apps/plugin-dialog: "open" is the phone's file chooser (a picked file gets a stand-in path
// the commands understand); "save" hands back a name, and the command that writes it opens the share sheet.
import { chooseFiles, remember } from "../files";

interface Filter {
  name: string;
  extensions: string[];
}
const acceptOf = (filters?: Filter[]) => {
  const exts = (filters ?? []).flatMap((f) => f.extensions);
  if (!exts.length) return "";
  const images = ["jpg", "jpeg", "png", "gif", "webp", "bmp"];
  // Photos: the photo library too (iPhones pick HEIC photos from it as JPEG)
  const parts = exts.every((e) => images.includes(e)) ? ["image/*"] : [];
  return [...parts, ...exts.map((e) => `.${e}`)].join(",");
};
export async function open(o: { multiple?: boolean; directory?: boolean; filters?: Filter[]; title?: string } = {}): Promise<string | string[] | null> {
  if (o.directory) return null;
  const files = await chooseFiles(acceptOf(o.filters), !!o.multiple);
  if (!files.length) return null;
  const paths = files.map(remember);
  return o.multiple ? paths : paths[0];
}
export async function save(o: { defaultPath?: string; filters?: Filter[] } = {}): Promise<string | null> {
  return `web-save:${o.defaultPath ?? "Loom"}`;
}
