// Service worker: shows notifications sent by the server (Web Push) and opens the right page
// when one is tapped. No caching — the app always loads fresh from the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Fityatulhaq", body: event.data ? event.data.text() : "" }; }
    const title = data.title || "Fityatulhaq";
    event.waitUntil(self.registration.showNotification(title, {
        body: data.body || "",
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: data.tag || undefined,
        renotify: !!data.tag,
        data: { url: data.url || "/" },
    }));
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
    event.waitUntil((async () => {
        const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const w of wins) {
            if (new URL(w.url).origin === self.location.origin) {
                await w.focus();
                if ("navigate" in w) return w.navigate(url);
                return;
            }
        }
        return self.clients.openWindow(url);
    })());
});
