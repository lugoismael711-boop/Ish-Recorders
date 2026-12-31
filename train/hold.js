/* The route someone holds on to while they travel it. It stays on screen, also after the app was closed, and its steps are
   checked off along the way: by hand, or by being at one of its stations. It's kept only in this browser. */
window.trainHold = (() => {
  "use strict";

  const STORE = "trainhome.held";
  const HOUR = 3600000;
  const EARLY_MS = HOUR / 2; // before this, being near a station says nothing about the trip
  const LATE_MS = 3 * HOUR; // after it should have ended, it's let go
  const ON_FOOT_MS = HOUR / 2; // or this, with only walking left
  const MISSED_MS = 2 * 60000;
  const AT_STOP_METERS = 200;
  const SHORTEST_WALK = 30; // seconds; shorter ones aren't shown
  const REFRESH_MS = 30000;
  const LOCATE_MS = 60000;
  const { metersBetween } = window.trainLive.kit;

  let lent = null; // from the trip planner: getFix, timeAgain, isOnScreen, redraw, update
  let held = null; // { key, goal, trip, done: how many of its steps, seen: how many of them by location }
  let locatedAt = 0;
  let where = Promise.resolve(null); // the last time locate() was asked
  let spot = null; // the last place that could be told well enough: { at, time }

  const unpack = (trip) => ({ ...trip, rides: trip.parts.filter((p) => p.t), leaveBy: new Date(trip.leaveBy), arriveBy: new Date(trip.arriveBy) });
  try {
    held = JSON.parse(localStorage.getItem(STORE));
    if (held) held.trip = unpack(held.trip);
  } catch { held = null; }

  function store() {
    try {
      if (held) localStorage.setItem(STORE, JSON.stringify({ ...held, trip: { ...held.trip, rides: undefined, start: undefined } }));
      else localStorage.removeItem(STORE);
    } catch { /* storage blocked: it's held until the app closes */ }
  }

  // ---- Its steps ----
  const stepsOf = (trip) => ((trip.turns || []).length ? trip.turns : trip.parts);
  const isShort = (step) => step.type === "walk" && step.seconds < SHORTEST_WALK;
  const current = () => stepsOf(held.trip).findIndex((step, i) => i >= held.done && !isShort(step)); // -1 once they're all done
  const nextRide = () => held.trip.parts.findIndex((p, i) => i >= held.done && p.t);
  const timeOf = (part, which) => Date.parse(part.t.stopDetails[which]);
  const walkBetween = (parts, from, to) => parts.slice(from, to).reduce((sum, p) => sum + (p.t ? 0 : p.seconds), 0);

  function start(key, goal, trip) {
    held = { key, goal, done: 0, seen: 0, trip: unpack({ ...trip, savedAt: undefined }) };
    locatedAt = 0;
    where = Promise.resolve(null);
    spot = null;
    store();
  }
  function end() {
    held = null;
    store();
  }

  // Lets go of one that's over.
  function drop() {
    if (!held) return;
    if (current() < 0 || Date.now() > held.trip.arriveBy.getTime() + (nextRide() < 0 ? ON_FOOT_MS : LATE_MS)) end();
  }

  // Checking a step off does the same for those before it; taking a check away, for those after it.
  function check(i) {
    held.done = i < held.done ? i : i + 1;
    store();
    lent.redraw();
  }

  // ---- New times ----
  // The ride to take now, when its planned time has passed: they're on it, or missed it.
  function gone() {
    const ride = held.trip.parts[nextRide()];
    return ride && timeOf(ride, "departureTime") <= Date.now() ? ride.t : null;
  }

  // A trip with the rides from one of its steps on at other times. rides: the same ones, timed again.
  function withTimes(trip, i, rides) {
    const next = rides.values();
    const parts = trip.parts.map((p, n) => {
      if (n < i || !p.t) return p;
      const { t } = next.next().value;
      const { departureTime, arrivalTime } = t.stopDetails;
      return { ...p, t: { ...p.t, headsign: t.headsign || p.t.headsign, stopCount: t.stopCount || p.t.stopCount, transitLine: t.transitLine, localizedValues: t.localizedValues, stopDetails: { ...p.t.stopDetails, departureTime, arrivalTime } } };
    });
    const last = parts.findLastIndex((p) => p.t);
    return unpack({ ...trip, parts, arriveBy: timeOf(parts[last], "arrivalTime") + walkBetween(parts, last + 1) * 1000 });
  }

  // Moves the rides ahead to the next trains or buses. True when it could.
  async function moveOn() {
    const { trip, done } = held;
    const i = nextRide();
    const rides = await lent.timeAgain(trip.parts.slice(i).filter((p) => p.t), Date.now() / 1000 + walkBetween(trip.parts, done, i)).catch(() => null);
    if (!rides || !held || held.trip !== trip) return false;
    take({ trip: withTimes(trip, i, rides), done });
    return true;
  }

  // Goes on with another version of the trip, as on another train.
  function take({ trip, done }) {
    Object.assign(held, { trip, done, seen: Math.max(held.seen, done) });
    store();
    lent.redraw();
  }

  // ---- Following along ----
  // How many steps are behind someone at a station of the trip. isBoarding: it's where they get on the next ride.
  function placeAlong(at) {
    let best = { meters: AT_STOP_METERS };
    held.trip.parts.forEach((p, i) => {
      if (!p.t) return;
      for (const [which, done] of [["departureStop", i], ["arrivalStop", i + 1]]) {
        const { latitude, longitude } = ((p.t.stopDetails[which] || {}).location || {}).latLng || {};
        const meters = latitude ? metersBetween([at.latitude, at.longitude], [latitude, longitude]) : Infinity;
        if (meters <= best.meters) best = { meters, done, isBoarding: which === "departureStop" };
      }
    });
    return best;
  }

  // Resolves to where they are, or to null when that says nothing about the trip.
  const locate = () => (where = lookAround());
  const place = () => (Date.now() - locatedAt < LOCATE_MS ? where : locate()); // the same, but not every time
  async function lookAround() {
    const mine = held;
    if (!mine || (mine.trip.turns || []).length || Date.now() < mine.trip.leaveBy - EARLY_MS) return null;
    locatedAt = Date.now();
    const fix = await lent.getFix().catch(() => null);
    if (!fix || fix.accuracy > AT_STOP_METERS || held !== mine) return null;
    spot = { at: [fix.latitude, fix.longitude], time: fix.time };
    const { done, isBoarding } = placeAlong(fix);
    if (!(done > Math.max(held.done, held.seen))) return fix; // one unchecked by hand stays that way
    held.done = held.seen = done;
    store();
    lent.redraw();
    if (isBoarding && timeOf(held.trip.parts[done], "departureTime") < Date.now() - MISSED_MS) moveOn(); // they only just got here
    return fix;
  }

  // For stops.js, to tell at which stop of the ride ahead they are. note is kept with the trip:
  // isOpen, whether they had its stops open; run, the very train; seen, a stop they were at, and when.
  function follow() {
    const i = nextRide();
    const ride = `${i} ${timeOf(held.trip.parts[i], "departureTime")}`;
    const old = held.note || {};
    if (old.ride !== ride) held.note = { ride, isOpen: old.isOpen };
    return { note: held.note, keep: store, spot: () => spot, isOnFoot: () => Boolean(held) && current() < i };
  }

  function refresh() {
    if (!held || document.visibilityState !== "visible" || !lent.isOnScreen()) return;
    lent.update();
    if (Date.now() - locatedAt >= LOCATE_MS) locate();
  }
  setInterval(refresh, REFRESH_MS);

  return { setUp: (tools) => { lent = tools; }, get: () => held, isShort, start, end, drop, check, current, gone, moveOn, locate, place, follow, nextRide, walkBetween, withTimes, take };
})();
