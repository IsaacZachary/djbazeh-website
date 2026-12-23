// Bazeh Radio service worker: the site, Bazeh Studio and Sync lyrics keep working offline.
// Radio audio and reels stream live and need internet.
const VERSION = "bazeh-v11";
const CORE = ["/","/index.html","/thanks.html","/assets/styles.css","/assets/app.js","/assets/data.js","/manifest.webmanifest","/favicon.png","/studio/","/studio/studio.js","/studio/mp4-muxer.min.js","/studio/mix/","/studio/mix/mix.js","/sync/","/assets/img/about.webp","/assets/img/avatar.webp","/assets/img/beach.webp","/assets/img/crate-bg.webp","/assets/img/crowd-vertical.webp","/assets/img/hero.webp","/assets/img/icon-192.png","/assets/img/icon-512.png","/assets/img/logo.png","/assets/img/og.jpg","/assets/img/og.webp","/assets/img/sleeve-gregory.webp","/assets/img/sleeve-kenyan.webp","/assets/img/sleeve-lovers.webp","/assets/img/sleeve-richie.webp","/assets/peaks/gregory.json","/assets/peaks/lovers.json","/assets/peaks/richie.json","/media/posters/better-plant-some-loving-1.jpg","/media/posters/better-plant-some-loving-2.jpg","/media/posters/better-plant-some-loving-3.jpg","/media/posters/cherry-oh-baby-1.jpg","/media/posters/cherry-oh-baby-2.jpg","/media/posters/cherry-oh-baby-3.jpg","/media/posters/gregory-hooks-a.jpg","/media/posters/gregory-hooks-b.jpg","/media/posters/hello-mama-africa-1.jpg","/media/posters/hello-mama-africa-2.jpg","/media/posters/hello-mama-africa-3.jpg","/media/posters/if-loving-you-is-wrong-1.jpg","/media/posters/if-loving-you-is-wrong-2.jpg","/media/posters/if-loving-you-is-wrong-3.jpg","/media/posters/lovers-rock-mix-1.jpg","/media/posters/lovers-rock-mix-2.jpg","/media/posters/lovers-rock-mix-3.jpg","/media/posters/night-nurse-1.jpg","/media/posters/night-nurse-2.jpg","/media/posters/night-nurse-3.jpg","/media/posters/remember-me-1.jpg","/media/posters/remember-me-2.jpg","/media/posters/remember-me-3.jpg","/media/posters/richie-spice-mix-1.jpg","/media/posters/richie-spice-mix-2.jpg","/media/posters/richie-spice-mix-3.jpg","/media/posters/skillibeng-general-full.jpg","/media/posters/skillibeng-general-verse.jpg","/fonts/Bricolage-Bold.woff","/fonts/Bricolage-Regular.woff","/fonts/Lora-Italic.woff","/fonts/Lora.woff","/fonts/Montserrat.woff"];
const RUNTIME = "bazeh-runtime-v1";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== RUNTIME).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const isStream = (url, req) => req.headers.has("range") || /^\/(audio|media)\/.*\.(m4a|mp3|mp4)$/.test(url.pathname);

self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (isStream(url, req)) return;                                   // let audio and video stream straight from the network
    if (req.mode === "navigate") {                                    // pages: fresh when online, saved copy when offline
      e.respondWith(fetch(req, { cache: "no-cache" }).then((r) => { const c = r.clone(); caches.open(VERSION).then((k) => k.put(req, c)); return r; })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || (url.pathname === "/lyrics" ? caches.match("/sync/") : null)).then((r) => r || caches.match(url.pathname.endsWith("/") ? url.pathname : url.pathname + "/")).then((r) => r || caches.match("/"))));
      return;
    }
    const fresh = /\.(js|css|json|webmanifest|html)$/.test(url.pathname);
    if (fresh) {                                                        // code and data: newest when online, saved copy offline
      e.respondWith(fetch(req, { cache: "no-cache" }).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((k) => k.put(req, c)); } return r; })
        .catch(() => caches.match(req, { ignoreSearch: true })));
      return;
    }
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((k) => k.put(req, c)); } return r; })));
    return;
  }
  if (/fonts\.(googleapis|gstatic)\.com$|(^|\.)ytimg\.com$/.test(url.hostname)) {  // fonts and video thumbnails
    e.respondWith(caches.open(RUNTIME).then((c) => c.match(req).then((hit) => hit || fetch(req).then((r) => { c.put(req, r.clone()); return r; }))));
  }
});
