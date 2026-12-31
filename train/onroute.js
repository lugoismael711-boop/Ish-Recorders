/* The trains and buses to choose from for what's left of a held route: in the route itself, under where they get on, and as
   "Trains on your route" in the Next trains tab. Tapping one puts it in the route, and the rides after it move to the ones
   that can then be caught. */
window.trainOnRoute = (() => {
  "use strict";

  const { el, clock } = window.trainLive.kit;
  const hold = window.trainHold;
  const box = document.querySelector("#onRoute");
  const REFRESH_MS = 60000;
  const TICK_MS = 15000;
  const JUST_LEFT = 20; // seconds one that left is still listed
  const GONE_SECONDS = 120; // this long after it left, they're on it
  const CHANGE_SECONDS = 60;

  let lent = null; // from the trip planner: choicesFor, isAlong, timeAgain, arrivalOf, linePill, HURRY, isBusy
  let fix = null; // where they are, when that says something about the trip
  let isThere = false; // at a station of the ride they take next, so there's no walk left
  let openStep = -1; // the ride whose trains are listed in Next trains, or -1
  let isAsked = false; // whether they opened or closed it themselves
  let asked = -1; // the ride they opened in the route itself, next to the one they need now
  let whose = null; // the held route these are for
  const lists = new Map(); // ride -> { along, options, problem }
  const inRoute = new Map(); // ride -> its place in the route
  let said = {}; // { step, text }: what was chosen last
  let turn = 0; // only the newest search may draw
  let lookedAt = 0;

  const timeOf = (t, which) => Date.parse(t.stopDetails[which]) / 1000;
  const leaves = (t) => timeOf(t, "departureTime");
  const arrives = (t) => timeOf(t, "arrivalTime");
  const now = () => Date.now() / 1000;
  const ridesFrom = (parts, step) => parts.map((p, n) => ({ t: p.t, n })).filter((p) => p.t && p.n >= step);
  const isOnBoard = () => box.offsetParent !== null;
  const isInRoute = () => [...inRoute.values()].some((place) => place.isConnected && place.offsetParent !== null);
  const isShown = () => document.visibilityState === "visible" && (isOnBoard() || isInRoute());

  // The ride they need a train for: the next one, or the one after it once they're on their way.
  function stepNow() {
    const [first, second] = ridesFrom(hold.get().trip.parts, hold.nextRide());
    return !second || isThere || leaves(first.t) + GONE_SECONDS > now() ? first.n : second.n;
  }
  const walkTo = (parts, done, step) => (isThere || step !== hold.nextRide() ? 0 : hold.walkBetween(parts, done, step));

  // The held trip with one of the trains in it, or null when what comes after can't be timed.
  async function withTrain({ trip }, step, along, { t, count, isOwn }) {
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
    return { t, isOwn, isStraight: count > 1, step: head.length, trip: hold.withTimes(next, head.length + 1, timed || rest), done: isOnIt ? head.length : undefined };
  }

  // The same train may be there twice: to change from later on, and straight on. The second stays only when it's quicker.
  const isWorthShowing = (o, _, all) => !all.some((other) => other !== o && other.t.transitLine.nameShort === o.t.transitLine.nameShort && leaves(other.t) === leaves(o.t)
    && !o.isOwn && (other.isOwn ? o.trip.arriveBy > other.trip.arriveBy - 60000 : other.trip.arriveBy < o.trip.arriveBy || (+other.trip.arriveBy === +o.trip.arriveBy && other.isStraight)));

  // From when on they can get on a ride (in seconds). What they're on now may be early or late.
  async function readyFor({ trip, done }, step) {
    if (step === hold.nextRide()) return now() + walkTo(trip.parts, done, step) * lent.HURRY;
    const before = trip.parts.findLastIndex((p, n) => p.t && n < step);
    const { t } = trip.parts[before];
    const isOnIt = before === hold.nextRide() && leaves(t) <= now();
    const there = (isOnIt && await lent.arrivalOf(t, hold.follow().note.run).catch(() => null)) || arrives(t);
    return Math.max(now(), there + Math.max(CHANGE_SECONDS, hold.walkBetween(trip.parts, before + 1, step)));
  }

  async function look(step) {
    const mine = turn;
    const held = { ...hold.get() };
    const { trip } = held;
    if (!lists.has(step)) lists.set(step, {});
    draw();
    const isNext = step === hold.nextRide();
    const found = await (async () => {
      const since = await readyFor(held, step);
      const choices = await lent.choicesFor(ridesFrom(trip.parts, step).map((p) => p.t), since, isNext && fix ? [fix.latitude, fix.longitude] : null);
      if (!choices) return { options: null };
      const [first, ...others] = [...choices.options].sort((a, b) => arrives(a.t) - arrives(b.t));
      const make = (option) => withTrain(held, step, choices.along, option);
      const made = first ? [await make(first), ...(await Promise.all(others.map(make)))] : []; // what the first looks up does for the rest
      return { along: choices.along, options: made.filter(Boolean).filter(isWorthShowing).sort((a, b) => leaves(a.t) - leaves(b.t)) };
    })().catch(() => ({ ...lists.get(step), problem: "Couldn't get the times just now. Trying again shortly." }));
    if (mine !== turn || !hold.get() || hold.get().trip !== trip) return;
    lists.set(step, found);
    draw();
    if (!found.problem && step === stepNow()) keepTime(step, found.options || []);
  }

  // The route's own train runs a little early or late: the route gets its live time too. The rides after it only move when
  // the next one can't be caught anymore.
  function keepTime(step, options) {
    const own = options.find((o) => o.isOwn && !o.isStraight);
    const { trip, done } = hold.get();
    const planned = trip.parts[step].t;
    if (!own || !own.t.isLive || own.step !== step || clock(leaves(own.t)) === clock(leaves(planned)) || leaves(planned) < now() + 60) return;
    if (lent.isBusy()) return;
    const [, next] = ridesFrom(trip.parts, step);
    const isLost = next && leaves(next.t) < arrives(own.t) + hold.walkBetween(trip.parts, step + 1, next.n);
    hold.take({ trip: isLost ? own.trip : hold.withTimes(trip, step, ridesFrom(trip.parts, step).map((r) => (r.n === step ? own : r))), done });
  }

  async function refresh(isFresh = false) {
    if (whose !== hold.get()) {
      whose = hold.get();
      lists.clear();
      asked = -1;
      said = {};
    }
    const mine = (turn += 1);
    if (!whose || hold.nextRide() < 0) {
      box.hidden = true;
      return;
    }
    lookedAt = Date.now();
    if (openStep >= 0 && (openStep < hold.nextRide() || !(hold.get().trip.parts[openStep] || {}).t)) isAsked = false; // that one's behind them
    if (!isAsked) openStep = Math.max(openStep, hold.nextRide());
    draw();
    const at = await (isFresh ? hold.locate() : hold.place());
    if (mine !== turn || !hold.get() || hold.nextRide() < 0) return;
    const isAtStation = Boolean(at) && await lent.isAlong(hold.get().trip.parts[hold.nextRide()].t, [at.latitude, at.longitude]).catch(() => false);
    if (mine !== turn) return;
    fix = at;
    isThere = isAtStation;
    if (!isAsked) openStep = stepNow();
    for (const step of new Set(isOnBoard() ? [openStep] : [stepNow(), asked])) if (step >= hold.nextRide() && (hold.get().trip.parts[step] || {}).t) look(step);
  }
  setInterval(() => {
    if (!isShown()) return;
    if (Date.now() - lookedAt >= REFRESH_MS) refresh();
    else draw();
  }, TICK_MS);
  document.addEventListener("visibilitychange", () => { if (isShown()) refresh(); });

  // ---- Drawing ----
  const hint = (textContent) => el("p", { className: "hint", textContent });
  const shortName = (name) => name.replace(/^World Trade Center$/, "WTC");
  function until(at) {
    const wait = Math.max(0, Math.floor((at - now()) / 60));
    return wait > 90 ? "" : wait ? `in ${wait} min` : "now";
  }

  const keyOf = ({ t, isStraight }) => `${t.transitLine.nameShort || t.transitLine.name} ${leaves(t)} ${isStraight}`;
  function choose(step, key) {
    const list = lists.get(step);
    const option = list && (list.options || []).find((o) => keyOf(o) === key);
    if (!option) return;
    lists.clear(); // what's left of the route has changed
    lists.set(option.step, { ...list, options: list.options.map((o) => ({ ...o, isOwn: o === option })) });
    said = { step: option.step, text: `Your route now has the ${option.t.transitLine.nameShort || option.t.transitLine.name} at ${clock(leaves(option.t))}. ` };
    openStep = option.step;
    if (asked === step) asked = option.step;
    hold.take({ trip: option.trip, done: option.done ?? hold.get().done });
  }

  function trainRow(step, option) {
    const { t, isOwn, isStraight, trip } = option;
    const isRushed = leaves(t) < now() + walkTo(hold.get().trip.parts, hold.get().done, step);
    const about = [until(leaves(t)), isRushed ? "hurry" : "", isStraight ? "one less change" : ""].filter(Boolean).join(", ");
    const row = el("button", { type: "button", className: t.isLive ? "soon pick live" : "soon pick", ariaPressed: String(isOwn) },
      lent.linePill(t),
      el("span", {}, el("b", { textContent: clock(leaves(t)) }), el("small", { textContent: about })),
      el("span", { className: "by", textContent: `${isOwn ? "✓ " : ""}${hold.get().goal.home ? "home" : "there"} ${clock(trip.arriveBy / 1000)}` }));
    row.dataset.key = keyOf(option); // the newest one like it, as the row stays while nothing in it changes
    row.addEventListener("click", () => choose(step, row.dataset.key));
    return row;
  }
  const stillThere = (options) => (options || []).filter((o) => o.isOwn || leaves(o.t) > now() - JUST_LEFT);
  const nothingFor = ({ options, problem }) => problem || (options === undefined ? "Finding the ones that fit…" : options === null ? "There are no other times to choose from for this one." : options.length ? "" : "Nothing that fits in the next hour and a half.");
  // Only when something changed, as otherwise a tap could be lost
  function fill(node, ...content) {
    const next = el("div", {}, ...content);
    if (next.innerHTML !== node.innerHTML) node.replaceChildren(...next.childNodes);
  }

  // One ride of the route on a line, with its trains underneath when it's open
  function rideLine({ t, n }) {
    const isOpen = n === openStep;
    const { departureStop, arrivalStop } = t.stopDetails;
    const list = (isOpen && lists.get(n)) || {};
    const { along } = list; // they're on it, or past where it began
    const show = el("button", { type: "button", className: "leg", ariaExpanded: String(isOpen) },
      lent.linePill(t), el("b", { textContent: shortName((along || departureStop).name) }), el("small", { textContent: along ? "" : clock(leaves(t)) }));
    show.addEventListener("click", () => {
      openStep = isOpen ? -1 : n;
      isAsked = true;
      turn += 1;
      if (isOpen) draw();
      else look(n);
    });
    if (!isOpen) return [show];
    const problem = nothingFor(list);
    return [show, hint(`To ${arrivalStop.name}`), ...stillThere(list.options).map((o) => trainRow(n, o)), problem ? hint(problem) : null];
  }
  const howTo = (step, { options }) => `${(step === said.step && said.text) || "Tap the one you're taking. "}The rest of your route moves with it.${(options || []).some((o) => o.t.isLive) ? " Colored times are live." : ""}`;

  // Under where they get on in the route: the trains for the ride they need now, and for another one when they ask
  function routePart(n) {
    const { t } = hold.get().trip.parts[n];
    const list = lists.get(n) || {};
    const isNow = n === stepNow();
    const isOpen = n === asked || (isNow && !(list.options === null || (list.problem && !list.options)));
    const kind = { BUS: "bus", FERRY: "ferry" }[((t.transitLine || {}).vehicle || {}).type] || "train";
    if (isOpen && isNow) {
      const { along } = list;
      const rows = stillThere(list.options).map((o) => trainRow(n, o));
      return [el("b", { textContent: `Pick your ${kind}${along ? ` at ${shortName(along.name)}` : ""}` }), ...rows, hint(rows.length ? howTo(n, list) : nothingFor(list))];
    }
    const show = el("button", { type: "button", className: "link", ariaExpanded: String(isOpen), textContent: `Pick another ${kind}` });
    show.addEventListener("click", () => {
      asked = isOpen ? -1 : n;
      if (isOpen) draw();
      else look(n);
    });
    if (!isOpen) return [show];
    const rows = stillThere(list.options).map((o) => trainRow(n, o));
    return [show, ...rows, hint(rows.length ? howTo(n, list) : nothingFor(list))];
  }

  function draw() {
    const held = hold.get();
    const isDone = !held || hold.nextRide() < 0;
    box.hidden = isDone;
    for (const [n, place] of inRoute) {
      if (!place.isConnected) inRoute.delete(n);
      else if (!isDone && n >= hold.nextRide() && (held.trip.parts[n] || {}).t) fill(place, ...routePart(n));
    }
    if (isDone || !isOnBoard()) return;
    fill(box, el("h2", { textContent: "Trains on your route" }),
      el("div", { className: "station legs" }, ...ridesFrom(held.trip.parts, hold.nextRide()).flatMap(rideLine)),
      hint(howTo(openStep, lists.get(openStep) || {})));
  }

  return {
    setUp: (tools) => { lent = tools; },
    open: () => {
      said = {};
      openStep = -1;
      isAsked = false;
      box.hidden = !hold.get(); // it's only drawn while it's on screen
      refresh(true);
    },
    // Where the trains for one of the rides go in the route, once that's on screen
    placeFor: (n) => {
      const place = el("div", { className: "takes" });
      inRoute.set(n, place);
      return place;
    },
    changed: () => { if (isShown()) refresh(); }, // the held route has
  };
})();
