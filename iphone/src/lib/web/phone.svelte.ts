// Whether Loom is showing its phone layout: on a phone-sized screen (marks <html data-phone> so styles anywhere can
// follow). Also keeps two iPhone things right:
// - the on-screen keyboard: --keyboard is how much of the bottom it covers, so sheets can sit above it (Safari
//   doesn't move fixed things out of its way);
// - the colour Safari gives its bars and the status bar: the page's own background (theme and dark mode).
import { isWeb } from "../flavor";

class Phone {
  on = $state(false);
  /** Running as an app from the Home Screen (no Safari bars) */
  standalone = $state(false);
  constructor() {
    if (!isWeb || typeof window === "undefined") return;
    const root = document.documentElement;
    const mq = matchMedia("(max-width: 760px)");
    const update = () => {
      this.on = mq.matches;
      root.toggleAttribute("data-phone", this.on);
    };
    update();
    mq.addEventListener("change", update);
    this.standalone = matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
    root.toggleAttribute("data-web", true);

    // The keyboard: the part of the screen the visible area no longer covers
    const vv = window.visualViewport;
    if (vv) {
      const kb = () => {
        const covered = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
        root.style.setProperty("--keyboard", `${covered > 80 ? covered : 0}px`);
        root.toggleAttribute("data-keyboard", covered > 80);
      };
      vv.addEventListener("resize", kb);
      vv.addEventListener("scroll", kb);
      kb();
    }

    // Safari's bar colour follows the page's background (set by the theme on <html>)
    const meta = () => {
      let tag = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
      if (!tag) {
        document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
        tag = document.createElement("meta");
        tag.name = "theme-color";
        document.head.append(tag);
      }
      const bg = getComputedStyle(document.body ?? root).backgroundColor;
      if (bg && tag.content !== bg) tag.content = bg;
    };
    new MutationObserver(() => requestAnimationFrame(meta)).observe(root, { attributes: true, attributeFilter: ["style", "class", "data-theme"] });
    requestAnimationFrame(meta);
  }
}
export const phone = new Phone();
