// ホーム画面のアプリ用：ゲームのファイルを端末に取っておき、通信なしでも遊べるようにする。
// ・入口（index.html）と版の印（version.json）は、つながる時は必ず最新を取りに行く（更新がすぐ反映される）
// ・それ以外（プログラム・模型・音・フォント）は版ごとの名前なので、取っておいた分をそのまま使う（毎回ダウンロードしない）
const CACHE = "voyage-20261228183842";
const CORE = ["./", "index.html", "game.js?v=20261228183842", "assets.pack.json?v=20261228183842", "uke.wav?v=20261228183842", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-180.png", "fonts/ShipporiMinchoB1-Medium.9e7b4904.woff2", "fonts/ShipporiMinchoB1-Bold.9e7b4904.woff2", "fonts/ShipporiMinchoB1-ExtraBold.9e7b4904.woff2", "fonts/ZenAntique-Regular.9e7b4904.woff2", "fonts/EBGaramondVF.9e7b4904.woff2", "fonts/EBGaramond-ItalicVF.9e7b4904.woff2", "fonts/YujiSyuku-Regular.9e7b4904.woff2", "fonts/OFL.txt"];
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      // 版の印が付いた名前のファイルは、さっきページが読んだ分をそのまま使う（同じ物を 2 回ダウンロードしない）。入口だけは必ず取り直す
      .then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: /\?v=|\.[0-9a-f]{8}\.woff2$/.test(u) ? "default" : "reload" }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("voyage-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
const keep = (req, r) => {
  if (r && r.ok) {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return r;
};
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const fresh = e.request.mode === "navigate" || /\/(index\.html)?$/.test(u.pathname) || /version\.json$/.test(u.pathname);
  if (fresh) {
    if (/version\.json$/.test(u.pathname)) return; // 版の確認はそのまま通す（つながらない時は、確認する側があきらめる）
    e.respondWith(
      fetch(e.request, { cache: "no-store" })
        .then((r) => keep(e.request, r))
        .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request)
          .then((r) => keep(e.request, r))
          .catch(() => caches.match(e.request, { ignoreSearch: true })) // 版が合う分が無ければ、前の版でも動かす
    )
  );
});
