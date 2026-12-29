/* Long trips: Amtrak, Greyhound and FlixBus from their own timetables, joined to Google's routes at each end. */
window.trainFar = (() => {
  "use strict";

  const COMPANIES = {
    Amtrak: { uri: "https://www.amtrak.com/", color: "#00537E" },
    Greyhound: { uri: "https://www.greyhound.com/", color: "#0C3C8C" },
    FlixBus: { uri: "https://www.flixbus.com/", color: "#3E7D00" },
  };
  const START_METERS = 40000;
  const END_METERS = 80000;
  const NEAREST_ANYWAY_METERS = 250000;
  const MAX_STOPS = 30;
  const WALK_METERS = 1200;
  const CHECK_IN = 15 * 60; // seconds to be there early
  const PER_PAGE = 5;
  const TAXI_COST = 3600; // stay on up to this long rather than get off early for a taxi

  const metersBetween = (a, b) => {
    const rad = Math.PI / 180;
    return Math.hypot((b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad), (b[0] - a[0]) * rad) * 6371000;
  };
  const latLng = ([latitude, longitude]) => ({ location: { latLng: { latitude, longitude } } });

  let loading = null;
  function loadHubs() {
    loading ||= fetch("hubs.json").then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }).catch((err) => { loading = null; throw err; });
    return loading;
  }

  async function hubsAround(at, limit) {
    const all = (await loadHubs()).map((h) => ({ ...h, away: metersBetween(at, h.at) })).sort((a, b) => a.away - b.away);
    const inReach = all.filter((h) => h.away <= limit).slice(0, MAX_STOPS);
    return inReach.length ? inReach : all.filter((h) => h.away <= NEAREST_ANYWAY_METERS).slice(0, 3);
  }

  // The closest stop of each company to a place.
  async function closest(at) {
    const hubs = await hubsAround(at, NEAREST_ANYWAY_METERS / 2);
    return Object.keys(COMPANIES).map((by) => ({ by, hub: hubs.find((h) => h.by.includes(by)) })).filter(({ hub }) => hub)
      .sort((a, b) => a.hub.away - b.hub.away).map(({ by, hub }) => `${by} at ${hub.name} (${hub.away < 800 ? "under half a mile" : `${(hub.away / 1609).toFixed(hub.away < 16000 ? 1 : 0)} mi`})`);
  }

  // Rough seconds to a first stop by transit, and from a last stop by car. Google gives the real times later.
  const toReach = ({ away }) => (away < WALK_METERS ? away / 1.1 : 900 + away * 0.15);
  const effort = ({ away }) => (away < WALK_METERS ? 0 : TAXI_COST);
  const fromLast = ({ away }) => (away < WALK_METERS ? away / 1.1 : 300 + away * 0.075);

  // start, end: [latitude, longitude]. from: when the trip may begin, in seconds.
  // google: { origin, destination, transit(origin, destination, { departAt, arriveAt }), drive(origin, destination), toTrip }
  function finder({ start, end, from, google }) {
    let pool = null;
    let nextWindow = from;
    let starts;
    let ends;

    async function loadWindow() {
      [starts, ends] = await Promise.all([hubsAround(start, START_METERS), hubsAround(end, END_METERS)]);
      const ids = (hubs) => hubs.map((h) => h.id).join();
      const res = await fetch(`api/far?from=${ids(starts)}&to=${ids(ends)}&at=${Math.round(nextWindow)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { trips, until } = await res.json();
      nextWindow = until;
      const hubOf = new Map([...starts, ...ends].map((h) => [h.id, h]));
      const lastOf = new Map(ends.map((h) => [h.id, h]));
      pool = trips.map((trip) => {
        const on = trip.on.map(([id, at, order]) => ({ hub: hubOf.get(id), at, order })).filter((o) => o.at >= from + toReach(o.hub) + CHECK_IN)
          .sort((a, b) => (b.at - toReach(b.hub)) - (a.at - toReach(a.hub)))[0];
        const off = on && trip.off.map(([id, at, order]) => ({ hub: lastOf.get(id), at, order })).filter((o) => o.order > on.order)
          .sort((a, b) => (a.at + fromLast(a.hub) + effort(a.hub)) - (b.at + fromLast(b.hub) + effort(b.hub)))[0];
        return off && { trip, on, off, arrive: off.at + fromLast(off.hub) };
      }).filter(Boolean).sort((a, b) => a.arrive - b.arrive);
    }

    // The soonest of each company, and the one that ends closest to the door, before more of the same.
    function choose() {
      const chosen = new Set();
      for (const by of Object.keys(COMPANIES)) {
        const own = pool.filter((c) => c.trip.by === by);
        if (!own.length) continue;
        chosen.add(own[0]);
        const doorstep = own.reduce((a, b) => (b.off.hub.away < a.off.hub.away ? b : a));
        if (doorstep.off.hub.away < own[0].off.hub.away / 2) chosen.add(doorstep);
      }
      for (const c of pool) if (chosen.size < PER_PAGE) chosen.add(c);
      pool = pool.filter((c) => !chosen.has(c));
      return [...chosen];
    }

    const known = new Map();
    const once = (key, work) => {
      if (!known.has(key)) known.set(key, work());
      return known.get(key);
    };
    const walk = (hub) => ({ legs: [{ steps: [{ staticDuration: `${Math.round(hub.away * 1.2)}s` }] }] });
    const drive = (a, b, key) => once(key, async () => ({ legs: [{ steps: [{ drive: await google.drive(a, b) }] }] }));

    const reach = ({ hub, at }) => once(`${hub.id}@${at}`, async () => {
      if (hub.away < WALK_METERS) return walk(hub);
      const routes = await google.transit(google.origin, latLng(hub.at), { arriveAt: new Date((at - CHECK_IN) * 1000) }).catch(() => []);
      const [best] = routes.map((route) => ({ route, trip: google.toTrip(route) })).filter(({ trip }) => trip && trip.leaveBy / 1000 > from - 60).sort((a, b) => b.trip.leaveBy - a.trip.leaveBy);
      if (best) return best.route;
      const byCar = await drive(google.origin, latLng(hub.at), `to ${hub.id}`);
      return from + byCar.legs[0].steps[0].drive.seconds + CHECK_IN <= at ? byCar : null;
    });

    const finish = ({ hub, at }) => once(`${hub.id}>${at}`, async () => {
      if (hub.away < WALK_METERS) return walk(hub);
      const [routes, byCar] = await Promise.all([
        google.transit(latLng(hub.at), google.destination, { departAt: new Date((at + 300) * 1000) }).catch(() => []),
        drive(latLng(hub.at), google.destination, `from ${hub.id}`).catch(() => null),
      ]);
      const [best] = routes.map((route) => ({ route, trip: google.toTrip(route) })).filter(({ trip }) => trip).sort((a, b) => a.trip.arriveBy - b.trip.arriveBy);
      const isWorthIt = best && (!byCar || best.trip.arriveBy / 1000 - at < byCar.legs[0].steps[0].drive.seconds + 3600);
      return isWorthIt ? best.route : byCar;
    });

    async function build({ trip: { by, name, bus }, on, off }) {
      const [first, last] = await Promise.all([reach(on), finish(off)]);
      if (!first || !last) return null;
      const stop = (hub) => ({ name: hub.name, ...latLng(hub.at) });
      const ride = { transitDetails: {
        stopDetails: { departureStop: stop(on.hub), arrivalStop: stop(off.hub), departureTime: new Date(on.at * 1000).toISOString(), arrivalTime: new Date(off.at * 1000).toISOString() },
        localizedValues: { departureTime: { timeZone: on.hub.zone }, arrivalTime: { timeZone: off.hub.zone } },
        transitLine: { name: name.replace(`${by} `, ""), agencies: [{ name: by, uri: COMPANIES[by].uri }], color: COMPANIES[by].color, textColor: "#fff", vehicle: { type: bus ? "INTERCITY_BUS" : "LONG_DISTANCE_TRAIN" } },
      } };
      return google.toTrip(first, { legs: [{ steps: [ride] }] }, last);
    }

    async function next() {
      if (!pool || !pool.length) await loadWindow();
      return (await Promise.all(choose().map((c) => build(c).catch(() => null)))).filter(Boolean);
    }
    return { next };
  }

  return { finder, closest };
})();
