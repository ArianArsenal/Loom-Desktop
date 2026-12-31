// Loom for iPhone: a static site (GitHub Pages) of the app's pages. Unknown addresses get 404.html, which is the
// app itself (it finds its page). LOOM_WEB_BASE: the site's sub-path ("/Loom-Desktop" on GitHub Pages).
import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({ pages: "build-web", assets: "build-web", fallback: "404.html" }),
    files: { assets: "static-web" },
    paths: { base: process.env.LOOM_WEB_BASE ?? "" },
  },
};

export default config;
