/* Places within ten miles of you, with their hours. Bank branches come from the FDIC's public list, which is only told a square
   about 60 miles wide. ATMs are the ones at those branches, plus others from atms.json. Public libraries come from libraries.json,
   and UPS, USPS and FedEx stores from shipping.json. Build.js makes these files for New York and New Jersey. */
window.trainNear = (() => {
  "use strict";

  const { el, metersBetween } = window.trainLive.kit;
  const { stateAt, lines } = window.trainHours;
  const $ = (sel) => document.querySelector(sel);
  const BRANCHES_URL = "https://api.fdic.gov/banks/locations";
  const MILE = 1609.344;
  const RADIUS_METERS = 10 * MILE;
  const WALK_METERS = MILE; // beyond this, trains are offered instead of a walk
  const FIRST = 6; // shown at first, shared by the brands picked
  const EACH_BRAND = 2; // but at least this many of each
  const MORE = 10; // added by each tap on "Show more"
  const MOST_TIMED = 100; // places Google times at once by train
  const SAME_PLACE_METERS = 120;
  const FAVORITE_METERS = 30; // how far a favorite's position may move when the lists are made again
  const KEEP_MS = 60 * 60000;
  const WAIT_MS = 8000; // for the times, before the list is shown without them
  // Each bank's certificate number at the FDIC
  const BANKS = { "Capital One": 4297, Chase: 628, "Bank of America": 3510, Citibank: 7213, "TD Bank": 18409, "Wells Fargo": 3511, "PNC Bank": 6384, Santander: 29950 };
  const FULL_SERVICE = "(11 OR 12)"; // a branch of its own, or one inside a store; the rest are drive-throughs, offices and so on
  // Brands to pick from. store: where the ones picked are kept.
  const brandsOf = (store, names, picked) => {
    try { picked = (JSON.parse(localStorage.getItem(store)) || picked).filter((name) => names.includes(name)); } catch { /* storage blocked */ }
    return { store, names, picked };
  };
  const banks = brandsOf("trainhome.banks", Object.keys(BANKS), ["Capital One", "Chase"]);
  const shippers = brandsOf("trainhome.shippers", ["UPS", "USPS", "FedEx"], ["UPS", "USPS", "FedEx"]);
  const KINDS = {
    bank: { button: $("#findBanks"), find: findBranches, brands: banks, many: "branches", maps: "branch" },
    atm: { button: $("#findAtms"), find: findAtms, brands: banks, many: "ATMs", maps: "ATM", about: "Many ATMs at branches also work after hours, but the banks don't list which. " },
    library: { button: $("#findLibraries"), find: findLibraries, many: "public libraries" },
    shipping: { button: $("#findShipping"), find: findStores, brands: shippers, many: "stores", maps: "store" },
    favorite: { button: $("#findFavorites"), find: findFavorites, many: "your favorites" },
  };

  const listEl = $("#nearList");
  const saved = new Map(); // what was asked -> { until, places }
  let lent = null; // from the trip planner: getHere, goByTrain, isByCar, timesTo, fmtSpan
  let kind = null; // one of KINDS, or null when closed
  let turn = 0; // only the newest list may show
  let result = null; // { here, places, shown }
  let isChoosing = false; // the brands are open to change
  let isOpenOnly = false; // "Open now" is on
  let favorites = []; // places without their hours, which are looked up each time
  try { favorites = JSON.parse(localStorage.getItem("trainhome.nearFavorites")) || []; } catch { /* storage blocked */ }

  const isSame = (a, b) => a.type === b.type && a.brand === b.brand && (a.type === "atm" || a.name === b.name) && metersBetween(a.at, b.at) < FAVORITE_METERS;
  const isFavorite = (place) => favorites.some((f) => isSame(f, place));
  const showFavoritesButton = () => { KINDS.favorite.button.hidden = !favorites.length && kind !== KINDS.favorite; };
  function toggleFavorite(place) {
    const { type, id, brand, name, onMaps, street, town, at } = place;
    favorites = isFavorite(place) ? favorites.filter((f) => !isSame(f, place)) : [...favorites, { type, id, brand, name, onMaps, street, town, at }];
    try { localStorage.setItem("trainhome.nearFavorites", JSON.stringify(favorites)); } catch { /* storage blocked */ }
    showFavoritesButton();
  }

  async function remember(asked, look) {
    const hit = saved.get(asked);
    if (hit && Date.now() < hit.until) return hit.places;
    const places = await look();
    saved.set(asked, { until: Date.now() + KEEP_MS, places });
    return places;
  }
  const loadFile = (file, what) => remember(file, async () => {
    const res = await fetch(file).catch(() => ({ ok: false }));
    if (!res.ok) throw new Error(`Couldn't load the list of ${what}. Try again in a minute.`);
    return res.json();
  });

  // The list can be searched by whole degrees only: 40 is everything from 40 up to 41, and -74 from -74 down to -75.
  const degrees = (at, spread) => `[${Math.trunc(at - spread)} TO ${Math.trunc(at + spread)}]`;

  // { a branch's number at the FDIC: [its week, its ATM's] }
  const loadBranchWeeks = () => loadFile("hours.json", "hours").catch(() => ({}));

  function findBranches([lat, lng]) {
    const { picked } = banks;
    const spread = RADIUS_METERS / 111195;
    const filters = `CERT:(${picked.map((name) => BANKS[name]).join(" OR ")}) AND SERVTYPE:${FULL_SERVICE} AND LATITUDE:${degrees(lat, spread)} AND LONGITUDE:${degrees(lng, spread / Math.cos((lat * Math.PI) / 180))}`;
    return remember(filters, async () => {
      const url = `${BRANCHES_URL}?${new URLSearchParams({ filters, fields: "UNINUM,CERT,ADDRESS,ADDRESS2,CITY,STALP,ZIP,LATITUDE,LONGITUDE", limit: "10000" })}`;
      const [res, weeks] = await Promise.all([fetch(url).catch(() => ({ ok: false })), loadBranchWeeks()]);
      const { data } = res.ok ? await res.json().catch(() => ({})) : {};
      if (!data) throw new Error("Couldn't load the list of branches. Try again in a minute.");
      return data.map(({ data: b }) => {
        const brand = picked.find((name) => BANKS[name] === Number(b.CERT));
        const [week, atmWeek] = weeks[b.UNINUM] || [];
        return {
          id: b.UNINUM, brand, name: brand, onMaps: /bank/i.test(brand) ? brand : `${brand} Bank`,
          street: [b.ADDRESS, b.ADDRESS2].filter(Boolean).join(", "), town: `${b.CITY}, ${b.STALP} ${b.ZIP}`, at: [b.LATITUDE, b.LONGITUDE], week, atmWeek,
        };
      }).filter((p) => p.brand && p.at[0]);
    });
  }

  // The ATMs at branches, and the others that aren't right by one.
  const atmHours = ([week, atmWeek]) => ({ week: atmWeek || week, isBranchTime: !atmWeek });
  const findOtherAtms = async (brands) => {
    const others = await loadFile("atms.json", "ATMs");
    return brands.flatMap((brand) => others[brand].map(([street, town, lat, lng, week]) => ({ brand, name: `${brand} ATM`, onMaps: `${brand} ATM`, street, town, at: [lat, lng], week })));
  };
  async function findAtms(here) {
    const [branches, others] = await Promise.all([findBranches(here), findOtherAtms(banks.picked)]);
    const alone = others.filter((a) => !branches.some((b) => b.brand === a.brand && metersBetween(a.at, b.at) < SAME_PLACE_METERS));
    return [...branches.map((b) => ({ ...b, name: `${b.brand} branch`, ...atmHours([b.week, b.atmWeek]) })), ...alone];
  }

  async function findLibraries() {
    return (await loadFile("libraries.json", "libraries")).map(([name, street, town, lat, lng, week]) => ({ name, onMaps: /librar/i.test(name) ? name : `${name} library`, street, town, at: [lat, lng], week }));
  }

  async function findStores(here, brands = shippers.picked) {
    const stores = await loadFile("shipping.json", "stores");
    return brands.flatMap((brand) => stores[brand].map(([name, street, town, lat, lng, week]) => ({ brand, name, onMaps: brand === "USPS" ? `US ${name}` : name, street, town, at: [lat, lng], week })));
  }

  // At any distance. One whose hours can't be found is shown without them.
  async function findFavorites() {
    const has = (type) => favorites.some((f) => f.type === type && !f.id);
    const load = async (type, find) => (has(type) ? (await find().catch(() => [])).map((p) => ({ ...p, type })) : []);
    const [weeks, ...known] = await Promise.all([loadBranchWeeks(), load("atm", () => findOtherAtms(banks.names)), load("library", findLibraries), load("shipping", () => findStores(null, shippers.names))]);
    return favorites.map((f) => {
      const [week, atmWeek] = weeks[f.id] || [];
      const { week: listed } = known.flat().find((p) => !f.id && isSame(p, f)) || {};
      return { ...f, ...(f.type === "atm" ? { name: `${f.brand} ATM`, ...(f.id ? atmHours([week, atmWeek]) : { week: listed }) } : { week: f.id ? week : listed }) };
    });
  }

  const mapsLink = (path, params) => `https://www.google.com/maps/${path}/?${new URLSearchParams({ api: "1", ...params })}`;
  const miles = (meters) => `${(meters / MILE).toFixed(1)} mi`;

  // Seconds to a place the chosen way: undefined until it's looked up, and null if there's no way. Walks are estimated.
  const timeField = () => (lent.isByCar() ? "drive" : "ride");
  const isWalk = (place) => !lent.isByCar() && place.away <= WALK_METERS;
  const timeTo = (place) => (isWalk(place) ? Math.max(60, (place.away / 64) * 60) : place[timeField()]);

  // Whether it's open, and its whole week on a tap
  function hours({ week, isBranchTime }) {
    if (!week) return el("p", { className: "hours", textContent: "Hours not listed" });
    const { isOpen, isSoon, text } = stateAt(week, new Date());
    return el("details", { className: `hours ${isSoon ? "closing" : isOpen ? "open" : ""}` }, el("summary", { textContent: isBranchTime ? `Branch ${text[0].toLowerCase()}${text.slice(1)}` : text }),
      el("dl", {}, ...lines(week).flatMap(([days, times]) => [el("dt", { textContent: days }), el("dd", { textContent: times })])));
  }

  function row(place) {
    const address = [place.street, place.town].filter(Boolean).join(", ");
    const query = `${place.onMaps}, ${address}`;
    const outside = (className, href, ...children) => el("a", { className, href, target: "_blank", rel: "noopener" }, ...children);
    const directions = (textContent, travelmode) => Object.assign(outside("link", mapsLink("dir", { destination: query, travelmode })), { textContent });
    const trains = () => {
      const button = el("button", { type: "button", className: "link", textContent: "Trains" });
      button.addEventListener("click", () => lent.goByTrain({ name: place.name, address }));
      return button;
    };
    const seconds = timeTo(place);
    const wayThere = [seconds && el("b", { textContent: lent.fmtSpan(seconds * 1000) }), el("span", { textContent: miles(place.away) }),
      lent.isByCar() ? directions("Drive", "driving") : isWalk(place) ? directions("Walk", "walking") : trains()];
    return el("li", {},
      outside("go", mapsLink("search", { query }),
        el("span", { className: "name", textContent: place.name }),
        el("span", { className: "address", textContent: place.street }),
        el("span", { className: "address", textContent: place.town })),
      el("span", { className: "way-there" }, ...wayThere),
      hours(place), star(place));
  }

  // The list stays in order until it's drawn again, so nothing moves under a finger.
  function star(place) {
    const button = el("button", { type: "button", className: "star" });
    const show = () => {
      const isKept = isFavorite(place);
      Object.assign(button, { textContent: isKept ? "★" : "☆", ariaLabel: `${isKept ? "Remove from" : "Add to"} favorites: ${place.name}, ${place.street}` });
    };
    button.addEventListener("click", () => { toggleFavorite(place); show(); });
    show();
    return button;
  }

  const hint = (textContent, className = "hint") => el("p", { className, textContent });
  const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0]);

  function chooser() {
    if (!kind.brands) return "";
    const { store, names, picked } = kind.brands;
    const box = el("details", { className: "fold", open: isChoosing }, el("summary", {}, `${picked.join(", ")} `, el("span", { className: "link", textContent: "Change" })), el("div", { className: "chips" }, ...names.map((name) => {
      const isPicked = picked.includes(name);
      const chip = el("button", { type: "button", textContent: name, ariaPressed: String(isPicked) });
      chip.addEventListener("click", () => {
        if (isPicked && picked.length === 1) return; // at least one
        kind.brands.picked = names.filter((n) => (n === name ? !isPicked : picked.includes(n)));
        try { localStorage.setItem(store, JSON.stringify(kind.brands.picked)); } catch { /* storage blocked */ }
        search();
      });
      return chip;
    })));
    box.addEventListener("toggle", () => { isChoosing = box.open; });
    return box;
  }

  const isOpenNow = (place) => Boolean(place.week) && stateAt(place.week, new Date()).isOpen;
  // The ones the filter lets through, and those of them to start with
  const choices = () => (isOpenOnly ? result.places.filter(isOpenNow) : result.places);
  function startOver() {
    const list = choices();
    const each = kind.brands && Math.max(EACH_BRAND, Math.ceil(FIRST / kind.brands.picked.length));
    const first = kind.brands ? list.filter((p) => list.filter((q) => q.brand === p.brand).indexOf(p) < each) : list.slice(0, FIRST);
    result.shown = [...new Set([...list.filter(isFavorite), ...first])];
    return draw();
  }

  function openFilter() {
    const button = el("button", { type: "button", textContent: "Open now", ariaPressed: String(isOpenOnly) });
    button.addEventListener("click", () => { isOpenOnly = !isOpenOnly; startOver(); });
    return button;
  }

  // What's missing from the list, and why
  function missingText() {
    const { places } = result;
    const list = choices();
    const none = kind.brands ? kind.brands.picked.filter((name) => !list.some((p) => p.brand === name)) : [];
    if (kind.brands ? !none.length : list.length) return "";
    const what = kind === KINDS.favorite ? "None of your favorites" : `No ${kind.brands ? `${listed(none)} ` : ""}${kind.many} within 10 miles`;
    if (!isOpenOnly) return `${what}.`;
    const next = places.filter((p) => p.week && (!kind.brands || none.includes(p.brand))).map((p) => stateAt(p.week, new Date())).filter((s) => s.when).sort((a, b) => a.next - b.next)[0];
    return `${what} ${next ? `are open now. The first opens ${next.when}` : "are known to be open now"}.`;
  }

  const source = () => el("p", { className: "hint" }, `${kind.about || ""}Tap a name to check it on the map before a long trip. Some hours are from `,
    el("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener", textContent: "OpenStreetMap" }), ".");

  // Shows the list, once it's known how long each of them takes.
  async function draw() {
    const mine = (turn += 1);
    const { here, shown } = result;
    const list = choices();
    const field = timeField();
    const unknown = shown.filter((p) => timeTo(p) === undefined).slice(0, MOST_TIMED);
    if (unknown.length) {
      const tooSlow = new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      const times = await Promise.race([lent.timesTo(here, unknown.map((p) => p.at)), tooSlow]).catch(() => null);
      if (times) unknown.forEach((p, i) => { p[field] = times[i] || null; });
      if (mine !== turn) return;
    }
    const rides = shown.filter((p) => !isWalk(p));
    const isTimed = rides.some(timeTo);
    const sorted = [...shown].sort((a, b) => isFavorite(b) - isFavorite(a) || (isTimed && (timeTo(a) || Infinity) - (timeTo(b) || Infinity)) || a.away - b.away);
    const rest = list.filter((p) => !shown.includes(p));
    const missing = missingText();
    const more = rest.length ? el("button", { type: "button", className: "btn btn-ghost", textContent: "Show more" }) : "";
    if (more) {
      more.addEventListener("click", () => {
        more.disabled = true;
        result.shown = [...shown, ...rest.slice(0, MORE)];
        draw();
      });
    }
    const isStarFirst = kind !== KINDS.favorite && list.some(isFavorite);
    const count = `${list.length} ${isOpenOnly ? "open" : "found"}, ${isStarFirst ? "★" : isTimed ? "quickest" : "closest"} first${rides.length && !isTimed ? `. Couldn't get ${lent.isByCar() ? "drive" : "train"} times` : ""}.`;
    listEl.replaceChildren(chooser(),
      el("div", { className: "row chips" }, hint(count), openFilter()),
      el("ul", { className: "destinations" }, ...sorted.map(row)),
      missing ? hint(missing) : "", more, list.length ? source() : "");
  }

  function showProblem(err) {
    const link = (query, textContent) => el("a", { href: mapsLink("search", { query }), target: "_blank", rel: "noopener", textContent });
    const links = kind === KINDS.favorite ? favorites.map((f) => link(`${f.onMaps}, ${f.street}, ${f.town}`, f.name))
      : kind.brands ? kind.brands.picked.map((name) => link(`${name} ${kind.maps} near me`, name)) : [link("public library near me", "Libraries")];
    listEl.replaceChildren(chooser(), hint(err.message, "status error"), el("div", {}, el("span", { className: "hint", textContent: "Or look in Google Maps" }), el("div", { className: "chips" }, ...links)));
  }

  async function search() {
    const mine = (turn += 1);
    result = null;
    listEl.replaceChildren(chooser(), hint(`Finding ${kind.many}…`));
    try {
      const here = await lent.getHere();
      if (mine !== turn) return;
      const type = Object.keys(KINDS).find((t) => KINDS[t] === kind);
      const places = (await kind.find(here)).map((p) => ({ type, ...p, away: metersBetween(here, p.at) })).filter((p) => p.away <= RADIUS_METERS || kind === KINDS.favorite).sort((a, b) => a.away - b.away);
      if (mine !== turn) return;
      result = { here, places };
      await startOver();
    } catch (err) {
      if (mine === turn) showProblem(err);
    }
  }

  function open(next) {
    kind = next;
    turn += 1; // drop a search still on its way
    for (const k of Object.values(KINDS)) k.button.ariaPressed = String(k === kind);
    listEl.hidden = !kind;
    showFavoritesButton();
    if (kind) search();
  }
  for (const k of Object.values(KINDS)) k.button.addEventListener("click", () => open(kind === k ? null : k));
  showFavoritesButton();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && kind && result) draw(); }); // some may have closed since

  return {
    setUp: (tools) => { lent = tools; },
    close: () => open(null),
    redraw: () => { if (kind && result) draw(); }, // now by car, or by train again
    refresh: () => { if (kind) search(); }, // from somewhere else, or at another time
  };
})();
