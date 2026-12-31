/* Keeps a copy of the app on the phone, so it also opens without service. The routes themselves are kept by saved.js. */
"use strict";

const APP = "app"; // index.html and the files it names, always of one version
const DATA = "data"; // the newest station lists, and the stops of the trips looked up
const FONTS = "fonts";
const LIMIT_MS = 4000; // with weak service, the copy will do after this
const MOST_STOPS = 40; // and as many answers about what can be caught there
const ROOT = new URL("./", self.location).pathname;

const filesOf = (html) => [...html.matchAll(/(?:src|href)="([\w./-]+(?:\?v=\w+)?)"/g)].map(([, file]) => file);

async function fetchNew(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

// Keeps the page once every file it names is here too. Until then the version before it stays.
async function keepApp(page) {
  const cache = await caches.open(APP);
  const html = await page.text();
  const old = await cache.match(ROOT).then((res) => (res ? res.text() : ""));
  if (old === html) return;
  const files = filesOf(html);
  await Promise.all(files.map(async (file) => {
    if (!file.includes("?v=") || !(await cache.match(file))) await cache.put(file, await fetchNew(file));
  }));
  await cache.put(ROOT, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
  const needed = new Set([ROOT, ...files, ...filesOf(old)].map((file) => new URL(file, self.location).href)); // the old page may still be open
  for (const { url } of await cache.keys()) if (!needed.has(url)) await cache.delete(url);
}

const firstOf = (fresh, kept) => Promise.race([fresh, new Promise((resolve) => { setTimeout(() => resolve(kept), LIMIT_MS); })])
  .then((res) => (res.ok ? res : kept), () => kept);

async function openApp(fresh) {
  const kept = await (await caches.open(APP)).match(ROOT);
  return kept ? firstOf(fresh, kept) : fresh;
}

async function keptOrNew(request, name) {
  const cache = await caches.open(name);
  const kept = await cache.match(request);
  if (kept) return kept;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") await cache.put(request, res.clone());
  return res;
}

async function keepData(request, res) {
  const cache = await caches.open(DATA);
  await cache.put(request, res);
  const kept = (await cache.keys()).filter(({ url }) => url.includes("/api/"));
  const isNext = ({ url }) => url.includes("next="); // asked anew all through a ride, which may not push out the stops of the rides after it
  for (const some of [kept.filter(isNext), kept.filter((r) => !isNext(r))]) for (const old of some.slice(0, -MOST_STOPS)) await cache.delete(old);
}

async function newOrKept(request, fresh) {
  const kept = await (await caches.open(DATA)).match(request);
  if (kept) return firstOf(fresh, kept);
  return fresh.catch(async (err) => {
    const file = await (await caches.open(APP)).match(request);
    if (file) return file;
    throw err;
  });
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.all([fetchNew(ROOT).then(keepApp), fetchNew("stations.json").then((res) => keepData("stations.json", res))]));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET") return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    event.respondWith(keptOrNew(request, FONTS));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (url.pathname !== ROOT && url.pathname !== `${ROOT}index.html`) return;
    const fresh = fetchNew(ROOT);
    event.waitUntil(fresh.then((res) => keepApp(res.clone())).catch(() => {}));
    event.respondWith(openApp(fresh));
  } else if (url.searchParams.has("v")) event.respondWith(keptOrNew(request, APP));
  else if (!url.pathname.startsWith(`${ROOT}api/`) || url.pathname === `${ROOT}api/stops`) { // other live times are of no use later
    const fresh = fetch(request);
    event.waitUntil(fresh.then((res) => (res.ok ? keepData(request, res.clone()) : null)).catch(() => {}));
    event.respondWith(newOrKept(request, fresh));
  }
});
