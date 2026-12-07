/**
 * Librika Service Worker for Multi-Device Web Push Notifications
 * Standards-compliant background delivery for Phones (Android Chrome/Edge, iOS 16.4+ PWA)
 * and Laptops/Desktops (macOS Safari/Chrome/Edge, Windows, Linux).
 */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Handle incoming background push message from server
self.addEventListener('push', (event) => {
  let data = {
    title: 'Librika Alert',
    body: 'You have a new update in your library portal.',
    icon: '/logo.png',
    badge: '/favicon-32x32.png',
    url: '/student',
    tag: 'librika-notif',
    priority: 'NORMAL'
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch (e) {
      data.body = event.data.text() || data.body;
    }
  }

  const isUrgent = (data.priority === 'URGENT' || data.priority === 'HIGH');

  const options = {
    body: data.body,
    icon: data.icon || '/logo.png',
    badge: data.badge || '/favicon-32x32.png',
    vibrate: isUrgent ? [250, 100, 250, 100, 250] : [200],
    tag: data.tag || `librika-${Date.now()}`,
    renotify: isUrgent,
    requireInteraction: isUrgent,
    data: {
      url: data.url || '/student',
      timestamp: data.timestamp || Date.now(),
      priority: data.priority || 'NORMAL'
    },
    actions: [
      { action: 'open', title: 'Open View' },
      { action: 'dismiss', title: 'Dismiss' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Handle user clicking the system notification on their phone or laptop
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const targetUrl = (event.notification.data && event.notification.data.url) 
    ? event.notification.data.url 
    : '/student';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a window is already open on this origin, focus it and navigate
      for (const client of clientList) {
        if ('focus' in client) {
          if ('navigate' in client) {
            client.navigate(targetUrl);
          }
          return client.focus();
        }
      }
      // If no window open, open fresh window
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
