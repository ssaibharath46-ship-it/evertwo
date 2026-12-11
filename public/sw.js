/* Evertwo service worker: lets the app be installed and shows push notifications. It does not cache pages (so updates are never stale). */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: "Evertwo", body: e.data ? e.data.text() : "New activity" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Evertwo", {
    body: d.body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: d.kind || "evertwo", data: { url: d.url || "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if ("focus" in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
