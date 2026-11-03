const SHELL_CACHE = 'gastromanager-shell-v1';
const API_CACHE = 'gastromanager-api-v1';

const APP_SHELL_URLS = [
  '/',
  '/comandero',
  '/dashboard',
  '/manifest.json',
];

const CACHEABLE_API_PREFIXES = [
  '/api/catalogo/categorias',
  '/api/catalogo/productos',
  '/api/operaciones/mesas',
  '/api/configuracion/zonas',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => {
      return cache.addAll(APP_SHELL_URLS).catch(() => {
        // Ignorar si alguna ruta requiere sesión durante install
      });
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== API_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // No interceptar SSE streams
  if (url.pathname.includes('/realtime/stream')) {
    return;
  }

  // 1. Endpoints GET de catálogo y mesas: Network-First con fallback a caché offline
  const isCacheableApi = CACHEABLE_API_PREFIXES.some((prefix) =>
    url.pathname.startsWith(prefix),
  );
  if (isCacheableApi) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(API_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({ message: 'SIN_CONEXION_CACHE_VACIA' }),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            },
          );
        }),
    );
    return;
  }

  // 2. Assets estáticos de Next.js (_next/static): Cache-First + actualización en segundo plano
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      }),
    );
    return;
  }

  // 3. Navegación HTML / App Shell: Network-First con fallback a shell cacheado
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cachedPage = await caches.match(request);
          if (cachedPage) return cachedPage;
          const fallbackComandero = await caches.match('/comandero');
          if (fallbackComandero) return fallbackComandero;
          return caches.match('/');
        }),
    );
  }
});
