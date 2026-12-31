# Loom for iPhone

Loom as a web app you add to your iPhone's Home Screen: free, no App Store, works offline. It also works on
Android phones and in any browser.

**Open it:** https://arianarsenal.github.io/Loom-Desktop/ in Safari, then tap **Share → Add to Home Screen**.

- Your data stays on your phone (in the browser's storage). Nothing is sent anywhere.
- Move data between your phone and the Loom app on a computer or Android with a backup ZIP
  (Settings ▸ Backup & restore): **Export data** on one, **Import data** on the other.
- Back up now and then: if the phone runs very low on space, iOS may clear a web app's storage.

## How it's built

This folder is its own copy of Loom's pages, separate from the desktop app in the folder above, so changes
here never affect the Windows and Mac app. The pages call the same commands as the desktop app; here
`src/lib/web` answers them from IndexedDB instead of the Rust core.

```
npm install
npm run build        # build-web/ (LOOM_WEB_BASE=/Loom-Desktop for GitHub Pages)
npm run serve        # http://localhost:4174/
node e2e/habits.mjs  # tests in WebKit at an iPhone's size (also backup, pages, spaces)
```

Published by `.github/workflows/web.yml` when a `web-v*` tag is pushed.
