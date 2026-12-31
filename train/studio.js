/* Route studio: take a trip apart, change its trains and stations, and keep it as a route of your own.
   A route is { id, name, goal, first, rides }. Its rides are either
   { lines: ["2", "3"], from: "137", to: "120" }  subway, PATH and light rail: whichever of the lines gets there first
   { line: Google's transitLine, from: { name, at }, to: { name, at } }  buses, and railroads without a station list */
window.trainStudio = (() => {
  "use strict";

  const { el, pill, metersBetween, loadStations, busStopsAround, fetchLive, identify } = window.trainLive.kit;
  const { getStops, describe } = window.trainStops;
  const $ = (sel) => document.querySelector(sel);
  const CHANGE_METERS = 800; // the longest walk between two trains
  const BUS_METERS = 300;
  const CHANGE_SECONDS = 60;
  const FAR_METERS = 4000;
  const FAR_SECONDS = 45 * 60;
  const KNOWN_MS = 10 * 60000;
  const PLANNED_MS = 60 * 60000; // for PATH, which has its live times from elsewhere
  const LIVE_MS = 15000;
  // Which PATH stations one train links.
  const PATH_WAYS = ["NWK HAR JSQ GRV EXP WTC", "JSQ GRV NEW HOB CHR 09S 14S 23S 33S", "HOB NEW EXP WTC"].map((way) => way.split(" ").map((s) => `PATH-${s}`));

  let data = null; // stations and lines
  let lent = null; // from the trip planner: fetchRoutes, walk, toTrip, getOrigin, startTime, isLeftOut, fmtRange, fmtSpan, onSave, onClose
  let routes = [];
  try { routes = JSON.parse(localStorage.getItem("trainhome.routes")) || []; } catch { /* storage blocked */ }

  // ---- What a ride is ----
  const isTrain = (ride) => Array.isArray(ride.lines);
  const isBus = (ride) => !isTrain(ride) && ((ride.line.vehicle || {}).type === "BUS");
  const isSubway = (stop) => Boolean(stop.id) && !/path|lightrail/.test(stop.feeds);
  const stopAt = (ride, which) => (isTrain(ride) ? data.byId.get(ride[which]) : ride[which]);
  const looksOf = (ride) => (isTrain(ride) ? ride.lines.map((l) => data.lines[l]) : [[ride.line.nameShort || ride.line.name || "Train", ride.line.color || "#2B5797", ride.line.textColor || "#fff"]]);
  const namesOf = (ride) => looksOf(ride).map(([name]) => name).join(" or ");
  const same = (a, b) => (a.id || b.id ? a.id === b.id : a.name === b.name && metersBetween(a.at, b.at) < 50);
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const point = ([latitude, longitude]) => ({ location: { latLng: { latitude, longitude } } });
  const toStop = (stop) => ({ name: stop.name, ...point(stop.at) });
  const shortName = (name) => name.replace(/\bAvenue\b/g, "Ave").replace(/\bStreet\b/g, "St").replace(/^Van Cortlandt Park-/, "").replace(/^World Trade Center$/, "WTC");

  // Google's trip as a route's rides, or null when a stop has no place on the map.
  async function ridesOf(trip) {
    data = await loadStations();
    const end = (stop) => { const at = stop && stop.location && stop.location.latLng; return at && { name: stop.name, at: [at.latitude, at.longitude] }; };
    const rides = trip.rides.map(({ t }) => {
      const match = identify(t, data);
      const lines = match ? match.from.lines.filter((l) => match.runs(l) && match.to.lines.includes(l) && data.order[l]) : [];
      if (lines.length) return { lines: lines.slice(0, 1), from: match.from.id, to: match.to.id };
      const [from, to] = [end(t.stopDetails.departureStop), end(t.stopDetails.arrivalStop)];
      const { nameShort, name, color, textColor, agencies = [], vehicle } = t.transitLine || {};
      return from && to && { line: { nameShort, name, color, textColor, agencies: agencies.map((a) => ({ name: a.name })), vehicle: { type: (vehicle || {}).type } }, from, to };
    });
    return rides.every(Boolean) ? rides : null;
  }

  const asTransit = (ride, { from, to, leave, arrive, count, ends, look, isLive }) => ({
    stopDetails: { departureStop: toStop(from), arrivalStop: toStop(to), departureTime: new Date(leave * 1000).toISOString(), arrivalTime: new Date((arrive || leave) * 1000).toISOString() },
    ...(ends && { headsign: ends }), ...(count && { stopCount: count }), ...(isLive && { isLive }),
    transitLine: look || ride.line,
  });

  // ---- Where a ride can stop ----
  const busCalls = new Map(); // a bus ride -> every stop of that bus
  const busKey = (ride) => JSON.stringify([ride.line.nameShort, ride.from, ride.to]);

  async function loadBusCalls(ride) {
    const key = busKey(ride);
    if (busCalls.has(key)) return;
    busCalls.set(key, null);
    const at = Math.ceil(Date.now() / 1000);
    const found = await describe(asTransit(ride, { ...ride, leave: at })).then((about) => about && getStops(`${about.query}&whole=1&first=1`)).catch(() => null);
    if (found) busCalls.set(key, found.stops.map((s) => ({ name: s.name, at: s.place })));
  }

  // Every station of a ride's line, in order, starting from the end the ride comes from.
  function stopsOf(ride) {
    const ends = [stopAt(ride, "from"), stopAt(ride, "to")];
    const all = isTrain(ride) ? data.order[ride.lines[0]].map((id) => data.byId.get(id)) : [...((isBus(ride) && busCalls.get(busKey(ride))) || ends)];
    const [on, off] = ends.map((stop) => all.findIndex((s) => same(s, stop)));
    if (on >= 0 && off >= 0 && on > off) all.reverse();
    if (off < 0) all.push(ends[1]);
    return on < 0 ? [ends[0], ...all] : all;
  }

  // PATH's lines cross but don't all meet, so not every pair of its stations has a train between them.
  const isDirect = (ride, from, to) => !same(from, to) && (!/^PATH-/.test(from.id) || PATH_WAYS.some((way) => way.includes(from.id) && way.includes(to.id)));

  // Seconds to change between two stops, or Infinity when they're too far apart.
  function changeTime(a, b) {
    if (same(a, b)) return 0;
    const linked = (a.walks || []).find(([id]) => id === b.id);
    if (linked) return linked[1];
    if (isSubway(a) && isSubway(b)) return Infinity; // would mean paying again
    const meters = metersBetween(a.at, b.at);
    return meters < CHANGE_METERS ? Math.round(120 + meters) : Infinity;
  }

  // Everywhere one can change from ride a to ride b: [{ off, on, walk }], in the order ride a gets there.
  function meetings(a, b) {
    const [offs, ons] = [stopsOf(a), stopsOf(b)];
    const closest = (stop, list) => list.map((s) => ({ s, walk: changeTime(stop, s) })).reduce((x, y) => (y.walk < x.walk ? y : x), { walk: Infinity });
    return offs.map((off) => ({ off, ...closest(off, ons) })).filter(({ off, s, walk }) => walk < Infinity && closest(s, offs).walk >= walk).map(({ off, s, walk }) => ({ off, on: s, walk }));
  }

  const setStop = (ride, which, stop) => { ride[which] = isTrain(ride) ? stop.id : { name: stop.name, at: stop.at }; };
  const serves = (line, stop) => (stop.byDay || stop.lines).includes(line);

  // Once its stations change, a ride keeps only the lines that still run between them.
  function dropLines(ride) {
    if (isTrain(ride)) ride.lines = ride.lines.filter((l, i) => !i || (serves(l, stopAt(ride, "from")) && serves(l, stopAt(ride, "to"))));
  }

  // Join two rides where they meet, as close as possible to a place. False when they don't meet.
  function join(a, b, near) {
    const options = meetings(a, b).filter(({ off, on }) => isDirect(a, stopAt(a, "from"), off) && isDirect(b, on, stopAt(b, "to")));
    if (!options.length) return false;
    const { off, on } = options.reduce((x, y) => (metersBetween(y.off.at, near) < metersBetween(x.off.at, near) ? y : x));
    setStop(a, "to", off);
    setStop(b, "from", on);
    return true;
  }

  // The rides with some stations changed: [[ride number, "from" or "to", stop], ...]. When a ride then has no direct
  // train, as from Exchange Place to 14th Street, its other end moves to where it can meet the ride there. Null if it can't.
  function withStops(rides, changes) {
    const next = copy(rides);
    for (const [i, which, stop] of changes) setStop(next[i], which, stop);
    for (const [i, which] of changes) {
      const ride = next[i];
      if (isDirect(ride, stopAt(ride, "from"), stopAt(ride, "to"))) continue;
      const [a, b] = which === "from" ? [ride, next[i + 1]] : [next[i - 1], ride];
      if (!a || !b || !join(a, b, stopAt(ride, which === "from" ? "to" : "from").at)) return null;
    }
    next.forEach(dropLines);
    return next;
  }

  // ---- Other trains for a ride ----
  const byColor = (options) => {
    const groups = new Map();
    for (const { line, rides } of options) {
      const key = `${data.lines[line][1]} ${rides.map((r) => (r.isNew ? `${r.from}>${r.to}` : "")).join()}`;
      if (groups.has(key)) for (const r of groups.get(key).filter((x) => x.isNew)) r.lines.push(line);
      else groups.set(key, rides);
    }
    return [...groups.values()].map((rides) => ({ ride: rides.find((r) => r.isNew), rides: rides.map(({ isNew, ...r }) => r) }));
  };

  // Lines between about the same places, for example PATH instead of light rail.
  function insteadOf(rides, i) {
    const ride = rides[i];
    const [from, to] = [stopAt(ride, "from"), stopAt(ride, "to")];
    const options = [];
    for (const line of Object.keys(data.order)) {
      if (isTrain(ride) && ride.lines.includes(line)) continue;
      const stops = data.order[line].map((id) => data.byId.get(id));
      const closest = (stop) => stops.reduce((a, b) => (metersBetween(b.at, stop.at) < metersBetween(a.at, stop.at) ? b : a), stops[0]);
      const [on, off] = [closest(from), closest(to)];
      if (!on || same(on, off) || metersBetween(on.at, from.at) > CHANGE_METERS || metersBetween(off.at, to.at) > CHANGE_METERS) continue;
      if (same(on, from) && same(off, to)) continue; // offered as another line to take
      const other = { lines: [line], from: on.id, to: off.id };
      if (!isDirect(other, on, off)) continue;
      if ((i && changeTime(stopAt(rides[i - 1], "to"), on) === Infinity) || (rides[i + 1] && changeTime(off, stopAt(rides[i + 1], "from")) === Infinity)) continue;
      options.push({ line, rides: [...rides.slice(0, i), { ...other, isNew: true }, ...rides.slice(i + 1)] });
    }
    return byColor(options);
  }

  // Lines to change to along the way, as from the 1 to the 2 or 3 and back.
  function alongTheWay(rides, i) {
    const ride = rides[i];
    if (!isTrain(ride)) return [];
    const [from, to] = [stopAt(ride, "from"), stopAt(ride, "to")];
    const options = [];
    for (const line of Object.keys(data.order)) {
      const stops = data.order[line];
      if (ride.lines.includes(line) || !stops.length || /^PATH/.test(from.id) !== /^PATH/.test(stops[0])) continue;
      const other = { lines: [line], from: stops[0], to: stops.at(-1) };
      const way = stopsOf(ride);
      const place = (stop) => way.findIndex((s) => same(s, stop));
      const meets = meetings(ride, other).filter(({ off }) => place(off) > place(from) && place(off) <= place(to));
      if (meets.length < 2) continue;
      const [first, last] = [meets[0], meets.at(-1)];
      const middle = { ...other, from: first.on.id, to: last.on.id, isNew: true };
      const back = same(last.off, to) ? [] : [{ ...ride, from: last.off.id }];
      options.push({ line, rides: [...rides.slice(0, i), { ...ride, to: first.off.id }, middle, ...back, ...rides.slice(i + 1)] });
    }
    return byColor(options);
  }

  // Buses that stop near both ends of a ride.
  const busChoices = new Map();
  async function loadBuses(ride) {
    const [from, to] = [stopAt(ride, "from"), stopAt(ride, "to")];
    const key = `${from.at}>${to.at}`;
    if (busChoices.has(key)) return;
    busChoices.set(key, []);
    const [ons, offs] = await Promise.all([from, to].map(async (stop) => (await busStopsAround(stop.at).catch(() => []))
      .map((s) => ({ ...s, away: metersBetween(s.at, stop.at) })).filter((s) => s.away < BUS_METERS).sort((a, b) => a.away - b.away)));
    const names = [...new Set(ons.flatMap((s) => s.lines.map((l) => l[0])))].filter((n) => offs.some((s) => s.lines.some((l) => l[0] === n)));
    const has = (name) => (s) => s.lines.some((l) => l[0] === name);
    busChoices.set(key, names.map((name) => {
      const [on, off] = [ons.find(has(name)), offs.find(has(name))];
      const agency = on.id.startsWith("NB-") ? "NJ Transit Bus" : "MTA Bus";
      return { line: { nameShort: name, color: "#2B5797", textColor: "#fff", agencies: [{ name: agency }], vehicle: { type: "BUS" } }, from: { name: on.name, at: on.at }, to: { name: off.name, at: off.at } };
    }));
  }
  const busesFor = (ride) => (busChoices.get(`${stopAt(ride, "from").at}>${stopAt(ride, "to").at}`) || []).filter((b) => !isBus(ride) || b.line.nameShort !== ride.line.nameShort);

  // Without a ride, or null when its neighbours don't meet.
  function without(rides, i) {
    const left = copy(rides.filter((_, k) => k !== i));
    const [before, after] = [left[i - 1], left[i]];
    if (!before || !after) return left.length ? left : null;
    if (isTrain(before) && isTrain(after) && before.lines[0] === after.lines[0]) {
      before.to = after.to;
      dropLines(before);
      left.splice(i, 1);
      return before.from === before.to ? null : left;
    }
    if (!join(before, after, stopAt(rides[i - 1], "to").at)) return null;
    dropLines(before);
    dropLines(after);
    return left;
  }

  const flipped = (rides) => copy(rides).reverse().map((r) => ({ ...r, from: r.to, to: r.from }));

  // ---- Times ----
  // PATH and railroads share no timetable, so Google is asked. Its answer is good for any later moment it covers.
  const known = new Map();
  const knownKey = (ride) => `${namesOf(ride)} ${stopAt(ride, "from").at}>${stopAt(ride, "to").at}`;
  const learnRides = (ride, since, rides) => known.set(knownKey(ride), [...(known.get(knownKey(ride)) || []).slice(-5), { since, until: Date.now() + (isTrain(ride) ? PLANNED_MS : KNOWN_MS), rides }]);
  async function googleRide(ride, ready) {
    const [from, to] = [stopAt(ride, "from"), stopAt(ride, "to")];
    const leaves = (r) => Date.parse(r.t.stopDetails.departureTime) / 1000;
    const arrives = (r) => Date.parse(r.t.stopDetails.arrivalTime) / 1000;
    const next = ({ rides }) => rides.filter((r) => leaves(r) >= ready).sort((a, b) => arrives(a) - arrives(b))[0];
    const hit = (known.get(knownKey(ride)) || []).find((k) => Date.now() < k.until && ready >= k.since && next(k));
    if (hit) return next(hit);
    const isIt = (t) => {
      if (isTrain(ride)) { const match = identify(t, data); return match && match.from === from && match.to === to; }
      const { nameShort, name } = t.transitLine || {};
      const near = (stop, place) => stop && stop.location && metersBetween([stop.location.latLng.latitude, stop.location.latLng.longitude], place.at) < 400;
      return (nameShort || name) === (ride.line.nameShort || ride.line.name) && near(t.stopDetails.departureStop, from) && near(t.stopDetails.arrivalStop, to);
    };
    const found = await lent.fetchRoutes(point(from.at), point(to.at), ready > Date.now() / 1000 + 30 ? new Date(ready * 1000) : null, isTrain(ride) ? ["RAIL"] : null);
    const rides = found.map((r) => ({ trip: lent.toTrip(r), line: r.polyline && r.polyline.encodedPolyline })).filter(({ trip }) => trip && trip.rides.length === 1 && isIt(trip.rides[0].t)).map(({ trip, line }) => ({ t: trip.rides[0].t, line }));
    learnRides(ride, ready, rides);
    return next({ rides });
  }

  // A subway or light rail train between two stations, as one of Google's rides.
  function asTrain({ line, ends, from, to, leave, arrive, stops, scheduled }) {
    const [nameShort, color, textColor] = data.lines[line];
    const isRail = data.byId.get(from).feeds.includes("lightrail");
    const look = { nameShort, color, textColor, agencies: [{ name: isRail ? "NJ Transit Light Rail" : "MTA New York City Transit" }], vehicle: { type: isRail ? "TRAM" : "SUBWAY" } };
    return asTransit(null, { from: data.byId.get(from), to: data.byId.get(to), leave, arrive, count: stops, ends: (data.byId.get(ends) || {}).name, look, isLive: !scheduled });
  }

  // PATH does say when its next few trains really come. They take as long as Google's.
  let heard = { until: 0 };
  async function onLivePath(ride, ready, t) {
    if (heard.from !== ride.from || Date.now() > heard.until) heard = { from: ride.from, until: Date.now() + LIVE_MS, live: fetchLive([stopAt(ride, "from")], true) };
    const next = (await heard.live).departures[ride.from].find((d) => d.at >= ready && d.calls.includes(ride.to));
    if (!next) return t;
    const { departureTime, arrivalTime } = t.stopDetails;
    const takes = Date.parse(arrivalTime) - Date.parse(departureTime);
    const times = { departureTime: new Date(next.at * 1000).toISOString(), arrivalTime: new Date(next.at * 1000 + takes).toISOString() };
    return { ...t, isLive: true, localizedValues: undefined, headsign: next.sign || t.headsign, stopDetails: { ...t.stopDetails, ...times } };
  }

  // The first train or bus of a ride to get there, of those leaving once we're ready. Null when there's none soon.
  async function nextRide(ride, ready) {
    const [from, to] = [stopAt(ride, "from"), stopAt(ride, "to")];
    const at = Math.ceil(ready);
    if (!isBus(ride) && (!isTrain(ride) || ride.lines[0] === "PATH")) {
      const found = await googleRide(ride, ready);
      const t = found && isTrain(ride) ? await onLivePath(ride, ready, found.t).catch(() => found.t) : found && found.t;
      return found ? { t, line: found.line || [from.at, to.at] } : null;
    }
    if (isBus(ride)) {
      const about = await describe(asTransit(ride, { ...ride, leave: at }));
      const found = about && await getStops(`${about.query}&first=1`).catch(ifNone);
      if (!found) return null;
      const last = found.stops.at(-1);
      const arrive = last.at || found.stops.at(-2).at + 60; // a bus's last stop has no time of its own
      return { t: asTransit(ride, { from: { name: found.stops[0].name, at: found.stops[0].place }, to: { name: last.name, at: last.place }, leave: found.stops[0].at, arrive, count: found.stops.length - 1 }), line: found.stops.map((s) => s.place) };
    }
    const lines = ride.lines.flatMap((l) => [l, `${l}X`]).filter((l) => data.lines[l]);
    const found = await getStops(`line=${lines}&from=${from.id}&to=${to.id}&at=${at}&first=1`).catch(ifNone);
    if (!found) return null;
    return {
      t: asTrain({ ...found, from: from.id, to: to.id, leave: found.stops[0].at, arrive: found.stops.at(-1).at, stops: found.stops.length - 1 }),
      line: found.stops.map((s) => data.byId.get(s.id)).filter(Boolean).map((s) => s.at),
    };
  }
  const ifNone = (err) => { if (/404/.test(err.message)) return null; throw err; };

  // Walks to the first station and from the last one: from Google's own trips where they start or end there, else looked up.
  const walks = [];
  const placeKey = (place) => place.address || Object.values(place.location.latLng).map((n) => n.toFixed(4)).join();
  function learnWalks(trips, origin, destination) {
    for (const { parts, rides } of trips) {
      const learn = (place, stop, part) => {
        const at = stop && stop.location && stop.location.latLng;
        if (at) walks.push({ key: placeKey(place), at: [at.latitude, at.longitude], seconds: part.type === "walk" ? part.seconds : 0 });
      };
      if (origin) learn(origin, rides[0].t.stopDetails.departureStop, parts[0]);
      if (destination) learn(destination, rides.at(-1).t.stopDetails.arrivalStop, parts.at(-1));
    }
    walks.splice(0, walks.length - 60);
  }
  async function walkTime(place, stop, isBack) {
    if (!place) return 0;
    const at = place.location && Object.values(place.location.latLng);
    if (at && metersBetween(at, stop.at) > FAR_METERS) return Infinity;
    const hit = walks.findLast((w) => w.key === placeKey(place) && metersBetween(w.at, stop.at) < 200);
    if (hit) return hit.seconds;
    const seconds = await lent.walk(...(isBack ? [point(stop.at), place] : [place, point(stop.at)])).catch(() => (at ? Math.round(metersBetween(at, stop.at)) : 0));
    walks.push({ key: placeKey(place), at: stop.at, seconds });
    return seconds;
  }

  // A route as a trip leaving at a moment (in seconds). Without a trip, "problem" says why.
  // isFar: it starts or ends too far away to walk, so it's timed from station to station.
  async function timeRoute(route, { origin, destination, at }) {
    data = await loadStations();
    const { rides } = route;
    const [first, last] = [stopAt(rides[0], "from"), stopAt(rides.at(-1), "to")];
    const [walkOn, walkOff] = await Promise.all([walkTime(origin, first), walkTime(destination, last, true)]);
    const near = (seconds) => (seconds > FAR_SECONDS ? 0 : seconds);
    const parts = [{ type: "walk", seconds: near(walkOn) }];
    const lines = [];
    const times = [];
    let ready = at + near(walkOn);
    for (const [i, ride] of rides.entries()) {
      if (i) {
        const [off, on] = [stopAt(rides[i - 1], "to"), stopAt(ride, "from")];
        const walk = changeTime(off, on);
        const seconds = walk < Infinity ? walk : Math.round(120 + metersBetween(off.at, on.at));
        if (seconds > CHANGE_SECONDS) parts.push({ type: "walk", seconds });
        ready += Math.max(CHANGE_SECONDS, seconds);
      }
      const found = await nextRide(ride, ready);
      if (!found) return { times, failed: i, problem: `No direct ${namesOf(ride)} from ${stopAt(ride, "from").name} to ${stopAt(ride, "to").name} in the next 90 minutes.` };
      const [leave, arrive] = [found.t.stopDetails.departureTime, found.t.stopDetails.arrivalTime].map((d) => Date.parse(d) / 1000);
      times.push({ leave, arrive, wait: leave - ready, name: found.t.transitLine.nameShort, count: found.t.stopCount });
      lines.push(found.line);
      parts.push({ type: "transit", t: found.t });
      ready = arrive;
    }
    parts.push({ type: "walk", seconds: near(walkOff) });
    const trip = lent.toTrip({ legs: [{ steps: parts.map((p) => (p.t ? { transitDetails: p.t } : { staticDuration: `${p.seconds}s` })) }] });
    return { times, trip: { ...trip, lines, custom: route }, isFar: Math.max(walkOn, walkOff) > FAR_SECONDS, farFrom: walkOn > FAR_SECONDS && first.name };
  }

  // The saved routes that go where a trip goes, timed. ends: where the trip starts and ends.
  async function tripsLike(trips, ends, { origin, destination, at }) {
    if (!routes.length || !ends.start || !ends.end) return [];
    data = await loadStations();
    learnWalks(trips, origin, destination);
    const isNear = (stop, { latitude, longitude }) => metersBetween(stop.at, [latitude, longitude]) < FAR_METERS / 2;
    const close = routes.filter(({ rides }) => isNear(stopAt(rides[0], "from"), ends.start) && isNear(stopAt(rides.at(-1), "to"), ends.end)).slice(-5);
    const timed = await Promise.all(close.map((route) => timeRoute(route, { origin, destination, at }).catch(() => ({}))));
    return timed.filter(({ trip, isFar }) => trip && !isFar).map(({ trip }) => trip);
  }

  const inAlike = (ride, fits) => Object.keys(data.order).filter((l) => data.order[l].length && fits(l) && ["from", "to"].every((which) => serves(l, stopAt(ride, which))));
  // Rides as a route where any train of the same color will do, as the 2 or 3, other than those not preferred.
  function onAnyAlike(rides) {
    const alike = (ride) => inAlike(ride, (l) => data.lines[l][1] === data.lines[ride.lines[0]][1] && !lent.isLeftOut(data.lines[l][0]));
    return { rides: rides.map((r) => (isTrain(r) && isSubway(stopAt(r, "from")) ? { ...r, lines: [...new Set([...r.lines, ...alike(r)])] } : r)) };
  }

  // A trip on the trains someone wants, wherever those run between its stations too. Null when none of them do.
  async function onTrains(trip, isWanted, { origin, destination }) {
    const rides = await ridesOf(trip);
    if (!rides) return null;
    const swapped = rides.map((r) => {
      const lines = isTrain(r) && isSubway(stopAt(r, "from")) ? inAlike(r, (l) => isWanted(data.lines[l][0])) : [];
      return lines.length ? { ...r, lines } : r;
    });
    if (swapped.every((r, i) => r === rides[i])) return null;
    learnWalks([trip], origin, destination);
    const { trip: found } = await timeRoute({ rides: swapped }, { origin, destination, at: lent.startTime() });
    return found ? { ...found, custom: undefined } : null;
  }

  // The same rides at another time, or null. at: when to leave; without it, once the trip's first train or bus has gone.
  async function sameAt(trip, { origin, destination, at = trip.leaveBy / 1000 + CHANGE_SECONDS }) {
    const rides = trip.custom ? trip.custom.rides : await ridesOf(trip);
    if (!rides) return null;
    learnWalks([trip], origin, destination);
    const { trip: found } = await timeRoute(onAnyAlike(rides), { origin, destination, at });
    return found ? { ...found, custom: trip.custom } : null;
  }

  // The same rides on the last train or bus before the trip's own, of those leaving after a moment (in seconds). Null when there's none.
  async function justBefore(trip, { origin, destination, after }) {
    const rides = trip.custom ? trip.custom.rides : await ridesOf(trip);
    if (!rides) return null;
    const [first] = onAnyAlike(rides).rides;
    const own = Date.parse(trip.rides[0].t.stopDetails.departureTime) / 1000;
    let last = 0;
    for (let ready = after, i = 0; i < 6; i += 1) {
      const found = await nextRide(first, ready);
      const leave = found ? Date.parse(found.t.stopDetails.departureTime) / 1000 : Infinity;
      if (leave > own - CHANGE_SECONDS) break;
      last = leave;
      ready = leave + 1;
    }
    if (!last) return null;
    const walk = trip.parts[0].t ? 0 : trip.parts[0].seconds;
    return sameAt(trip, { origin, destination, at: last - walk });
  }

  // Some of a trip's rides for someone at the first one's station at a moment (in seconds), or null.
  async function timeAgain(tripRides, at) {
    const rides = await ridesOf({ rides: tripRides });
    const { trip } = rides ? await timeRoute(onAnyAlike(rides), { at }) : {};
    return trip ? trip.rides : null;
  }

  // ---- The trains to choose from for a route that's being travelled ----
  const AT_STATION = 300; // meters
  const MOST_CHOICES = 5;
  const SAME_ARRIVAL = 300; // seconds a train may be off from what was planned

  // The station along a ride closest to a place, before the one it ends at. Null when none is close.
  function stationAlong(ride, place) {
    const all = stopsOf(ride);
    const [on, off] = ["from", "to"].map((which) => all.findIndex((s) => same(s, stopAt(ride, which))));
    const away = (s) => metersBetween(s.at, place);
    const [best] = all.slice(on, off).filter((s) => away(s) < AT_STATION).sort((a, b) => away(a) - away(b));
    return best || null;
  }

  async function isAlong(t, place) {
    const [ride] = (await ridesOf({ rides: [{ t }] })) || [];
    return Boolean(ride) && isTrain(ride) && Boolean(stationAlong(ride, place));
  }

  // When the train they're on gets to where they get off (in seconds), or null when only the plan says so. run: which one it is, if that's known.
  async function arrivalOf(t, run) {
    const [ride] = (await ridesOf({ rides: [{ t }] })) || [];
    if (!ride || !isTrain(ride) || ride.lines[0] === "PATH") return null;
    const { stops } = await getStops(`line=${ride.lines}&from=${ride.from}&to=${ride.to}&at=${Math.round(Date.parse(t.stopDetails.departureTime) / 1000)}${run ? `&run=${run}` : ""}`);
    return stops.at(-1).at;
  }

  // Any train between a ride's two stations, or straight on to where a later ride ends. "count" says how many rides it's for.
  async function trainsFor(rides, from, at) {
    const complex = (stop) => [stop.id, ...(isSubway(stop) ? (stop.walks || []).map(([id]) => id).filter((id) => data.byId.has(id)) : [])].slice(0, 8);
    const isOther = (ride) => !isTrain(ride) || !isSubway(stopAt(ride, "from"));
    const last = isSubway(from) ? rides.findIndex(isOther) : 1;
    const ends = rides.slice(0, last < 0 ? rides.length : last).map((ride) => stopAt(ride, "to"));
    const found = await Promise.all(ends.map((end) => getStops(`all=1&from=${complex(from)}&to=${complex(end)}&at=${Math.ceil(at)}`)));
    return found.flatMap(({ trains }, i) => trains.filter((r) => data.lines[r.line]).map((r) => ({ t: asTrain(r), count: i + 1, isSameStart: r.from === rides[0].from, isSameEnd: r.to === rides[i].to })));
  }

  async function pathTrains(ride, t, at) {
    const { departures } = await fetchLive([stopAt(ride, "from")], true);
    const { departureTime, arrivalTime } = t.stopDetails;
    const takes = (Date.parse(arrivalTime) - Date.parse(departureTime)) / 1000;
    return departures[ride.from].filter((d) => d.at >= at && d.calls.includes(ride.to)).map((d) => ({
      count: 1, isSameStart: true, isSameEnd: true,
      t: { ...asTransit(ride, { from: stopAt(ride, "from"), to: stopAt(ride, "to"), leave: d.at, arrive: d.at + takes, count: t.stopCount, ends: d.sign, isLive: true, look: { ...t.transitLine, color: d.color, textColor: data.lines.PATH[2] } }) },
    }));
  }

  // The next trains or buses that fit what's left of a trip, from a moment (in seconds) on: { along, options: [{ t, count, isOwn }] }.
  // place: where they are, if they may be on the first ride already. Then "along" is the station they're at. Null when it can't be told.
  async function choicesFor(left, at, place) {
    const rides = await ridesOf({ rides: left.map((t) => ({ t })) });
    if (!rides) return null;
    const [ride] = rides;
    const isPath = isTrain(ride) && ride.lines[0] === "PATH";
    const start = stopAt(ride, "from");
    const from = (place && isTrain(ride) && !isPath && stationAlong(ride, place)) || start;
    const nameOf = (t) => t.transitLine.nameShort || t.transitLine.name;
    const [leaves, arrives] = ["departureTime", "arrivalTime"].map((which) => (t) => Date.parse(t.stopDetails[which]) / 1000);
    const options = isTrain(ride) ? await (isPath ? pathTrains(ride, left[0], at) : trainsFor(rides, from, at)) : [];
    // Buses and railroads one after the other. PATH too, as it only knows its next few.
    while ((isPath || !isTrain(ride)) && options.length < 3) {
      const found = await nextRide(ride, options.length ? leaves(options.at(-1).t) + CHANGE_SECONDS : at);
      if (!found) break;
      options.push({ t: found.t, count: 1, isSameStart: true, isSameEnd: true });
    }
    const offBy = ({ t, count }) => (count === 1 && nameOf(t) === (isTrain(ride) ? looksOf(ride)[0][0] : nameOf(left[0])) ? Math.abs(arrives(t) - arrives(left[0])) : Infinity);
    const own = options.reduce((a, b) => (offBy(b) <= SAME_ARRIVAL && (!a || offBy(b) < offBy(a)) ? b : a), null);
    const keyOf = ({ t }) => `${nameOf(t)} ${leaves(t)}`;
    const wanted = options.filter((o) => o === own || !lent.isLeftOut(nameOf(o.t)));
    const shown = new Set([...new Set(wanted.sort((a, b) => leaves(a.t) - leaves(b.t)).map(keyOf))].slice(0, MOST_CHOICES).concat(own ? keyOf(own) : []));
    return {
      along: same(from, start) ? null : toStop(from),
      options: wanted.filter((o) => shown.has(keyOf(o))).map((o) => ({ ...o, isOwn: o === own })).map(({ t, count, isOwn, isSameStart, isSameEnd }) => ({
        count, isOwn,
        // Google's names for the stations that stay
        t: { ...t, stopDetails: { ...t.stopDetails, ...(isSameStart && same(from, start) && { departureStop: left[0].stopDetails.departureStop }), ...(isSameEnd && { arrivalStop: left[count - 1].stopDetails.arrivalStop }) } },
      })),
    };
  }

  // ---- The studio ----
  const studioEl = $("#studio");
  const nameInput = $("#routeName");
  const mapEl = $("#routeMap");
  const summaryEl = $("#routeSummary");
  const firstBox = $("#routeFirst");
  let draft = null;
  let about = {}; // where the trip being worked on starts and ends
  let started = null; // the rides it began with, to compare with
  let history = [];
  let openRide = -1;
  let timing = null;
  let turn = 0; // only the newest times may be shown

  const defaultName = () => `${shortName(stopAt(draft.rides[0], "from").name)} → ${shortName(stopAt(draft.rides.at(-1), "to").name)}`;

  function change(rides, open = -1) {
    history.push(copy(draft.rides));
    draft.rides = rides;
    openRide = open;
    update();
  }

  async function update() {
    const mine = (turn += 1);
    timing = null;
    draw();
    for (const ride of draft.rides.filter(isBus)) loadBusCalls(ride).then(() => { if (mine === turn) draw(); });
    const at = lent.startTime();
    const time = (rides) => timeRoute({ ...draft, rides }, { ...about, at }).catch(() => ({ times: [], problem: "Couldn't get the times. Change something to try again, or save it as it is." }));
    const [now, before] = await Promise.all([time(draft.rides), isSame() ? null : time(started)]);
    if (mine !== turn) return;
    timing = { ...now, before: before && before.trip };
    draw();
  }

  const isSame = () => JSON.stringify(draft.rides) === JSON.stringify(started);
  function drawSummary() {
    if (!timing) return summaryEl.replaceChildren(el("p", { className: "hint", textContent: "Checking times…" }));
    if (!timing.trip) return summaryEl.replaceChildren(el("p", { className: "status error", textContent: timing.problem }));
    const { trip, before, farFrom } = timing;
    const saved = before ? Math.round((before.arriveBy - trip.arriveBy) / 60000) : 0;
    const compared = !before ? "" : saved ? `${Math.abs(saved)} min ${saved > 0 ? "faster" : "slower"} than the original.` : "Gets there when the original does.";
    return summaryEl.replaceChildren(
      el("p", { className: "leave", textContent: lent.fmtRange(trip) }),
      el("p", { className: "hint", textContent: `${lent.fmtSpan(trip.arriveBy - trip.leaveBy)} total${farFrom ? `, from ${farFrom}, as you're too far away to walk there` : ""}` }),
      compared ? el("p", { className: saved > 0 ? "better" : "hint", textContent: compared }) : "",
    );
  }

  function picker(label, options, chosen, onPick, detail) {
    const select = el("select", {}, ...options.map((text, i) => el("option", { value: String(i), textContent: text, selected: i === chosen })));
    select.addEventListener("change", () => onPick(Number(select.value)));
    return el("li", { className: "stop" }, el("label", {}, label, select), detail ? el("p", { className: "hint", textContent: detail }) : null);
  }

  // The first or last station.
  function endPicker(which) {
    const i = which === "from" ? 0 : draft.rides.length - 1;
    const ride = draft.rides[i];
    const current = stopAt(ride, which);
    const options = stopsOf(ride).map((stop) => ({ stop, rides: withStops(draft.rides, [[i, which, stop]]) })).filter(({ stop, rides }) => rides || same(stop, current));
    return picker(which === "from" ? "Get on at" : "Get off at", options.map(({ stop }) => stop.name), options.findIndex(({ stop }) => same(stop, current)), (k) => change(options[k].rides));
  }

  // Where ride i - 1 meets ride i.
  function changePicker(i) {
    const [a, b] = [draft.rides[i - 1], draft.rides[i]];
    const [off, on] = [stopAt(a, "to"), stopAt(b, "from")];
    const isCurrent = (m) => same(m.off, off) && same(m.on, on);
    const options = meetings(a, b).map((m) => ({ ...m, rides: withStops(draft.rides, [[i - 1, "to", m.off], [i, "from", m.on]]) })).filter((m) => m.rides || isCurrent(m));
    if (!options.some(isCurrent)) options.push({ off, on, walk: changeTime(off, on) });
    const nameOf = (m) => (shortName(m.off.name) === shortName(m.on.name) || same(m.off, m.on) ? m.off.name : `${shortName(m.off.name)} → ${shortName(m.on.name)}`) + (m.walk > 200 && m.walk < Infinity ? ` (${Math.round(m.walk / 60)} min walk)` : "");
    const wait = timing && timing.times[i] && Math.round(timing.times[i].wait / 60);
    const walk = Math.round(changeTime(off, on) / 60);
    const detail = [walk > 1 && Number.isFinite(walk) && `${walk} min walk`, Number.isFinite(wait) && (wait > 0 ? `about ${wait} min wait` : "no wait")].filter(Boolean).join(", ");
    return picker("Change at", options.map(nameOf), options.findIndex(isCurrent), (k) => change(options[k].rides), detail && detail[0].toUpperCase() + detail.slice(1));
  }

  function lineChip(ride, onPick, pressed) {
    const chip = el("button", { type: "button", ariaLabel: namesOf(ride) }, ...looksOf(ride).map(pill));
    if (pressed !== undefined) chip.ariaPressed = String(pressed);
    chip.addEventListener("click", onPick);
    return chip;
  }

  // What can be done with one ride, opened by tapping it.
  function ridePanel(i) {
    const { rides } = draft;
    const ride = rides[i];
    const section = (title, chips) => (chips.length ? el("div", {}, el("span", { className: "hint", textContent: title }), el("div", { className: "chips" }, ...chips)) : null);
    let shared = [];
    if (isTrain(ride)) {
      const [from, to] = [stopAt(ride, "from"), stopAt(ride, "to")];
      shared = Object.keys(data.order).filter((l) => ride.lines.includes(l) || (data.order[l].includes(from.id) && data.order[l].includes(to.id)));
    }
    const toggle = (line) => () => {
      const next = copy(rides);
      const lines = ride.lines.includes(line) ? ride.lines.filter((l) => l !== line) : [...ride.lines, line];
      if (!lines.length) return;
      next[i].lines = lines;
      change(next, i);
    };
    const buses = busesFor(ride).map((bus) => ({ ride: bus, rides: [...rides.slice(0, i), bus, ...rides.slice(i + 1)] }));
    const pick = (option) => lineChip(option.ride, () => change(copy(option.rides)));
    const smaller = rides.length > 1 && without(rides, i);
    const remove = el("button", { type: "button", className: "link", textContent: "Remove this ride" });
    remove.addEventListener("click", () => change(smaller));
    const panel = el("div", { className: "schedule pane" },
      section("Take whichever comes first", shared.length > 1 ? shared.map((l) => lineChip({ lines: [l] }, toggle(l), ride.lines.includes(l))) : []),
      section("Change along the way to", alongTheWay(rides, i).map(pick)),
      section("Take instead", [...insteadOf(rides, i), ...buses].map(pick)),
      smaller ? el("div", {}, remove) : null);
    if (!panel.childNodes.length) panel.append(el("p", { className: "hint", textContent: "No other trains or buses go between these stations. Try changing the stations first." }));
    return panel;
  }

  function rideRow(i) {
    const ride = draft.rides[i];
    const time = timing && timing.times[i];
    const clock = (seconds) => new Date(seconds * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s*[AP]M$/i, "");
    const isOpen = openRide === i;
    const times = time ? [`${clock(time.leave)} → ${clock(time.arrive)}`, time.count ? `${time.count} stop${time.count === 1 ? "" : "s"}` : ""] : [timing && timing.failed === i ? "No train found" : ""];
    // Of the lines to choose from, the one that comes first stands out.
    const pills = looksOf(ride).map((look) => {
      const node = pill(look);
      node.classList.toggle("later", Boolean(time) && looksOf(ride).length > 1 && look[0] !== time.name.replace(/X$/, ""));
      return node;
    });
    const button = el("button", { type: "button", className: "edit", ariaExpanded: String(isOpen) }, ...pills, el("span", { className: "times" }, ...times.map((text) => el("span", { textContent: text }))), el("span", { className: "link", textContent: isOpen ? "Close" : "Change" }));
    button.addEventListener("click", () => {
      openRide = isOpen ? -1 : i;
      draw();
      if (!isOpen) loadBuses(ride).then(() => { if (openRide === i && draft && draft.rides[i] === ride) draw(); });
    });
    const row = el("li", { className: "ride" }, button, isOpen ? ridePanel(i) : null);
    row.style.borderColor = looksOf(ride)[0][1];
    return row;
  }

  function draw() {
    drawSummary();
    const rows = draft.rides.flatMap((_, i) => [i ? changePicker(i) : endPicker("from"), rideRow(i)]);
    mapEl.replaceChildren(...rows, endPicker("to"));
    nameInput.placeholder = defaultName();
    $("#undoRoute").disabled = !history.length;
    $("#copyRoute").hidden = $("#deleteRoute").hidden = !draft.id;
  }

  // trip: the one to start from. route: the saved route it belongs to, if any.
  async function open({ trip, route, goal, origin, destination }) {
    const rides = route ? copy(route.rides) : await ridesOf(trip);
    if (!rides) return false;
    data = await loadStations();
    about = { origin: origin || (await lent.getOrigin().catch(() => null)), destination };
    if (trip) {
      learnWalks([trip], about.origin, destination);
      const arrivals = trip.rides.map(({ t }) => Date.parse(t.stopDetails.arrivalTime) / 1000);
      if (trip.rides.length === rides.length) trip.rides.forEach(({ t }, i) => learnRides(rides[i], i ? arrivals[i - 1] : trip.leaveBy / 1000, [{ t }]));
    }
    draft = route ? copy(route) : { name: "", goal, rides };
    started = copy(rides);
    history = [];
    nameInput.value = draft.name;
    firstBox.checked = Boolean(draft.first);
    openRide = -1;
    update();
    return true;
  }

  function store(list) {
    routes = list;
    try { localStorage.setItem("trainhome.routes", JSON.stringify(routes)); } catch { /* storage blocked */ }
  }

  function save(asNew) {
    const id = (!asNew && draft.id) || `${Date.now()}`;
    let name = nameInput.value.trim() || defaultName();
    if (asNew && routes.some((r) => r.name === name)) name += " (2)";
    const route = { ...draft, id, name, first: firstBox.checked };
    store(routes.some((r) => r.id === id) ? routes.map((r) => (r.id === id ? route : r)) : [...routes, route]);
    lent.onSave(route);
  }

  $("#studioForm").addEventListener("submit", (e) => { e.preventDefault(); save(false); });
  $("#copyRoute").addEventListener("click", () => save(true));
  $("#cancelStudio").addEventListener("click", () => lent.onClose());
  $("#deleteRoute").addEventListener("click", () => {
    if (!window.confirm(`Delete “${draft.name}”?`)) return;
    store(routes.filter((r) => r.id !== draft.id));
    lent.onSave(null);
  });
  $("#undoRoute").addEventListener("click", () => {
    draft.rides = history.pop();
    openRide = -1;
    update();
  });
  $("#flipRoute").addEventListener("click", () => {
    // The way back starts and ends somewhere else, so it's timed from station to station.
    about = {};
    delete draft.goal;
    started = flipped(started);
    history = history.map(flipped);
    if (!nameInput.value.trim() || nameInput.value.trim() === draft.name) nameInput.value = draft.name ? `${draft.name} (way back)` : "";
    delete draft.id; // saved next to the way there, not over it
    draft.name = nameInput.value;
    draft.rides = flipped(draft.rides);
    openRide = -1;
    update();
  });

  // ---- The list of saved routes ----
  async function listRoutes(box, { onOpen, onEdit }) {
    if (!routes.length) return box.replaceChildren();
    data = await loadStations();
    return box.replaceChildren(...routes.map((route) => {
      const go = el("button", { type: "button", className: "go" },
        el("span", { className: "name", textContent: route.name }),
        el("span", { className: "address", textContent: `${shortName(stopAt(route.rides[0], "from").name)} → ${shortName(stopAt(route.rides.at(-1), "to").name)}` }),
        el("span", { className: "lines" }, ...route.rides.flatMap((r) => looksOf(r).map(pill))));
      go.addEventListener("click", () => onOpen(route));
      const edit = el("button", { type: "button", className: "link", textContent: "Edit" });
      edit.addEventListener("click", () => onEdit(route));
      return el("li", {}, go, edit);
    }));
  }

  return {
    setUp: (tools) => { lent = tools; }, open, timeRoute, tripsLike, onTrains, sameAt, justBefore, timeAgain, choicesFor, isAlong, arrivalOf, listRoutes, element: studioEl,
    count: () => routes.length,
    lastStop: async (route) => { data = await loadStations(); return stopAt(route.rides.at(-1), "to"); },
  };
})();
