/**
 * Service Worker — Minha Biblioteca (PWA Offline-First para GitHub Pages)
 * Utiliza caminhos relativos (./) para funcionar tanto na raiz quanto em subpastas.
 */

const CACHE_NAME = "minha-biblioteca-v33";

const APP_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/icons/icon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./src/theme-init.js",
  "./src/config.js",
  "./src/main.js",
  "./src/styles/tokens.css",
  "./src/styles/base.css",
  "./src/styles/components.css",
  "./src/domain/constants.js",
  "./src/domain/Book.js",
  "./src/domain/Category.js",
  "./src/repositories/StorageRepository.js",
  "./src/repositories/IndexedDbRepository.js",
  "./src/repositories/SupabaseRepository.js",
  "./src/repositories/FirebaseRepository.js",
  "./src/repositories/GoogleDriveRepository.js",
  "./src/repositories/CloudSyncRepository.js",
  "./src/services/AuthService.js",
  "./src/services/BookLookupService.js",
  "./src/services/CoverCacheService.js",
  "./src/services/CoverUploadService.js",
  "./src/services/PdfReportService.js",
  "./src/services/LibraryService.js",
  "./src/services/LoanReminderService.js",
  "./src/services/ShareService.js",
  "./src/services/SiteConfigService.js",
  "./src/ui/AdminView.js",
  "./src/ui/AuthView.js",
  "./src/ui/BarcodeScanner.js",
  "./src/ui/BatchScanView.js",
  "./src/ui/BookView.js",
  "./src/ui/CategoryView.js",
  "./src/ui/CloudSyncView.js",
  "./src/ui/DrawerManager.js",
  "./src/ui/BookDetailsModal.js",
  "./src/ui/BookFormModal.js",
  "./src/ui/ModalManager.js",
  "./src/ui/MultiEditModal.js",
  "./src/ui/PublicProfileView.js",
  "./src/ui/PwaManager.js",
  "./src/ui/SeriesView.js",
  "./src/ui/SettingsView.js",
  "./src/ui/StatsView.js",
  "./src/ui/ThemeManager.js",
  "./src/utils/AnnualRecapRenderer.js",
  "./src/utils/QuoteCardRenderer.js",
  "./src/utils/CryptoBackup.js",
  "./src/utils/CsvSerializer.js",
  "./src/utils/SyncMerger.js",
  "./src/utils/validators.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  // Não intercepta APIs externas (ISBN, Supabase Auth/PostgREST/Storage, Firebase, Google Drive)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Navegação HTML: Network-first com fallback offline para ./index.html
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", clone));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Recursos estáticos locais: Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const networkFetch = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || networkFetch;
    })
  );
});
