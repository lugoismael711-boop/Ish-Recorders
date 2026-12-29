/* The last routes looked up, kept on this phone so they can still be read without service. They never leave it.
   One is { key, goal, byCar, from, at, list, shown, next }: the options as trips, the one that was on screen, and its backup. */
window.trainSaved = (() => {
  "use strict";

  const STORE = "trainhome.saved";
  const MOST = 5; // places
  const KEEP_MS = 7 * 24 * 3600000;

  const read = () => {
    try { return (JSON.parse(localStorage.getItem(STORE)) || []).filter((e) => Date.now() - e.at < KEEP_MS); } catch { return []; }
  };
  let entries = read();

  // The lines on the map and where someone set out aren't needed again.
  const pack = (trip) => ({ ...trip, rides: undefined, lines: undefined, start: undefined });
  const unpack = (trip, savedAt) => ({ ...trip, savedAt, lines: [], rides: trip.parts.filter((p) => p.type === "transit"), leaveBy: new Date(trip.leaveBy), arriveBy: new Date(trip.arriveBy) });

  function keep({ list, shown, next, ...about }) {
    const packed = JSON.parse(JSON.stringify({ ...about, list: list.map(pack), shown: Math.max(0, list.indexOf(shown)), next: next && pack(next) }));
    entries = [packed, ...entries.filter((e) => e.key !== about.key)].slice(0, MOST);
    try { localStorage.setItem(STORE, JSON.stringify(entries)); } catch { /* no room, or storage blocked: it's still here until the app closes */ }
  }

  // The newest one that fits, or null.
  function latest(fits) {
    const found = entries.find(fits);
    if (!found) return null;
    const list = found.list.map((trip) => unpack(trip, found.at));
    return { ...found, list, shown: list[found.shown], next: found.next && unpack(found.next, found.at) };
  }

  // sw.js keeps the app itself, so that it opens at all.
  const worker = navigator.serviceWorker;
  if (worker) window.addEventListener("load", () => worker.register("sw.js").catch(() => {}));
  const isReady = !worker || worker.controller ? Promise.resolve() : new Promise((resolve) => { worker.addEventListener("controllerchange", resolve, { once: true }); });

  return { keep, latest, isReady };
})();
