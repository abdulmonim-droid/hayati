// يمسح البيانات إذا المستخدم فصل اللابتوب، وبعدها يحمّل التطبيق، ويشغّل عامل العمل بدون إنترنت.
// المتصفح يعرض التثبيت مرة وحدة وبوقت ما نعرفه، فنحفظه لحد ما المستخدم يضغط الزر.
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); globalThis.hayatiInstall = e; dispatchEvent(new Event("hayati-install")); });
addEventListener("appinstalled", () => { globalThis.hayatiInstall = null; dispatchEvent(new Event("hayati-install")); });
(async () => {
  const say = (text) => { const e = document.getElementById("loading-text"); if (e) e.textContent = text; };
  if (!navigator.storage?.getDirectory || typeof WebAssembly !== "object") {
    say("هذا المتصفح قديم. افتح حياتي بـ Chrome أو Edge حديث.");
    return;
  }
  if (localStorage.getItem("hayati-erase")) {
    const root = await navigator.storage.getDirectory();
    for (const name of [".hayati-db", "hayati-files"]) {
      try { await root.removeEntry(name, { recursive: true }); } catch (e) {
        // NotFound عادي. غيره يعني تبويب ثاني ماسك الملفات، فنحاول بالفتح الجاي.
        if (e.name !== "NotFoundError") { say("سكّر باقي تبويبات حياتي وحدّث الصفحة."); return; }
      }
    }
    localStorage.removeItem("hayati-erase");
  }
  const script = document.createElement("script");
  script.src = "webApp.js";
  script.onerror = () => say("ما گدرنا نحمّل التطبيق. حدّث الصفحة.");
  document.head.appendChild(script);
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    const { active } = await navigator.serviceWorker.ready;
    // بعد ما يكمل التحميل، نخزن كل اللي استعمله التطبيق.
    setTimeout(() => {
      const used = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => u.startsWith(location.origin));
      active.postMessage({ cache: [...new Set([location.origin + location.pathname, ...used])] });
    }, 15000);
  } catch (e) { console.warn("sw", e); }
})();
