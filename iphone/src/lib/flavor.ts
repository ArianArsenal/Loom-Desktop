// Which app this is: the real Loom, or a side copy built with VITE_LOOM_FLAVOR:
// "features" = Loom Test Features (purple, TEST badge), "fresh" = Loom Fresh (looks exactly like Loom,
// starts empty, to see Loom as a new user does). Side copies never update themselves, never start
// with Windows and never sync with the phone.
const flavor = import.meta.env.VITE_LOOM_FLAVOR;
export const isTestApp = flavor === "features" || flavor === "fresh";
export const isFeaturesApp = flavor === "features";
export const testAppName = flavor === "fresh" ? "Loom Fresh" : "Loom Test Features";
/** The web app for phones (scripts/build-web.mjs): data in the browser, no tray, folders or Wi-Fi sync */
export const isWeb = true;
/** "this computer", or "this phone" in the web app (messages about where things are kept) */
export const thisDevice = isWeb ? "this phone" : "this computer";
