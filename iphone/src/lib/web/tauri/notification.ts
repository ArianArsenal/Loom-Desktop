// Stand-in for @tauri-apps/plugin-notification: the browser's notifications (on an iPhone, only once Loom is added
// to the Home Screen, iOS 16.4 or newer).
export const isPermissionGranted = async () => typeof Notification !== "undefined" && Notification.permission === "granted";
export const requestPermission = async () => (typeof Notification === "undefined" ? "denied" : await Notification.requestPermission());
export function sendNotification(o: { title: string; body?: string }) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  navigator.serviceWorker?.ready
    .then((r) => r.showNotification(o.title, { body: o.body, icon: "./icon-192.png" }))
    .catch(() => new Notification(o.title, { body: o.body }));
}
