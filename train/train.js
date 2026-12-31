/* Train Home — find the quickest way home, by train or by car, using the Google Routes API. */
(() => {
  "use strict";

  const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
  const TIMES_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
  const FIELD_MASK = [
    "routes.duration",
    "routes.localizedValues",
    "routes.polyline.encodedPolyline",
    "routes.legs.startLocation",
    "routes.legs.endLocation",
    "routes.legs.steps.travelMode",
    "routes.legs.steps.staticDuration",
    "routes.legs.steps.transitDetails",
  ].join(",");
  const VEHICLE_ICONS = {
    SUBWAY: "🚇", METRO_RAIL: "🚇", HEAVY_RAIL: "🚆", COMMUTER_TRAIN: "🚆", RAIL: "🚆",
    HIGH_SPEED_TRAIN: "🚄", LONG_DISTANCE_TRAIN: "🚆", MONORAIL: "🚝", TRAM: "🚊",
    BUS: "🚌", INTERCITY_BUS: "🚌", TROLLEYBUS: "🚎", FERRY: "⛴️",
  };

  // ---- Element refs ----
  const $ = (sel) => document.querySelector(sel);
  const setupEl = $("#setup");
  const setupForm = $("#setupForm");
  const homeInput = $("#homeInput");
  const keyInput = $("#keyInput");
  const cancelSetup = $("#cancelSetup");
  const setupNote = $("#setupNote");
  const finderEl = $("#finder");
  const searchForm = $("#searchForm");
  const fromInput = $("#fromInput");
  const trainsOnly = $("#trainsOnly");
  const leaveNow = $("#leaveNow");
  const leaveLater = $("#leaveLater");
  const leaveInput = $("#leaveInput");
  const goBtn = $("#goBtn");
  const optionsEl = $("#options");
  const toHome = $("#toHome");
  const toUsual = $("#toUsual");
  const usualPicker = $("#usualPicker");
  const statusEl = $("#status");
  const resultsEl = $("#results");
  const bestEl = $("#best");
  const mapEl = $("#map");
  const othersWrap = $("#othersWrap");
  const othersEl = $("#others");
  const moreWays = $("#moreWays");
  const laterTrips = $("#laterTrips");
  const prefsEl = $("#prefs");
  const prefsForm = $("#prefsForm");
  const basePrefs = $("#basePrefs");
  const placesEl = $("#places");
  const prefsStatus = $("#prefsStatus");
  const savePrefs = $("#savePrefs");
  const homeTab = $("#homeTab");
  const placesTab = $("#placesTab");
  const routesTab = $("#routesTab");
  const trainsTab = $("#trainsTab");
  const destinationsEl = $("#destinations");
  const destinationEdit = $("#destinationEdit");
  const destinationForm = $("#destinationForm");
  const destinationName = $("#destinationName");
  const destinationAddress = $("#destinationAddress");
  const destinationGroup = $("#destinationGroup");
  const destinationUsual = $("#destinationUsual");
  const removeDestination = $("#removeDestination");
  const studio = window.trainStudio;
  const near = window.trainNear;
  const drives = window.trainDrive;
  const saved = window.trainSaved;
  const hold = window.trainHold;
  const eras = window.trainEras;
  const stationMap = window.trainStationMap;
  const homeward = window.trainHomeward;
  const onRoute = window.trainOnRoute;
  const { rideName } = window.trainLive.kit;

  // ---- Settings (browser-only storage) ----
  const store = {
    get(k) { try { return localStorage.getItem("trainhome." + k) || ""; } catch { return ""; } },
    set(k, v) { try { localStorage.setItem("trainhome." + k, v); } catch { /* private mode */ } },
  };
  // Keep values in memory too, so the app still works when storage is blocked.
  const settings = { home: store.get("home"), key: store.get("key") };

  function readJson(k, fallback) {
    try { return JSON.parse(store.get(k)) || fallback; } catch { return fallback; }
  }

  // ---- Screens ----
  let hasResults = false;
  function showPanel(panel) {
    for (const p of [setupEl, finderEl, prefsEl, destinationEdit, studio.element, drives.element]) p.hidden = p !== panel;
    $(".tagline").hidden = panel !== setupEl;
    $("#editPrefs").hidden = panel !== finderEl;
    $("#looks").hidden = panel !== prefsEl;
    resultsEl.hidden = panel !== finderEl || !hasResults;
    if (!resultsEl.hidden) {
      fitLines();
      if (mapped && !mapEl.hidden) drawRoute(mapped); // the look may have changed
    }
    drawHeldBar();
  }

  function showSetup(editing) {
    homeInput.value = settings.home;
    keyInput.value = settings.key;
    cancelSetup.hidden = !editing;
    setupNote.textContent = "Got a setup link? Paste it into either box.";
    showPanel(setupEl);
  }

  const showFinder = () => showPanel(finderEl);

  setupForm.addEventListener("submit", (e) => {
    e.preventDefault();
    settings.home = homeInput.value.trim();
    settings.key = keyInput.value.trim();
    store.set("home", settings.home);
    store.set("key", settings.key);
    clearResults(); // they may be for the old address
    homeward.forget();
    showFinder();
    searchOnOpen();
  });
  cancelSetup.addEventListener("click", showFinder);
  $("#editSetup").addEventListener("click", () => showSetup(true));

  // ---- Setup links ----
  // The home address and key travel after the "#", which browsers never send to the web server.
  // They are only encoded, not encrypted: anyone with the link can read them.
  const SETUP_LINK = /#setup=([\w-]+)/;

  function makeSetupLink() {
    const bytes = new TextEncoder().encode(JSON.stringify({ home: settings.home, key: settings.key }));
    const code = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `${location.href.split("#")[0]}#setup=${code}`;
  }

  function readSetupLink(text) {
    const match = SETUP_LINK.exec(text);
    if (!match) return null;
    try {
      const raw = atob(match[1].replace(/-/g, "+").replace(/_/g, "/"));
      const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
      if (typeof data.home === "string" && typeof data.key === "string") return data;
    } catch { /* damaged link */ }
    return {};
  }

  // Fill in the form but leave saving to the person, so a link can't change their setup by itself.
  function applySetupLink(text) {
    const data = readSetupLink(text);
    if (!data) return;
    const ok = Boolean(data.home && data.key);
    homeInput.value = ok ? data.home : settings.home;
    keyInput.value = ok ? data.key : settings.key;
    setupNote.textContent = ok
      ? "Filled in from your setup link. Check the address, then tap Save."
      : "That setup link is incomplete. Ask for it to be sent again.";
  }

  for (const input of [homeInput, keyInput]) input.addEventListener("input", () => applySetupLink(input.value));

  function openSetupLink() {
    if (!SETUP_LINK.test(location.hash)) return false;
    const link = location.hash;
    history.replaceState(null, "", location.href.split("#")[0]); // don't leave the key in the address bar
    showSetup(Boolean(settings.home && settings.key));
    applySetupLink(link);
    return true;
  }
  window.addEventListener("hashchange", openSetupLink);

  $("#shareSetup").addEventListener("click", async () => {
    const url = makeSetupLink();
    const warning = "This link contains your home address and key. Send it only to someone you trust.";
    setStatus(warning);
    try {
      if (navigator.share) {
        await navigator.share({ title: "Train Home setup", url });
      } else {
        await navigator.clipboard.writeText(url);
        setStatus(`Link copied. ${warning}`);
      }
    } catch (err) {
      if (err.name !== "AbortError") window.prompt("Copy this link:", url);
    }
  });

  // ---- Helpers ----
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    for (const c of children) if (c != null) node.append(c);
    return node;
  }

  const secs = (d) => parseInt(String(d || "0").replace("s", ""), 10) || 0;
  const mins = (s) => Math.max(1, Math.round(s / 60));
  const HOUR = 3600000;
  const fmtSpan = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}`; };
  // Times are shown as the clock reads where that station is.
  const fmtTime = (date, timeZone) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone });

  // "Sun " or "Mon, Jan 4 " before times that could be mistaken for today's, otherwise nothing.
  function fmtDay(date, timeZone) {
    const day = (d) => d.toLocaleDateString([], { timeZone });
    if (day(date) === day(new Date()) || date - Date.now() < 12 * HOUR) return "";
    const soon = date - Date.now() < 6 * 24 * HOUR;
    return `${date.toLocaleDateString([], { weekday: "short", timeZone, ...(!soon && { month: "short", day: "numeric" }) })} `;
  }
  const fmtWhen = (date, timeZone) => fmtDay(date, timeZone) + fmtTime(date, timeZone);

  // "6:43 → 7:55 AM" when both share AM/PM, otherwise both in full unless it should be short.
  function fmtRange({ leaveBy, arriveBy, leaveZone, arriveZone }, isShort) {
    const a = fmtWhen(leaveBy, leaveZone);
    const b = fmtDay(arriveBy, arriveZone) === fmtDay(leaveBy, leaveZone) ? fmtTime(arriveBy, arriveZone) : fmtWhen(arriveBy, arriveZone);
    const suffix = /\s*[AP]M$/i;
    const same = suffix.test(a) && suffix.test(b) && (isShort || a.match(suffix)[0] === b.match(suffix)[0]);
    return `${same ? a.replace(suffix, "") : a} → ${b}`;
  }

  function setStatus(msg, isError) {
    statusEl.textContent = msg;
    if (/no service/i.test(msg)) statusEl.append(eras.song("Blank Space", "span"));
    statusEl.classList.toggle("error", !!isError);
  }

  const getPosition = () => getFix().then(({ latitude, longitude }) => ({ latitude, longitude }));
  function getFix() { // with its accuracy, in meters
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("Location isn't available in this browser — type a starting point instead."));
      navigator.geolocation.getCurrentPosition(
        ({ coords: { latitude, longitude, accuracy }, timestamp }) => resolve({ latitude, longitude, accuracy, time: timestamp || Date.now() }),
        () => reject(Object.assign(new Error("Couldn't get your location — allow location access or type a starting point."), { noLocation: true })),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
      );
    });
  }

  // ---- Routes API ----
  const RAIL = ["RAIL"];
  const BUS = ["BUS"];

  const endsAt = new Map(); // address -> where Google's routes to it end
  // modes: the kinds of transport to favour, or null for all of them.
  async function fetchRoutes(origin, destination = { address: settings.home }, departAt = null, modes = trainsOnly.checked ? RAIL : null, arriveAt = null) {
    const body = {
      origin,
      destination,
      travelMode: "TRANSIT",
      computeAlternativeRoutes: true,
      transitPreferences: modes ? { allowedTravelModes: modes } : {},
    };
    if (departAt) body.departureTime = departAt.toISOString();
    if (arriveAt) body.arrivalTime = arriveAt.toISOString();
    const routes = await callRoutes(body, FIELD_MASK);
    const { endLocation } = (routes[0] && routes[0].legs && routes[0].legs.at(-1)) || {};
    if (destination.address && endLocation) endsAt.set(destination.address, endLocation.latLng);
    return routes;
  }

  // ---- Without service ----
  const GOOGLE_LIMIT_MS = 15000;
  const LOST_MS = 30000;
  let lostAt = 0; // when Google last couldn't be reached
  const isOffline = () => navigator.onLine === false;
  const isLost = (err) => Boolean(err.noService) || isOffline() || (err.name === "TypeError" && /fetch|load failed|network/i.test(err.message));
  function loseService() {
    lostAt = Date.now();
    return Object.assign(new Error("No service right now. Try again when you're back online."), { noService: true });
  }

  async function askGoogle(url, body, fieldMask) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout ? AbortSignal.timeout(GOOGLE_LIMIT_MS) : undefined,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": settings.key,
        "X-Goog-FieldMask": fieldMask,
      },
      body: JSON.stringify(body),
    }).catch(() => { throw loseService(); });
    const data = await res.json().catch(() => { if (res.ok) throw loseService(); return {}; });
    lostAt = 0;
    if (!res.ok) {
      const { error } = [data].flat()[0] || {};
      throw new Error((error && error.message) || `Google returned HTTP ${res.status}.`);
    }
    return data;
  }
  const callRoutes = async (body, fieldMask) => (await askGoogle(ROUTES_URL, body, fieldMask)).routes || [];

  // ---- By car, with the traffic at the chosen time ----
  const inTraffic = (routingPreference) => ({ travelMode: "DRIVE", routingPreference, ...(chosenTime() && { departureTime: chosenTime().toISOString() }) });

  // Seconds to each of a few places near [lat, lng], or null where there's no way. how: the kind of travel, and when.
  async function timesTo(from, places, how, modifiers = {}) {
    const point = ([latitude, longitude]) => ({ waypoint: { location: { latLng: { latitude, longitude } } } });
    const found = await askGoogle(TIMES_URL, { origins: [{ ...point(from), ...modifiers }], destinations: places.map(point), ...how }, "destinationIndex,duration,condition");
    const times = places.map(() => null);
    for (const { destinationIndex = 0, duration, condition } of found) if (condition === "ROUTE_EXISTS") times[destinationIndex] = secs(duration);
    return times;
  }
  const driveTimes = (from, places) => timesTo(from, places, inTraffic("TRAFFIC_AWARE"), drives.modifiers());
  // With the walks and changes. As for a trip, buses are included for the places no train goes to.
  async function rideTimes(from, places) {
    const by = (modes) => ({ travelMode: "TRANSIT", transitPreferences: modes ? { allowedTravelModes: modes } : {}, ...(chosenTime() && { departureTime: chosenTime().toISOString() }) });
    const times = await timesTo(from, places, by(trainsOnly.checked ? RAIL : null));
    const missing = places.filter((_, i) => !times[i]);
    if (!trainsOnly.checked || !missing.length) return times;
    const others = await timesTo(from, missing, by(null)).catch(() => []);
    return times.map((t) => t || others.shift() || null);
  }

  // Beyond this a trip is a journey: worth every kind of transport, ticket links, and a day on each time.
  const LONG_TRIP_METERS = 100000;
  const LONG_RIDE_METERS = 60000;
  const placeOf = (stop) => stop && stop.location && stop.location.latLng;
  const distanceApart = (a, b) => (placeOf(a) && placeOf(b) ? metersBetween(placeOf(a), placeOf(b)) : 0);

  // Turn a raw route into a trip: walking legs merged, with leave-by / arrive-by times.
  // Several routes make one trip when they are travelled one after the other.
  function toTrip(...routes) {
    const legs = routes.flatMap((r) => r.legs || []);
    const steps = legs.flatMap((l) => l.steps || []);
    const parts = [];
    for (const s of steps) {
      if (s.transitDetails) {
        parts.push({ type: "transit", t: s.transitDetails });
      } else if (s.drive) {
        parts.push({ type: "drive", ...s.drive });
      } else {
        const last = parts[parts.length - 1];
        if (last && last.type === "walk") last.seconds += secs(s.staticDuration);
        else parts.push({ type: "walk", seconds: secs(s.staticDuration) });
      }
    }
    const rides = parts.filter((p) => p.type === "transit");
    if (!rides.length) return null; // walking-only route: not a train

    const total = (list) => list.reduce((sum, p) => sum + p.seconds, 0);
    const lead = total(parts.slice(0, parts.indexOf(rides[0])));
    const tail = total(parts.slice(parts.indexOf(rides[rides.length - 1]) + 1));
    const [first, last] = [rides[0].t, rides[rides.length - 1].t];
    const firstDep = new Date(first.stopDetails.departureTime);
    const lastArr = new Date(last.stopDetails.arrivalTime);
    const zone = (t, which) => (((t.localizedValues || {})[which] || {}).timeZone) || undefined;
    const fare = routes.length === 1 && routes[0].localizedValues && routes[0].localizedValues.transitFare;
    return {
      lines: routes.map((r) => r.polyline && r.polyline.encodedPolyline).filter(Boolean),
      parts,
      rides,
      leaveBy: new Date(firstDep.getTime() - lead * 1000),
      arriveBy: new Date(lastArr.getTime() + tail * 1000),
      leaveZone: zone(first, "departureTime"),
      arriveZone: zone(last, "arrivalTime"),
      start: legs[0].startLocation && legs[0].startLocation.latLng,
      end: legs.at(-1).endLocation && legs.at(-1).endLocation.latLng,
      isLong: distanceApart(first.stopDetails.departureStop, last.stopDetails.arrivalStop) > LONG_TRIP_METERS,
      fare: fare && fare.text,
    };
  }

  // ---- On foot, when it's close ----
  const WALKABLE_METERS = 3200;
  const SHORT_WALK = 20 * 60; // seconds
  const WALK_FIELDS = ["duration", "distanceMeters", "warnings", "polyline.encodedPolyline", "legs.steps.distanceMeters", "legs.steps.navigationInstruction.instructions"].map((f) => `routes.${f}`).join(",");
  // The walk as a trip without rides, or null when it's too far or there's no way. start, end: roughly where it begins and ends.
  async function walkThere(origin, destination, { start, end }) {
    if (!start || !end || metersBetween(start, end) > WALKABLE_METERS) return null;
    const [route] = await callRoutes({ origin, destination, travelMode: "WALK" }, WALK_FIELDS).catch(() => []);
    if (!route || !route.duration) return null;
    const seconds = secs(route.duration);
    const leaveBy = chosenTime() || new Date();
    const turns = (route.legs || []).flatMap((l) => l.steps || []).map((s) => ({ text: ((s.navigationInstruction || {}).instructions || "").replace(/\n+/g, ". "), meters: s.distanceMeters || 0 })).filter((t) => t.text);
    const line = (route.polyline || {}).encodedPolyline;
    return {
      isWalk: true, meters: route.distanceMeters || 0, turns, warning: (route.warnings || []).join(" "), rides: [], parts: [{ type: "walk", seconds }], lines: line ? [line] : [],
      leaveBy, arriveBy: new Date(leaveBy.getTime() + seconds * 1000),
    };
  }
  const fmtDistance = (meters) => (meters < 160 ? `${Math.max(1, Math.round(meters / 15.24)) * 50} ft` : `${(meters / 1609.344).toFixed(1)} mi`);

  // A walk comes first when it's short and about as quick as the best ride, or quicker than all of them.
  function withWalk(trips, walk) {
    if (!walk) return trips;
    const [best, ...rest] = trips;
    const spare = walk.parts[0].seconds <= SHORT_WALK ? 5 * 60000 : 0;
    const isFirst = !best || (!(best.custom && best.custom.first) && trips.every((t) => walk.arriveBy - t.arriveBy <= spare));
    return isFirst ? [walk, ...trips] : [best, walk, ...rest];
  }

  // ---- Preferences ----
  const PREF_FIELDS = [
    ["stations", "Preferred stations", "Exchange Place, Hoboken"],
    ["avoidStations", "Stations not preferred", "33rd Street"],
    ["lines", "Preferred trains", "PATH, J"],
    ["avoidLines", "Trains not preferred", "G"],
  ];
  const NEAR_METERS = 800;
  const FAR_METERS = 200000;
  let prefs = readJson("prefs", { base: {}, places: [] });
  const knownStops = readJson("stops", {}); // station name -> [lat, lng], from earlier results

  function simplify(text) {
    return String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\bwtc\b/g, "world trade center").replace(/\bmartin luther king( jr)?\b/g, "mlk")
      .replace(/(\d+)(st|nd|rd|th)\b/g, "$1")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\bstreet\b/g, "st").replace(/\bavenue\b/g, "ave").replace(/\bsquare\b/g, "sq")
      .replace(/\b(stations?|trains?|lines?|the)\b/g, " ")
      .replace(/ +/g, " ").trim();
  }
  const simplifyStation = (text) => simplify(text).replace(/\bpath\b/g, " ").replace(/ +/g, " ").trim();
  const hasWords = (text, words) => ` ${text} `.includes(` ${words} `);
  const splitList = (text) => String(text || "").split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

  function stationMatches(stopName, wanted) {
    const w = simplifyStation(wanted);
    return Boolean(w) && hasWords(simplifyStation(stopName), w);
  }

  function lineMatches(t, wanted) {
    const w = simplify(wanted);
    const line = t.transitLine || {};
    if (!w) return false;
    if (simplify(line.nameShort) === w || simplify(rideName(t)) === w) return true;
    // Short names like "A" or "1" must match exactly; longer ones may be part of the full name.
    return w.length > 2 && [line.nameShort, line.name, ...(line.agencies || []).map((a) => a.name)].some((n) => hasWords(simplify(n), w));
  }

  const tripStops = (trip) => trip.rides.flatMap(({ t }) => [t.stopDetails.departureStop, t.stopDetails.arrivalStop]).filter(Boolean);
  const usesStation = (trip, list) => list.some((w) => tripStops(trip).some((s) => stationMatches(s.name, w)));
  const usesLine = (trip, list) => list.some((w) => trip.rides.some((r) => lineMatches(r.t, w)));

  function metersBetween(a, b) {
    const rad = Math.PI / 180;
    const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
    const y = (b.latitude - a.latitude) * rad;
    return Math.hypot(x, y) * 6371000;
  }

  // The nearest saved place's boxes win; any it leaves blank come from "Everywhere".
  function prefsNear(position) {
    let place = null;
    let nearest = NEAR_METERS;
    for (const p of position ? prefs.places : []) {
      const d = metersBetween(position, p);
      if (d <= nearest) { place = p; nearest = d; }
    }
    const active = { source: place, place: place && place.name, any: false, spots: [] };
    for (const [field] of PREF_FIELDS) {
      active[field] = splitList((place && place[field]) || prefs.base[field]);
      if (active[field].length) active.any = true;
    }
    return active;
  }

  // Whether a trip stays clear of everything marked not preferred, and whether it has all the rest too.
  const avoids = (trip, p) => !usesStation(trip, p.avoidStations) && !usesLine(trip, p.avoidLines);
  const fits = (trip, p) => avoids(trip, p) && (!p.stations.length || p.stations.some((s) => usesPreferred(trip, s, p))) && (!p.lines.length || usesLine(trip, p.lines));

  // A trip that starts right next to a preferred station will do as well: at World Trade Center, that's the 4 from Fulton St.
  const NEXT_DOOR_METERS = 500;
  function usesPreferred(trip, name, p) {
    const spot = p.spots.find((s) => s.name === name);
    const [at, boarding] = [spot && placeOf(spot.stop), placeOf(trip.rides[0].t.stopDetails.departureStop)];
    return usesStation(trip, [name]) || Boolean(at && boarding && metersBetween(at, boarding) < NEXT_DOOR_METERS);
  }

  // 0 fits everything. What to avoid counts most, then using more of the preferred stations, then preferred trains.
  const AVOIDED = 10;
  const TOO_LATE = 100;
  function misfit(trip, p) {
    const missed = p.stations.filter((s) => !usesPreferred(trip, s, p)).length;
    const without = p.lines.filter((l) => !usesLine(trip, [l])).length;
    return (avoids(trip, p) ? 0 : AVOIDED) + (missed ? (4 * missed) / p.stations.length : 0) + (without ? without / p.lines.length : 0);
  }

  // Preferences choose between trips that arrive around the same time, not one that takes far longer.
  function ranker(trips, p) {
    const quickest = trips.reduce((a, b) => (b.arriveBy < a.arriveBy ? b : a));
    const limit = quickest.arriveBy.getTime() + Math.max(45 * 60000, (quickest.arriveBy - quickest.leaveBy) / 2);
    return (trip) => (trip.custom && trip.custom.first ? -1 : trip.arriveBy > limit ? TOO_LATE : misfit(trip, p));
  }

  function rememberStops(trips) {
    for (const s of trips.flatMap(tripStops)) {
      const at = s.location && s.location.latLng;
      if (at) knownStops[s.name] = [at.latitude, at.longitude];
    }
    for (const name of Object.keys(knownStops).slice(0, -300)) delete knownStops[name];
    store.set("stops", JSON.stringify(knownStops));
  }

  // ---- Trips through a station ----
  const toPoint = ([latitude, longitude]) => ({ latitude, longitude });
  // The middle of the Hudson, from the Tappan Zee Bridge down to the harbor
  const HUDSON = [[41.07, -73.88], [40.95, -73.91], [40.85, -73.953], [40.8, -73.983], [40.76, -74.011], [40.74, -74.019], [40.71, -74.026], [40.69, -74.035], [40.65, -74.06]];
  function sideOfHudson({ latitude, longitude }) {
    const i = HUDSON.findIndex(([lat]) => lat <= latitude);
    if (i < 1) return latitude < 40.65 && longitude > -74.045 ? "east" : ""; // Brooklyn, or too far to tell
    const [[north, a], [south, b]] = [HUDSON[i - 1], HUDSON[i]];
    return longitude < b + ((a - b) * (latitude - south)) / (north - south) ? "west" : "east";
  }
  function isOutOfTheWay(at, { start, end }) {
    if (!start || !end) return false;
    const [from, there, to] = [start, at, end].map(sideOfHudson);
    const isAcross = Boolean(from && there) && from === to && there !== from; // over the river and back
    return isAcross || metersBetween(start, at) + metersBetween(at, end) > metersBetween(start, end) * 1.3 + 1000;
  }

  // Where a station someone named is: { name, stop }, or null when it would be a detour.
  // ends: where the trip starts and ends, which also tells apart stations with the same name.
  async function findSpot(name, ends) {
    const data = await window.trainLive.kit.loadStations().catch(() => ({ stations: [] }));
    const all = [...Object.entries(knownStops), ...data.stations.map((s) => [s.name, s.at])].filter(([known]) => stationMatches(known, name));
    const exact = all.filter(([known]) => simplifyStation(known) === simplifyStation(name));
    const places = (exact.length ? exact : all).map(([, at]) => toPoint(at));
    if (!places.length) return { name, stop: { address: /station/i.test(name) ? name : `${name} station` } };
    const extra = (at) => (ends.start && ends.end ? metersBetween(ends.start, at) + metersBetween(at, ends.end) : 0);
    const at = places.reduce((a, b) => (extra(b) < extra(a) ? b : a));
    return isOutOfTheWay(at, ends) ? null : { name, stop: { location: { latLng: at } } };
  }

  // For a trip that uses a station to avoid: the two closest others on the same line.
  async function spotsInstead(trip, p, ends) {
    const { loadStations, identify } = window.trainLive.kit;
    const data = await loadStations().catch(() => null);
    const spots = [];
    for (const { t } of data ? trip.rides : []) {
      const match = identify(t, data);
      for (const [stop, station] of match ? [[t.stopDetails.departureStop, match.from], [t.stopDetails.arrivalStop, match.to]] : []) {
        if (!p.avoidStations.some((w) => stationMatches(stop.name, w))) continue;
        const away = (s) => metersBetween(toPoint(s.at), toPoint(station.at));
        const others = data.stations.filter((s) => s !== station && s.lines.some(match.runs) && !p.avoidStations.some((w) => stationMatches(s.name, w)) && !isOutOfTheWay(toPoint(s.at), ends));
        for (const s of others.sort((a, b) => away(a) - away(b)).slice(0, 2)) {
          if (!spots.some((x) => x.name === s.name)) spots.push({ name: s.name, stop: { location: { latLng: toPoint(s.at) } } });
        }
      }
    }
    return spots;
  }

  // Whether the way onward comes back past where the trip began, as from Grove Street to Journal Square and then New York.
  function comesBack(first, onward) {
    const trip = toTrip(first);
    const began = trip && placeOf(trip.rides[0].t.stopDetails.departureStop);
    const { encodedPolyline } = onward.polyline || {};
    if (!began || !encodedPolyline) return false;
    const { lineOf, decode, distanceTo } = window.trainRoads;
    return distanceTo(lineOf(decode(encodedPolyline)), [began.latitude, began.longitude]) < NEXT_DOOR_METERS / 2;
  }

  // Google can't route trains through a chosen station, so join two trips: to the station, then onward.
  async function tripsThrough(origin, spot, destination, p) {
    const { name, stop } = spot;
    const now = (chosenTime() || new Date()).getTime();
    const firsts = (await fetchRoutes(origin, stop, chosenTime())).map((r) => {
      const trip = toTrip(r);
      return { r, isAvoided: Boolean(trip) && !avoids(trip, p), arrives: trip ? trip.arriveBy.getTime() : now + secs(r.duration) * 1000 }; // no trip: close enough to walk
    });
    const [first] = firsts.sort((a, b) => a.isAvoided - b.isAvoided || a.arrives - b.arrives);
    if (!first) return [];
    const onward = await fetchRoutes(stop, destination, new Date(Math.max(first.arrives, now + 60000)));
    const ahead = onward.filter((r) => !comesBack(first.r, r));
    spot.isBehind = onward.length > 0 && !ahead.length;
    return ahead.map((r) => toTrip(first.r, r)).filter((t) => t && usesStation(t, [name]));
  }

  const tripId = (t) => t.rides.map((r) => `${simplify((r.t.transitLine || {}).nameShort)}@${r.t.stopDetails.departureTime}`).join();

  // The preferences that make sense for this trip, with where the preferred stations are.
  async function prefsForTrip(position, trips, isHome) {
    const p = prefsNear(position);
    const { arrivalStop } = trips[0].rides.at(-1).t.stopDetails;
    p.ends = { start: position, end: placeOf(arrivalStop) };
    p.spots = trips.some((t) => t.isLong) ? [] : (await Promise.all(p.stations.map((s) => findSpot(s, p.ends)))).filter(Boolean);
    p.hopedFor = p.lines; // Google may leave out one that goes there too
    if (!isHome && !trips.some((t) => usesLine(t, p.lines))) p.lines = [];
    keepSpots(p, p.spots);
    return p;
  }
  function keepSpots(p, spots) {
    p.spots = spots;
    p.stations = spots.map((s) => s.name);
    p.any = PREF_FIELDS.some(([field]) => p[field].length);
  }

  // The two closest stations to where a trip starts with a train that isn't among those not preferred.
  const NEARBY_METERS = 1200;
  async function stationsNear({ ends, avoidLines, avoidStations }) {
    const data = await window.trainLive.kit.loadStations().catch(() => ({ stations: [] }));
    const away = (s) => (ends.start ? metersBetween(ends.start, toPoint(s.at)) : Infinity);
    const isFine = (s) => s.lines.some((l) => !avoidLines.some((w) => simplify(w) === simplify(data.lines[l][0]))) && !avoidStations.some((w) => stationMatches(s.name, w));
    return data.stations.filter((s) => away(s) < NEARBY_METERS && isFine(s)).sort((a, b) => away(a) - away(b)).slice(0, 2).map((s) => ({ name: s.name, stop: { location: { latLng: toPoint(s.at) } } }));
  }

  // The same ways there with other trains: without those not preferred, and on the preferred ones that run between the same stations.
  async function swapTrains(trips, origin, destination, p) {
    if (!p.avoidLines.length && !p.hopedFor.length) return trips;
    const best = [...trips].sort((a, b) => a.arriveBy - b.arriveBy).slice(0, 3);
    const isUnwanted = (t) => p.avoidLines.some((l) => lineMatches(t, l));
    const wanted = p.hopedFor.filter((l) => !trips.some((t) => avoids(t, p) && usesLine(t, [l])));
    const unwanted = best.filter((t) => t.rides.some((r) => isUnwanted(r.t)));
    const found = (await Promise.all([
      ...unwanted.map((t) => redoSubway(t, destination, p, true).catch(() => null)),
      ...(wanted.length ? best.map((t) => studio.onTrains(t, (name) => wanted.some((l) => simplify(l) === simplify(name)), { origin, destination }).catch(() => null)) : []),
    ])).filter((t) => t && avoids(t, p));
    // Another way altogether: from another station close by, or a bus in place of the PATH or the light rail.
    if (unwanted.length && ![...trips, ...found].some((t) => avoids(t, p))) {
      const others = await Promise.all([
        ...(await stationsNear(p)).map((spot) => tripsThrough(origin, spot, destination, p).catch(() => [])),
        ...[null, BUS, ["BUS", "SUBWAY", "TRAIN"]].map((modes) => fetchRoutes(origin, destination, chosenTime(), modes).then((routes) => routes.map((r) => toTrip(r)), () => [])),
      ]);
      found.push(...others.flat().filter((t) => t && avoids(t, p)));
    }
    const all = uniqueTrips([...trips, ...found]);
    if (!p.lines.length && all.some((t) => usesLine(t, p.hopedFor))) p.lines = p.hopedFor;
    p.any = PREF_FIELDS.some(([field]) => p[field].length);
    return all;
  }

  // Look for trips that suit the preferences better when Google's own don't.
  async function addPreferredTrips(trips, origin, destination, p) {
    if (trips.some((t) => t.isLong)) return trips;
    trips = await swapTrains(trips, origin, destination, p);
    if (!p.any) return trips;
    const rank = ranker(trips, p);
    const good = trips.filter((t) => rank(t) < AVOIDED);
    const missing = p.spots.filter((s) => !good.some((t) => usesPreferred(t, s.name, p)));
    const instead = good.length ? [] : await spotsInstead(trips.reduce((a, b) => (b.arriveBy < a.arriveBy ? b : a)), p, p.ends);
    const found = await Promise.all([...missing, ...instead].slice(0, 3).map((spot) => tripsThrough(origin, spot, destination, p).catch(() => [])));
    keepSpots(p, p.spots.filter((s) => !s.isBehind));
    const best = Math.min(...trips.map(rank));
    const seen = new Set(trips.map(tripId));
    const extra = found.flatMap((list) => list.filter((t) => rank(t) < best).sort((a, b) => rank(a) - rank(b) || a.arriveBy - b.arriveBy).slice(0, 2)).filter((t) => {
      if (seen.has(tripId(t))) return false;
      seen.add(tripId(t));
      return true;
    });
    return trips.concat(extra);
  }

  // ---- Express shortcuts Google leaves out ----
  // The trip with its subway rides worked out again, or null. isSwap: along other tracks, so the line on the map changes too.
  async function redoSubway(trip, destination, p, isSwap) {
    if (trip.isLong) return null; // the long ride's departure decides when it arrives
    const plan = await window.trainLive.quickerSubway(trip.parts, chosenTime(), {
      isAvoided: (name) => p.avoidStations.some((w) => stationMatches(name, w)),
      isLeftOut: (line) => p.avoidLines.some((l) => simplify(l) === simplify(line)),
    });
    if (!plan) return null;
    const redone = { legs: [{ steps: plan.parts.map((part) => (part.t ? { transitDetails: part.t } : { staticDuration: `${part.seconds}s` })) }] };
    const onward = plan.next ? await fetchRoutes({ location: plan.next.location }, destination, new Date(plan.arrive * 1000)) : [{}];
    const [best] = onward.map((r) => toTrip(redone, r)).filter(Boolean).sort((a, b) => avoids(b, p) - avoids(a, p) || a.arriveBy - b.arriveBy);
    if (!best) return null;
    const ends = ({ departureStop, arrivalStop }) => [departureStop, arrivalStop].map((stop) => Object.values(placeOf(stop)));
    const drawn = plan.parts.filter((part) => part.t).map(({ via, t }) => (via && via.length ? via : ends(t.stopDetails)));
    return { ...best, end: trip.end, lines: isSwap ? [...drawn, ...best.lines] : trip.lines, fare: trip.fare };
  }

  async function fasterTrip(trip, destination, p) {
    const best = await redoSubway(trip, destination, p);
    const saved = best ? Math.round((trip.arriveBy - best.arriveBy) / 60000) : 0;
    if (saved < 2 || misfit(best, p) > misfit(trip, p)) return null;
    const names = (t) => t.rides.map((r) => (r.t.transitLine || {}).nameShort);
    const added = [...new Set(names(best))].filter((n) => n && !names(trip).includes(n));
    return { ...best, tip: `${saved} min faster than Google's route${added.length ? `, using the ${added.join(" and ")}` : ""}.` };
  }

  async function fasterTrips(trips, destination, p) {
    const found = (await Promise.all(trips.slice(0, 3).map((t) => fasterTrip(t, destination, p).catch(() => null)))).filter(Boolean);
    return found.filter((t, i) => found.findIndex((other) => tripId(other) === tripId(t)) === i);
  }

  // Google often takes PATH toward 33rd Street, when the 2 or 3 near World Trade Center would be quicker.
  const WTC = "World Trade Center";
  async function tripsByWtc(trips, origin, destination, p) {
    if (p.avoidStations.some((w) => stationMatches(WTC, w))) return [];
    const isOnSubway = (t) => t.rides.some((r) => ((r.t.transitLine || {}).vehicle || {}).type === "SUBWAY" && !lineMatches(r.t, "PATH"));
    if (!trips.some((t) => !t.isLong && usesLine(t, ["PATH"]) && isOnSubway(t)) || trips.slice(0, 3).some((t) => usesStation(t, [WTC]))) return [];
    const spot = await findSpot(WTC, p.ends);
    const found = spot ? await tripsThrough(origin, spot, destination, p).catch(() => []) : [];
    const quicker = (await Promise.all(found.slice(0, 2).map((t) => fasterTrip(t, destination, p).catch(() => null)))).filter(Boolean);
    const soonest = Math.min(...trips.map((t) => t.arriveBy));
    const [best] = [...found, ...quicker].sort((a, b) => a.arriveBy - b.arriveBy);
    if (!best || best.arriveBy - soonest > 15 * 60000) return [];
    const saved = Math.round((soonest - best.arriveBy) / 60000);
    return [{ ...best, tip: saved >= 1 ? `${saved} min faster than Google's route, by going through ${WTC}.` : `This one goes through ${WTC}.` }];
  }

  function prefsNote(trips, p, goal) {
    const best = trips[0];
    if (!p.any && !best.custom) return "";
    const notes = [];
    if (p.place) notes.push(`Using your preferences for ${p.place}.`);
    if (best.custom) notes.push("This is one of your routes.");
    else if (!fits(best, p)) notes.push("No trip fits all your preferences right now, so this is the closest.");
    else if (p.avoidStations.length || p.avoidLines.length) notes.push(`Avoiding ${[...p.avoidStations, ...p.avoidLines.map((l) => `the ${l}`)].join(", ")}.`);
    const soonest = trips.reduce((a, b) => (b.arriveBy < a.arriveBy ? b : a));
    const sooner = Math.round((best.arriveBy - soonest.arriveBy) / 60000);
    if (sooner >= 1) notes.push(`Another option below gets ${goal.home ? "home" : "there"} ${sooner} min sooner.`);
    return notes.join(" ");
  }

  // ---- Preferences form ----
  function addPrefInputs(box, values) {
    for (const [field, label, example] of PREF_FIELDS) {
      box.append(el("label", {}, label, el("input", { type: "text", name: field, value: values[field] || "", placeholder: `e.g. ${example}`, autocomplete: "off" })));
    }
  }

  function readPrefInputs(box) {
    return Object.fromEntries(PREF_FIELDS.map(([field]) => [field, box.querySelector(`[name="${field}"]`).value.trim()]));
  }

  function addPlaceBox(place = {}) {
    const box = el("fieldset", {}, el("legend", { textContent: "When I start near" }));
    const name = el("input", { type: "text", name: "place", value: place.name || "", placeholder: "Address, with city and state", autocomplete: "off" });
    box.spot = place.name ? place : null;
    // A looked-up address must be looked up again if it changes; a saved location can be renamed freely.
    name.addEventListener("input", () => { if (box.spot && !box.spot.here) box.spot = null; });
    const here = el("button", { type: "button", className: "link", textContent: "Use where I am now" });
    here.addEventListener("click", async () => {
      setPrefsStatus("Finding your location…");
      try {
        box.spot = { ...(await getPosition()), here: true };
        if (!name.value.trim()) name.value = "This place";
        setPrefsStatus("Location saved for this place. You can rename it, for example to Work.");
      } catch (err) {
        setPrefsStatus(err.message, true);
      }
    });
    const remove = el("button", { type: "button", className: "link", textContent: "Remove" });
    remove.addEventListener("click", () => box.remove());
    box.append(el("label", {}, "Place", name), el("div", { className: "row" }, here, remove));
    addPrefInputs(box, place);
    placesEl.append(box);
    return name;
  }

  function setPrefsStatus(msg, isError) {
    prefsStatus.textContent = msg;
    prefsStatus.classList.toggle("error", !!isError);
  }

  // Train and car each have their own part. Both are saved together.
  function showPrefsFor(car) {
    $("#prefsTrain").ariaPressed = String(!car);
    $("#prefsCar").ariaPressed = String(car);
    $("#trainPrefs").hidden = car;
    $("#drivePrefs").hidden = !car;
  }
  function openPrefs() {
    showPrefsFor(byCar);
    eras.drawLooks($("#looks"));
    drives.drawPrefs();
    basePrefs.querySelectorAll("label").forEach((l) => l.remove());
    addPrefInputs(basePrefs, prefs.base);
    placesEl.replaceChildren();
    prefs.places.forEach(addPlaceBox);
    setPrefsStatus("");
    showPanel(prefsEl);
    window.scrollTo({ top: 0 });
  }
  $("#prefsTrain").addEventListener("click", () => showPrefsFor(false));
  $("#prefsCar").addEventListener("click", () => showPrefsFor(true));
  $("#editPrefs").addEventListener("click", openPrefs);
  $("#cancelPrefs").addEventListener("click", showFinder);
  $("#addPlace").addEventListener("click", () => addPlaceBox().focus());

  // Routes reports where it thinks an address is, which saves needing a separate geocoding service.
  async function locate(address) {
    const [route] = await callRoutes({ origin: { address }, destination: { address: settings.home }, travelMode: "DRIVE" }, "routes.legs.startLocation,routes.legs.endLocation");
    const leg = route && route.legs && route.legs[0];
    const at = leg && leg.startLocation && leg.startLocation.latLng;
    if (!at || (leg.endLocation && metersBetween(at, leg.endLocation.latLng) > FAR_METERS)) {
      throw new Error(`Couldn't find “${address}” near home. Try the full address with city and state.`);
    }
    return { latitude: at.latitude, longitude: at.longitude };
  }

  prefsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    savePrefs.disabled = true;
    setPrefsStatus("Saving…");
    try {
      const places = [];
      for (const box of placesEl.children) {
        const name = box.querySelector('[name="place"]').value.trim();
        if (!name) throw new Error("Give each starting place an address, or remove it.");
        const { latitude, longitude, here } = box.spot || (await locate(name));
        places.push({ name, latitude, longitude, here: Boolean(here), ...readPrefInputs(box) });
      }
      prefs = { base: readPrefInputs(basePrefs), places };
      store.set("prefs", JSON.stringify(prefs));
      drives.readPrefs();
      near.redraw();
      homeward.forget();
      showFinder();
      search();
    } catch (err) {
      showPrefsFor(false); // only starting places can go wrong
      setPrefsStatus(err.message || String(err), true);
    } finally {
      savePrefs.disabled = false;
    }
  });

  // ---- Marking a station or a train from the directions ----
  let startedNear = null; // the saved starting place whose preferences apply to the trips on screen
  let marking = { key: "" }; // what's being marked: its key, button and the slot its choices show in
  // What can be marked: the lists it's kept in, and whether a name in them means it.
  const STATIONS = { liked: "stations", disliked: "avoidStations", means: stationMatches, hint: "Preferred: trips that use this station come first. Not preferred: they come last." };
  const TRAINS = { liked: "lines", disliked: "avoidLines", means: (name, w) => simplify(name) === simplify(w), hint: "Preferred: trips with it come first. Not preferred: it looks for a way without it." };
  const markOf = (kind, name, p = prefsNear(startedNear)) => [kind.disliked, kind.liked].find((field) => p[field].some((w) => kind.means(name, w))) || "";

  // field: one of the kind's lists, or "" for neither
  function mark(kind, name, field) {
    const lists = [prefs.base, ...(startedNear ? [startedNear] : [])];
    for (const list of lists) {
      for (const f of [kind.liked, kind.disliked]) list[f] = splitList(list[f]).filter((w) => !kind.means(name, w)).join(", ");
    }
    if (field) {
      const list = startedNear && startedNear[field] ? startedNear : prefs.base;
      list[field] = [...splitList(list[field]), name.replace(/[,;]/g, " ")].join(", ");
    }
    store.set("prefs", JSON.stringify(prefs));
    marking = { key: "" };
    homeward.forget();
    const wasHeld = isHeldShown();
    clearResults();
    search();
    if (wasHeld) setStatus("Saved. The route you're holding stays as it is. New route from here uses it right away.");
  }

  function markChoices(kind, name, { isPassing, others } = {}) {
    const now = markOf(kind, name);
    const choice = (field, text) => {
      const button = el("button", { type: "button", textContent: text, ariaPressed: String(now === field) });
      button.addEventListener("click", () => mark(kind, name, now === field ? "" : field));
      return button;
    };
    const instead = el("div", { className: "instead" });
    if (others) others.then((list) => {
      if (!list.length) return;
      instead.append(el("span", { className: "hint", textContent: "Or prefer another that goes there:" }), el("div", { className: "chips" }, ...list.map((line) => {
        const button = el("button", { type: "button", ariaLabel: `Prefer the ${line[0]}`, ariaPressed: String(markOf(TRAINS, line[0]) === TRAINS.liked) }, window.trainLive.kit.pill(line));
        button.addEventListener("click", () => mark(TRAINS, line[0], button.ariaPressed === "true" ? "" : TRAINS.liked));
        return button;
      })));
    }).catch(() => {});
    return el("div", { className: "marks" },
      el("div", { className: "chips" }, choice(kind.liked, "★ Preferred"), choice(kind.disliked, "✕ Not preferred")),
      instead,
      el("p", { className: "hint", textContent: isPassing ? "This train only passes through here. To get a different train, mark the station where you get on or off."
        : `${kind.hint} Tap again to undo.` }));
  }

  // A name to tap to mark it. key tells it apart when the directions are redrawn; slot is where its choices go.
  function markButton(kind, name, slot, key, options, ...content) {
    const now = markOf(kind, name);
    const button = el("button", { type: "button", className: "station-name" }, now === kind.liked ? "★ " : now ? "✕ " : null, ...(content.length ? content : [name]));
    const open = () => {
      marking = { key, button, slot };
      slot.replaceChildren(markChoices(kind, name, options));
      button.ariaExpanded = "true";
    };
    const close = () => {
      if (marking.slot) marking.slot.replaceChildren();
      if (marking.button) marking.button.ariaExpanded = "false";
      marking = { key: "" };
    };
    button.ariaExpanded = "false";
    button.addEventListener("click", () => {
      const wasOpen = marking.key === key;
      close();
      if (!wasOpen) open();
    });
    if (marking.key === key) open();
    return button;
  }
  const stationButton = (name, slot, key, isPassing) => markButton(STATIONS, name, slot, key, { isPassing });

  // The other lines that run between the same two stations, as [name, color, text color].
  async function linesLike(t) {
    const { loadStations, identify } = window.trainLive.kit;
    const data = await loadStations();
    const match = identify(t, data);
    if (!match) return [];
    const runs = (stop) => stop.byDay || stop.lines;
    const found = runs(match.from).filter((l) => runs(match.to).includes(l) && !match.runs(l) && data.lines[l]).map((l) => data.lines[l]);
    return found.filter(([name], i) => found.findIndex(([other]) => other === name) === i);
  }
  function trainButton(t, slot, title) {
    const key = `train|${t.stopDetails.departureTime}|${rideName(t)}`;
    return markButton(TRAINS, rideName(t), slot, key, { others: linesLike(t) }, linePill(t), " ", el("span", { textContent: title }));
  }

  // ---- Places to go ----
  let destinations = readJson("destinations", []);
  let tab = homeTab;
  let chosen = null; // the place or route tapped on those tabs
  let editing = null;

  // Where a search should go right now: home, a saved place, along a route of their own, or nowhere yet.
  const homeGoal = { home: true };
  const usualPlace = () => destinations.find((d) => d.usual); // where they go from home
  const currentGoal = () => (tab !== homeTab ? chosen : (side === "usual" && usualPlace()) || homeGoal);

  // ---- Train or car ----
  let byCar = false;
  function drawTravel() {
    $("#byTrain").ariaPressed = String(!byCar);
    $("#byCar").ariaPressed = String(byCar);
    $("#trainsOnlyRow").hidden = byCar;
    drawOptions();
  }
  function travelBy(car) {
    if (car === byCar) return;
    byCar = car;
    drawTravel();
    drawGoal();
    near.redraw();
    if (!currentGoal() || idle === opening) return; // nothing to search for yet
    clearResults();
    search();
  }
  $("#byTrain").addEventListener("click", () => travelBy(false));
  $("#byCar").addEventListener("click", () => travelBy(true));

  // ---- Home, or the usual place ----
  const HERE_METERS = 250;
  const spots = readJson("spots", {}); // address -> [lat, lng], of home
  let side = "home"; // which of the two the first tab shows: "home" or "usual"
  let opening = 0; // only the newest look at where we are may choose
  let idle = 0; // the look that's still going, or that found nothing to search for

  async function isHome(position) {
    if (!spots[settings.home]) {
      const ends = await findEnds({ location: { latLng: position } }, { address: settings.home });
      if (!ends) return false;
      spots[settings.home] = [ends.end.latitude, ends.end.longitude];
      store.set("spots", JSON.stringify(spots));
    }
    return metersBetween(position, toPoint(spots[settings.home])) < HERE_METERS;
  }

  function pickSide(next) {
    opening += 1;
    side = next;
    clearResults();
    drawGoal();
    search();
  }
  toHome.addEventListener("click", () => pickSide("home"));
  toUsual.addEventListener("click", () => pickSide("usual"));
  usualPicker.addEventListener("change", () => {
    const usual = destinations[Number(usualPicker.value)];
    destinations = destinations.map((d) => (d === usual ? { ...d, usual: true } : d));
    store.set("destinations", JSON.stringify(destinations));
    clearResults();
    drawGoal();
    searchOnOpen();
  });

  // The top of each tab: where the trip on screen goes.
  function drawGoal() {
    const goal = currentGoal();
    const usual = usualPlace();
    $("#homePane").hidden = tab !== homeTab;
    $("#placesPane").hidden = tab !== placesTab || Boolean(chosen);
    $("#routesPane").hidden = tab !== routesTab || Boolean(chosen);
    toHome.ariaPressed = String(goal === homeGoal);
    toUsual.ariaPressed = String(goal === usual);
    toUsual.hidden = !usual;
    toUsual.textContent = usual ? `💼 ${usual.name}` : "";
    $("#askUsual").hidden = Boolean(usual) || !destinations.length;
    usualPicker.replaceChildren(el("option", { value: "", textContent: "Pick a place" }), ...destinations.map((d, i) => el("option", { value: String(i), textContent: d.name })));
    $("#goalRow").hidden = !chosen;
    const own = chosen && (byCar ? chosen.drive : chosen.route);
    $("#goalName").textContent = !chosen ? "" : own ? `★ ${own.name}` : `To ${chosen.name}`;
    $("#clearGoal").textContent = tab === routesTab ? "All routes" : "All places";
    goBtn.hidden = !goal;
    goBtn.textContent = goal && goal.home ? "Get me home" : "Get me there";
  }
  $("#clearGoal").addEventListener("click", () => {
    chosen = null;
    clearResults();
    drawGoal();
  });

  function goTo(place) {
    chosen = place;
    drawGoal();
    search();
  }

  function clearResults() {
    ready = null;
    clearTimeout(slowTimer);
    lastShown = null;
    hasResults = false;
    resultsEl.hidden = true;
    lastSearch = 0;
    setStatus("");
    drawHeldBar();
  }

  function showTab(next, isOpening) {
    if (next === tab) return;
    openTab(next);
    searchOnOpen(isOpening);
    if (tab === trainsTab) homeward.open();
  }

  function openTab(next) {
    tab = next;
    chosen = null;
    for (const t of [homeTab, placesTab, routesTab, trainsTab]) t.setAttribute("aria-selected", String(t === tab));
    $("#board").hidden = tab !== trainsTab;
    searchForm.hidden = statusEl.hidden = tab === trainsTab;
    opening += 1;
    clearResults();
    near.close();
    drawGoal();
    renderRoutes();
  }

  // Trips from a station to a place, for telling which trains go that way.
  async function findTrips(station, place, withBuses) {
    const plan = async (modes) => (await fetchRoutes({ location: { latLng: station } }, { address: place.address }, null, modes)).map((r) => toTrip(r)).filter(Boolean);
    let trips = withBuses ? [] : await plan(RAIL);
    if (!trips.length) trips = await plan(null); // part of the way may still be by train
    const p = prefsNear(station);
    const wanted = trips.filter((t) => avoids(t, p)); // leave out what they avoid, unless that's all there is
    const list = wanted.length ? wanted : trips;
    return list.concat(await fasterTrips(list.slice(0, 1), { address: place.address }, p));
  }
  for (const t of [homeTab, placesTab, routesTab, trainsTab]) t.addEventListener("click", () => showTab(t));

  // ---- Routes of their own ----
  async function openRoute(route) {
    const last = await studio.lastStop(route);
    if (tab !== routesTab) return;
    travelBy(false);
    goTo({ route, name: last.name, address: last.at.join(), ...route.goal }); // without a goal, it ends at the last station
  }

  function openDrive(route) {
    travelBy(true);
    goTo({ drive: route, name: "home", ...route.goal });
  }

  function renderRoutes() {
    studio.listRoutes($("#routes"), { onOpen: openRoute, onEdit: (route) => editRoute({ route, goal: route.goal }) });
    drives.listRoutes($("#drives"), openDrive);
    $("#routesHint").textContent = studio.count() || drives.count() ? "They also show up with a ★ under Compare options when they fit your trip."
      : "Change a trip's trains and stations, or the roads of a drive, and keep it here. Pick where to, then tap Edit this route.";
    const start = (name, open) => {
      const chip = el("button", { type: "button", textContent: name });
      chip.addEventListener("click", open);
      return chip;
    };
    $("#routeStarts").replaceChildren(
      start("Home", () => { showTab(homeTab); pickSide("home"); }),
      ...destinations.map((d) => start(d.name, () => { showTab(placesTab); goTo(d); })),
    );
  }

  const destinationOf = (goal) => (goal ? { address: goal.home ? settings.home : goal.address } : null);
  // goal: where the trip goes, kept with the route so it can be timed to the door.
  async function editRoute({ trip, route, goal, origin }) {
    const { home, name, address } = goal || {};
    const kept = home ? { home } : name && { name, address };
    if (await studio.open({ trip, route, goal: kept, origin, destination: destinationOf(kept) }).catch(() => false)) {
      showPanel(studio.element);
      studio.element.scrollIntoView({ block: "start" });
    } else setStatus("Couldn't open this trip in the route studio. Try again in a minute.", true);
  }

  async function getOrigin() {
    const typed = fromInput.value.trim();
    return typed ? { address: typed } : { location: { latLng: await getPosition() } };
  }

  const showSaved = (openIt) => (route) => {
    if (tab !== routesTab) showTab(routesTab);
    chosen = null;
    clearResults();
    drawGoal();
    renderRoutes();
    showFinder();
    if (route) openIt(route);
  };

  studio.setUp({
    fetchRoutes, toTrip, getOrigin, fmtRange, fmtSpan,
    startTime: () => (chosenTime() || Date.now()).valueOf() / 1000,
    isLeftOut: (line) => prefsNear(startedNear).avoidLines.some((l) => simplify(l) === simplify(line)),
    walk: async (origin, destination) => {
      const [route] = await callRoutes({ origin, destination, travelMode: "WALK" }, "routes.duration");
      return route ? secs(route.duration) : Infinity;
    },
    onClose: showFinder,
    onSave: showSaved(openRoute),
  });

  async function getHere() {
    const typed = fromInput.value.trim();
    const { latitude, longitude } = await (typed ? locate(typed) : getPosition());
    return [latitude, longitude];
  }
  // Near home will do when there's no telling where they are.
  const whereabouts = () => getHere().then((at) => ({ at }), (err) => {
    if (!spots[settings.home]) throw err;
    return { at: spots[settings.home], isHome: true };
  });

  drives.setUp({
    callRoutes, inTraffic, chosenTime, destinationOf, locate, loadMaps, openPrefs, fmtSpan, fmtWhen, whereabouts,
    searchAgain: () => {
      clearResults();
      search();
    },
    showResults: (points) => {
      window.trainLive.followTrip(null);
      bestEl.hidden = false;
      moreWays.hidden = true;
      revealResults();
      drawRoute({ lines: [points] });
    },
    keepLast: ({ goal, origin }, list, shown) => keepLast({ goal, origin, byCar: true, list, shown }),
    showStudio: (panel) => {
      showPanel(panel);
      panel.scrollIntoView({ block: "start" });
    },
    onClose: showFinder,
    onSave: showSaved(openDrive),
  });

  near.setUp({
    isByCar: () => byCar,
    timesTo: (from, places) => (byCar ? driveTimes : rideTimes)(from, places),
    fmtSpan,
    getHere,
    goByTrain: (place) => {
      goTo(place);
      finderEl.scrollIntoView({ block: "start" });
    },
  });

  // ---- Finishing addresses ----
  const NEW_YORK = [40.7128, -74.006];
  const suggestions = window.trainSuggest.attach(destinationAddress, $("#addressChoices"), () => spots[settings.home] || NEW_YORK);

  // ---- Categories ----
  const SUGGESTED_GROUPS = ["Work sites", "Family", "Friends"];
  const groupNames = () => [...new Set(destinations.map((d) => d.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const closedGroups = new Set(readJson("closedGroups", []));

  function destinationRow(d) {
    const go = el("button", { type: "button", className: "go" },
      el("span", { className: "name", textContent: d.name }),
      el("span", { className: "address", textContent: d.address }));
    go.addEventListener("click", () => {
      window.trainLive.headTo(d); // "Next trains" then shows trains going there
      goTo(d);
      finderEl.scrollIntoView({ block: "start" });
    });
    const edit = el("button", { type: "button", className: "link", textContent: "Edit" });
    edit.addEventListener("click", () => editDestination(d));
    return el("li", {}, go, edit);
  }

  function renderDestinations() {
    $("#noDestinations").hidden = destinations.length > 0;
    const listOf = (list) => el("ul", { className: "destinations" }, ...list.map(destinationRow));
    const loose = destinations.filter((d) => !d.group);
    destinationsEl.replaceChildren(...(loose.length ? [listOf(loose)] : []), ...groupNames().map((name) => {
      const list = destinations.filter((d) => d.group === name);
      const box = el("details", { className: "fold", open: !closedGroups.has(name) }, el("summary", { textContent: `${name} (${list.length})` }), listOf(list));
      box.addEventListener("toggle", () => {
        closedGroups[box.open ? "delete" : "add"](name);
        store.set("closedGroups", JSON.stringify([...closedGroups]));
      });
      return box;
    }));
  }

  function drawGroupChoices() {
    $("#groupChoices").replaceChildren(...[...new Set([...groupNames(), ...SUGGESTED_GROUPS])].map((name) => {
      const isChosen = destinationGroup.value.trim() === name;
      const chip = el("button", { type: "button", textContent: name, ariaPressed: String(isChosen) });
      chip.addEventListener("click", () => { destinationGroup.value = isChosen ? "" : name; drawGroupChoices(); });
      return chip;
    }));
  }
  destinationGroup.addEventListener("input", drawGroupChoices);

  function editDestination(d) {
    editing = d;
    $("#destinationTitle").textContent = d ? "Edit place" : "Add a place";
    destinationName.value = d ? d.name : "";
    destinationAddress.value = d ? d.address : "";
    destinationGroup.value = (d && d.group) || "";
    destinationUsual.checked = Boolean(d && d.usual);
    suggestions.close();
    drawGroupChoices();
    removeDestination.hidden = !d;
    showPanel(destinationEdit);
  }

  function saveDestinations(list) {
    destinations = list;
    store.set("destinations", JSON.stringify(destinations));
    chosen = null;
    clearResults();
    drawGoal();
    renderDestinations();
    renderRoutes();
    showFinder();
  }

  $("#addDestination").addEventListener("click", () => editDestination(null));
  $("#cancelDestination").addEventListener("click", showFinder);
  removeDestination.addEventListener("click", () => saveDestinations(destinations.filter((d) => d !== editing)));
  destinationForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const typed = destinationGroup.value.trim();
    const group = groupNames().find((name) => name.toLowerCase() === typed.toLowerCase()) || typed; // "family" joins "Family"
    const saved = { name: destinationName.value.trim(), address: destinationAddress.value.trim(), ...(group && { group }), ...(destinationUsual.checked && { usual: true }) };
    const others = saved.usual ? destinations.map((d) => (d.usual && d !== editing ? { ...d, usual: undefined } : d)) : destinations; // only one is the usual
    saveDestinations(editing ? others.map((d) => (d === editing ? saved : d)) : [...others, saved]);
  });

  // ---- Rendering ----
  // On long rides the company matters more than its route number.
  const company = (t) => (((t.transitLine || {}).agencies || [])[0] || {});
  const isLongRide = (t) => Boolean(company(t).name) && distanceApart(t.stopDetails.departureStop, t.stopDetails.arrivalStop) > LONG_RIDE_METERS;

  function linePill(t) {
    const line = t.transitLine || {};
    const name = (isLongRide(t) && company(t).name) || line.nameShort || line.name || (line.vehicle && line.vehicle.name && line.vehicle.name.text) || "Train";
    const pill = el("span", { className: "pill", textContent: name });
    if (line.color) {
      pill.style.background = line.color;
      pill.style.borderColor = line.color;
      pill.style.color = line.textColor || "#fff";
    }
    return pill;
  }

  function vehicleIcon(t) {
    const type = t.transitLine && t.transitLine.vehicle && t.transitLine.vehicle.type;
    return VEHICLE_ICONS[type] || "🚆";
  }

  const LEAVING_SOON = 1.5 * HOUR;
  const leavesSoon = ({ savedAt, leaveBy }) => !savedAt && leaveBy - Date.now() <= LEAVING_SOON;
  function leaveText({ leaveBy, leaveZone, savedAt }) {
    if (savedAt) return `Leave at ${fmtTime(leaveBy, leaveZone)}`;
    const m = Math.round((leaveBy - Date.now()) / 60000);
    if (m <= 0) return "Leave now";
    if (leaveBy - Date.now() <= LEAVING_SOON) return `Leave in ${m} min`;
    return `Leave ${fmtDay(leaveBy, leaveZone) || "at "}${fmtTime(leaveBy, leaveZone)}`;
  }

  function ticketLink(t) {
    const { name, uri } = company(t);
    if (!isLongRide(t) || !/^https?:\/\//i.test(uri || "")) return null;
    return el("a", { className: "link", href: uri, target: "_blank", rel: "noopener", textContent: `Tickets and info: ${name}` });
  }

  // Hurrying takes about half the time of a walk.
  const HURRY = 0.5;
  const walkTo = (trip) => (trip.parts[0].t ? 0 : trip.parts[0].seconds * 1000);
  const boardsAt = (trip) => Date.parse(trip.rides[0].t.stopDetails.departureTime);
  const nameBefore = (trip) => (boardsAt(trip) < Date.now() + walkTo(trip) ? "One before, if you hurry" : "One before");

  // The one to take instead of the trip shown: after missing it, or just before it.
  // other: a trip, null when there's none, or undefined while looking.
  function drawBackup(box, trip, other, onPick, title = "If you miss it") {
    if (!other) {
      box.disabled = true;
      box.replaceChildren(el("small", { textContent: title }), el("small", { textContent: other === null ? "Nothing else soon" : "Checking…" }));
      return;
    }
    const later = Math.round((other.arriveBy - trip.arriveBy) / 60000);
    box.disabled = false;
    box.onclick = () => onPick(other);
    box.replaceChildren(
      el("small", { textContent: title }),
      el("small", { textContent: later ? `${fmtSpan(Math.abs(later) * 60000)} ${later > 0 ? "later" : "sooner"}` : "Same arrival" }),
      el("span", { className: "times", textContent: fmtRange(other, true) }),
      el("span", { className: "lines" }, ...other.rides.map((r) => linePill(r.t))));
    fitLines();
  }

  // The same rides on the train before, while there's still time to catch it if they hurry. Null when there's none.
  async function findBefore(trip, origin, destination) {
    if (trip.isLong || trip.isWalk || chosenTime()) return null;
    const after = Date.now() + walkTo(trip) * HURRY;
    if (boardsAt(trip) - after < 60000) return null;
    const before = await studio.justBefore(trip, { origin, destination, after: after / 1000 }).catch(() => null);
    if (!before || boardsAt(before) >= Date.now() + walkTo(before)) return before;
    return { ...before, tip: `It's a ${mins(walkTo(before) / 1000)} min walk and the ${rideName(before.rides[0].t)} leaves at ${fmtTime(new Date(boardsAt(before)))}, so hurry.` };
  }

  function mapsButton(origin, goal, travelmode = "transit") {
    const from = origin && (origin.address || `${origin.location.latLng.latitude},${origin.location.latLng.longitude}`); // otherwise from where they are
    const query = new URLSearchParams({ api: "1", ...(from && { origin: from }), destination: goal.home ? settings.home : goal.address, travelmode });
    return el("a", { className: "btn btn-ghost", href: `https://www.google.com/maps/dir/?${query}`, target: "_blank", rel: "noopener", textContent: "Open in Google Maps" });
  }

  // others: the ones to take before or after it
  function renderBest(trip, origin, goal, title, note, p, ...others) {
    const held = hold.get();
    const isHeld = Boolean(held) && held.trip === trip;
    const isSoon = leavesSoon(trip);
    const hasRides = !trip.isWalk && !trip.isDrive;
    if (!trip.end) trip.end = endsAt.get(goal.home ? settings.home : goal.address) || (goal.home && spots[settings.home] ? toPoint(spots[settings.home]) : undefined); // a route of their own has none
    const steps = el("ul", { className: "steps" });
    const now = isHeld ? hold.current() : 0;
    const isDone = (i) => isHeld && i < held.done;
    // A step of the trip. While it's held they can be checked off, and the one they're at stands out.
    const addStep = (i, icon, name, ...content) => {
      const step = el("li", {}, el("span", { className: "icon", textContent: icon }), el("div", {}, isHeld && i === now && isSoon ? el("div", { className: "eyebrow", textContent: "Now" }) : null, ...content));
      steps.append(step);
      if (!isHeld) return;
      step.className = isDone(i) ? "done" : i === now ? "now" : "";
      const tick = el("input", { type: "checkbox", className: "tick", checked: isDone(i), ariaLabel: `Done: ${name}` });
      tick.addEventListener("change", () => hold.check(i));
      step.append(tick);
    };
    const rides = [];
    let walk = 0;
    let last = null;
    let lastOff = null; // the station they get off at before
    for (const [i, { text, meters }] of (trip.turns || []).entries()) addStep(i, trip.isDrive ? "🚗" : "🚶", text, text, el("div", { className: "sub", textContent: fmtDistance(meters) }));
    for (const [i, p] of (trip.turns || []).length ? [] : trip.parts.entries()) {
      if (p.type === "walk") {
        walk = isDone(i) ? 0 : p.seconds * 1000;
        if (!hold.isShort(p)) addStep(i, "🚶", `Walk ${mins(p.seconds)} min`, `Walk ${mins(p.seconds)} min`);
        continue;
      }
      if (p.type === "drive") {
        const text = `About ${fmtSpan(p.seconds * 1000)} by car or taxi (${Math.round(p.meters / 1609)} mi)`;
        addStep(i, "🚗", text, text);
        continue;
      }
      const t = p.t;
      if (isDone(i)) {
        const [on, off] = [t.stopDetails.departureStop, t.stopDetails.arrivalStop].map((stop) => (stop || {}).name);
        addStep(i, vehicleIcon(t), `${on} to ${off}`, linePill(t), ` ${on} → ${off}`);
        continue;
      }
      const sd = t.stopDetails || {};
      const lv = t.localizedValues || {};
      const dep = (lv.departureTime && lv.departureTime.time && lv.departureTime.time.text) || fmtTime(new Date(sd.departureTime), lv.departureTime && lv.departureTime.timeZone);
      const day = fmtDay(new Date(sd.departureTime), lv.departureTime && lv.departureTime.timeZone);
      const arr = (lv.arrivalTime && lv.arrivalTime.time && lv.arrivalTime.time.text) || fmtTime(new Date(sd.arrivalTime), lv.arrivalTime && lv.arrivalTime.timeZone);
      const times = el("div"); // of the next trains where they get on
      const slot = el("div");
      const marks = el("div");
      const [from, wait] = [last, walk]; // when you could board: after the last ride, or from now, plus the walk
      rides.push({ t, times, slot, first: !from, readyAt: (isHurrying) => Math.max(from || 0, Date.now()) + wait * (isHurrying ? HURRY : 1) });
      last = Date.parse(sd.arrivalTime);
      walk = 0;
      const stops = [t.stopCount && `${t.stopCount} stop${t.stopCount === 1 ? "" : "s"}`, fmtSpan(last - Date.parse(sd.departureTime))].filter(Boolean).join(" · ");
      const named = isLongRide(t) && ((t.transitLine || {}).name || (t.transitLine || {}).nameShort);
      const title = [named !== company(t).name && named, t.headsign && `toward ${t.headsign}`].filter(Boolean).join(" ");
      const spots = window.trainSpots.spotsFor(t, trip.parts.slice(trip.parts.indexOf(p) + 1).find((n) => n.type !== "walk"), goal, trip.end && Object.values(trip.end));
      const endOf = (which, stop, time, spot) => {
        const choices = el("div");
        const key = `${which}|${sd.departureTime}|${(stop || {}).name}`;
        const links = [which === "off" && spot, stationMap.linkFor(t, stop, key, which === "on" && lastOff)].filter(Boolean);
        return el("div", { className: "end" },
          el("div", { className: "sub" }, el("b", { textContent: `Get ${which}` }), ` ${time}`),
          stop && stop.name ? stationButton(stop.name, choices, key) : null,
          choices,
          which === "on" ? spot : null,
          links.length ? el("div", { className: "tools" }, ...links) : null);
      };
      const ends = el("div", { className: "ends" }, endOf("on", sd.departureStop, day + dep, spots && spots.on), el("div", {}, isHeld && isSoon ? onRoute.placeFor(i) : null, times, el("div", { className: "sub", textContent: stops })), endOf("off", sd.arrivalStop, arr, spots && spots.after));
      lastOff = sd.arrivalStop;
      if ((t.transitLine || {}).color) ends.style.setProperty("--line", t.transitLine.color);
      addStep(i, vehicleIcon(t), `${(t.transitLine || {}).nameShort || "Ride"} ${title}`,
        el("div", {}, trainButton(t, marks, title)),
        marks,
        ends,
        ticketLink(t),
        slot,
        window.trainStops.listFor(t, stationButton, isHeld && isSoon && i === hold.nextRide() ? hold.follow() : null));
    }

    const changePrefs = p.any && !trip.isWalk ? el("button", { type: "button", className: "link", textContent: "Change preferences" }) : null;
    if (changePrefs) changePrefs.addEventListener("click", openPrefs);
    const editButton = trip.isLong || trip.savedAt || !hasRides || isHeld ? null : el("button", { type: "button", className: "btn", textContent: "Edit this route" });
    if (editButton) editButton.addEventListener("click", () => editRoute({ trip, route: trip.custom, goal: trip.custom ? trip.custom.goal : goal, origin }));
    const againButton = isHeld ? el("button", { type: "button", className: "btn", textContent: "New route from here" }) : null;
    if (againButton) againButton.addEventListener("click", () => search(true));

    const head = el("div");
    const missed = el("div", { className: "missed", hidden: true });
    if (isHeld && now >= 0) steps.querySelector(".now > div").append(missed);
    drawHead = () => {
      const by = `${goal.home ? "home" : "there"} by ${fmtWhen(trip.arriveBy, trip.arriveZone)}`;
      const total = fmtSpan(trip.arriveBy - (isSoon ? Date.now() : trip.leaveBy));
      const isLate = trip.arriveBy <= Date.now();
      const [first, then, about] = isHeld && now < 0 ? ["You're there", "", "Every step is checked off."]
        : isHeld && (held.done || trip.leaveBy <= Date.now()) ? ["", by[0].toUpperCase() + by.slice(1), isLate ? "That was the plan. Check off where you are." : `${total} to go`]
          : [`${leaveText(trip)} · `, by, `${total} ${hasRides ? "total" : `${trip.isDrive ? "drive" : "walk"} · ${fmtDistance(trip.meters)}`}${trip.fare ? " · " + trip.fare : ""}`];
      const gone = isHeld && now >= 0 && hold.gone();
      head.replaceChildren(el("div", { className: "leave" }, first, el("span", { textContent: then })), el("p", { className: "summary", textContent: about }), eras.songFor(trip, isHeld ? now : undefined, gone));
      if (!gone || missed.childElementCount) return;
      const next = el("button", { type: "button", className: "link", textContent: `Missed the ${fmtTime(new Date(gone.stopDetails.departureTime), ((gone.localizedValues || {}).departureTime || {}).timeZone)} ${(gone.transitLine || {}).nameShort || "one"}? Move to the next one` });
      next.addEventListener("click", async () => {
        next.disabled = true;
        if (!(await hold.moveOn())) setStatus("Couldn't find the next one just now. Try again in a minute.", true);
        next.disabled = false;
      });
      missed.append(next);
      missed.hidden = false;
    };
    drawHead();
    bestEl.replaceChildren(
      el("div", { className: "eyebrow", textContent: title }),
      head,
      note || changePrefs ? el("p", { className: "summary note" }, note, changePrefs && " ", changePrefs) : "",
      isHeld && now < 0 && trip.rides.length ? eras.madeToday(trip.rides.map(({ t }) => [rideName(t), (t.transitLine || {}).color, (t.transitLine || {}).textColor])) : "",
      trip.isDrive ? "" : holdBox(trip, goal, isHeld),
      ...others,
      steps,
      el("p", { className: "hint note", textContent: !hasRides ? trip.warning : isHeld ? "" : "Tap a train or a station to mark it Preferred or Not preferred." }),
      el("div", { className: "row" }, editButton, againButton, mapsButton(origin, goal, hasRides ? "transit" : trip.isDrive ? "driving" : "walking")),
    );
    if (isHeld && now < 0 && atStep >= 0 && eras.celebrate()) bestEl.scrollIntoView({ behavior: "smooth", block: "start" });
    atStep = isHeld ? now : -1;
    window.trainLive.followTrip(isSoon && rides.length ? rides : null); // today's delays say nothing about a later trip
  }

  // ---- Holding on to a route while travelling it ----
  let atStep = -1; // of the held trip when it was drawn, or -1
  let drawHead = () => {}; // brings the top of the card up to date
  let wasSoon = false; // whether the held trip was about to start when it was drawn
  const isHeldShown = () => !resultsEl.hidden && Boolean(bestEl.querySelector(".hold input:checked"));
  const nameHeld = ({ goal }) => `Holding your route ${goal.home ? "home" : `to ${goal.name}`}`;

  function holdBox(trip, goal, isHeld) {
    const box = el("input", { type: "checkbox", checked: isHeld });
    box.addEventListener("change", () => {
      if (box.checked) {
        hold.start(keyOf(goal, false), aboutGoal(goal), trip);
        window.trainStops.keep(trip.rides);
        stationMap.keep();
        showHeld();
      } else {
        hold.end();
        clearResults();
        search();
      }
    });
    return el("label", { className: "hold" }, box, el("span", {},
      el("b", { textContent: isHeld ? "Holding this route" : "Hold this route" }),
      el("small", { textContent: isHeld ? "Check off each step as you go. Uncheck to let go." : "Keeps it here for your whole trip, even if you close the app" })));
  }

  function showHeld() {
    const { key, goal, trip } = hold.get();
    opening += 1; // no longer choosing where to go
    turn += 1; // a search that's still going has nothing to show anymore
    openGoal({ key, goal, byCar: false });
    optionsEl.open = false;
    wasSoon = leavesSoon(trip);
    renderBest(trip, null, goal, nameHeld({ goal }), "", {}, "");
    bestEl.hidden = false;
    othersWrap.hidden = moreWays.hidden = true;
    revealResults();
    drawRoute(trip);
    setStatus(isOffline() ? "No service right now. These are the planned times." : "");
    onRoute.changed();
  }

  // As time passes: only the top changes, until the trip is about to start.
  function updateHeld() {
    if (leavesSoon(hold.get().trip) === wasSoon) drawHead();
    else showHeld();
  }

  // On the other screens, the way back to it
  const heldBar = $("#heldBar");
  function drawHeldBar() {
    const held = hold.get();
    heldBar.hidden = !held || isHeldShown();
    if (held) heldBar.replaceChildren(el("span", { textContent: `✓ ${nameHeld(held)}` }), el("span", { className: "link", textContent: "Show" }));
  }
  heldBar.addEventListener("click", () => {
    showHeld();
    hold.locate();
  });

  stationMap.setUp({ loadMaps });
  homeward.setUp({
    findWays, linePill, fmtSpan, fitLines, walkTo, openWay,
    retime: (trip, { origin, destination }) => studio.sameAt(trip, { origin, destination: endOf(trip, destination), at: Date.now() / 1000 }),
    around: (trip, { origin, destination }) => Promise.all([findBefore(trip, origin, endOf(trip, destination)), studio.sameAt(trip, { origin, destination: endOf(trip, destination) }).catch(() => null)]),
    openNear: () => {
      window.trainLive.openBoard({ getPosition, findTrips, places: [{ ...homeGoal, name: "Home", address: settings.home }, ...destinations] });
      onRoute.open();
    },
    openLast: () => showTab(homeTab),
  });
  hold.setUp({ getFix, timeAgain: studio.timeAgain, isOnScreen: isHeldShown, update: updateHeld, redraw: () => (isHeldShown() ? showHeld() : onRoute.changed()) });
  onRoute.setUp({ choicesFor: studio.choicesFor, isAlong: studio.isAlong, timeAgain: studio.timeAgain, arrivalOf: studio.arrivalOf, linePill, HURRY, isBusy: () => Boolean(bestEl.querySelector('.ends .end [aria-expanded="true"], .marks > *')) });

  // Every option, with the one whose steps are showing highlighted to compare it with the rest.
  function renderOthers(trips, shown, onPick) {
    othersEl.replaceChildren(...trips.map((trip) => {
      const pick = el("button", { type: "button", ariaCurrent: String(trip === shown) },
        el("span", { className: "times", textContent: `${fmtRange(trip, !trip.isLong)}${trip.isLong ? ` · ${fmtSpan(trip.arriveBy - trip.leaveBy)}` : ""}` }),
        trip.custom ? el("span", { className: "title", textContent: `★ ${trip.custom.name}` }) : null,
        el("span", { className: "lines" }, trip.isWalk ? el("span", { className: "pill", textContent: `🚶 Walk ${fmtDistance(trip.meters)}` }) : null, ...trip.rides.map((r) => linePill(r.t)), ...(trip.names || []).map((name) => el("span", { className: "pill", textContent: name })), !trip.isDrive && trip.parts.some((p) => p.type === "drive") ? el("span", { className: "pill", textContent: "Car" }) : null));
      pick.addEventListener("click", () => onPick(trip));
      return el("li", { className: trip.custom ? "own" : trip.isLong ? "long" : "" }, pick);
    }));
    othersWrap.hidden = trips.length < 2;
  }

  // Shrink the list's text just enough that every option stays on one line.
  function fitLines() {
    for (const box of [othersEl, ...bestEl.querySelectorAll(".backup"), ...homeward.ways.querySelectorAll(".way")]) {
      const overflows = () => [...box.querySelectorAll(".lines")].some((l) => l.scrollWidth > l.clientWidth);
      box.classList.remove("tight");
      let size = 100;
      box.style.fontSize = "";
      while (overflows() && size > 75) {
        size -= 5;
        box.style.fontSize = `${size}%`;
      }
      box.classList.toggle("tight", overflows());
    }
  }
  window.addEventListener("resize", fitLines);
  if (document.fonts) document.fonts.addEventListener("loadingdone", fitLines);

  // ---- Map (optional: results still show if it fails to load) ----
  let mapsPromise = null;
  let mapsKey = "";
  function loadMaps() {
    if (window.google && window.google.maps && mapsKey === settings.key) return Promise.resolve();
    if (mapsPromise && mapsKey === settings.key) return mapsPromise;
    mapsKey = settings.key;
    mapsPromise = new Promise((resolve, reject) => {
      window.__trainHomeMapsReady = resolve;
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(settings.key)}&libraries=geometry&loading=async&callback=__trainHomeMapsReady`;
      s.async = true;
      s.onerror = () => {
        mapsPromise = null; // to try again once there's service
        s.remove();
        reject(new Error("Maps failed to load"));
      };
      document.head.append(s);
    });
    return mapsPromise;
  }

  let map = null;
  let line = null;
  let mapped = null; // what the map should show
  let mapColors = ""; // the ones it's drawn in
  async function drawRoute(trip) {
    const colors = `${eras.mapScheme()} ${eras.color("--accent")}`;
    const isDrawn = mapped && mapped.lines === trip.lines && !mapEl.hidden && mapColors === colors;
    mapped = trip;
    if (isDrawn) return;
    if (!trip.lines.length) {
      mapEl.hidden = true; // it may be showing another trip
      return;
    }
    try {
      await loadMaps();
    } catch {
      return;
    }
    if (mapped !== trip) return;
    const g = window.google.maps;
    // Google's own line, or the stops of a ride it didn't plan.
    const path = trip.lines.flatMap((l) => (typeof l === "string" ? g.geometry.encoding.decodePath(l) : l.map(([lat, lng]) => ({ lat, lng }))));
    mapEl.hidden = false;
    const [colorScheme, strokeColor] = colors.split(" ");
    if (!map || !mapColors.startsWith(colorScheme)) {
      mapEl.replaceChildren(); // its scheme can't be changed
      map = new g.Map(mapEl, { disableDefaultUI: true, zoomControl: true, colorScheme });
    }
    mapColors = colors;
    if (line) line.setMap(null);
    line = new g.Polyline({ path, map, strokeColor, strokeWeight: 5 });
    const bounds = new g.LatLngBounds();
    path.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, 24);
  }

  // ---- When to leave ----
  const MAX_DAYS_AHEAD = 99; // as far as Google's timetables go
  const forInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  function chosenTime() {
    const at = leaveInput.hidden || tab === trainsTab ? NaN : Date.parse(leaveInput.value); // that tab is about now
    return at > Date.now() ? new Date(at) : null;
  }

  function setLeaving(later) {
    leaveNow.setAttribute("aria-pressed", String(!later));
    leaveLater.setAttribute("aria-pressed", String(later));
    leaveInput.hidden = !later;
    leaveInput.min = forInput(Date.now());
    leaveInput.max = forInput(Date.now() + MAX_DAYS_AHEAD * 24 * HOUR);
    if (later && !chosenTime()) leaveInput.value = forInput(Math.ceil(Date.now() / HOUR + 1) * HOUR);
    drawOptions();
  }

  // One line that sums up the folded settings.
  function drawOptions() {
    const at = chosenTime();
    const from = fromInput.value.trim();
    $("#optionsNow").textContent = [at ? fmtDay(at) + fmtTime(at) : "Leave now", from && `From ${from}`, !byCar && !trainsOnly.checked && "Buses too"].filter(Boolean).join(" · ");
  }
  for (const input of [fromInput, leaveInput, trainsOnly]) input.addEventListener("input", drawOptions);
  leaveNow.addEventListener("click", () => { setLeaving(false); near.refresh(); if (currentGoal()) search(true); });
  leaveLater.addEventListener("click", () => { setLeaving(true); near.refresh(); });
  leaveInput.addEventListener("change", () => { near.refresh(); if (currentGoal()) search(true); });
  for (const input of [fromInput, trainsOnly]) input.addEventListener("change", near.refresh);

  // ---- Search ----
  const STALE_MS = 2 * 60 * 1000;
  let lastSearch = 0;
  let searchAgain = null; // { isAsked }, once the search that's going is done
  let turn = 0; // only the newest search may show what it found
  let ready = null; // what the next search needn't look for, as it was found on the "Next trains" tab

  // Trips on the same long-distance train or bus count as one, even when they reach it differently.
  const mainRide = (trip) => trip.rides.map((r) => r.t.stopDetails).reduce((a, b) => (distanceApart(b.departureStop, b.arrivalStop) > distanceApart(a.departureStop, a.arrivalStop) ? b : a));
  function isSameTrip(a, b) {
    if (tripId(a) === tripId(b)) return true;
    if (!a.isLong || !b.isLong) return false;
    const [x, y] = [mainRide(a), mainRide(b)];
    return Math.abs(new Date(x.departureTime) - new Date(y.departureTime)) < 3 * 60000 && distanceApart(x.departureStop, y.departureStop) < 1000 && distanceApart(x.arrivalStop, y.arrivalStop) < 1000;
  }
  const isSameRides = (a, b) => a.rides.length === b.rides.length && a.rides.every(({ t }, i) => lineMatches(t, b.rides[i].t.transitLine.nameShort) && Math.abs(new Date(t.stopDetails.departureTime) - new Date(b.rides[i].t.stopDetails.departureTime)) < 60000);
  function uniqueTrips(trips) {
    const sorted = [...trips].sort((a, b) => a.arriveBy - b.arriveBy || b.leaveBy - a.leaveBy);
    return sorted.filter((t, i) => sorted.findIndex((other) => isSameTrip(other, t)) === i);
  }

  // Express shortcuts, and the way by World Trade Center
  const lookFurther = async (trips, origin, destination, p) => (await Promise.all([fasterTrips(trips, destination, p), tripsByWtc(trips, origin, destination, p)])).flat();
  // Adds their own routes. Google may have found the same trains.
  function joinOwn(trips, own) {
    for (const trip of own) {
      const twin = trips.find((t) => !t.custom && isSameRides(t, trip));
      if (twin) twin.custom = trip.custom;
      else trips.push(trip);
    }
  }
  const endOf = (trip, destination) => (trip.custom ? destinationOf(trip.custom.goal) : destination); // their own route may end elsewhere

  // ---- The ways home from the "Next trains" tab ----
  async function findWays() {
    const position = await getPosition();
    if (await isHome(position)) return { isHome: true };
    const [origin, destination] = [{ location: { latLng: position } }, destinationOf(homeGoal)];
    const load = async (modes) => (await fetchRoutes(origin, destination, null, modes)).map((r) => toTrip(r)).filter(Boolean);
    let trips = await load(trainsOnly.checked ? RAIL : null);
    if (!trips.length && trainsOnly.checked) trips = await load(null);
    if (!trips.length) {
      const walk = spots[settings.home] ? await walkThere(origin, destination, { start: position, end: toPoint(spots[settings.home]) }) : null;
      return { origin, destination, trips, walk, p: { any: false }, options: withWalk([], walk) };
    }
    rememberStops(trips);
    const p = await prefsForTrip(position, trips, true);
    startedNear = p.source;
    let walk = null;
    [trips, walk] = await Promise.all([addPreferredTrips(trips, origin, destination, p), walkThere(origin, destination, p.ends)]);
    if (!trips.some((t) => t.isLong)) {
      const [extra, own] = await Promise.all([lookFurther(trips, origin, destination, p), studio.tripsLike(trips, p.ends, { origin, destination, at: Date.now() / 1000 }).catch(() => [])]);
      trips = [...trips, ...extra];
      joinOwn(trips, own);
    }
    const rank = ranker(trips, p);
    trips.sort((a, b) => rank(a) - rank(b) || a.arriveBy - b.arriveBy);
    return { origin, destination, trips, walk, p, options: withWalk(trips, walk) };
  }

  // One of them with its directions, next to the rest. A long trip is looked up in full, with its companies and tickets.
  function openWay({ origin, trips, walk, p }, trip) {
    openTab(homeTab);
    side = "home";
    fromInput.value = "";
    byCar = false;
    setLeaving(false);
    drawTravel();
    near.redraw();
    drawGoal();
    window.scrollTo({ top: 0 });
    if (trips.length && !trips.some((t) => t.isLong)) ready = { origin, trips, walk, p, trip };
    search(true);
  }

  // Where Google thinks a trip starts and ends, and how long it is by car. Null when it can't find the address.
  async function findEnds(origin, destination) {
    const [route] = await callRoutes({ origin, destination, travelMode: "DRIVE" }, "routes.duration,routes.legs.startLocation,routes.legs.endLocation").catch(() => []);
    const leg = route && route.legs && route.legs[0];
    if (!leg || !leg.startLocation || !leg.endLocation) return null;
    return { start: leg.startLocation.latLng, end: leg.endLocation.latLng, seconds: secs(route.duration) };
  }

  async function driveBetween(origin, destination) {
    const [route] = await callRoutes({ origin, destination, travelMode: "DRIVE" }, "routes.duration,routes.distanceMeters");
    return { seconds: secs(route.duration), meters: route.distanceMeters || 0 };
  }

  function longTripFinder(ends, origin, destination) {
    const at = ({ latitude, longitude }) => [latitude, longitude];
    return window.trainFar.finder({
      start: at(ends.start), end: at(ends.end), from: (chosenTime() || Date.now()).valueOf() / 1000,
      google: { origin, destination, toTrip, drive: driveBetween, transit: (a, b, { departAt = null, arriveAt = null }) => fetchRoutes(a, b, departAt, null, arriveAt) },
    });
  }

  async function showClosestStops(ends, goal) {
    const list = ends ? await window.trainFar.closest([ends.end.latitude, ends.end.longitude]).catch(() => []) : [];
    $("#closestStops").textContent = list.length ? `Closest to ${goal.home ? "home" : goal.name}: ${list.join(", ")}.` : "";
  }

  function showNoTrips(goal, ends) {
    const name = goal.home ? "home" : goal.name;
    setStatus(ends ? `No trains or buses found to ${name} at that time. It's about ${fmtSpan(ends.seconds * 1000)} by car. Try another day or time, or check the companies below.`
      : `Google can't find the address for ${name}. Check the spelling, and include the city and state.`, true);
    bestEl.hidden = othersWrap.hidden = mapEl.hidden = laterTrips.hidden = true;
    moreWays.hidden = false;
    optionsEl.open = true;
    revealResults();
  }

  // So close that Google suggests no train or bus
  function showOnlyWalk(walk, origin, goal) {
    renderBest(walk, origin, goal, "Close enough to walk", "", {}, "");
    othersWrap.hidden = laterTrips.hidden = moreWays.hidden = true;
    bestEl.hidden = false;
    revealResults();
    drawRoute(walk);
    setStatus(`Updated ${fmtTime(new Date())}`);
    keepLast({ goal, origin, byCar: false, list: [walk], shown: walk });
  }

  function revealResults() {
    clearTimeout(slowTimer);
    lastShown = null;
    hasResults = true;
    if (!finderEl.hidden) showFinder();
  }

  // ---- The last routes, for when there's no service ----
  const SLOW_MS = 8000;
  const NO_SERVICE = "No service right now.";
  let slowTimer = 0;
  let lastShown = null; // the kept one that's on screen

  const keyOf = (goal, car) => [goal.home ? settings.home : goal.address, (goal.route || goal.drive || {}).id, car ? "car" : "train"].filter(Boolean).join("|");
  const aboutGoal = ({ home, name, address, route, drive }) => ({ home, name, address, route, drive });
  function keepLast({ goal, origin, ...options }) {
    saved.keep({ key: keyOf(goal, options.byCar), goal: aboutGoal(goal), from: origin.address, at: Date.now(), ...options });
  }
  const lastFor = (goal, car = byCar) => saved.latest((e) => e.key === keyOf(goal, car));
  const lastOfAll = () => saved.latest((e) => e.key === keyOf(e.goal, e.byCar)); // not one to an old home address

  const isOnHomeTab = ({ home, address, route, drive }) => !route && !drive && Boolean(home || (usualPlace() && usualPlace().address === address));

  // The tab and place a kept route belongs to
  function openGoal({ key, goal, byCar: car }) {
    const now = currentGoal();
    if (now && keyOf(now, byCar) === key) return;
    const isOwn = goal.route || goal.drive;
    const place = !goal.home && !isOwn && destinations.find((d) => d.address === goal.address);
    const isFirst = isOnHomeTab(goal);
    openTab(isFirst ? homeTab : isOwn ? routesTab : placesTab);
    if (isFirst) side = goal.home ? "home" : "usual";
    else chosen = place || goal;
    byCar = car;
    drawTravel();
    near.redraw();
    drawGoal();
  }

  function showLast(last, message, isError) {
    openGoal(last);
    const { goal, list, next, at } = last;
    let { shown } = last;
    const day = new Date(at).toDateString() === new Date().toDateString() ? "" : `${new Date(at).toLocaleDateString([], { weekday: "long" })} `;
    const draw = () => {
      const update = el("button", { type: "button", className: "link", textContent: "Update" });
      update.addEventListener("click", () => search(true));
      const note = el("span", {}, `Saved ${day}at ${fmtTime(new Date(at))}, so times may have changed. `, update);
      const backup = next && shown === last.shown ? el("button", { type: "button", className: "backup" }) : "";
      if (backup) drawBackup(backup, shown, next, pick);
      renderBest(shown, last.from && { address: last.from }, goal, `Your last route ${goal.home ? "home" : `to ${goal.name}`}`, note, {}, backup);
      renderOthers(list, shown, pick);
      bestEl.hidden = false;
      moreWays.hidden = true;
      revealResults();
      lastShown = last;
      drawRoute(shown);
    };
    const pick = (trip) => {
      if (!list.includes(trip)) list.push(trip);
      shown = trip;
      draw();
      bestEl.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    draw();
    setStatus(message, isError);
  }

  // With weak service, the last route is something to look at meanwhile.
  function watchSlow() {
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      const last = currentGoal() && !lastShown && lastFor(currentGoal());
      if (last) showLast(last, "Slow service. This is your last route while it keeps checking…");
    }, SLOW_MS);
  }

  // last: the kept route to fall back on, if there is one
  function showProblem(err, last) {
    const lost = isLost(err);
    if (!last || !(lost || err.noLocation)) showError(lost ? loseService() : err);
    else if (lastShown) setStatus(lost ? NO_SERVICE : err.message, !lost);
    else showLast(last, lost ? NO_SERVICE : err.message, !lost);
  }

  window.addEventListener("online", () => {
    lostAt = 0;
    if (lastShown) setStatus("You're back online. Tap Update for new times.");
    else if (isHeldShown()) setStatus("");
    else if (!hasResults && !goBtn.disabled) {
      lastSearch = 0;
      searchOnOpen(true);
    }
  });

  // isAsked: they asked for new times, so it's worth a try even if there was no service a moment ago
  async function search(isAsked = false, isOpening = false) {
    const goal = currentGoal();
    if (!goal) {
      setStatus("Tap a place to see the way there.");
      return;
    }
    if (!isAsked && hold.get() && hold.get().key === keyOf(goal, byCar)) {
      showHeld();
      return;
    }
    if (!ready && (isOffline() || (!isAsked && Date.now() - lostAt < LOST_MS))) {
      const last = lastFor(goal);
      if (last && lastShown && lastShown.key === last.key) {
        setStatus(isAsked ? "Still no service." : NO_SERVICE);
        return;
      }
      if (last) {
        showLast(last, NO_SERVICE);
        return;
      }
    }
    watchSlow();
    if (goBtn.disabled) { // already searching: start over once it's done, as preferences may have changed
      searchAgain = { isAsked: isAsked || Boolean(searchAgain && searchAgain.isAsked) };
      return;
    }
    const known = ready;
    ready = null;
    const mine = (turn += 1);
    const isStale = () => searchAgain || mine !== turn || goal !== currentGoal(); // changed preferences, tab or place meanwhile
    lastSearch = Date.now();
    opening += 1; // no longer choosing where to go
    optionsEl.open = false;
    drawOptions(); // a chosen time may have passed
    goBtn.disabled = true;
    if (!lastShown || lastShown.key !== keyOf(goal, byCar)) { // the last route stays until there's a new one
      lastShown = null;
      hasResults = false;
      resultsEl.hidden = true;
      drawHeldBar();
    }
    try {
      if (!known && !fromInput.value.trim()) setStatus("Finding your location…");
      const origin = known ? known.origin : await getOrigin();
      const destination = destinationOf(goal);
      if (byCar) {
        setStatus("Checking traffic…");
        const trip = { origin, destination, goal };
        const found = await drives.find(trip);
        if (isStale()) return;
        if (!found.length) throw new Error(`Google can't find a way to drive to ${goal.home ? "home" : goal.name}. Check the address, with city and state.`);
        drives.show(found, trip);
        setStatus(`Updated ${fmtTime(new Date())}`);
        return;
      }
      setStatus("Checking trains…");
      // Google returns a few trips at a time, so long trips are looked up by each kind of transport.
      const from = known ? new Date(Math.max(...known.trips.map((t) => t.leaveBy)) + 60000) : chosenTime();
      const searches = (trainsOnly.checked ? [RAIL, null, BUS] : [null, RAIL, BUS]).map((modes) => ({ modes, from }));
      const load = async (s) => {
        const found = (await fetchRoutes(origin, destination, s.from, s.modes)).map((r) => toTrip(r)).filter(Boolean);
        s.from = new Date(found.length ? Math.max(...found.map((t) => t.leaveBy)) + 60000 : (s.from || Date.now()).valueOf() + 12 * HOUR); // where later trips continue
        return found;
      };
      const loadAll = async (list) => (await Promise.all(list.map((s) => load(s).catch(() => [])))).flat();

      const at = (chosenTime() || Date.now()).valueOf() / 1000;
      const own = goal.route && await studio.timeRoute(goal.route, { origin, destination: destinationOf(goal.route.goal), at });
      if (own && !own.trip) throw new Error(own.problem);
      let trips = known ? [...known.trips] : own ? [own.trip] : await load(searches[0]);
      let widened = "";
      let ends = null;
      let finder = null; // Amtrak, Greyhound and FlixBus from their own timetables
      if (!trips.length || trips.some((t) => t.isLong)) {
        setStatus("Checking trains and buses…");
        if (trainsOnly.checked) widened = trips.length ? "This is a long trip, so buses are included." : "No trains go there at that time, so buses are included.";
        const [more, found] = await Promise.all([loadAll(searches.slice(1)), findEnds(origin, destination)]);
        trips = uniqueTrips([...trips, ...more]);
        ends = found;
        if (ends && metersBetween(ends.start, ends.end) > LONG_TRIP_METERS) {
          finder = longTripFinder(ends, origin, destination);
          showClosestStops(ends, goal);
        }
      }
      let timetabled = null;
      let noTimetables = false;
      if (finder && !trips.length) {
        setStatus("Checking Amtrak, Greyhound and FlixBus…");
        timetabled = await finder.next().catch(() => null);
        if (!timetabled) noTimetables = true;
        trips = uniqueTrips(timetabled || []);
      }
      if (isStale()) return;
      if (!trips.length) {
        const walk = ends && await walkThere(origin, destination, ends);
        if (isStale()) return;
        if (walk) {
          showOnlyWalk(walk, origin, goal);
          return;
        }
        showNoTrips(goal, ends);
        if (noTimetables) setStatus("Couldn't check Amtrak, Greyhound and FlixBus just now, and Google has no trips at that time. Try again in a minute.", true);
        return;
      }
      rememberStops(trips);
      const p = known ? known.p : await prefsForTrip(origin.location ? origin.location.latLng : trips[0].start, trips, Boolean(goal.home));
      startedNear = p.source;
      let walk = known ? known.walk : null;
      if (!own && !known) [trips, walk] = await Promise.all([addPreferredTrips(trips, origin, destination, p), walkThere(origin, destination, p.ends)]);
      if (isStale()) return;
      const title = goal.home ? "Quickest way home" : `Quickest way to ${goal.name}`;
      let picked = known ? known.trip : null; // the option tapped in the list
      if (picked && picked !== walk) trips = [picked, ...trips.filter((t) => t !== picked && !isSameRides(t, picked))];
      const pickTrip = (t) => {
        if (t !== walk && !trips.includes(t)) trips.push(t); // a backup joins the options once it's tapped
        picked = t;
        show();
        bestEl.scrollIntoView({ behavior: "smooth", block: "start" });
      };

      // What to take after missing a trip: the same trains when they next run, or another option still within reach.
      const backups = new Map(); // trip -> a promise of its backup, or of null
      async function findBackup(trip) {
        const boarding = (t) => t.rides[0].t.stopDetails;
        const missed = Date.parse(boarding(trip).departureTime);
        const isLater = (t) => Boolean(t) && Date.parse(boarding(t).departureTime) > missed;
        const isInReach = (t) => isLater(t) && (t.leaveBy >= missed || boarding(t).departureStop.name === boarding(trip).departureStop.name);
        const again = trip.isLong ? null : await studio.sameAt(trip, { origin, destination: endOf(trip, destination) }).catch(() => null);
        let options = [...trips.filter(isInReach), ...[again].filter(isLater)];
        if (!options.length && !trip.isLong) options = (await fetchRoutes(origin, destination, new Date(missed + 60000)).catch(() => [])).map((r) => toTrip(r)).filter(isInReach);
        if (!options.length) return null;
        const rank = ranker(options, p);
        return options.sort((a, b) => rank(a) - rank(b) || a.arriveBy - b.arriveBy)[0];
      }
      let isSettled = false; // all the options are in
      const backupFor = (trip) => {
        const box = el("button", { type: "button", className: "backup" });
        drawBackup(box, trip);
        if (isSettled && !backups.has(trip)) backups.set(trip, findBackup(trip));
        if (backups.has(trip)) backups.get(trip).then((next) => drawBackup(box, trip, next, pickTrip));
        return box;
      };

      // The train before, which only shows while it can be caught
      const befores = new Map();
      const beforeFor = (trip) => {
        const box = el("button", { type: "button", className: "backup", hidden: true });
        if (isSettled && !befores.has(trip)) befores.set(trip, findBefore(trip, origin, endOf(trip, destination)));
        if (befores.has(trip)) befores.get(trip).then((before) => {
          const left = before ? boardsAt(before) - walkTo(before) * HURRY - Date.now() : 0;
          if (left <= 0) return;
          box.hidden = false;
          drawBackup(box, trip, before, pickTrip, nameBefore(before));
          setTimeout(() => { box.hidden = true; }, left);
        });
        return box;
      };

      const show = () => {
        const rank = ranker(trips, p);
        trips.sort((a, b) => rank(a) - rank(b) || a.arriveBy - b.arriveBy);
        const options = withWalk(trips, walk);
        if (picked && !options.includes(picked)) picked = trips.find((t) => isSameTrip(t, picked)); // replaced by a better version
        const shown = picked || options[0];
        const isBest = shown === options[0];
        const far = own && own.farFrom ? `You're too far away to walk to ${own.farFrom}, so this starts there.` : "";
        const notes = [shown.tip, far, isBest && !shown.isWalk && widened, isBest && !own && !shown.isWalk && prefsNote(trips, p, goal)].filter(Boolean).join(" ");
        renderBest(shown, origin, goal, shown.custom ? `★ ${shown.custom.name}` : !isBest ? "Another option" : shown.isWalk ? "Close enough to walk" : p.any ? "Best for your preferences" : title, notes, p, ...(shown.isWalk ? [] : [beforeFor(shown), backupFor(shown)]));
        renderOthers(options, shown, pickTrip);
        bestEl.hidden = false;
        moreWays.hidden = !trips.some((t) => t.isLong);
        laterTrips.hidden = false;
        revealResults();
        drawRoute(shown);
        keepShown(options, shown);
      };
      let kept = null;
      const keepShown = (list, shown) => {
        const about = { goal, origin, byCar: false, list, shown };
        kept = about;
        keepLast(about);
        if (!isSettled) return;
        window.trainStops.keep(shown.rides);
        if (backups.has(shown)) backups.get(shown).then((next) => { if (next && kept === about && goal === currentGoal()) keepLast({ ...about, next }); });
      };
      laterTrips.onclick = async () => {
        laterTrips.disabled = true;
        const before = trips.length;
        trips = uniqueTrips([...trips, ...(await Promise.all([loadAll(searches), finder ? finder.next().catch(() => []) : []])).flat()]);
        laterTrips.disabled = false;
        laterTrips.textContent = trips.length > before ? "Show later trips" : "No later trips found. Try again";
        if (goal === currentGoal() && trips.length > before) show();
      };
      laterTrips.textContent = "Show later trips";
      show();
      if (!own && !known) setStatus(finder ? "Checking Amtrak, Greyhound and FlixBus…" : "Checking for express shortcuts…");
      const [extra, saved] = own || known ? [[], []] : await Promise.all([
        finder ? timetabled || finder.next().catch(() => []) : lookFurther(trips, origin, destination, p),
        finder ? [] : studio.tripsLike(trips, p.ends, { origin, destination, at }).catch(() => []),
      ]);
      if (isStale()) return;
      if (extra.length && extra !== timetabled) trips = finder ? uniqueTrips([...trips, ...extra]) : [...trips, ...extra];
      joinOwn(trips, saved);
      isSettled = true;
      show();
      setStatus(`Updated ${fmtTime(new Date())}`);
    } catch (err) {
      if (!isStale()) showProblem(err, (isOpening && lastOfAll()) || lastFor(goal));
    } finally {
      clearTimeout(slowTimer);
      goBtn.disabled = false;
      if (goal !== currentGoal() && !searchAgain && !lastShown) setStatus("");
      if (searchAgain) {
        const { isAsked: wasAsked } = searchAgain;
        searchAgain = null;
        search(wasAsked);
      }
    }
  }

  function showError(err) {
    setStatus(err.message || String(err), true);
    optionsEl.open = true; // where the way out is
  }

  searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    search(true);
  });

  // Opening the app shows the way home. Someone who's there already sees the way to their usual place instead.
  // Without service it shows the last route instead, wherever that went. isOpening: the app was just opened, or a tab in it.
  async function searchOnOpen(isOpening = false) {
    if (document.visibilityState !== "visible" || finderEl.hidden) return;
    hold.drop();
    const held = hold.get();
    if (held && (isOpening || (tab === homeTab && isOnHomeTab(held.goal)))) {
      showHeld();
      hold.locate();
      return;
    }
    if (!currentGoal() || fromInput.value.trim()) return;
    if (Date.now() - lastSearch <= STALE_MS) return;
    const last = () => (isOpening ? lastOfAll() : [homeGoal, usualPlace()].map((goal) => goal && lastFor(goal)).filter(Boolean).sort((a, b) => b.at - a.at)[0]);
    if (tab === homeTab) {
      if (isOffline() && last()) {
        showLast(last(), NO_SERVICE);
        return;
      }
      lastSearch = Date.now();
      watchSlow();
      const mine = (opening += 1);
      idle = mine;
      setStatus("Finding your location…");
      const isThere = await getPosition().then(isHome).catch((err) => { if (mine === opening) showProblem(err, last()); });
      if (mine !== opening || isThere === undefined) return;
      side = isThere && usualPlace() ? "usual" : "home";
      drawGoal();
      if (isThere && side === "home") {
        clearResults();
        setStatus(destinations.length ? "You're home. Pick where you usually go from here, and the app will open to that." : "You're home. Save the place you usually go under My places to see trains there.");
        return;
      }
    }
    search(false, isOpening);
  }

  // Phones keep the app in memory, so opening it again may not reload the page. After a short look at something else
  // it carries on where it was; otherwise it starts over with the way home. A form being filled in is left alone.
  const AWAY_MS = 2 * 60000;
  let leftAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      leftAt = Date.now();
      return;
    }
    if (finderEl.hidden) return;
    if (isHeldShown()) {
      hold.drop(); // it may be over by now
      if (hold.get()) {
        updateHeld();
        hold.locate();
        return;
      }
      clearResults();
    }
    if (Date.now() - leftAt > AWAY_MS) {
      fromInput.value = "";
      byCar = false;
      drawTravel();
      setLeaving(false);
      lastSearch = 0;
      if (tab === homeTab) searchOnOpen(true);
      else showTab(homeTab, true); // searches too
    } else if (!hasResults) searchOnOpen();
    else if (!lastShown && currentGoal() && !optionsEl.open && Date.now() - lastSearch > STALE_MS) search(); // same trip, new times
  });

  // ---- Init ----
  drawGoal();
  drawOptions();
  renderDestinations();
  if (openSetupLink()) { /* setup is showing, filled in from the link */ }
  else if (settings.home && settings.key) {
    showFinder();
    searchOnOpen(true);
  } else showSetup(false);
})();
