// 最小化 Service Worker，讓 Android Chrome 支援一鍵「加到手機桌面」，不快取 API 或過期頁面。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
