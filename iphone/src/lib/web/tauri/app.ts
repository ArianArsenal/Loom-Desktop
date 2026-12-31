// Stand-in for @tauri-apps/api/app in the web app: the version comes from package.json at build time.
export const getVersion = async () => import.meta.env.VITE_LOOM_VERSION ?? "web";
