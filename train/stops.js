/* "All stops and transfers" under each ride of a trip: when it gets to every stop, and what can be caught there. */
window.trainStops = (() => {
  "use strict";

  const { el, pill, clock, metersBetween, signText, loadStations, busStopsAround, fetchTimetable, identify, roughTimes } = window.trainLive.kit;
  const REFRESH_MS = 30000;
  const WALK_METERS = 400; // to a station of another system, as from PATH to the subway
  const BUS_WALK_METERS = 150;
  const SAME_STATION_WAIT = 30; // seconds to step off one train and onto another
  const MAX_BUSES = 12;
  const TICK_MS = 10000;
  const DWELL = 40; // seconds a train is still at a stop after its time there
  const FRESH = 75; // seconds a place says where they are; hold.js looks every minute
  const AT_STOP_METERS = 200;
  const OTHER_TRAIN = 120; // seconds between being at a stop and its time, to be on another train than thought
  const lists = new Set();
  let last = {}; // the stops last shown of the ride they're on, to have them at once when it's drawn again

  const point = (stop) => { const at = stop && stop.location && stop.location.latLng; return at && [at.latitude, at.longitude]; };
  const seconds = (date) => Math.round(Date.parse(date) / 1000);
  const shortClock = (at) => clock(at).replace(/\s*[AP]M$/i, "");
  const walkTime = (meters) => Math.round(120 + meters);

  async function getStops(query) {
    const res = await fetch(`api/stops?${query}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // What to ask for one of Google's rides, or null when there is no stop list for it, as with railroads.
  async function describe(t) {
    const data = await loadStations();
    const { departureStop, arrivalStop, departureTime } = t.stopDetails;
    const match = identify(t, data);
    if (match) {
      const lines = match.from.lines.filter(match.runs);
      return { data, lines, from: match.from, to: match.to, kind: match.from.feeds[0], query: `line=${lines}&from=${match.from.id}&to=${match.to.id}&at=${seconds(departureTime)}&count=${t.stopCount || 0}` };
    }
    const line = t.transitLine || {};
    if ((line.vehicle || {}).type !== "BUS" || !point(departureStop) || !point(arrivalStop)) return null;
    const name = String(line.nameShort || "").toUpperCase();
    const [from, to] = await Promise.all([departureStop, arrivalStop].map(async (stop) => (await busStopsAround(point(stop)))
      .map((s) => ({ ...s, away: metersBetween(point(stop), s.at), name: (s.lines.find((l) => l[0].toUpperCase() === name) || [])[0] })).filter((s) => s.name && s.away < 150).sort((a, b) => a.away - b.away).slice(0, 6)));
    if (!from.length || !to.length) return null;
    return { data, lines: [from[0].name], kind: "bus", query: `line=${encodeURIComponent(from[0].name)}&from=${from.map((s) => s.id)}&to=${to.map((s) => s.id)}&feeds=${[...new Set(from.flatMap((s) => s.feeds))]}&at=${seconds(departureTime)}` };
  }

  // The stations to change at from a stop: each line once, where it's closest. Returns [{ station, wait, lines }].
  function changesAt(stop, { data, lines: own, kind }) {
    const station = data.byId.get(stop.id);
    const isSubway = (s) => !/path|lightrail/.test(s.feeds);
    const options = new Map();
    if (station) options.set(station, SAME_STATION_WAIT);
    if (station && isSubway(station)) for (const [id, wait] of station.walks || []) if (data.byId.has(id)) options.set(data.byId.get(id), wait);
    for (const s of data.stations) {
      if (options.has(s) || (station && isSubway(station) && isSubway(s))) continue;
      const meters = metersBetween(stop.place, s.at);
      if (meters < WALK_METERS) options.set(s, walkTime(meters));
    }
    const nameOf = (l) => data.lines[l][0];
    const seen = new Set(/path|bus/.test(kind) ? [] : own.map(nameOf));
    return [...options].sort((a, b) => a[1] - b[1]).map(([s, wait]) => {
      const lines = s.lines.filter((l) => !seen.has(nameOf(l)));
      for (const l of lines) seen.add(nameOf(l));
      return { station: s, wait, lines };
    }).filter(({ lines }) => lines.length);
  }

  // Every stop of a ride with the trains to change to, or null when they can't be had. note: see hold.js
  async function look(t, ride, note = {}, isShown = false) {
    const { data } = ride;
    const { run, seen } = /path|bus/.test(ride.kind) ? {} : note;
    const which = seen ? `&seen=${seen.id}.${seen.at}` : run ? `&run=${run}` : "";
    let found = which && await getStops(ride.query + which).catch(() => null);
    const isTheirs = Boolean(found && found.run);
    if (!found && run && isShown) return null; // better than going on with another train
    found = found || await getStops(ride.query).catch(() => null);
    if (!found) return null;
    if (ride.kind === "path") found.stops = roughTimes(found.stops.map((s) => s.id), data, seconds(t.stopDetails.departureTime), seconds(t.stopDetails.arrivalTime));
    const stops = found.stops.map((s, i) => {
      const station = data.byId.get(s.id);
      const stop = { ...s, name: s.name || station.name, place: s.place || station.at, at: s.at || seconds(t.stopDetails.arrivalTime) }; // a bus's last stop has no time of its own
      return { ...stop, changes: i ? changesAt(stop, ride) : [] };
    });
    const there = !isTheirs && note.seen && stops.find((s) => s.id === note.seen.id);
    const late = there ? note.seen.at - there.at : 0;
    if (Math.abs(late) > 60) for (const s of stops) s.at += late; // the timetable doesn't know, but they were there
    const keyOf = (stop, change) => `${change.station.id}.${Math.round(stop.at + change.wait)}`;
    const asked = stops.flatMap((s) => s.changes.map((c) => keyOf(s, c)));
    const answer = asked.length ? await getStops(`next=${[...new Set(asked)].slice(0, 150)}`).catch(() => null) : null;
    for (const s of stops) for (const c of s.changes) c.trains = answer ? answer.next[keyOf(s, c)] : null;
    return { ...found, stops, isTheirs };
  }

  async function load(list) {
    const { t, ride, follow } = list;
    const { note: known } = follow || {};
    const asked = { ...known };
    const found = await look(t, ride, asked, Boolean(list.shown));
    if (known && (known.run !== asked.run || known.seen !== asked.seen)) return; // about another train by now
    if (found && known && found.run && (known.seen ? found.isTheirs : (!known.run && Date.parse(t.stopDetails.departureTime) < Date.now() + 60000))) {
      Object.assign(known, { run: found.run, seen: undefined }); // from here on it's this very train
      follow.keep();
    }
    if (!found) {
      if (!list.shown) list.body.replaceChildren(note("Couldn't get the stops for this ride. Trying again shortly."));
      return; // or keep what's there
    }
    const { stops } = found;
    if (list.shown) stops.forEach((s, i) => { s.buses = (list.shown.stops[i] || {}).buses; });
    list.shown = found;
    if (known) last = { note: known, shown: found };
    draw(list);

    // Bus lines close to each stop; their times are looked up when asked for.
    await Promise.all(stops.slice(1).map(async (s) => {
      if (s.buses) return;
      const close = (await busStopsAround(s.place).catch(() => [])).map((b) => ({ ...b, away: metersBetween(s.place, b.at) })).filter((b) => b.away < BUS_WALK_METERS).sort((a, b) => a.away - b.away).slice(0, 40);
      const names = [...new Set(close.flatMap((b) => b.lines.map((l) => l[0])))].filter((n) => ride.kind !== "bus" || n !== ride.lines[0]);
      s.buses = { close, names: names.sort((a, b) => a.localeCompare(b, "en", { numeric: true })) };
    }));
    draw(list);
  }

  async function openBuses(list, stop) {
    const { buses } = stop;
    buses.isOpen = !buses.isOpen;
    draw(list);
    if (!buses.isOpen) return;
    const from = Math.max(stop.at, Date.now() / 1000);
    buses.trains = await fetchTimetable(buses.close, 2, `&at=${Math.round(from)}`).then(({ departures }) => {
      const next = new Map();
      for (const b of buses.close) {
        for (const d of departures[b.id] || []) {
          const key = `${d.name} ${d.to}`;
          if (buses.names.includes(d.name) && d.at >= from + b.away && (!next.has(key) || next.get(key).at > d.at)) next.set(key, d);
        }
      }
      return [...next.values()].sort((a, b) => a.at - b.at).slice(0, MAX_BUSES);
    }).catch(() => "failed");
    draw(list);
  }

  // ---- Drawing ----
  const note = (textContent) => el("p", { className: "hint", textContent });
  const nextTrain = (look, train, name = "") => el("span", { className: train.scheduled ? "next planned" : "next" }, pill(look), `${name} ${shortClock(train.at)}`.trim());

  const plainName = (name) => name.toLowerCase().replace(/\bstreet\b/g, "st").replace(/\bavenue\b/g, "av").replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/[^a-z0-9]/g, "");

  // One row per direction, as on the station's signs, with the station's name when it's another one:
  // "Uptown  [2] 11:24  [3] 11:27"  "Uptown at 42 St-Port Authority Bus Terminal  [A] 11:30"
  function changeRows(stop, ride) {
    const { data } = ride;
    const ways = new Map();
    const add = (way, node) => ways.set(way, [...(ways.get(way) || []), node]);
    const onRoute = new Set(ride.kind === "path" ? ride.stopIds : []);
    for (const { station, lines, trains } of stop.changes) {
      const [here, there] = [plainName(stop.name), plainName(station.name)];
      const place = here.startsWith(there) || there.startsWith(here) ? "" : ` at ${station.name}`;
      const isPath = station.feeds.includes("path");
      const usable = (trains || []).filter((d) => lines.includes(d.line) && !onRoute.has(d.to));
      if (!trains) for (const l of lines) add(`Change to${place && `,${place}`}`, pill(data.lines[l]));
      else if (isPath && !usable.length && ride.kind !== "path") add(place.trim(), el("span", { className: "next planned" }, pill(data.lines.PATH), "no live time yet"));
      for (const d of usable) {
        if (isPath) add(place.trim(), nextTrain(["PATH", d.color, "#fff"], d, d.sign));
        else {
          const sign = (station.directions || {})[d.dir];
          add(signText(sign && sign !== "Last Stop" ? sign : (data.byId.get(d.to) || {}).name || "") + place, nextTrain(data.lines[d.line], d));
        }
      }
    }
    return [...ways].map(([way, nodes]) => el("div", { className: "way" }, way.replace(/^at/, "At") || null, ...nodes));
  }

  function busRows(list, stop) {
    const { buses } = stop;
    if (!buses || !buses.names.length) return [];
    const names = buses.names.length > 8 ? `${buses.names.slice(0, 8).join(", ")}…` : buses.names.join(", ");
    const more = el("button", { type: "button", className: "link", textContent: `${buses.isOpen ? "Hide" : "Next"} buses: ${names}`, ariaExpanded: String(Boolean(buses.isOpen)) });
    more.addEventListener("click", () => openBuses(list, stop));
    const row = el("div", { className: "way" }, more);
    if (!buses.isOpen) return [row];
    const { trains } = buses;
    if (!Array.isArray(trains)) return [row, note(trains ? "Couldn't get bus times." : "Getting bus times…")];
    return [row, trains.length ? el("div", { className: "way" }, ...trains.map((d) => nextTrain([d.name, d.color, "#fff"], d, d.sign))) : note("No buses in the two hours after you get here.")];
  }

  function fasterNote({ faster }, { data }) {
    if (!faster) return null;
    const [first, ...rest] = faster.rides;
    const name = (id) => data.byId.get(id).name;
    const steps = rest.map((r) => `the ${data.lines[r.line][0]} at ${name(r.from)} (${shortClock(r.leave)})`);
    const start = data.lines[first.line][0];
    return el("p", { className: "faster", textContent: `Faster: take the ${start}, then change to ${steps.join(", then ")}. Saves about ${Math.round(faster.saves / 60)} min.` });
  }

  // ---- Where they are, on the ride of a held trip ----
  const nearest = (stops, spot) => stops.map((s, i) => ({ i, meters: metersBetween(spot.at, s.place) })).reduce((a, b) => (b.meters < a.meters ? b : a));
  const freshSpot = (follow) => { const spot = follow.spot(); return spot && Date.now() - spot.time < FRESH * 1000 ? spot : null; };

  // The stop they're at or get to next: by location when there is one, else by when the train gets there.
  function placeOf({ shown, ride, follow }) {
    const { stops } = shown;
    const now = Date.now() / 1000;
    const spot = freshSpot(follow);
    const close = spot && nearest(stops, spot);
    const isHere = Boolean(close) && close.meters < AT_STOP_METERS;
    const isWaiting = close && !isHere && !close.i && follow.isOnFoot(); // still on the way to the station, also when the train has left
    const next = stops.findIndex((s) => s.at > now - DWELL);
    const i = isHere || isWaiting ? close.i : next < 0 ? stops.length - 1 : next;
    const isRough = shown.scheduled || ride.kind === "path";
    const minutes = Math.round((stops[i].at - now) / 60);
    const wait = minutes > 0 ? ` ${isRough ? "about " : ""}${minutes} min` : "";
    const here = isHere ? "You're here" : isRough ? "About here" : "Now here";
    if (!i) return { i, text: isHere ? here + (wait && ` · train in${wait}`) : `Get on here${wait && ` ·${wait}`}` };
    if (i === stops.length - 1) return { i, text: isHere || !wait ? "Get off here" : `Get off next ·${wait}` };
    return { i, text: isHere || !wait ? here : `Next stop ·${wait}` };
  }

  // At a stop well before or after the train they were thought to be on: goes on with the one that was there.
  function checkTrain(list) {
    const { follow, shown: { stops } } = list;
    const spot = freshSpot(follow);
    if (!spot || spot === list.checked) return;
    list.checked = spot;
    const { i, meters } = nearest(stops, spot);
    const at = Math.round(spot.time / 1000);
    if (!i || meters >= AT_STOP_METERS || Math.abs(at - stops[i].at) < OTHER_TRAIN) return;
    Object.assign(follow.note, { run: undefined, seen: { id: stops[i].id, at } });
    follow.keep();
    load(list);
  }

  function tick() {
    for (const list of lists) {
      if (!list.follow || !list.shown || !isInView(list)) continue;
      checkTrain(list);
      const { i, text } = placeOf(list);
      if (i !== list.place.i || text !== list.place.text) draw(list);
    }
  }

  function draw(list) {
    const { body, ride, shown } = list;
    const place = list.follow ? placeOf(list) : {};
    list.place = place;
    ride.stopIds = shown.stops.map((s) => s.id);
    const about = ride.kind === "path" ? "~" : "";
    body.replaceChildren(
      note(`The next trains after you get to each stop. Gray times are from the timetable, not live.${about ? " PATH's own times (~) are estimates." : ""}`),
      fasterNote(shown, ride) || "",
      el("ul", { className: "calls" }, ...shown.stops.map((s, i) => {
        const { departureStop, arrivalStop, departureTime } = list.t.stopDetails;
        const end = i ? i === shown.stops.length - 1 && arrivalStop : departureStop; // Google's own name for it, as in the directions
        const choices = el("div");
        const name = list.stationButton(end ? end.name : s.name, choices, `stop|${departureTime}|${s.id}`, !end);
        const isPassed = i < place.i;
        const isHere = i === place.i;
        const row = el("li", { className: isPassed ? "passed" : isHere ? "here" : "" },
          el("time", { textContent: about + shortClock(s.at) }),
          el("div", {}, isHere ? el("div", { className: "where", textContent: place.text }) : null, name, choices, ...(isPassed ? [] : [...changeRows(s, ride), ...busRows(list, s)])));
        if (isHere) row.setAttribute("aria-current", "step");
        return row;
      })));
  }

  // stationButton: makes a station's name that can be tapped to mark it as preferred or not
  // follow: for the ride they're on or about to take, from hold.js
  function listFor(t, stationButton, follow = null) {
    const body = el("div", {}, note("Getting the stops…"));
    const box = el("details", { className: "stops", hidden: true }, el("summary", { textContent: "All stops and transfers" }), body);
    const list = { t, box, body, stationButton, follow };
    box.addEventListener("toggle", () => {
      if (follow && Boolean(follow.note.isOpen) !== box.open) {
        follow.note.isOpen = box.open;
        follow.keep();
      }
      if (box.open) load(list);
    });
    describe(t).then((ride) => {
      if (!ride) return;
      list.ride = ride;
      box.hidden = false;
      lists.add(list);
      if (!follow || !follow.note.isOpen) return;
      if (last.note === follow.note) {
        list.shown = last.shown;
        draw(list);
      }
      box.open = true;
    }).catch(() => {});
    return box;
  }

  // Looks a trip's stops up ahead of time: sw.js keeps the answers for when there's no service.
  async function keep(rides) {
    await window.trainSaved.isReady;
    for (const { t } of rides) await describe(t).then((ride) => ride && look(t, ride)).catch(() => {});
  }

  const isInView = ({ box }) => box.isConnected && box.open && box.offsetParent !== null && document.visibilityState === "visible";
  function refresh() {
    for (const list of lists) {
      if (!list.box.isConnected) lists.delete(list);
      else if (isInView(list)) load(list);
    }
  }
  setInterval(refresh, REFRESH_MS);
  setInterval(tick, TICK_MS);
  document.addEventListener("visibilitychange", () => { tick(); refresh(); });

  return { listFor, getStops, describe, keep };
})();
