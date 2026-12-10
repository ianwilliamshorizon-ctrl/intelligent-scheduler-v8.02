// Service Worker for BROOKSPEED Intelligent Scheduler PWA
const CACHE_NAME = 'brookspeed-cache-v8.02.220';
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/manifest.json',
    '/logo.png',
    '/icon-192.png',
    '/icon-512.png',
    '/index.css'
];

self.addEventListener('message', (event) => {
    if (event.data && (event.data.type === 'SKIP_WAITING' || event.data === 'skipWaiting')) {
        self.skipWaiting();
    }
});

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(STATIC_ASSETS).catch((err) => {
                console.warn('[SW] Cache addAll warning:', err);
            });
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // Only intercept same-origin GET requests (let Firebase Storage, APIs, and external assets pass straight through)
    if (request.method !== 'GET' || url.origin !== self.location.origin) {
        return;
    }

    // Explicitly bypass version.json and /downloads/ so polling & APK downloads always hit the network
    if (
        url.pathname === '/version.json' ||
        url.pathname.endsWith('/version.json') ||
        url.pathname.startsWith('/downloads/')
    ) {
        return;
    }

    // Bypass API routes
    if (url.pathname.startsWith('/api/')) {
        return;
    }

    // Handle HTML navigation requests: Return cached index.html if offline
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request).catch(async () => {
                const cache = await caches.open(CACHE_NAME);
                const cachedIndex = await cache.match('/index.html');
                return cachedIndex || new Response('Offline - Scheduler available via local cache', { status: 503 });
            })
        );
        return;
    }

    // Stale-While-Revalidate for same-origin static assets (scripts, styles, images, fonts)
    if (
        request.destination === 'script' ||
        request.destination === 'style' ||
        request.destination === 'image' ||
        request.destination === 'font'
    ) {
        event.respondWith(
            caches.open(CACHE_NAME).then(async (cache) => {
                const cachedResponse = await cache.match(request);
                const fetchPromise = fetch(request)
                    .then((networkResponse) => {
                        if (networkResponse && networkResponse.status === 200) {
                            cache.put(request, networkResponse.clone());
                        }
                        return networkResponse;
                    })
                    .catch(() => null);

                if (cachedResponse) {
                    return cachedResponse;
                }
                const networkResponse = await fetchPromise;
                return networkResponse || new Response('', { status: 504, statusText: 'Network Error' });
            })
        );
    }
});
