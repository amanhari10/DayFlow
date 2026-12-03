self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'DayFlow task update', body: 'Open DayFlow to review your task.' };
  }

  const notificationType = payload.type || 'reminder';
  const isProminent = notificationType === 'alarm' || notificationType === 'overdue';
  event.waitUntil(self.registration.showNotification(payload.title || 'DayFlow task reminder', {
    body: payload.body || 'Open DayFlow to review your task.',
    icon: '/dayflow.svg',
    badge: '/favicon.ico',
    tag: payload.tag || 'dayflow-task-notification',
    renotify: false,
    requireInteraction: isProminent,
    vibrate: isProminent ? [120, 80, 120] : [80],
    data: { url: payload.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin)) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
