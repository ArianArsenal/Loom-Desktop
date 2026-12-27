// Which app this is: the real Loom, or Loom Test Features (built with VITE_LOOM_FLAVOR=features), which
// never updates itself, never starts with Windows and never syncs with the phone.
export const isTestApp = import.meta.env.VITE_LOOM_FLAVOR === "features";
