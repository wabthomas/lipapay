// Lets the admin portal show system notifications (Android needs a service worker for this).
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: "window"}).then(list => list.length ? list[0].focus() : self.clients.openWindow("./portal.html")));
});
