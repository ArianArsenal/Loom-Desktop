// Going to a page. Loom's links are written from the site's root ("/spaces?id=…"); the web app can live under a
// sub-path (GitHub Pages: /Loom-Desktop), so it's put in front here. In the desktop app the sub-path is empty.
import { goto as kitGoto } from "$app/navigation";
import { base } from "$app/paths";

export const withBase = (url: string) => (base && url.startsWith("/") && url !== base && !url.startsWith(base + "/") ? base + url : url);
/** A page's address without the sub-path ("/health"), for checking which page is open */
export const withoutBase = (path: string) => (base && path.startsWith(base) ? path.slice(base.length) || "/" : path);
export const goto: typeof kitGoto = (url, opts) => kitGoto(typeof url === "string" ? withBase(url) : url, opts);

/** Web app under a sub-path: plain links ("/health") are sent to the right address too */
export function fixLinks() {
  if (!base) return;
  document.addEventListener(
    "click",
    (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const href = a?.getAttribute("href");
      if (!a || !href || !href.startsWith("/") || href.startsWith(base + "/") || a.target) return;
      e.preventDefault();
      goto(href);
    },
    true,
  );
}
