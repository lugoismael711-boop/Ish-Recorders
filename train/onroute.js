/* "Trains on your route" in the Next trains tab: while a route is held, the trains and buses that fit what's left of it.
   Tapping one puts it in the route, and the rides after it move to the ones that can then be caught. */
window.trainOnRoute = (() => {
  "use strict";

  const { el, clock } = window.trainLive.kit;
  const hold = window.trainHold;
  const box = document.querySelector("#onRoute");
  const REFRESH_MS = 60000;
  const GONE_SECONDS = 120; // this long after it left, they're on it
  const CHANGE_SECONDS = 60;

  let lent = null; // from the trip planner: choicesFor, isAlong, timeAgain, linePill, HURRY
  let fix = null; // where they are, when that says something about the trip
  let isThere = false; // at a station of the ride they take next, so there's no walk left
  let openStep = -1; // the ride whose trains are listed, or -1
  let isAsked = false; // whether they opened or closed it themselves
  let listed = {}; // { step, trip, along, options, problem }
  let said = "";
  let turn = 0; // only the newest search may draw

  const timeOf = (t, which) => Date.parse(t.stopDetails[which]) / 1000;
  const leaves = (t) => timeOf(t, "departureTime");
  const arrives = (t) => timeOf(t, "arrivalTime");
  const now = () => Date.now() / 1000;
  const ridesFrom = (parts, step) => parts.map((p, n) => ({ t: p.t, n })).filter((p) => p.t && p.n >= step);
  const isShown = () => box.offsetParent !== null && document.visibilityState === "visible";

  // The ride they need a train for: the next one, or the one after it once they're on their way.
  function stepNow() {
    const [first, second] = ridesFrom(hold.get().trip.parts, hold.nextRide());
    return !second || isThere || leaves(first.t) + GONE_SECONDS > now() ? first.n : second.n;
  }
  const walkTo = (parts, done, step) => (isThere || step !== hold.nextRide() ? 0 : hold.walkBetween(parts, done, step));

  // The held trip with one of the trains in it, or null when what comes after can't be timed.
  async function withTrain({ trip, done }, step, along, { t, count, isOwn }) {
    const { parts } = trip;
    const rides = ridesFrom(parts, step);
    const rest = rides.slice(count);
    const last = rides[count - 1].n;
    const head = parts.slice(0, step);
    const isOnIt = along && leaves(rides[0].t) <= now(); // they got off here to change
    if (isOnIt) {
      const { stopCount, ...ride } = rides[0].t;
      head.push({ type: "transit", t: { ...ride, localizedValues: undefined, stopDetails: { ...ride.stopDetails, arrivalStop: along, arrivalTime: new Date().toISOString() } } });
    }
    const ready = arrives(t) + Math.max(CHANGE_SECONDS, hold.walkBetween(parts, last + 1, rest.length ? rest[0].n : undefined));
    const timed = rest.length ? await lent.timeAgain(rest, ready).catch(() => null) : [];
    if (!timed && leaves(rest[0].t) < ready) return null;
    const isFirst = head.every((p) => !p.t);
    const next = { ...trip, tip: undefined, parts: [...head, { type: "transit", t }, ...parts.slice(last + 1)], ...(isFirst && { leaveBy: (leaves(t) - hold.walkBetween(head, 0)) * 1000 }) };
    return { t, isOwn, isStraight: count > 1, step: head.length, trip: hold.withTimes(next, head.length + 1, timed || rest), done: isOnIt ? head.length : done };
  }

  // The same train may be there twice: to change from later on, and straight on. The second stays only when it's quicker.
  const isWorthShowing = (o, _, all) => !all.some((other) => other !== o && other.t.transitLine.nameShort === o.t.transitLine.nameShort && leaves(other.t) === leaves(o.t)
    && !o.isOwn && (other.isOwn ? o.trip.arriveBy > other.trip.arriveBy - 60000 : other.trip.arriveBy < o.trip.arriveBy || (+other.trip.arriveBy === +o.trip.arriveBy && other.isStraight)));

  async function look() {
    const mine = (turn += 1);
    const held = { ...hold.get() };
    const { trip, done } = held;
    const step = openStep;
    if (listed.step !== step) listed = { step };
    draw();
    const isNext = step === hold.nextRide();
    const before = trip.parts.findLastIndex((p, n) => p.t && n < step);
    const since = isNext ? now() + walkTo(trip.parts, done, step) * lent.HURRY
      : Math.max(now(), arrives(trip.parts[before].t) + Math.max(CHANGE_SECONDS, hold.walkBetween(trip.parts, before + 1, step)));
    const found = await (async () => {
      const choices = await lent.choicesFor(ridesFrom(trip.parts, step).map((p) => p.t), since, isNext && fix ? [fix.latitude, fix.longitude] : null);
      if (!choices) return { options: null };
      const [first, ...others] = [...choices.options].sort((a, b) => arrives(a.t) - arrives(b.t));
      const make = (option) => withTrain(held, step, choices.along, option);
      const made = first ? [await make(first), ...(await Promise.all(others.map(make)))] : []; // what the first looks up does for the rest
      return { along: choices.along, options: made.filter(Boolean).filter(isWorthShowing).sort((a, b) => leaves(a.t) - leaves(b.t)) };
    })().catch(() => ({ along: listed.along, options: listed.options, problem: "Couldn't get the times just now. Trying again shortly." }));
    if (mine !== turn || !hold.get() || hold.get().trip !== trip) return;
    listed = { step, trip, ...found };
    draw();
  }

  async function refresh() {
    if (!hold.get() || hold.nextRide() < 0) {
      turn += 1;
      box.hidden = true;
      return;
    }
    const mine = (turn += 1);
    if (openStep >= 0 && (openStep < hold.nextRide() || !(hold.get().trip.parts[openStep] || {}).t)) isAsked = false; // that one's behind them
    if (!isAsked) openStep = Math.max(openStep, hold.nextRide());
    draw();
    const at = await hold.locate();
    if (mine !== turn || !hold.get() || hold.nextRide() < 0) return;
    const isAtStation = Boolean(at) && await lent.isAlong(hold.get().trip.parts[hold.nextRide()].t, [at.latitude, at.longitude]).catch(() => false);
    if (mine !== turn) return;
    fix = at;
    isThere = isAtStation;
    if (!isAsked) openStep = stepNow();
    if (openStep >= 0) look();
  }
  setInterval(() => { if (isShown()) refresh(); }, REFRESH_MS);
  document.addEventListener("visibilitychange", () => { if (isShown()) refresh(); });

  // ---- Drawing ----
  const hint = (textContent) => el("p", { className: "hint", textContent });
  const shortName = (name) => name.replace(/^World Trade Center$/, "WTC");
  function until(at) {
    const wait = Math.max(0, Math.floor((at - now()) / 60));
    return wait > 90 ? "" : wait ? `in ${wait} min` : "now";
  }

  function choose(option) {
    listed.options = listed.options.map((o) => ({ ...o, isOwn: o === option }));
    said = `Your route now has the ${option.t.transitLine.nameShort || option.t.transitLine.name} at ${clock(leaves(option.t))}. `;
    openStep = option.step;
    listed.step = option.step;
    hold.take(option);
  }

  function trainRow(option) {
    const { t, isOwn, isStraight, trip } = option;
    const isRushed = leaves(t) < now() + walkTo(hold.get().trip.parts, hold.get().done, openStep);
    const about = [until(leaves(t)), isRushed ? "if you hurry" : "", isStraight ? "one less change" : ""].filter(Boolean).join(", ");
    const row = el("button", { type: "button", className: t.isLive ? "soon pick live" : "soon pick", ariaPressed: String(isOwn) },
      lent.linePill(t),
      el("span", {}, el("b", { textContent: clock(leaves(t)) }), el("small", { textContent: about })),
      el("span", { className: "by", textContent: `${isOwn ? "✓ " : ""}${hold.get().goal.home ? "home" : "there"} ${clock(trip.arriveBy / 1000)}` }));
    row.addEventListener("click", () => choose(option));
    return row;
  }

  // One ride of the route on a line, with its trains underneath when it's open
  function rideLine({ t, n }) {
    const isOpen = n === openStep;
    const { departureStop, arrivalStop } = t.stopDetails;
    const along = isOpen && listed.along; // they're on it, or past where it began
    const show = el("button", { type: "button", className: "leg", ariaExpanded: String(isOpen) },
      lent.linePill(t), el("b", { textContent: shortName((along || departureStop).name) }), el("small", { textContent: along ? "" : clock(leaves(t)) }));
    show.addEventListener("click", () => {
      openStep = isOpen ? -1 : n;
      isAsked = true;
      turn += 1;
      if (isOpen) draw();
      else look();
    });
    if (!isOpen) return [show];
    const { options, problem } = listed;
    return [show, hint(`To ${arrivalStop.name}`),
      ...(options || []).map(trainRow),
      problem ? hint(problem) : options === undefined ? hint("Finding the ones that fit…") : options === null ? hint("There are no other times to choose from for this one.") : options.length ? null : hint("Nothing that fits in the next hour and a half.")];
  }

  function draw() {
    const held = hold.get();
    box.hidden = !held || hold.nextRide() < 0;
    if (box.hidden) return;
    const isLive = (listed.options || []).some((o) => o.t.isLive);
    box.replaceChildren(el("h2", { textContent: "Trains on your route" }),
      el("div", { className: "station legs" }, ...ridesFrom(held.trip.parts, hold.nextRide()).flatMap(rideLine)),
      hint(`${said || "Tap the one you're taking. "}The rest of your route moves with it.${isLive ? " Colored times are live." : ""}`));
  }

  return {
    setUp: (tools) => { lent = tools; },
    open: () => {
      said = "";
      openStep = -1;
      isAsked = false;
      refresh();
    },
    changed: () => { if (isShown()) refresh(); }, // the held route has
  };
})();
