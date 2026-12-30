/* Driving: the ways to go by car, someone's own preferences and routes, and Google Maps opened on the very route they picked.
   A drive is one answer from Google: { seconds, slower, meters, line, roads, crossings, hasTolls, ... }.
   A saved route is { id, name, goal, first, avoid, pins: [{ at, name }], line, by }: its pins hold it to its line. */
window.trainDrive = (() => {
  "use strict";

  const { el } = window.trainLive.kit;
  const maps = window.trainRoads;
  const { metersBetween } = maps;
  const $ = (sel) => document.querySelector(sel);
  const FIELDS = ["duration", "staticDuration", "distanceMeters", "warnings", "polyline.encodedPolyline", "legs.steps.distanceMeters", "legs.steps.navigationInstruction.instructions"].map((f) => `routes.${f}`).join();
  const AVOIDABLE = { tolls: ["Tolls", "avoidTolls"], highways: ["Highways", "avoidHighways"], ferries: ["Ferries", "avoidFerries"] }; // what both Google's routes and its links can avoid
  const SLOW_SECONDS = 120;
  const CLOSE_METERS = 2000;
  const JOIN_METERS = 1200;
  let lent = null; // from the trip planner: see setUp in train.js

  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(`trainhome.${key}`)) || fallback; } catch { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(`trainhome.${key}`, JSON.stringify(value)); } catch { /* storage blocked */ } };
  const prefs = { avoid: [], roads: "", avoidRoads: "", ...read("drivePrefs", {}) };
  let routes = read("drives", []);

  const splitList = (text) => String(text || "").split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
  const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);
  const seconds = (duration) => parseInt(duration || "0", 10) || 0;
  const rounded = (at) => at.map((n) => Number(n.toFixed(5)));
  const place = ([latitude, longitude]) => ({ location: { latLng: { latitude, longitude } } });

  // ---- Google ----
  const modifiers = (avoid = prefs.avoid) => (avoid.length ? { routeModifiers: Object.fromEntries(avoid.map((what) => [AVOIDABLE[what][1], true])) } : {});

  function toDrive(route, about) {
    const steps = (route.legs || []).flatMap((leg) => leg.steps || []).map((s) => ({ meters: s.distanceMeters || 0, text: (s.navigationInstruction || {}).instructions || "" }));
    const line = maps.lineOf(maps.decode(route.polyline.encodedPolyline));
    const time = seconds(route.duration);
    return {
      ...about, line, seconds: time, slower: time - seconds(route.staticDuration), meters: route.distanceMeters || 0,
      roads: maps.allRoads(line, steps), crossings: maps.crossingsOf(line),
      turns: steps.filter((s) => s.text).map((s) => ({ ...s, text: s.text.replace(/\n+/g, ". ") })),
      hasZone: maps.usesZone(line), hasTolls: [...(route.warnings || []), ...steps.map((s) => s.text)].some((text) => /\btolls?\b/i.test(text)), warnings: route.warnings || [],
    };
  }

  // The ways from one place to another, Google's own choice first. through: points to go by, which leaves just one way.
  // They're asked for as stops, since that's what they are in a Google Maps link.
  async function ask({ origin, destination }, { avoid, through = [] }) {
    const found = await lent.callRoutes({
      origin, destination, ...lent.inTraffic("TRAFFIC_AWARE_OPTIMAL"), polylineQuality: "HIGH_QUALITY", languageCode: "en-US", units: "IMPERIAL", ...modifiers(avoid),
      ...(through.length ? { intermediates: through.map((at) => place(rounded(at))) } : { computeAlternativeRoutes: true }),
    }, FIELDS);
    return found.filter((r) => r.polyline && r.polyline.encodedPolyline).map((route, i) => toDrive(route, { avoid, isGoogles: !i && !through.length }));
  }
  const askThrough = (trip, avoid) => async (through) => (await ask(trip, { avoid, through }))[0];

  // The points that make Google Maps take a drive's roads: { points, isExact }.
  function holdOf(drive, list, trip) {
    if (!drive.held) {
      drive.held = maps.hold(drive, { rivals: list.filter((d) => d !== drive), ask: askThrough(trip, drive.avoid) }).catch(() => ({ points: [], isExact: false }));
    }
    return drive.held;
  }

  function mapsLink({ origin, destination }, points, avoid) {
    const query = new URLSearchParams({
      api: "1", ...(origin.address && { origin: origin.address }), // otherwise it starts where they are, ready to go
      destination: destination.address, travelmode: "driving",
      ...(points.length && { waypoints: points.map((at) => rounded(at).join()).join("|") }),
      ...(avoid.length && { avoid: avoid.join() }),
    });
    return `https://www.google.com/maps/dir/?${query}`;
  }

  // ---- Preferences ----
  const uses = (drive, wanted) => (maps.isZone(wanted) ? drive.hasZone : drive.roads.some((road) => maps.isRoad(road, wanted)));
  const usesAny = (drive, list) => list.some((wanted) => uses(drive, wanted));
  const hasPrefs = () => Boolean(prefs.avoid.length || splitList(prefs.roads).length || splitList(prefs.avoidRoads).length);
  const markOf = (road) => ["avoidRoads", "roads"].find((field) => splitList(prefs[field]).some((wanted) => maps.isRoad(road, wanted))) || "";

  function savePrefs(changes) {
    Object.assign(prefs, changes);
    write("drivePrefs", prefs);
  }

  function markRoad(road, field) {
    const without = (list) => splitList(list).filter((wanted) => !maps.isRoad(road, wanted));
    const lists = { roads: without(prefs.roads), avoidRoads: without(prefs.avoidRoads) };
    if (field) lists[field].push(road.name.replace(/[,;]/g, " "));
    savePrefs({ roads: lists.roads.join(", "), avoidRoads: lists.avoidRoads.join(", ") });
    lent.searchAgain();
  }

  // Smaller is better. Preferences choose between drives of about the same length, not one that takes far longer.
  const TOO_SLOW = 100;
  const AVOIDED = 10;
  function ranker(list, own) {
    const quickest = Math.min(...list.map((d) => d.seconds));
    const limit = quickest + Math.max(1800, quickest / 2);
    const wanted = splitList(prefs.roads).filter((name) => list.some((d) => uses(d, name))); // others aren't on the way
    return (drive) => {
      if (drive.custom) return drive.custom === own ? -2 : drive.custom.first ? -1 : drive.seconds > limit ? TOO_SLOW : 0;
      if (drive.seconds > limit) return TOO_SLOW;
      const missed = wanted.filter((name) => !uses(drive, name)).length;
      return (usesAny(drive, splitList(prefs.avoidRoads)) ? AVOIDED : 0) + (missed ? (4 * missed) / wanted.length : 0) + (prefs.avoid.includes("tolls") && drive.hasTolls ? 3 : 0);
    };
  }

  // The other crossings of a river that make sense for a trip, those least out of the way first.
  function crossingsFor({ crossing, way }, { points }) {
    const detour = (x) => metersBetween(points[0], x[way]) + metersBetween(x[way], points.at(-1));
    const furthest = metersBetween(points[0], points.at(-1)) * 2 + 12000;
    return maps.CROSSINGS.filter((x) => x.river === crossing.river && x[way] && detour(x) < furthest).sort((a, b) => detour(a) - detour(b));
  }

  // Google only avoids tolls, highways and ferries. For a road someone prefers, or doesn't, it's asked to go through a point
  // on that road, or on another crossing.
  const MAX_TRIES = 4;
  async function byPreferredRoads(list, trip) {
    const [first] = list;
    const [wanted, unwanted] = [splitList(prefs.roads), splitList(prefs.avoidRoads)];
    const [liked, disliked] = [wanted, unwanted].map((names) => names.flatMap(maps.crossingNamed));
    const isBad = (x) => disliked.includes(x) || (unwanted.some(maps.isZone) && maps.isInZone(x.in || x.out));
    const good = list.filter((d) => !usesAny(d, unwanted));
    const crossings = first.crossings.map((c) => crossingsFor(c, first.line).filter((x) => liked.includes(x)).map((x) => ({ x, at: x[c.way] }))[0]).filter(Boolean);
    const tries = [];
    if (crossings.length && !good.some((d) => crossings.every(({ x }) => d.crossings.some((c) => c.crossing === x)))) tries.push(crossings.map(({ at }) => at));
    for (const name of wanted.filter((n) => !maps.crossingNamed(n).length && !list.some((d) => uses(d, n)))) {
      const at = maps.highwayOnWay(name, first.line);
      if (at) tries.push([at]);
    }
    if (!good.length) {
      // A crossing they'd rather not take has to be another one. To stay off a highway, another crossing may do it too.
      const bad = first.crossings.find((c) => isBad(c.crossing)) || first.crossings.find((c) => maps.RIVERS[c.crossing.river]);
      if (bad) tries.push(...crossingsFor(bad, first.line).filter((x) => x !== bad.crossing && !isBad(x)).slice(0, 2).map((x) => [x[bad.way]]));
    }
    const through = (points, avoid = prefs.avoid) => ask(trip, { avoid, through: points }).catch(() => []);
    const isOnHighways = !good.length && !prefs.avoid.includes("highways") && unwanted.some((name) => maps.highwayNamed(name) && uses(first, name));
    const found = await Promise.all([...tries.slice(0, isOnHighways ? MAX_TRIES - 1 : MAX_TRIES).map((points) => through(points)), ...(isOnHighways ? [through([], [...prefs.avoid, "highways"])] : [])]);
    return found.map(([drive]) => drive && { ...drive, isGoogles: false }).filter(Boolean);
  }

  // ---- Finding the ways there ----
  const goesTo = (route, goal) => (route.goal.home ? Boolean(goal.home) : !goal.home && route.goal.address === goal.address);

  // A saved route from where they are now, which may be partway along it, with today's traffic.
  async function timeSaved(route, trip, start) {
    const whole = maps.lineOf(maps.decode(route.line));
    const joined = maps.nearestOn(whole, start);
    const line = maps.restOf(whole, joined.meters);
    const joinWithin = joined.meters < JOIN_METERS && joined.away < JOIN_METERS ? JOIN_METERS : Infinity; // from around the corner, soon; from elsewhere, wherever it makes sense
    const pins = route.pins.map(({ at }) => maps.nearestOn(line, at)).filter((spot) => spot.away < 60 && spot.meters > 100).map((spot) => spot.meters);
    const { got, points, isExact } = await maps.hold({ line, roads: [] }, { pins, joinWithin, ask: askThrough(trip, route.avoid) });
    return got && { ...got, custom: route, held: Promise.resolve({ points, isExact }) };
  }

  // Every way to go worth showing, the best first.
  async function find(trip) {
    await maps.loadHighways();
    const { origin, goal } = trip;
    const own = goal.drive && (routes.find((r) => r.id === goal.drive.id) || goal.drive); // it may come from a kept trip
    const google = ask(trip, { avoid: own ? own.avoid : prefs.avoid });
    google.catch(() => {}); // told below
    const start = origin.location ? Object.values(origin.location.latLng) : ((await google)[0] || { line: { points: [] } }).line.points[0];
    if (!start) return [];
    const isClose = (route) => {
      const line = maps.lineOf(maps.decode(route.line));
      return metersBetween(line.points[0], start) < CLOSE_METERS || maps.nearestOn(line, start).away < CLOSE_METERS / 4;
    };
    const saved = routes.filter((route) => route === own || (goesTo(route, goal) && isClose(route))).slice(-4);
    const [timed, found] = await Promise.all([Promise.all(saved.map((route) => timeSaved(route, trip, start).catch((err) => { if (route === own) throw err; return null; }))), google]);
    const list = [...found];
    if (list.length && !own) list.push(...await byPreferredRoads(list, trip));
    const customs = timed.filter(Boolean);
    if (own && !customs.some((d) => d.custom === own)) throw new Error(`Google can't drive “${own.name}” from here. Edit the route, or pick the place itself.`);
    const all = [...customs, ...list.filter((d, i) => ![...customs, ...list.slice(0, i)].some((other) => maps.isSameWay(other.line, d.line)))];
    const rank = ranker(all, own);
    return all.sort((a, b) => rank(a) - rank(b) || a.seconds - b.seconds);
  }

  // ---- What sets a drive apart, in two names ----
  function namesFor(drive, others) {
    const crossing = drive.roads.find((r) => r.crossing);
    const longest = maps.mainRoads(drive.roads, 12).filter((r) => !r.crossing).sort((a, b) => b.meters - a.meters);
    const apart = longest.filter((r) => r.meters > drive.line.length / 10 && !others.some((o) => o.roads.some((x) => x.names.some((name) => r.names.includes(name)))));
    return [...new Set([crossing, ...(crossing ? [] : longest.slice(0, 1)), ...apart, ...longest].filter(Boolean).map((r) => maps.shortName(r.name)))].slice(0, 2);
  }

  // ---- The drive on screen ----
  const [bestEl, othersEl, othersWrap] = [$("#best"), $("#others"), $("#othersWrap")];
  const pillFor = (text) => el("span", { className: "pill", textContent: text });
  const milesOf = (meters) => `${(meters / 1609.344).toFixed(1)} mi`;
  let screen = null; // { list, trip, picked }

  function markChoices(road) {
    const mark = markOf(road);
    const choice = (field, text) => {
      const button = el("button", { type: "button", textContent: text, ariaPressed: String(mark === field) });
      button.addEventListener("click", () => markRoad(road, mark === field ? "" : field));
      return button;
    };
    return el("div", { className: "marks" },
      el("div", { className: "chips" }, choice("roads", "★ Preferred"), choice("avoidRoads", "✕ Not preferred")),
      el("p", { className: "hint", textContent: `Preferred: drives on ${maps.shortName(road.name)} come first. Not preferred: they come last. Tap again to undo.` }));
  }

  // The main roads in order, to tap and mark.
  function roadLine(drive) {
    const slot = el("div");
    let open = null;
    const names = maps.mainRoads(drive.roads, 5).map((road) => {
      const mark = markOf(road);
      const button = el("button", { type: "button", className: "station-name", textContent: `${mark === "roads" ? "★ " : mark ? "✕ " : ""}${maps.shortName(road.name)}`, ariaExpanded: "false" });
      button.addEventListener("click", () => {
        if (open) open.ariaExpanded = "false";
        open = open === button ? null : button;
        if (open) open.ariaExpanded = "true";
        slot.replaceChildren(...(open ? [markChoices(road)] : []));
      });
      return button;
    });
    return names.length ? el("div", { className: "roads" }, "Via ", ...names.flatMap((name, i) => (i ? [" › ", name] : [name])), slot) : "";
  }

  function noteFor(drive, list) {
    const notes = [];
    const avoided = splitList(prefs.avoidRoads).filter((name) => uses(drive, name));
    if (drive.custom) notes.push("This is one of your routes.");
    else if (avoided.length && list.every((d) => usesAny(d, avoided))) notes.push(`Every way there takes ${listed(avoided)} right now. Edit the route to go around it.`);
    else if (drive.avoid.includes("tolls") && drive.hasTolls) notes.push("Google sees no good way around the tolls.");
    else if (drive.avoid.length) notes.push(`Avoiding ${listed(drive.avoid)}.`);
    const sooner = Math.round((drive.seconds - Math.min(...list.map((d) => d.seconds))) / 60);
    if (sooner >= 1 && drive === list[0]) notes.push(`Another option below is ${sooner} min quicker.`);
    return notes.join(" ");
  }

  // Opens Google Maps on this drive. Unless it's the one Google would pick itself, that takes points to hold it there.
  function mapsButton(drive, { list, trip, picked }, hint) {
    const button = el("a", { className: "btn", target: "_blank", rel: "noopener", textContent: "Open in Google Maps" });
    const ready = ({ points, isExact }) => {
      button.href = mapsLink(trip, points, drive.avoid);
      button.classList.remove("wait");
      const stops = points.length === 1 ? "The stop it shows just keeps you on it" : `The ${points.length} stops it shows just keep you on it`;
      hint.textContent = !points.length ? "" : isExact ? `Opens on this exact route. ${stops}${points.length > maps.BROWSER_PINS ? ", and need the Google Maps app" : ""}.` : "Google Maps may change part of this route.";
    };
    if (drive.isGoogles && drive !== picked && !drive.custom) ready({ points: [], isExact: true });
    else {
      button.classList.add("wait");
      hint.textContent = "Making sure Google Maps takes the same roads…";
      holdOf(drive, list, trip).then(ready);
    }
    return button;
  }

  // A drive as a trip to read without service, with its turns.
  const asTrip = (drive, others, leaveBy) => ({
    isDrive: true, meters: drive.meters, turns: drive.turns, names: [...namesFor(drive, others), ...(drive.hasTolls ? ["Tolls"] : [])], warning: drive.warnings.join(" "), custom: drive.custom,
    parts: [{ type: "drive", seconds: drive.seconds, meters: drive.meters }], leaveBy, arriveBy: new Date(leaveBy.getTime() + drive.seconds * 1000),
  });

  function drawDrive() {
    const { list, trip, picked } = screen;
    const { goal } = trip;
    const drive = picked || list[0];
    const at = lent.chosenTime();
    const arrive = new Date((at || Date.now()).valueOf() + drive.seconds * 1000);
    const traffic = drive.slower < SLOW_SECONDS ? "No traffic delays" : `Traffic adds ${lent.fmtSpan(drive.slower * 1000)}`;
    const title = drive.custom ? `★ ${drive.custom.name}` : drive !== list[0] ? "Another option" : hasPrefs() ? "Best for your preferences" : goal.home ? "Drive home" : `Drive to ${goal.name}`;
    const note = noteFor(drive, list);
    const change = hasPrefs() ? el("button", { type: "button", className: "link", textContent: "Change preferences" }) : null;
    if (change) change.addEventListener("click", lent.openPrefs);
    const linkHint = el("p", { className: "hint after" });
    const edit = el("button", { type: "button", className: "btn btn-ghost", textContent: "Draw or edit" });
    edit.addEventListener("click", () => openStudio(drive.custom ? { route: drive.custom } : { drive, list, trip }));
    bestEl.replaceChildren(
      el("div", { className: "eyebrow", textContent: title }),
      el("div", { className: "leave drive" }, `${lent.fmtSpan(drive.seconds * 1000)} · `, el("span", { textContent: `${goal.home ? "home" : "there"} by ${lent.fmtWhen(arrive)}` })),
      el("p", { className: "summary drive" }, `${milesOf(drive.meters)} · ${drive.hasTolls ? "Tolls · " : ""}`, el("span", { className: drive.slower < SLOW_SECONDS ? "" : "slow", textContent: at ? `${traffic}, usually` : traffic })),
      window.trainEras.song("Getaway Car"),
      note || change ? el("p", { className: "summary note" }, note, change && " ", change) : "",
      roadLine(drive),
      el("div", { className: "two-buttons" }, mapsButton(drive, screen, linkHint), edit),
      linkHint,
      el("p", { className: "hint after", textContent: [...drive.warnings.filter((text) => !/toll/i.test(text)), "Time without parking. Tap a road to mark it Preferred or Not preferred."].join(" ") }),
    );
    const isMixed = list.some((d) => !d.hasTolls); // otherwise they're nothing to compare
    othersEl.replaceChildren(...list.map((option) => {
      const names = namesFor(option, list.filter((d) => d !== option));
      const pick = el("button", { type: "button", ariaCurrent: String(option === drive) },
        el("span", { className: "times", textContent: lent.fmtSpan(option.seconds * 1000) }),
        option.custom ? el("span", { className: "title", textContent: `★ ${option.custom.name}` }) : null,
        el("span", { className: "lines" }, ...[...names, ...(isMixed && option.hasTolls ? ["Tolls"] : [])].map(pillFor)));
      pick.addEventListener("click", () => {
        screen.picked = option;
        drawDrive();
        bestEl.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      return el("li", { className: option.custom ? "own" : "" }, pick);
    }));
    othersWrap.hidden = list.length < 2;
    lent.showResults(drive.line.points);
    const trips = list.map((d) => asTrip(d, list.filter((other) => other !== d), new Date((at || Date.now()).valueOf())));
    lent.keepLast(trip, trips, trips[list.indexOf(drive)]);
  }

  // A search done again keeps the route that was picked, as long as it's still among them.
  function show(list, trip) {
    const before = screen && screen.trip.goal === trip.goal && screen.picked;
    const picked = before ? list.find((d) => (before.custom ? d.custom === before.custom : maps.isSameWay(d.line, before.line))) : null;
    screen = { list, trip, picked };
    drawDrive();
  }

  // ---- Preferences form ----
  const avoidChips = (chosen, onChange) => Object.entries(AVOIDABLE).map(([what, [name]]) => {
    const chip = el("button", { type: "button", textContent: name, ariaPressed: String(chosen.includes(what)) });
    chip.addEventListener("click", () => onChange(Object.keys(AVOIDABLE).filter((w) => (w === what ? !chosen.includes(w) : chosen.includes(w)))));
    return chip;
  });
  let formAvoid = [];
  const formField = (name) => $(`#drivePrefs [name="${name}"]`);
  function drawPrefs() {
    formAvoid = prefs.avoid;
    const chips = el("div", { className: "chips" });
    const draw = () => chips.replaceChildren(...avoidChips(formAvoid, (avoid) => { formAvoid = avoid; draw(); }));
    draw();
    const field = (name, label, example) => el("label", {}, label, el("input", { type: "text", name, value: prefs[name], placeholder: `e.g. ${example}`, autocomplete: "off" }));
    const isNamed = (name) => (wanted) => maps.knownAs(wanted).includes(name);
    const list = window.trainRoadList.create({
      whereabouts: lent.whereabouts,
      markOf: (name) => ["avoidRoads", "roads"].find((f) => splitList(formField(f).value).some(isNamed(name))) || "",
      mark: (name, marked) => {
        for (const f of ["roads", "avoidRoads"]) formField(f).value = [...splitList(formField(f).value).filter((wanted) => !isNamed(name)(wanted)), ...(f === marked ? [name] : [])].join(", ");
      },
    });
    const boxes = [field("roads", "★ Preferred, with commas between", "Lincoln Tunnel"), field("avoidRoads", "✕ Not preferred", "Cross Bronx Expy")];
    for (const label of boxes) label.addEventListener("input", list.draw);
    $("#drivePrefs").replaceChildren(el("div", {}, el("span", { className: "hint", textContent: "Avoid" }), chips), list.element, ...boxes);
  }
  const readPrefs = () => savePrefs({ avoid: formAvoid, ...Object.fromEntries(["roads", "avoidRoads"].map((name) => [name, formField(name).value.trim()])) });

  // ---- The studio ----
  const studioEl = $("#driveStudio");
  const [summaryEl, pinsEl, choicesEl, nameInput, throughInput] = [$("#driveSummary"), $("#drivePins"), $("#driveChoices"), $("#driveName"), $("#driveThrough")];
  const SNAP_PIXELS = 24;
  let draft = null; // the route being made, whose pins are { at, name, river, isAuto, isDrawn }: isAuto ones only hold what was there before
  let work = null; // { trip, current, original, others, problem, stroke }: the drive as it is now, as it was, other ways to go, and a line just drawn
  let history = [];
  let turn = 0; // only the newest answer may show
  let isBusy = false;
  let isDrawing = false; // a finger on the map draws, rather than moves it

  const roadAt = (drive, at) => {
    const { meters } = maps.nearestOn(drive.line, at);
    const road = drive.roads.find((r) => r.meters && r.from <= meters && r.to >= meters);
    return road ? maps.shortName(road.name) : "a spot on the map";
  };
  const autoPins = (points, drive) => points.map((at) => ({ at: rounded(at), name: roadAt(drive, at), isAuto: true }));

  // From a drive on screen, or a saved route, which is looked at from its own start.
  async function openStudio({ drive, list = [], trip, route }) {
    await maps.loadHighways();
    history = [];
    turn += 1;
    if (route) {
      const line = maps.lineOf(maps.decode(route.line));
      draft = { ...route, pins: route.pins.map((pin) => ({ ...pin })) };
      work = { trip: { origin: place(line.points[0]), destination: lent.destinationOf(route.goal), goal: route.goal }, current: null, original: null, others: [] };
    } else {
      const { home, name, address } = trip.goal;
      const held = drive.isGoogles ? { points: [] } : await holdOf(drive, list, trip);
      draft = { name: "", goal: home ? { home } : { name, address }, avoid: drive.avoid, pins: autoPins(held.points, drive) };
      work = { trip, current: drive, original: drive, others: list.filter((d) => d !== drive) };
    }
    nameInput.value = draft.name;
    throughInput.value = "";
    $("#driveFirst").checked = Boolean(draft.first);
    setDrawing(false);
    lent.showStudio(studioEl);
    if (route) await update(true);
    else drawStudio(true);
  }

  const defaultName = () => `${draft.goal.home ? "Home" : draft.goal.name} by ${work.current ? namesFor(work.current, work.others)[0] || "car" : "car"}`;

  // Work out the drive again. When a point ended up on the far side of a divided road, it's moved across.
  async function update(isNewView) {
    const mine = (turn += 1);
    isBusy = true;
    drawStudio();
    const { trip } = work;
    let [current, problem] = [null, ""];
    try {
      const go = async (pins) => (await ask(trip, { avoid: draft.avoid, through: pins.map((p) => p.at) }))[0];
      current = await go(draft.pins);
      const across = current && draft.pins.map((pin) => (pin.isAuto || pin.isDrawn || pin.river ? null : maps.ownSide(current.line, pin.at)));
      if (mine === turn && across && across.some(Boolean)) {
        const moved = draft.pins.map((pin, i) => (across[i] ? { ...pin, at: rounded(across[i]) } : pin));
        const again = await go(moved);
        if (mine === turn && again && again.seconds < current.seconds) { current = again; draft.pins = moved; }
      }
      if (!current) problem = "Google can't drive that way. Undo, or move the point to a road.";
    } catch (err) {
      problem = err.message || String(err);
    }
    if (mine !== turn) return;
    isBusy = false;
    work.problem = problem;
    if (current) {
      work.current = current;
      work.original = work.original || current;
      for (const pin of draft.pins) if (!pin.isNamed && !pin.isDrawn && !pin.river) pin.name = roadAt(current, pin.at);
    }
    drawStudio(isNewView);
  }

  const remember = () => history.push(JSON.stringify({ pins: draft.pins, avoid: draft.avoid }));
  function change({ pins = draft.pins, avoid = draft.avoid }, isNewView) {
    remember();
    Object.assign(work, { stroke: null, isFollowed: false });
    Object.assign(draft, { pins, avoid });
    update(isNewView);
  }
  const kept = () => draft.pins.filter((pin) => !pin.isAuto); // what they chose themselves

  // Pins stay in the order the drive gets to them.
  function addPin(pin) {
    if (!work.current) return;
    const { line } = work.current;
    const { meters } = maps.nearestOn(line, pin.at);
    const place = draft.pins.findIndex((p) => maps.nearestOn(line, p.at).meters > meters);
    const pins = [...draft.pins];
    pins.splice(place < 0 ? pins.length : place, 0, { ...pin, at: rounded(pin.at) });
    change({ pins });
  }

  // ---- Drawing it ----
  const FINGER_PIXELS = 13; // about how far off a finger is
  async function followLine(stroke, metersPerPixel) {
    if (isBusy || !work.current) return;
    const mine = (turn += 1);
    const { trip, current, original, others } = work;
    isBusy = true;
    Object.assign(work, { stroke, isFollowed: false, problem: "" });
    drawStudio();
    const go = askThrough(trip, draft.avoid);
    let [found, problem] = [null, "Google can't drive along that line. Try drawing closer to the roads."];
    try {
      found = await window.trainDraw.follow(stroke, {
        line: current.line, pins: draft.pins, known: [...new Set([original, ...others])].filter((d) => d !== current).map((d) => d.line),
        reach: Math.max(60, Math.min(600, metersPerPixel * FINGER_PIXELS)),
        ask: (points) => (mine === turn ? go(points) : null),
      });
    } catch (err) {
      problem = err.message || String(err);
    }
    if (mine !== turn) return;
    isBusy = false;
    if (found) {
      remember();
      draft.pins = found.pins.map((pin) => ({ ...pin, at: rounded(pin.at), name: pin.name || roadAt(found.got, pin.at) }));
      Object.assign(work, { current: found.got, isFollowed: true });
      if (found.isClose) work.stroke = null;
    } else Object.assign(work, { problem, stroke: null });
    drawStudio();
  }

  function setDrawing(isOn) {
    isDrawing = isOn;
    $("#moveMap").ariaPressed = String(!isOn);
    $("#drawRoute").ariaPressed = String(isOn);
    sheet.show(isOn);
    if (map) map.setOptions({ zoomControl: !isOn }); // under the sheet it can't be tapped
    drawHint();
  }
  function drawHint() {
    $("#driveHint").textContent = work && work.stroke && !isBusy ? "This is the closest match to your line. Where it's off, zoom in and draw that part again."
      : work && work.isFollowed ? "The thick line is your route now. If any part is off, zoom in and draw over just that part."
      : isDrawing ? "Draw along the roads you want, or just the part to change. Two fingers move and zoom the map."
        : "Tap the map to go through that spot. Drag a number to move it.";
  }

  function pickCrossing(crossing, { way, meters, crossing: now }) {
    const pinned = draft.pins.find((pin) => pin.river === crossing.river);
    const others = kept().filter((pin) => pin !== pinned && !pin.isDrawn);
    if (pinned && now === crossing) return change({ pins: others }, true); // back to whichever is best
    const place = others.findIndex((p) => maps.nearestOn(work.current.line, p.at).meters > meters);
    const pins = [...others];
    pins.splice(place < 0 ? pins.length : place, 0, { at: crossing[way].slice(0, 2), name: crossing.name, river: crossing.river });
    return change({ pins }, true);
  }

  function drawChoices() {
    const section = (title, chips) => el("div", {}, el("span", { className: "hint", textContent: title }), el("div", { className: chips.length === 3 ? "chips in-a-row" : "chips" }, ...chips));
    const { current } = work;
    const rivers = new Map();
    for (const c of current ? current.crossings : []) if (maps.RIVERS[c.crossing.river] && !rivers.has(c.crossing.river)) rivers.set(c.crossing.river, c);
    choicesEl.replaceChildren(
      ...[...rivers.values()].map((c) => {
        const near = crossingsFor(c, current.line).slice(0, 4);
        const options = maps.CROSSINGS.filter((x) => near.includes(x) || x === c.crossing);
        return section(maps.RIVERS[c.crossing.river], options.map((x) => {
          const chip = el("button", { type: "button", textContent: x.name, ariaPressed: String(x === c.crossing) });
          chip.addEventListener("click", () => { if (x !== c.crossing || draft.pins.some((pin) => pin.river === x.river)) pickCrossing(x, c); });
          return chip;
        }));
      }),
      section("Avoid", avoidChips(draft.avoid, (avoid) => change({ avoid, pins: kept() }, true))),
    );
  }

  function drawSummary() {
    const { current, original, problem, trip } = work;
    if (problem) return summaryEl.replaceChildren(el("p", { className: "status error", textContent: problem }));
    if (isBusy || !current) return summaryEl.replaceChildren(el("p", { className: "leave", textContent: work.stroke ? "Following your line…" : "Checking traffic…" }), el("p", { className: "hint", textContent: "\u00a0" }));
    const arrive = new Date((lent.chosenTime() || Date.now()).valueOf() + current.seconds * 1000);
    const saved = Math.round((original.seconds - current.seconds) / 60);
    const compared = current === original ? "" : saved ? `${Math.abs(saved)} min ${saved > 0 ? "faster" : "slower"} than before` : "Same time as before";
    return summaryEl.replaceChildren(
      el("p", { className: "leave", textContent: `${lent.fmtSpan(current.seconds * 1000)} · ${trip.goal.home ? "home" : "there"} by ${lent.fmtWhen(arrive)}` }),
      el("p", { className: saved > 0 ? "better" : "hint", textContent: [milesOf(current.meters), current.hasTolls && "tolls", compared].filter(Boolean).join(" · ") }),
    );
  }

  const numbered = () => draft.pins.filter((pin) => !pin.isDrawn);
  function drawPins() {
    const row = (name, isGone, className = "") => {
      const remove = el("button", { type: "button", className: "link", textContent: "Remove", ariaLabel: `Remove ${name}` });
      remove.addEventListener("click", () => change({ pins: draft.pins.filter((p) => !isGone(p)) }));
      return el("li", { className }, el("span", { className: "name", textContent: name }), remove);
    };
    // What a drawn line needs to stay on its roads is one thing to them.
    pinsEl.replaceChildren(...numbered().map((pin) => row(pin.name, (p) => p === pin)), ...(draft.pins.some((p) => p.isDrawn) ? [row("The line you drew", (p) => p.isDrawn, "drawn")] : []));
    pinsEl.hidden = !draft.pins.length;
  }

  // ---- The studio's map ----
  let map = null;
  let drawn = [];
  const sheet = window.trainDraw.sheet($("#drawSheet"), { getMap: () => map, onDraw: followLine });
  $("#moveMap").addEventListener("click", () => setDrawing(false));
  $("#drawRoute").addEventListener("click", () => setDrawing(true));
  function drawStudio(isNewView) {
    drawSummary();
    drawPins();
    drawChoices();
    drawHint();
    nameInput.placeholder = defaultName();
    $("#undoDrive").disabled = !history.length;
    $("#saveDrive").disabled = isBusy || Boolean(work.problem) || !work.current;
    $("#copyDrive").disabled = $("#saveDrive").disabled;
    $("#copyDrive").hidden = $("#deleteDrive").hidden = !draft.id;
    drawMap(isNewView).catch(() => { $("#driveHint").textContent = "The map couldn't load. The choices below still work."; });
  }

  const placeOf = (event) => [event.latLng.lat(), event.latLng.lng()];
  // A tap right by one of the lines means that road.
  function snapped(at) {
    const reach = (SNAP_PIXELS * 156543 * Math.cos((at[0] * Math.PI) / 180)) / 2 ** map.getZoom();
    const spots = [work.current, ...work.others].filter(Boolean).map((d) => maps.nearestOn(d.line, at)).filter((spot) => spot.away < reach);
    return spots.length ? spots.reduce((a, b) => (b.away < a.away ? b : a)).at : at;
  }

  async function drawMap(isNewView) {
    await lent.loadMaps();
    const g = window.google.maps;
    if (!work || studioEl.hidden) return;
    const { color, mapScheme } = window.trainEras;
    if (!map || map.scheme !== mapScheme()) { // it can't be changed
      $("#driveMap").replaceChildren();
      map = Object.assign(new g.Map($("#driveMap"), { disableDefaultUI: true, zoomControl: true, clickableIcons: false, gestureHandling: "greedy", colorScheme: mapScheme() }), { scheme: mapScheme() });
      map.addListener("click", (event) => { if (!isBusy) addPin({ at: snapped(placeOf(event)) }); });
    }
    for (const thing of drawn) thing.setMap(null);
    const path = (drive) => drive.line.points.map(([lat, lng]) => ({ lat, lng }));
    const line = (drive, strokeColor, strokeWeight, zIndex) => new g.Polyline({ path: path(drive), map, clickable: false, strokeColor, strokeWeight, zIndex });
    const { current, original, others } = work;
    if (!current) return;
    const gray = [...new Set([original, ...others])].filter((d) => d !== current && !maps.isSameWay(d.line, current.line));
    const dot = (at) => new g.Marker({ position: at, map, clickable: false, icon: { path: g.SymbolPath.CIRCLE, scale: 6, fillColor: "#fff", fillOpacity: 1, strokeColor: color("--accent"), strokeWeight: 3 } });
    drawn = [
      ...gray.map((d) => line(d, "#7d869c", 5, 1)), line(current, color("--accent"), 6, 2),
      dot(path(current)[0]), dot(path(current).at(-1)),
      ...(work.stroke ? [new g.Polyline({ path: work.stroke.map(([lat, lng]) => ({ lat, lng })), map, clickable: false, strokeColor: color("--warn"), strokeOpacity: 0.8, strokeWeight: 3, zIndex: 3 })] : []),
      ...numbered().map((pin, i) => {
        const marker = new g.Marker({ position: { lat: pin.at[0], lng: pin.at[1] }, map, draggable: true, zIndex: 3, label: { text: String(i + 1), color: "#fff", fontWeight: "700" } });
        marker.addListener("dragend", (event) => change({ pins: draft.pins.map((p) => (p === pin ? { at: rounded(snapped(placeOf(event))) } : p)) }));
        return marker;
      }),
    ];
    if (isNewView) {
      const bounds = new g.LatLngBounds();
      path(current).forEach((at) => bounds.extend(at));
      map.fitBounds(bounds, 28);
    }
  }

  async function addTyped() {
    const text = throughInput.value.trim();
    if (!text || isBusy) return;
    const button = $("#addThrough");
    button.disabled = true;
    try {
      const { latitude, longitude } = await lent.locate(text);
      throughInput.value = "";
      addPin({ at: [latitude, longitude], name: text, isNamed: true });
    } catch (err) {
      work.problem = err.message || String(err);
      drawSummary();
      work.problem = "";
    } finally {
      button.disabled = false;
    }
  }
  $("#addThrough").addEventListener("click", addTyped);
  throughInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }); // rather than saving

  $("#undoDrive").addEventListener("click", () => {
    Object.assign(work, { stroke: null, isFollowed: false });
    Object.assign(draft, JSON.parse(history.pop()));
    update(true);
  });

  // ---- Saved routes ----
  async function save(asNew) {
    const { current, original, others, trip } = work;
    const mine = turn;
    const buttons = [$("#saveDrive"), $("#copyDrive")];
    for (const b of buttons) b.disabled = true;
    $("#saveDrive").textContent = "Saving…";
    // Their own points stay, and others are added to hold the rest of it.
    const pins = kept().map((pin) => ({ ...pin, ...maps.nearestOn(current.line, pin.at) }));
    const rivals = [...new Set([original, ...others])].filter((d) => d !== current);
    const hold = (list) => maps.hold(current, { rivals, pins: list.map((pin) => pin.meters), ask: askThrough(trip, draft.avoid) }).catch(() => ({ points: list.map((pin) => pin.at), isExact: false }));
    let held = await hold(pins);
    if (pins.length > maps.BROWSER_PINS) { // maybe fewer will do
      const fewer = await hold([]);
      if (fewer.isExact && fewer.points.length < held.points.length) held = fewer;
    }
    $("#saveDrive").textContent = "Save";
    for (const b of buttons) b.disabled = false;
    if (mine !== turn || studioEl.hidden) return;
    const id = (!asNew && draft.id) || `${Date.now()}`;
    let name = nameInput.value.trim() || defaultName();
    if (asNew && routes.some((r) => r.name === name)) name += " (2)";
    const own = (at) => pins.find((pin) => metersBetween(pin.at, at) < 5);
    const route = {
      id, name, goal: draft.goal, first: $("#driveFirst").checked, avoid: draft.avoid, by: namesFor(current, rivals), line: maps.encode(current.line.points),
      pins: held.points.map((at) => { const pin = own(at); return pin ? { at: rounded(at), name: pin.name, river: pin.river, isNamed: pin.isNamed, isDrawn: pin.isDrawn } : autoPins([at], current)[0]; }),
    };
    routes = routes.some((r) => r.id === id) ? routes.map((r) => (r.id === id ? route : r)) : [...routes, route];
    write("drives", routes);
    lent.onSave(route);
  }
  $("#driveForm").addEventListener("submit", (e) => { e.preventDefault(); save(false); });
  $("#copyDrive").addEventListener("click", () => save(true));
  $("#cancelDrive").addEventListener("click", () => { turn += 1; lent.onClose(); });
  $("#deleteDrive").addEventListener("click", () => {
    if (!window.confirm(`Delete “${draft.name}”?`)) return;
    routes = routes.filter((r) => r.id !== draft.id);
    write("drives", routes);
    lent.onSave(null);
  });

  function listRoutes(box, onOpen) {
    box.replaceChildren(...routes.map((route) => {
      const go = el("button", { type: "button", className: "go" },
        el("span", { className: "name", textContent: route.name }),
        el("span", { className: "lines" }, ...["🚗", ...route.by].map(pillFor)));
      go.addEventListener("click", () => onOpen(route));
      const edit = el("button", { type: "button", className: "link", textContent: "Edit" });
      edit.addEventListener("click", () => openStudio({ route }));
      return el("li", {}, go, edit);
    }));
  }

  return { setUp: (tools) => { lent = tools; }, find, show, modifiers, drawPrefs, readPrefs, listRoutes, count: () => routes.length, element: studioEl };
})();
