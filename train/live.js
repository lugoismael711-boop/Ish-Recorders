/* Live train times and delays: the "Next trains" tab, and live times inside each trip. */
window.trainLive = (() => {
  "use strict";

  const REFRESH_MS = 30000;
  const NEAR_METERS = 800;
  const NEAR_STATIONS = 4;
  const NEAR_BUS_METERS = 500; // a third of a mile
  const NEAR_BUS_STOPS = 3;
  const FAR_METERS = 15000;
  const PLAN_MS = 15 * 60 * 1000;
  const LIGHT_RAIL = ["HBLR", "NLR", "RVLN"];
  const SAME_STATION_METERS = 300;
  const $ = (sel) => document.querySelector(sel);

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((c) => c != null));
    return node;
  }

  const metersBetween = ([lat1, lng1], [lat2, lng2]) => {
    const rad = Math.PI / 180;
    return Math.hypot((lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad), (lat2 - lat1) * rad) * 6371000;
  };
  const simplify = (text) => text.toLowerCase().replace(/(\d+)(st|nd|rd|th)\b/g, "$1").replace(/\bwtc\b/g, "world trade center")
    .replace(/\bstreet\b/g, "st").replace(/\bave(nue)?\b/g, "av").replace(/\bsquare\b/g, "sq").replace(/[^a-z0-9]+/g, " ").trim();

  // ---- Stations. Stops with the same name side by side are shown as one. ----
  function groupStops(stops) {
    const groups = [];
    for (const stop of stops) {
      const group = groups.find((g) => g.name === stop.name && metersBetween(g.at, stop.at) < SAME_STATION_METERS);
      if (group) group.stops.push(stop);
      else groups.push({ id: stop.id, name: stop.name, at: stop.at, stops: [stop] });
    }
    return groups;
  }

  let loading = null;
  function loadStations() {
    loading ||= fetch("stations.json").then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }).then(({ lines, order, stations }) => {
      const groups = groupStops(stations).map((g) => ({ ...g, lines: [...new Set(g.stops.flatMap((s) => s.lines))], byDay: g.stops.flatMap((s) => s.byDay || s.lines) }));
      const groupOf = new Map(groups.flatMap((g) => g.stops.map((s) => [s.id, g])));
      return { lines, order, stations, groups, groupOf, byId: new Map(stations.map((s) => [s.id, s])) };
    }).catch((err) => { loading = null; throw err; });
    return loading;
  }

  // Bus stops come in small files, each covering 1/20 of a degree.
  const squares = new Map();
  function loadSquare(key) {
    if (!squares.has(key)) {
      const square = fetch(`buses/${key}.json`).then((res) => {
        if (res.status === 404) return []; // no buses there
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      });
      square.catch(() => squares.delete(key));
      squares.set(key, square);
    }
    return squares.get(key);
  }
  async function busStopsAround([lat, lng]) {
    const corners = [-0.005, 0.005].flatMap((a) => [-0.006, 0.006].map((b) => [lat + a, lng + b].map((n) => Math.floor(n * 20)).join("_")));
    return (await Promise.all([...new Set(corners)].map(loadSquare))).flat();
  }

  async function fetchLive(stops, withCalls) {
    const ids = [...new Set(stops.map((s) => s.id))].sort();
    const feeds = [...new Set(stops.flatMap((s) => s.feeds))].sort();
    const res = await fetch(`api/live?stops=${ids}&feeds=${feeds}${withCalls ? "&calls=1" : ""}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function fetchTimetable(stops, hours, more = "") {
    const list = (values) => [...new Set(values)].sort().join();
    const res = await fetch(`api/timetable?stops=${list(stops.map((s) => s.id))}&feeds=${list(stops.flatMap((s) => s.feeds))}&hours=${hours}${more}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // ---- Shared bits ----
  const clock = (seconds) => new Date(seconds * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const minutes = (seconds) => Math.max(0, Math.floor((seconds - Date.now() / 1000) / 60));
  const inMinutes = (list) => {
    const all = list.map((d) => (d.delayed ? "delayed" : minutes(d.at) || "now"));
    return `${all.join(", ")}${typeof all.at(-1) === "number" ? " min" : ""}`;
  };

  function pill([name, background, color]) {
    const node = el("span", { className: "pill", textContent: name });
    Object.assign(node.style, { background, borderColor: background, color });
    return node;
  }

  function alertBox(alert, lines) {
    const names = LIGHT_RAIL.every((l) => alert.lines.includes(l)) ? ["Light rail"] : alert.lines.map((l) => (lines[l] || [l])[0]);
    // The MTA sometimes files a delay under another heading.
    const kind = alert.delay && !alert.sent && !/delay|suspend/i.test(alert.kind) ? "Delays" : alert.kind.replace(/^PATH\b[ :-]*/, "");
    const sent = alert.sent ? ` · ${clock(alert.sent)}` : "";
    return el("details", { className: alert.delay ? "alert delay" : "alert" },
      el("summary", { textContent: `${alert.delay ? "⚠️ " : ""}${names.join(", ")}: ${kind}${sent}` }, alert.delay ? window.trainEras.song("I Knew You Were Trouble", "span") : null),
      el("p", { textContent: alert.text }),
      alert.link ? el("a", { className: "link", href: alert.link, target: "_blank", rel: "noopener", textContent: "Read more at NJ Transit" }) : null);
  }
  // Redraw without closing a notice someone is reading.
  function drawKeepingOpen(box, nodes) {
    const open = [...box.querySelectorAll("details[open] p")].map((p) => p.textContent);
    box.replaceChildren(...nodes);
    for (const d of box.querySelectorAll("details")) d.open = open.includes(d.querySelector("p").textContent);
  }
  // Notices about one station only matter if it's one of these.
  const matters = (a, stops) => (a.kind === "Station Notice" ? stops.some((s) => a.stops.some((id) => id.replace(/[NS]$/, "") === s.id))
    : !/elevator|escalator/i.test(a.kind) || stops.some((s) => a.kind.includes(s.name)));
  const urgency = (a) => (a.delay ? 0 : a.planned ? 2 : 1);
  const byUrgency = (a, b) => urgency(a) - urgency(b);

  // ---- "Next trains" tab: favorites, then whatever stops close by ----
  const board = $("#nearBoard");
  const boardStatus = $("#boardStatus");
  const favoritesWrap = $("#favoritesWrap");
  const favoritesEl = $("#favorites");
  const stationsEl = $("#stations");
  const busesEl = $("#buses");
  const pickedEl = $("#picked");
  const findInput = $("#findStation");
  const foundEl = $("#foundStations");
  const linePicker = $("#linePicker");
  const headingPicker = $("#heading");
  const alertsWrap = $("#alertsWrap");
  const alertsEl = $("#alerts");
  let favorites = []; // rides: one line, one direction, from one stop
  try { favorites = JSON.parse(localStorage.getItem("trainhome.favorites")) || []; } catch { /* storage blocked */ }
  let near = { groups: [], buses: [] };
  let picked = null; // the station last looked up
  let here = null;
  let isLost = false; // couldn't get the location
  let planner = null; // lent by the trip planner: getPosition, places, findTrips
  let heading = null; // the place trains should be going toward, or null for both ways
  let latest = 0; // only the newest request may draw
  let shown = null; // what the board was last drawn from
  let openRide = ""; // the ride whose times are open
  let isAllShown = false; // its whole timetable too
  const schedules = new Map();

  function setBoardStatus(text, isError) {
    boardStatus.textContent = text;
    boardStatus.classList.toggle("error", !!isError);
  }

  const destination = (d, data) => d.sign || (data.byId.get(d.to) || {}).name || "";
  const isBusStop = (stop) => /^[NM]B-/.test(stop.id);
  const keyOf = (ride) => [ride.stop, ride.line, ride.dir, ride.to].join("|");
  const distance = (at, group) => Math.min(...group.stops.map((s) => metersBetween(at, s.at)));
  function away(meters) {
    if (!here) return "";
    return meters < 2000 ? `${Math.max(1, Math.round(meters / 64))} min walk` : `${(meters / 1609).toFixed(1)} mi`;
  }

  function rideOf(d, stop, data) {
    const [name, background, color] = d.name ? [d.name, d.color, "#fff"] : data.lines[d.line] || [d.line, "#808183", "#fff"];
    return { stop: stop.id, stopName: stop.name, at: stop.at, feeds: stop.feeds, line: d.line, dir: d.dir, to: d.to, toName: destination(d, data).replace(/\bAvenue\b/, "Ave").replace(/\bStreet\b/, "St"), name, background: d.color || background, color };
  }

  function toggleFavorite(ride) {
    const key = keyOf(ride);
    const without = favorites.filter((f) => keyOf(f) !== key);
    favorites = without.length < favorites.length ? without : [...favorites, ride];
    try { localStorage.setItem("trainhome.favorites", JSON.stringify(favorites)); } catch { /* storage blocked */ }
    draw();
  }

  // The next one in large type, with the two after it underneath.
  function timesOf(trains) {
    const node = el("span", { className: trains.some((d) => !d.scheduled) ? "times" : "times planned" });
    if (!trains.length) return Object.assign(node, { textContent: "none soon" });
    const [first, ...later] = trains;
    const wait = minutes(first.at);
    node.append(first.delayed ? "delayed" : wait > 90 ? clock(first.at) : wait ? `${wait} min` : "now");
    if (later.length) node.append(el("small", { textContent: `then ${later.map((d) => (wait > 90 ? clock(d.at) : d.delayed ? "delayed" : minutes(d.at))).join(", ")}` }));
    return node;
  }

  // One line in one direction: tap it for its next times, or the star to keep it at the top.
  function rideRow(ride, trains, section) {
    const key = keyOf(ride);
    const isOpen = openRide === section + key;
    const isKept = favorites.some((f) => keyOf(f) === key);
    const isLate = shown.trains && shown.trains.alerts.some((a) => a.delay && a.lines.includes(ride.line));
    const where = section === "favorite" ? el("small", { textContent: [ride.stopName, away(here && metersBetween(here, ride.at))].filter(Boolean).join(" · ") }) : null;
    const show = el("button", { type: "button", className: "ride", ariaExpanded: String(isOpen) },
      pill([ride.name, ride.background, ride.color]),
      el("span", { className: "to" }, `${isLate ? "⚠️ " : ""}${ride.toName}`, where),
      timesOf(trains));
    show.addEventListener("click", () => {
      openRide = isOpen ? "" : section + key;
      isAllShown = false;
      if ((schedules.get(key) || {}).failed) schedules.delete(key); // opening it again retries
      draw();
    });
    const star = el("button", { type: "button", className: "star", textContent: isKept ? "★" : "☆", ariaLabel: `${isKept ? "Remove from" : "Add to"} favorites: ${ride.name} to ${ride.toName}` });
    star.addEventListener("click", () => toggleFavorite(ride));
    return el("li", {}, el("div", { className: "line" }, show, star), isOpen ? schedulePanel(ride, trains) : null);
  }

  // ---- A ride's next three by the clock, with its timetable for the next 24 hours folded underneath ----
  const SAME_TRAIN_SECONDS = 120;
  const note = (textContent) => el("p", { className: "hint", textContent });

  // { times } once they're here, or { failed }
  function timetableOf(ride) {
    const key = keyOf(ride);
    const saved = schedules.get(key);
    if (!saved || (Date.now() > saved.until && !saved.failed)) {
      schedules.set(key, { until: Date.now() + PLAN_MS, times: saved && saved.times });
      fetchTimetable([{ id: ride.stop, feeds: ride.feeds }], 24, `&line=${encodeURIComponent(ride.line)}&dir=${ride.dir}`).then(({ departures }) => {
        const all = departures[ride.stop];
        const same = all.filter((d) => d.to === ride.to);
        schedules.get(key).times = (same.length ? same : all).map((d) => d.at);
      }).catch(() => schedules.set(key, { failed: true })).then(draw);
    }
    const { times, failed } = schedules.get(key);
    return { times: times && times.filter((at) => at > Date.now() / 1000 - 30), failed };
  }

  function untilText({ at, delayed }) {
    const wait = minutes(at);
    if (delayed) return "delayed";
    if (wait <= 90) return wait ? `in ${wait} min` : "now";
    if (new Date(at * 1000).toDateString() !== new Date().toDateString()) return "tomorrow";
    return `in ${Math.floor(wait / 60)} hr${wait % 60 ? ` ${wait % 60} min` : ""}`;
  }

  // Every time in the next 24 hours, a line for each hour.
  function hourRows(times) {
    const hours = new Map();
    for (const at of times) {
      const date = new Date(at * 1000);
      const hour = `${date.toDateString()}|${date.toLocaleTimeString([], { hour: "numeric" })}`;
      hours.set(hour, [...(hours.get(hour) || []), `:${String(date.getMinutes()).padStart(2, "0")}`]);
    }
    let day = new Date().toDateString();
    return [...hours].flatMap(([key, minutesPast]) => {
      const [date, hour] = key.split("|");
      const isNew = date !== day;
      day = date;
      return [isNew ? el("h4", { textContent: "Tomorrow" }) : null, el("div", { className: "hour" }, el("b", { textContent: hour }), el("span", { textContent: minutesPast.join("  ") }))];
    });
  }

  function schedulePanel(ride, trains) {
    const isPath = ride.feeds.includes("path");
    const { times, failed } = isPath ? {} : timetableOf(ride);
    // When fewer than three are on their way, the timetable has the ones after them.
    const last = trains.length ? trains.at(-1).at + SAME_TRAIN_SECONDS : 0;
    const next = [...trains, ...(times || []).filter((at) => at > last).map((at) => ({ at, scheduled: true }))].slice(0, 3);
    const isLive = next.some((d) => !d.scheduled);
    const all = isPath ? [note("PATH doesn't share its full timetable with apps."), el("a", { className: "link", href: "https://www.panynj.gov/path/en/schedules-maps.html", target: "_blank", rel: "noopener", textContent: "See PATH's schedules" })]
      : failed ? [note("Couldn't get the timetable. Tap the train twice to try again.")]
        : !times ? [note("Getting the timetable…")]
          : times.length ? hourRows(times) : [note("Nothing in the timetable for the next 24 hours.")];
    const fold = el("details", { className: "fold", open: isAllShown }, el("summary", { textContent: "Full timetable" }), el("div", {}, ...all));
    fold.addEventListener("toggle", () => { isAllShown = fold.open; });
    return el("div", { className: "schedule" },
      next.length ? note(`Next ${isBusStop({ id: ride.stop }) ? "buses" : "trains"}, ${isLive ? "live" : "by the timetable"}`) : null,
      ...next.map((d) => el("div", { className: d.scheduled ? "soon" : "soon live" }, el("b", { textContent: clock(d.at) }), el("span", { textContent: `${isLive && d.scheduled ? "timetable · " : ""}${untilText(d)}` }))),
      fold);
  }

  // ---- Drawing ----
  const departuresAt = (stop) => ({ ...(shown.trains || {}).departures, ...(shown.buses || {}).departures })[stop] || [];
  // Signs say either a place ("Manhattan") or a way ("Uptown", "Southbound").
  const signText = (sign) => (/bound|^To |^Uptown|^Downtown/.test(sign) ? sign : `To ${sign}`);

  // keep: which departures to show, given one and its stop. Returns null when there are none.
  function stationCard(group, keep, section) {
    const { data } = shown;
    const ways = new Map(); // sign -> its direction and rides
    for (const stop of group.stops) {
      for (const d of departuresAt(stop.id).filter((x) => keep(x, stop))) {
        const sign = (stop.directions || {})[d.dir];
        const way = isBusStop(stop) ? "" : signText(sign && sign !== "Last Stop" ? sign : destination(d, data));
        if (!ways.has(way)) ways.set(way, { dir: d.dir, rides: new Map() });
        const ride = rideOf(d, stop, data);
        const { rides } = ways.get(way);
        if (!rides.has(keyOf(ride))) rides.set(keyOf(ride), { ride, trains: [] });
        rides.get(keyOf(ride)).trains.push(d);
      }
    }
    if (!ways.size) return null;
    return el("div", { className: "station" },
      el("h3", {}, group.name, el("span", { className: "away", textContent: ` ${away(here && distance(here, group))}` })),
      ...[...ways].sort(([, a], [, b]) => a.dir.localeCompare(b.dir)).flatMap(([way, { rides }]) => [
        way && el("h4", { textContent: way }),
        el("ul", { className: "departures" }, ...[...rides.values()].sort((a, b) => a.trains[0].at - b.trains[0].at).map(({ ride, trains }) => rideRow(ride, trains.slice(0, 3), section))),
      ]).filter(Boolean));
  }

  function draw() {
    if (!shown) return;
    const { data, near, trains, buses, toward, place, problem } = shown;
    const placeOf = (f) => (here ? metersBetween(here, f.at) : 0);
    favoritesEl.replaceChildren(...[...favorites].sort((a, b) => placeOf(a) - placeOf(b)).map((f) => {
      const all = departuresAt(f.stop).filter((d) => d.line === f.line);
      const same = all.filter((d) => d.to === f.to);
      const next = (same.length ? same : all.filter((d) => d.dir === f.dir)).slice(0, 3); // trains sometimes end elsewhere
      return rideRow({ ...f, toName: next.length ? destination(next[0], data) : f.toName }, next, "favorite");
    }));
    favoritesWrap.hidden = !favorites.length;
    $("#favoritesHint").hidden = favorites.length > 0;

    const isReady = !place || toward || problem;
    const keepTrain = (group) => (d) => near.lines.get(group).has(d.line) && (!toward || (d.calls || []).some((c) => toward.groups.get(group).has(c)));
    const keepBus = (d, stop) => stop.show.has(`${d.name},${d.dir}`) && (!toward || toward.buses.has(`${d.name},${d.dir}`));
    const hint = (textContent) => el("p", { className: "hint", textContent });
    const cardsFor = (groups, keep) => (isReady ? groups.map((g) => stationCard(g, keep(g), "near")).filter(Boolean) : []);
    const cards = cardsFor(near.groups, keepTrain);
    const busCards = cardsFor(groupStops(near.buses), () => keepBus);
    const isPlanned = [...near.groups, picked].filter(Boolean).some((g) => g.stops.some((s) => s.feeds.includes("lightrail")));
    if (cards.length && isPlanned) cards.push(hint("Gray times are the timetable. NJ Transit doesn't track light rail live."));
    const isLocated = isReady && here && near.isFound;
    if (isLost) cards.push(hint("Couldn't get your location. Allow it for this site to see what's near you, or look up a station below."));
    else if (!cards.length && isLocated && trains) cards.push(hint(`${place ? `No trains near you go toward ${place.name} right now` : "No trains are due near you right now"}${busCards.length ? ", but there are buses at the end of this tab" : ""}.`));
    stationsEl.replaceChildren(...cards);

    // Buses have their own section, at the end of the tab.
    if (busCards.length) busCards.push(hint(buses && Object.values(buses.departures).flat().some((d) => !d.scheduled) ? "Colored times are live. Gray ones are the timetable." : "Bus times are from the timetable, not live."));
    else if (isLost) busCards.push(hint("Buses show here once this site can use your location."));
    else if (isLocated && (near.noStops || shown.noBuses)) busCards.push(hint("Couldn't get bus times. Trying again shortly."));
    else if (isLocated && !near.buses.length) busCards.push(hint("No bus stops within a third of a mile."));
    else if (isLocated && buses) busCards.push(hint(place ? `No buses near you go toward ${place.name} right now.` : "No buses are due near you in the next 4 hours."));
    else busCards.push(hint("Checking buses…"));
    busesEl.replaceChildren(...busCards);
    if (picked) pickedEl.replaceChildren(stationCard(picked, () => true, "picked") || el("p", { className: "hint", textContent: `${trains && trains.departures[picked.id] ? "No trains listed right now at" : "Checking"} ${picked.name}.` }));

    if (trains) {
      const lines = new Set([...favorites.map((f) => f.line), ...near.groups.flatMap((g) => g.lines), ...(picked ? picked.lines : [])]);
      const stops = [...near.groups, picked].filter(Boolean).flatMap((g) => g.stops).concat(favorites.map((f) => ({ id: f.stop, name: f.stopName })));
      const alerts = trains.alerts.filter((a) => a.lines.some((l) => lines.has(l)) && matters(a, stops)).sort(byUrgency);
      drawKeepingOpen(alertsEl, alerts.map((a) => alertBox(a, data.lines)));
      alertsWrap.hidden = alerts.length === 0;
      alertsWrap.querySelector("summary").textContent = `${alerts.some((a) => a.delay) ? "⚠️ " : ""}Delays and changes (${alerts.length})`;
    }

    if (!isReady) setBoardStatus(`Checking what goes to ${place.name}…`);
    else if (shown.failed) setBoardStatus("Couldn't get live times. Trying again shortly.", true);
    else if (trains) {
      const down = [...trains.down, ...(shown.noBuses || (buses && buses.down.length) ? ["bus times"] : [])];
      setBoardStatus(`${problem}Updated ${clock(trains.now)}.${down.length ? ` Not available right now: ${down.join(", ")}.` : ""}`, Boolean(problem));
    }
  }

  // ---- Which trains and buses lead to a place. Google plans the trip from each station; its rides show the way. ----
  const planned = new Map();
  function tripsFrom(id, at, place, withBuses) {
    const key = `${id}>${place.address}`;
    const hit = planned.get(key);
    if (hit && Date.now() < hit.until) return hit.trips;
    const trips = planner.findTrips({ latitude: at[0], longitude: at[1] }, place, withBuses);
    trips.catch(() => planned.delete(key));
    planned.set(key, { trips, until: Date.now() + PLAN_MS });
    return trips;
  }

  async function whatLeadsTo(place, data) {
    const groups = new Map(near.groups.map((g) => [g, new Set()]));
    const buses = new Set();
    const ridesOf = (trips) => trips.flatMap((t) => t.rides.map((r) => r.t));
    const [byTrain, fromHere] = await Promise.all([
      Promise.all(near.groups.map((g) => tripsFrom(g.id, g.at, place))),
      near.buses.length ? tripsFrom("here", here, place, true) : [],
    ]);
    for (const { from, to } of ridesOf([...byTrain.flat(), ...fromHere]).map((t) => identify(t, data)).filter(Boolean)) {
      const targets = groups.get(data.groupOf.get(from.id));
      if (targets) for (const s of data.groupOf.get(to.id).stops) targets.add(s.id);
    }
    // The stop Google boards a bus at tells which direction it means.
    for (const t of ridesOf(fromHere)) {
      const at = t.stopDetails.departureStop && t.stopDetails.departureStop.location && t.stopDetails.departureStop.location.latLng;
      const name = String((t.transitLine || {}).nameShort || "").toUpperCase();
      if (!at || !/BUS/.test(((t.transitLine || {}).vehicle || {}).type)) continue;
      const [stop] = near.allBuses.map((s) => ({ away: metersBetween([at.latitude, at.longitude], s.at), line: s.lines.find((l) => l[0].toUpperCase() === name) }))
        .filter((s) => s.line && s.away < 60).sort((a, b) => a.away - b.away);
      if (stop) buses.add(stop.line.join());
    }
    return { groups, buses };
  }

  async function refreshBoard() {
    const turn = ++latest;
    let data;
    try {
      data = await loadStations();
    } catch {
      return setBoardStatus("Couldn't load the stations. Trying again shortly.", true);
    }
    if (near.noStops) near = await findNear(data); // the bus stops didn't load last time
    if (turn !== latest) return null;
    const next = { data, place: heading, toward: null, problem: "", trains: shown && shown.trains, buses: shown && shown.buses };
    if (shown && shown.place === heading && shown.near === near) next.toward = shown.toward;
    next.near = near;
    const update = (part) => {
      if (turn !== latest) return;
      Object.assign(next, part);
      shown = next;
      draw();
    };
    const stops = [...near.groups, picked].filter(Boolean).flatMap((g) => g.stops).concat(near.buses, favorites.map((f) => ({ id: f.stop, feeds: f.feeds })));
    const busStops = stops.filter(isBusStop);
    return Promise.all([
      fetchLive(stops.filter((s) => !isBusStop(s)), Boolean(heading)).then((trains) => update({ trains, failed: false }), () => update({ failed: true })),
      busStops.length && fetchTimetable(busStops, 4).then((buses) => update({ buses, noBuses: false }), () => update({ noBuses: true })),
      heading && here && whatLeadsTo(heading, data).then((toward) => update({ toward }), (err) => update({ problem: `Couldn't work out the way to ${heading.name}, so everything is shown. ${err.message} ` })),
    ]);
  }

  // ---- Showing only one direction ----
  const isSame = (a, b) => (a && b ? a.name === b.name && a.address === b.address : a === b);
  function drawHeadings() {
    const option = (place, i) => el("option", { value: String(i), textContent: place.name, selected: isSame(place, heading) });
    const names = [...new Set(planner.places.map((p) => p.group || ""))];
    headingPicker.replaceChildren(el("option", { value: "", textContent: "Both ways", selected: !heading }), ...names.flatMap((name) => {
      const options = planner.places.map((p, i) => ((p.group || "") === name ? option(p, i) : null)).filter(Boolean);
      return name ? [el("optgroup", { label: name }, ...options)] : options;
    }));
  }
  function setHeading(place) {
    heading = place;
    drawHeadings();
    refreshBoard();
  }
  headingPicker.addEventListener("change", () => setHeading(headingPicker.value ? planner.places[Number(headingPicker.value)] : null));

  // ---- What's near ----
  async function findNear(data) {
    const closest = data.groups.map((g) => ({ g, away: distance(here, g) })).filter((x) => x.away <= FAR_METERS).sort((a, b) => a.away - b.away);
    // Each line shows once, at its closest station. The closest station helps even if it's a hike.
    const lines = new Map();
    const covered = new Set();
    for (const { g } of closest.filter((x, i) => i === 0 || x.away <= NEAR_METERS)) {
      const fresh = g.lines.filter((l) => !covered.has(l));
      if (!fresh.length || lines.size === NEAR_STATIONS) continue;
      lines.set(g, new Set(fresh));
      for (const l of g.byDay) covered.add(l);
    }
    const groups = [...lines.keys()];

    // Bus lines likewise, once per direction.
    let noStops = false;
    const allBuses = await busStopsAround(here).catch(() => { noStops = true; return []; });
    const seen = new Set();
    const buses = [];
    for (const stop of allBuses.map((s) => ({ ...s, away: metersBetween(here, s.at) })).filter((s) => s.away <= NEAR_BUS_METERS).sort((a, b) => a.away - b.away)) {
      const show = new Set(stop.lines.map((l) => l.join()).filter((l) => !seen.has(l)));
      if (!show.size || new Set([...buses, stop].map((s) => s.name)).size > NEAR_BUS_STOPS) continue;
      for (const l of show) seen.add(l);
      buses.push({ ...stop, show });
    }
    return { groups, lines, buses, allBuses, noStops, isFound: true };
  }

  async function openBoard(lent) {
    planner = lent;
    heading = planner.places.find((p) => isSame(p, heading)) || null;
    drawHeadings();
    loadStations().then(drawLines).catch(() => {});
    setBoardStatus("Finding what's near you…");
    if (favorites.length || shown) refreshBoard();
    const position = await planner.getPosition().catch(() => null);
    isLost = !position && !here;
    if (position) here = [position.latitude, position.longitude];
    try {
      const data = await loadStations();
      if (here) near = await findNear(data);
      if (openLine) showLine(openLine, data); // now with distances
    } catch { /* refreshBoard says so */ }
    await refreshBoard();
  }

  // ---- Looking up a station, by line or by name ----
  let openLine = null;
  const LINE_NAMES = { HBLR: "light rail hudson bergen", NLR: "light rail newark", RVLN: "light rail river line" };
  const AGENCIES = [["NJ Transit light rail", (l) => LIGHT_RAIL.includes(l)], ["Port Authority", (l) => l === "PATH"], ["MTA subway and Staten Island Railway", (l) => !LIGHT_RAIL.includes(l) && l !== "PATH"]];
  const LINE_LABELS = { NLR: "NLR Newark", GS: "S 42 St", FS: "S Franklin Av", H: "S Rockaway" }; // where the name alone doesn't say which
  const lineIds = (data) => Object.keys(data.lines).filter((l) => (data.order[l] || []).length); // in the MTA's own order: 1 2 3, 4 5 6, 7, A C E, B D F M...
  const miles = (g) => (here ? `${(distance(here, g) / 1609).toFixed(1)} mi` : "");

  function drawLines(data) {
    const chipFor = (id) => {
      const [name, background, color] = data.lines[id];
      const chip = el("button", { type: "button", textContent: LINE_LABELS[id] || name, ariaPressed: String(id === openLine) });
      Object.assign(chip.style, { background, color });
      chip.addEventListener("click", () => {
        findInput.value = "";
        if (openLine === id) closeList();
        else showLine(id, data);
      });
      return chip;
    };
    linePicker.replaceChildren(...AGENCIES.map(([agency, runs]) => {
      const families = []; // neighbours of the same color stay together
      for (const id of lineIds(data).filter(runs)) {
        const last = families.at(-1);
        if (last && data.lines[last[0]][1] === data.lines[id][1]) last.push(id);
        else families.push([id]);
      }
      return el("div", {}, el("h4", { textContent: agency }), el("div", { className: "chips" }, ...families.map((list) => el("span", {}, ...list.map(chipFor)))));
    }));
  }

  function closeList() {
    openLine = null;
    foundEl.replaceChildren();
    loadStations().then(drawLines).catch(() => {});
  }

  function showLine(id, data) {
    openLine = id;
    drawLines(data);
    const groups = [...new Set(data.order[id].map((s) => data.groupOf.get(s)))];
    listStations(groups, data, id);
  }

  function listStations(groups, data, line) {
    const nearest = here && line && groups.reduce((a, b) => (distance(here, b) < distance(here, a) ? b : a));
    foundEl.replaceChildren(...groups.map((g) => {
      const others = [...new Set(g.byDay)].filter((l) => l !== line);
      const pick = el("button", { type: "button", className: "go" },
        el("span", { className: "name", textContent: g.name }),
        others.length ? el("span", { className: "lines" }, ...others.map((l) => pill(data.lines[l]))) : null);
      pick.addEventListener("click", () => {
        findInput.value = "";
        picked = g;
        closeList();
        pickedEl.replaceChildren(el("p", { className: "hint", textContent: `Checking ${g.name}…` }));
        refreshBoard().then(() => pickedEl.scrollIntoView({ behavior: "smooth", block: "nearest" }));
      });
      return el("li", { className: g === nearest ? "chosen" : "" }, pick, el("span", { className: "hint", textContent: g === nearest ? `Closest · ${miles(g)}` : miles(g) }));
    }));
    const box = foundEl.querySelector(".chosen");
    if (box) foundEl.scrollTop = box.offsetTop - foundEl.offsetTop - 60;
  }

  findInput.addEventListener("input", async () => {
    const wanted = simplify(findInput.value);
    const data = await loadStations().catch(() => null);
    if (!data || wanted !== simplify(findInput.value)) return; // typed more meanwhile
    openLine = null;
    drawLines(data);
    if (!wanted) return foundEl.replaceChildren();
    // "L" or "light rail" lists a line's stations; anything else looks at station names, closest first.
    const lines = lineIds(data).filter((l) => simplify(data.lines[l][0]) === wanted || (wanted.length > 2 && ` ${LINE_NAMES[l] || ""}`.includes(` ${wanted}`)));
    const onLines = lines.flatMap((l) => data.order[l].map((s) => data.groupOf.get(s)));
    const named = data.groups.filter((g) => ` ${simplify(g.name)}`.includes(` ${wanted}`));
    if (here) named.sort((a, b) => distance(here, a) - distance(here, b));
    listStations([...new Set([...onLines, ...named.slice(0, 12)])], data);
  });

  // ---- Live times inside a trip ----
  let trip = null;

  const about = (t) => {
    const line = t.transitLine || {};
    return [line.nameShort, line.name, ...(line.agencies || []).map((a) => a.name)].join(" ");
  };
  const lineName = (text) => String(text || "").toUpperCase().replace(/^(SUBWAY|LINE) | (LINE|TRAIN)$/g, "").replace(/^([67F])X$/, "$1");

  // What a ride's line goes by: "D", "PATH", "HBLR"...
  const isOnPath = (t) => /\bpath\b|trans-hudson/i.test(about(t));
  const rideName = (t) => (isOnPath(t) ? "PATH" : (t.transitLine || {}).nameShort || (t.transitLine || {}).name || "");

  // Match one of Google's rides to official stations.
  function identify(t, data) {
    const text = about(t);
    const isLightRail = /light ?rail|\bhblr\b|river ?line/i.test(text);
    if (!isLightRail && (/long island|metro-north|nj transit|amtrak/i.test(text) || /BUS|FERRY/.test(((t.transitLine || {}).vehicle || {}).type))) return null;
    const isPath = isOnPath(t);
    const wanted = lineName((t.transitLine || {}).nameShort);
    const runs = (id) => (isLightRail ? LIGHT_RAIL.includes(id) : isPath ? id === "PATH" : id !== "PATH" && lineName(data.lines[id][0]) === wanted);
    const nearest = (stop) => {
      const at = stop && stop.location && stop.location.latLng;
      if (!at) return null;
      const [best] = data.stations.filter((s) => s.lines.some(runs)).map((s) => ({ s, away: metersBetween([at.latitude, at.longitude], s.at) })).sort((a, b) => a.away - b.away);
      return best && best.away < 400 ? best.s : null;
    };
    const [from, to] = [nearest(t.stopDetails.departureStop), nearest(t.stopDetails.arrivalStop)];
    return from && to ? { from, to, runs: (id) => runs(id) && (!isLightRail || from.lines.includes(id)) } : null;
  }

  // ---- Quicker subway rides than Google's, which tends to stay on one slow train instead of changing to an express ----
  const isSubway = (match) => match && !/path|lightrail/.test(match.from.feeds);

  // PATH shares no timetable, so times along the way are worked out from the distances.
  function roughTimes(ids, data, leave, arrive) {
    const far = [0];
    ids.slice(1).forEach((id, i) => far.push(far[i] + metersBetween(data.byId.get(ids[i]).at, data.byId.get(id).at) + 300)); // 300: slowing down and stopping
    return ids.map((id, i) => ({ id, at: Math.round(leave + ((arrive - leave) * far[i]) / far.at(-1)) }));
  }

  // Everywhere a PATH ride stops, as getting off early can lead to a quicker subway line.
  async function pathCalls({ t }, match, data) {
    const [leave, arrive] = [t.stopDetails.departureTime, t.stopDetails.arrivalTime].map((d) => Date.parse(d) / 1000);
    const res = await fetch(`api/stops?line=PATH&from=${match.from.id}&to=${match.to.id}&at=${Math.round(leave)}&count=${t.stopCount || 0}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return roughTimes((await res.json()).stops.map((s) => s.id), data, leave, arrive).slice(1);
  }

  // parts: a trip's walks and rides, starting now or at departAt. isAvoided: station names not to add, isLeftOut: lines not to take. Returns the parts up to the end of its subway rides, redone, or null.
  async function quickerSubway(parts, departAt, { isAvoided = () => false, isLeftOut = () => false } = {}) {
    const data = await loadStations();
    const matches = parts.map((p) => p.t && identify(p.t, data));
    const start = matches.findIndex(isSubway);
    if (start < 0) return null;
    let end = start;
    for (let i = start; i < parts.length && (!parts[i].t || isSubway(matches[i])); i += 1) if (parts[i].t) end = i;
    const walkAt = (i) => (parts[i] && !parts[i].t ? parts[i].seconds : 0);
    const [walkOn, walkOff] = [walkAt(start - 1), walkAt(end + 1)];
    const before = parts.slice(0, start).reverse().find((p) => p.t);
    const after = parts.slice(end + 1).find((p) => p.t);

    const stopAt = (id) => { const s = data.byId.get(id); return { name: s.name, location: { latLng: { latitude: s.at[0], longitude: s.at[1] } } }; };
    // Next to another ride, any subway station a short walk away will do. Otherwise keep to Google's station:
    // walking times from where someone is, or lives, would give the place away.
    const around = (station, walk, stop) => {
      const at = stop && [stop.location.latLng.latitude, stop.location.latLng.longitude];
      const others = at ? data.stations.filter((s) => !/path|lightrail/.test(s.feeds) && !isAvoided(s.name)).map((s) => [s.id, Math.round(120 + metersBetween(at, s.at))]).filter(([, seconds]) => seconds < 600) : [];
      return new Map([...others, [station.id, stop ? walk : 0]]);
    };
    const from = around(matches[start].from, walkOn, before && before.t.stopDetails.arrivalStop);
    const to = around(matches[end].to, walkOff, after && after.t.stopDetails.departureStop);
    let ready = before ? Date.parse(before.t.stopDetails.arrivalTime) / 1000 + 60 : (departAt || Date.now()) / 1000 + walkOn;
    const beforeMatch = before && matches[parts.indexOf(before)];
    const early = new Map(); // subway station -> the earlier PATH stop to get off at for it
    if (beforeMatch && beforeMatch.from.feeds.includes("path")) {
      const calls = (await pathCalls(before, beforeMatch, data).catch(() => [])).slice(0, -1);
      const end = ready;
      if (calls.length) ready = calls[0].at + 60;
      for (const [id, walk] of from) from.set(id, Math.round(walk + end - ready));
      for (const call of calls) {
        const stop = stopAt(call.id);
        if (isAvoided(stop.name)) continue;
        for (const [id, walk] of around({ id: "" }, 0, stop)) {
          const wait = Math.round(walk + call.at + 60 - ready);
          if (id && wait < (from.get(id) ?? Infinity)) { from.set(id, wait); early.set(id, { call, stop, walk, skipped: calls.length - calls.indexOf(call) }); }
        }
      }
    }
    const list = (places) => [...places].slice(0, 40).map(([id, walk]) => `${id}.${walk}`).join();
    const without = Object.keys(data.lines).filter((l) => isLeftOut(data.lines[l][0]));
    const res = await fetch(`api/express?from=${list(from)}&to=${list(to)}&at=${Math.round(ready)}${without.length ? `&without=${without}` : ""}`);
    if (!res.ok) return null;
    const { rides } = await res.json();
    if (!rides) return null;

    const redone = rides.flatMap((r, i) => {
      const [nameShort, color, textColor] = data.lines[r.line];
      const ride = { type: "transit", via: (r.via || []).map((id) => data.byId.get(id)).filter(Boolean).map((s) => s.at), t: {
        stopDetails: { departureStop: stopAt(r.from), arrivalStop: stopAt(r.to), departureTime: new Date(r.leave * 1000).toISOString(), arrivalTime: new Date(r.arrive * 1000).toISOString() },
        headsign: (data.byId.get(r.ends) || {}).name, stopCount: r.stops,
        transitLine: { nameShort, color, textColor, agencies: [{ name: "MTA New York City Transit" }], vehicle: { type: "SUBWAY" } },
      } };
      return i && rides[i - 1].to !== r.from ? [{ type: "walk", seconds: 180 }, ride] : [ride];
    });
    const last = rides.at(-1);
    const off = after ? to.get(last.to) : walkOff;
    let lead = parts.slice(0, walkOn ? start - 1 : start);
    let walkThere = before ? from.get(rides[0].from) - (Date.parse(before.t.stopDetails.arrivalTime) / 1000 + 60 - ready) : walkOn;
    const sooner = early.get(rides[0].from);
    if (sooner) {
      const { departureStop, departureTime } = before.t.stopDetails;
      const { departureTime: leaving } = before.t.localizedValues || {};
      const t = { ...before.t, stopCount: before.t.stopCount && before.t.stopCount - sooner.skipped, localizedValues: { departureTime: leaving }, stopDetails: { departureStop, departureTime, arrivalStop: sooner.stop, arrivalTime: new Date(sooner.call.at * 1000).toISOString() } };
      lead = lead.map((p) => (p === before ? { ...p, t } : p));
      walkThere = sooner.walk;
    }
    return {
      parts: [...lead, { type: "walk", seconds: walkThere }, ...redone, { type: "walk", seconds: off }],
      next: after && after.t.stopDetails.departureStop,
      arrive: last.arrive + off,
    };
  }

  async function refreshTrip() {
    const current = trip;
    if (!current) return;
    try {
      const data = await loadStations();
      const rides = current.rides.map((r) => ({ ...r, match: identify(r.t, data) })).filter((r) => r.match);
      if (!rides.length) return;
      const live = await fetchLive(rides.map((r) => r.match.from), true);
      if (current !== trip) return;
      for (const { times, slot, readyAt, first, match } of rides) {
        const ready = Math.max(readyAt(), Date.now()) / 1000 - 60;
        const all = live.departures[match.from.id].filter((d) => match.runs(d.line) && d.calls.includes(match.to.id));
        const trains = all.filter((d) => d.at >= ready).slice(0, 3);
        const before = all.findLast((d) => d.at < ready && d.at * 1000 >= readyAt(true)); // the last one before those, for someone who hurries
        times.replaceChildren();
        if (trains.length) {
          const label = trains[0].scheduled ? "Timetable" : "Live";
          times.append(el("div", { className: label.toLowerCase(), textContent: `${label}: ${first ? `next in ${inMinutes(trains)}` : trains.map((d) => clock(d.at)).join(", ")}` }));
        }
        if (before) times.append(el("div", { className: "sub before", textContent: `One before: ${first ? `in ${inMinutes([before])}` : clock(before.at)}, if you hurry` }));
        const concerns = (a) => a.lines.some(match.runs) && matters(a, [match.from, match.to]);
        drawKeepingOpen(slot, live.alerts.filter(concerns).sort(byUrgency).slice(0, 3).map((a) => alertBox(a, data.lines)));
      }
    } catch { /* the planned times are still on screen */ }
  }

  // rides: [{ t: Google's transit details, times, slot: elements for the next trains and the alerts, readyAt: (isHurrying) => when you can board, first }]
  function followTrip(rides) {
    trip = rides && { rides };
    refreshTrip();
  }

  const isShown = (node) => node && node.isConnected && node.offsetParent !== null;
  function refresh() {
    if (document.visibilityState !== "visible") return;
    if (isShown(board)) refreshBoard();
    if (trip && isShown(trip.rides[0] && trip.rides[0].slot)) refreshTrip();
  }
  setInterval(refresh, REFRESH_MS);
  document.addEventListener("visibilitychange", refresh);

  const kit = { el, pill, clock, metersBetween, signText, loadStations, busStopsAround, fetchLive, fetchTimetable, identify, rideName, roughTimes };
  return { openBoard, followTrip, quickerSubway, kit, headTo: (place) => { heading = place; } };
})();
