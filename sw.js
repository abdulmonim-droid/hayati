// يخزن ملفات التطبيق حتى يفتح بدون إنترنت. البيانات نفسها مو هنا، ولا يلمس أي طلب لموقع ثاني.
const CACHE = "hayati-app";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  // أول زيارة: الملفات اللي نزلت قبل ما يشتغل العامل تنخزن هسه.
  if (e.data?.cache) e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(e.data.cache.map((u) => cache.add(u).catch(() => {})));
    // ملفات wasm اسمها يتغير ويا كل نسخة، فالقديمة اللي ما يذكرها أي سكربت تنمسح.
    const keys = await cache.keys();
    const scripts = await Promise.all(keys.filter((k) => /\.m?js$/.test(k.url)).map(async (k) => (await cache.match(k)).text()));
    await Promise.all(keys.filter((k) => k.url.endsWith(".wasm") && !scripts.some((t) => t.includes(k.url.split("/").pop()))).map((k) => cache.delete(k)));
  })());
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // الشبكة أول حتى التحديث يوصل مباشرة، والمخزون إذا ما كو إنترنت.
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const reply = await fetch(e.request, { cache: "no-cache" });
      // إذا المساحة ما تكفي، التطبيق يشتغل عادي بس بدون نسخة بدون إنترنت.
      if (reply.ok) e.waitUntil(cache.put(url.pathname, reply.clone()).catch((x) => console.warn("sw", x)));
      return reply;
    } catch (error) {
      const saved = (await cache.match(url.pathname)) ?? (e.request.mode === "navigate" ? await cache.match(new URL("./", self.registration.scope).pathname) : undefined);
      if (saved) return saved;
      throw error;
    }
  })());
});
