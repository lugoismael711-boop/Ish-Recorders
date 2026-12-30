/* "Take me home" in the Next trains tab: the next trains that lead home from where someone is, and when each gets them there. */
window.trainHomeward = (() => {
  "use strict";

  const { el, clock } = window.trainLive.kit;
  const $ = (sel) => document.querySelector(sel);
  const REFRESH_MS = 30000;
  const RETIME_MS = 60000; // how often the trains' times are looked up again
  const STALE_MS = 4 * 60000; // after this, someone has moved on and needs other ways
  const PATIENCE_MS = 5000; // for the live times, before the planned ones are shown
  const MOST_WAYS = 3;
  const box = $("#wayHome");
  const [nearButton, homeButton] = [$("#boardNear"), $("#boardHome")];

  let lent = null; // from the trip planner: findWays, retime, around, openNear, openWay, openLast, linePill, fmtSpan
  let isOn = false;
  let found = null; // { origin, trips, walk, p, isHome, at }
  let ways = []; // [{ key, trip, before, after, timedAt }]
  let openKey = "";
  let problem = "";
  let turn = 0; // only the newest search may draw

  const boardsAt = (trip) => Date.parse(trip.rides[0].t.stopDetails.departureTime) / 1000;
  const keyOf = (trip) => (trip.isWalk ? "walk" : [trip.rides[0].t.stopDetails.departureStop.name, ...trip.rides.map(({ t }) => (t.transitLine || {}).nameShort || (t.transitLine || {}).name)].join("|"));
  // Two ways can come down to the same train, lines and time home once those are looked up. One is enough.
  const looksOf = (trip) => (trip.isWalk ? "walk" : [keyOf(trip), Math.round(boardsAt(trip) / 60), Math.round(trip.arriveBy / 60000)].join("|"));
  const withoutTwins = (list) => list.filter((way, i) => list.findIndex((other) => looksOf(other.trip) === looksOf(way.trip)) === i);
  const isShown = () => isOn && box.offsetParent !== null && document.visibilityState === "visible";

  // ---- Finding them ----
  async function find() {
    const mine = (turn += 1);
    problem = "";
    if (!found) ways = [];
    draw();
    try {
      const next = await lent.findWays();
      if (mine !== turn) return;
      const list = next.isHome ? [] : next.options.filter((t, i, all) => all.findIndex((other) => keyOf(other) === keyOf(t)) === i).slice(0, MOST_WAYS);
      const fresh = list.map((trip) => ({ key: keyOf(trip), trip }));
      // Every way as its trains really run, so they can be compared.
      await Promise.race([Promise.all(fresh.map((way) => retime(way, next))), new Promise((resolve) => { setTimeout(resolve, PATIENCE_MS); })]);
      if (mine !== turn) return;
      for (const way of fresh) Object.assign(way, (({ before, after }) => ({ before, after }))(ways.find((w) => w.key === way.key) || {}));
      found = { ...next, at: Date.now() };
      ways = withoutTwins(fresh);
      if (!ways.some((w) => w.key === openKey)) openKey = ways.length ? ways[0].key : "";
    } catch (err) {
      if (mine !== turn) return;
      problem = err.message || String(err);
    }
    draw();
    look();
  }

  async function retime(way, about) {
    if (way.trip.isWalk || way.trip.isLong) return;
    const now = await lent.retime(way.trip, about).catch(() => null);
    if (!now) return;
    about.trips = about.trips.map((t) => (t === way.trip ? now : t));
    way.trip = now;
    way.timedAt = Date.now();
  }

  // The trains before and after, for the way that's open
  async function look() {
    const way = ways.find((w) => w.key === openKey);
    if (!way || way.trip.isWalk || way.trip.isLong) return;
    const [before, after] = await lent.around(way.trip, found);
    if (!ways.includes(way)) return;
    Object.assign(way, { before, after });
    draw();
  }

  async function refresh() {
    if (!isShown()) return;
    if (!found || Date.now() - found.at > STALE_MS) {
      find();
      return;
    }
    const mine = turn;
    const old = ways.filter((w) => !w.trip.isWalk && (boardsAt(w.trip) * 1000 < Date.now() + lent.walkTo(w.trip) - 60000 || Date.now() - w.timedAt > RETIME_MS));
    if (old.length) {
      await Promise.all(old.map((way) => retime(way, found)));
      if (mine !== turn) return;
      ways = withoutTwins(ways);
      if (openKey && !ways.some((w) => w.key === openKey)) openKey = ways[0].key;
      look();
    }
    draw();
  }
  setInterval(refresh, REFRESH_MS);
  document.addEventListener("visibilitychange", refresh);

  // ---- Drawing ----
  const hint = (textContent) => el("p", { className: "hint", textContent });
  const until = (at) => { const wait = Math.max(0, Math.floor((at - Date.now() / 1000) / 60)); return wait > 90 ? "" : wait ? `in ${wait} min` : "now"; };
  const link = (textContent, onClick) => {
    const button = el("button", { type: "button", className: "link", textContent });
    button.addEventListener("click", onClick);
    return button;
  };

  // One train to take, which opens its directions
  function trainRow(trip, about) {
    const { t } = trip.rides[0];
    const row = el("button", { type: "button", className: t.isLive ? "soon live" : "soon" },
      el("span", {}, el("b", { textContent: clock(boardsAt(trip)) }), el("small", { textContent: [until(boardsAt(trip)), about].filter(Boolean).join(", ") })),
      el("span", { className: "by", textContent: `home ${clock(trip.arriveBy / 1000)} ›` }));
    row.addEventListener("click", () => lent.openWay(found, trip));
    return row;
  }

  function wayCard(way) {
    const { trip, before, after } = way;
    const isOpen = way.key === openKey;
    const show = el("button", { type: "button", className: "way", ariaExpanded: String(isOpen) },
      el("span", { className: "by" }, el("b", { textContent: `Home by ${clock(trip.arriveBy / 1000)}` }), el("small", { textContent: lent.fmtSpan(trip.arriveBy - Date.now()) })),
      el("span", { className: "lines" }, ...(trip.isWalk ? [el("span", { className: "pill", textContent: "🚶 Walk" })] : trip.rides.map((r) => lent.linePill(r.t)))));
    show.addEventListener("click", () => {
      openKey = isOpen ? "" : way.key;
      draw();
      if (!isOpen) look();
    });
    if (!isOpen) return el("div", { className: "station" }, show);
    const directions = el("button", { type: "button", className: "btn", textContent: "Show directions" });
    directions.addEventListener("click", () => lent.openWay(found, trip));
    if (trip.isWalk) return el("div", { className: "station" }, show, directions);
    const walk = Math.round(lent.walkTo(trip) / 60000);
    const isRushed = before && boardsAt(before) * 1000 < Date.now() + lent.walkTo(before);
    const canCatch = before && boardsAt(before) * 1000 > Date.now() + lent.walkTo(before) / 2;
    return el("div", { className: "station" }, show,
      el("p", { className: "hint" }, "Get on at ", el("b", { textContent: trip.rides[0].t.stopDetails.departureStop.name }), walk ? `, ${walk} min walk` : ""),
      canCatch ? trainRow(before, isRushed ? "if you hurry" : "one before") : null,
      trainRow(trip, ""),
      after ? trainRow(after, "") : null,
      directions);
  }

  function draw() {
    nearButton.ariaPressed = String(!isOn);
    homeButton.ariaPressed = String(isOn);
    $("#nearBoard").hidden = isOn;
    box.hidden = !isOn;
    if (!isOn) return;
    const again = link("Try again", () => find());
    if (problem && !ways.length) {
      box.replaceChildren(el("p", { className: "status error", textContent: problem }), el("div", { className: "row" }, again, link("See my last route home", lent.openLast)));
      return;
    }
    if (!found) {
      box.replaceChildren(hint("Finding the next trains home…"));
      return;
    }
    if (found.isHome) {
      box.replaceChildren(hint("You're home. Near me has the trains around you."));
      return;
    }
    if (!ways.length) {
      box.replaceChildren(hint("No trains or buses home found right now."), again);
      return;
    }
    const [first, ...others] = ways;
    const isLive = ways.some((w) => !w.trip.isWalk && w.trip.rides[0].t.isLive);
    box.replaceChildren(
      el("h2", { textContent: found.p.any ? "Best way home for you" : "Quickest way home" }), wayCard(first),
      ...(others.length ? [el("h2", { textContent: "Other ways home" }), ...others.map(wayCard)] : []),
      hint(`${problem ? `${problem} ` : ""}Tap a time for its directions.${isLive ? " Colored times are live." : ""}`));
    lent.fitLines();
  }

  function turnOn(on) {
    isOn = on;
    openKey = ways.length ? ways[0].key : "";
    draw();
    if (!on) lent.openNear();
    else if (!found || Date.now() - found.at > RETIME_MS) find();
    else refresh();
  }
  nearButton.addEventListener("click", () => { if (isOn) turnOn(false); });
  homeButton.addEventListener("click", () => { if (!isOn) turnOn(true); });

  return {
    setUp: (tools) => { lent = tools; },
    open: () => turnOn(isOn), // the tab they were on
    forget: () => { found = null; ways = []; turn += 1; }, // after a change of home or preferences
    ways: box,
  };
})();
