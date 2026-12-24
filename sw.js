// Network-First Service Worker: 淇濊瘉姣忔鎵撳紑浼樺厛鎷夊彇 GitHub Pages 鏈€鏂扮増鏈紝鏂綉鏃跺洖閫€鏈湴缂撳瓨
const CACHE_NAME = "gundam-eternal-planner-v18.1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // 澶栭儴 API 璇锋眰锛圙itHub Gist / Gemini API锛夌洿鎺ヨ蛋缃戠粶锛岀粷涓嶇紦瀛?
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
