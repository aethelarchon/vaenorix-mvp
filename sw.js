// ==================== VAENORIX SERVICE WORKER ====================
const CACHE_NAME = 'vaenorix-v100';
const RUNTIME_CACHE = 'vaenorix-runtime-v5';

// Static files to cache on install
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/share.html',
  '/style.css',
  '/script.js',
  '/waitlist.html',
  '/manifest.json'
];

// বাইরের ফাইল (ফন্ট/আইকন)। এগুলো ফেল করলেও Service Worker ইনস্টল হবে।
const EXTERNAL_ASSETS = [
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap'
];

// ==================== INSTALL ====================
self.addEventListener('install', event => {
  console.log('[SW] Installing...');
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Caching static assets');
        // নিজের ফাইলগুলো অবশ্যই ক্যাশ হতে হবে; বাইরের ফাইল ফেল করলেও সমস্যা নেই
        return cache.addAll(STATIC_ASSETS).then(() =>
          Promise.all(EXTERNAL_ASSETS.map(u => cache.add(u).catch(() => {})))
        );
      })
      .then(() => self.skipWaiting())
  );
});

// ==================== ACTIVATE ====================
self.addEventListener('activate', event => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME && cacheName !== RUNTIME_CACHE) {
            console.log('[SW] Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// ==================== FETCH ====================
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip Firebase and external API requests
  if (url.origin.includes('firebase') || 
      url.origin.includes('googleapis') || 
      url.origin.includes('imgbb') ||
      url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first for HTML navigation
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, responseClone);
          });
          return response;
        })
        .catch(() => {
          return caches.match('/index.html') || caches.match(request);
        })
    );
    return;
  }

  // Cache-first for static assets (CSS, JS, fonts, images)
  event.respondWith(
    caches.match(request).then(cachedResponse => {
      if (cachedResponse) {
        fetch(request).then(response => {
          if (response && response.status === 200) {
            caches.open(CACHE_NAME).then(cache => {
              cache.put(request, response);
            });
          }
        }).catch(() => {});
        return cachedResponse;
      }

      return fetch(request).then(response => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response;
        }
        const responseClone = response.clone();
        caches.open(RUNTIME_CACHE).then(cache => {
          cache.put(request, responseClone);
        });
        return response;
      });
    })
  );
});

// ==================== MESSAGE HANDLER ====================
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

console.log('[SW] Vaenorix Service Worker loaded');
