// The web app keeps itself on the phone: a service worker (sw.js, written by scripts/build-web.mjs) saves every
// file of this version, so Loom opens instantly and offline. When the site has a newer version, it's saved in
// the background and Loom offers to switch to it.
import { snackbar } from "../ui/snackbar.svelte";

export function startPwa() {
  if (!("serviceWorker" in navigator) || location.hostname === "localhost" && !location.search.includes("sw")) return;
  const url = new URL("sw.js", document.baseURI).href;
  navigator.serviceWorker
    .register(url, { scope: "./" })
    .then((reg) => {
      const offer = (w: ServiceWorker) =>
        snackbar.show("A new version of Loom is ready", "Update", () => {
          w.postMessage("activate");
        });
      // A newer version already waiting (saved last time)
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w?.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) offer(w);
        });
      });
      // Look for a new version when Loom comes back to the front (at most every 30 minutes)
      let last = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && Date.now() - last > 30 * 60_000) {
          last = Date.now();
          reg.update().catch(() => {});
        }
      });
    })
    .catch(() => {});
  // The new version took over: load it
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
}
