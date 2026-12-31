// Which computer Loom runs on, for the few things that differ (title bar, Startup vs the loom command).
export const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform || navigator.userAgent);
