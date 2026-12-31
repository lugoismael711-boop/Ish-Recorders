/* Finds the quickest subway ride between two stations, changing trains where that helps. Used by api/express.js. */
const { rows, readCalendar } = require("./timetable");

const MAX_RIDES = 3;
const HOURS_AHEAD = 4;
const LATEST = 3600; // seconds; a train running late is still on its way after its planned end
const GONE = 60; // seconds; a stop behind a train was at least this long ago
const DAY = 86400;
const SET_OUT = 240; // seconds a train may seem to have been somewhere before it set out, as the times are rough
const SAME_WAY_CHANGE = 60; // seconds to change between trains going the same way, usually across the platform
const WORTH_CHANGING = 60; // each extra change must save at least this many seconds
const shortId = (id) => id.replace(/(\.[NS]).*$/, "$1"); // feeds and timetable spell the rest differently

// Trains running in the next few hours. days: [{ date: "20261226", start: seconds since 1970 }].
function readSubwayDays(files, days, now) {
  const { runningOn } = readCalendar(files);
  const startsOf = new Map(); // service -> the days it runs
  for (const { date, start } of days) {
    for (const service of runningOn(date)) startsOf.set(service, [...(startsOf.get(service) || []), { date, start }]);
  }
  const trips = new Map(rows(files["trips.txt"]()).filter((t) => startsOf.has(t.service_id)).map((t) => [t.trip_id, { id: shortId(t.trip_id.slice(t.trip_id.indexOf("_") + 1)), line: t.route_id, starts: startsOf.get(t.service_id), calls: [] }]));

  // This file is huge, so read only the lines about those trips.
  const text = files["stop_times.txt"]();
  const columns = text.slice(0, text.indexOf("\n")).trim().split(",");
  const [tripAt, stopAt, arriveAt, leaveAt, orderAt] = ["trip_id", "stop_id", "arrival_time", "departure_time", "stop_sequence"].map((c) => columns.indexOf(c));
  if (tripAt !== 0) throw new Error("Unexpected timetable layout");
  const seconds = (clock) => { const [h, m, s] = clock.split(":"); return h * 3600 + m * 60 + Number(s); };
  for (let at = text.indexOf("\n") + 1, end; at < text.length; at = end + 1) {
    end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    const trip = trips.get(text.slice(at, text.indexOf(",", at)));
    if (trip) {
      const cells = text.slice(at, end).trim().split(",");
      trip.calls.push({ stop: cells[stopAt].slice(0, -1), dir: cells[stopAt].slice(-1), arrive: seconds(cells[arriveAt]), leave: seconds(cells[leaveAt]), order: Number(cells[orderAt]) });
    }
  }
  const runs = [];
  for (const { id, line, starts, calls } of trips.values()) {
    if (!calls.length) continue;
    calls.sort((a, b) => a.order - b.order);
    for (const { date, start } of starts) {
      if (start + calls.at(-1).arrive > now - LATEST && start + calls[0].leave < now + HOURS_AHEAD * 3600) runs.push({ id, date, line, start, calls });
    }
  }
  const walks = new Map();
  for (const t of rows(files["transfers.txt"]())) walks.set(t.from_stop_id, [...(walks.get(t.from_stop_id) || []), [t.to_stop_id, Number(t.min_transfer_time) || 180]]);
  return { runs, walks, stations: new Set(rows(files["stops.txt"]()).map((s) => s.stop_id)) };
}

// Swap in live times. The live feed lists every train now running, and some about to start.
// lines: those with a working feed; without one, the timetable stands.
// The feed leaves out the stops a train has been to, so those come from the timetable, as "before".
// It also has points between stations when trains go another way, which are left out here.
function withLiveTimes(runs, trains, lines, now, stations) {
  const live = stations ? trains.map((t) => ({ ...t, calls: t.calls.filter((c) => stations.has(c.stop)) })) : trains;
  const keyOf = ({ date, id }) => `${date}_${shortId(id)}`;
  const isLive = new Set(live.map(keyOf));
  const byKey = new Map(runs.map((r) => [keyOf(r), r]));
  const before = (t) => (byKey.has(keyOf(t)) ? stopsBefore(t, byKey.get(keyOf(t)), now) : stopsBefore(t, planLike(t, runs), now, startOf(t, runs)));
  const planned = runs.filter((r) => !lines.has(r.line) || (r.start + r.calls[0].leave > now && !isLive.has(keyOf(r))));
  return planned.concat(live.filter((t) => t.calls.length).map((t) => ({
    line: t.line, start: 0, key: keyOf(t), before: before(t), calls: t.calls.map((c) => ({ stop: c.stop, dir: c.dir, arrive: c.at, leave: c.at })),
  })).filter((t) => t.before.length + t.calls.length > 1));
}

// On a day of changes many trains aren't in the timetable. Then it's the one of the same line that's at its next stop at
// the closest time, as they take the same way and about as long. Best is one that also goes on the same way.
function planLike({ line, date, calls: [next, after] }, runs) {
  let best = null;
  for (const run of runs) {
    if (run.line !== line || run.date !== date) continue;
    const i = run.calls.findIndex((c) => c.stop === next.stop && c.dir === next.dir);
    if (i < 1) continue;
    const isOther = after && (run.calls[i + 1] || {}).stop !== after.stop;
    const apart = Math.abs(run.start + run.calls[i].arrive - next.at) + (isOther ? DAY : 0);
    if (!best || apart < best.apart) best = { run, apart };
  }
  return best && best.run;
}
// When a train set out: its id starts with that, in hundredths of a minute since its day began.
function startOf({ id, date }, runs) {
  const { start } = runs.find((r) => r.date === date) || {};
  const at = start + Number(id.split("_")[0]) * 0.6;
  return Number.isFinite(at) ? at : -Infinity;
}

// Where a train has been, at about the times it was there: as planned, moved by how late it is now. since: when it set out.
function stopsBefore({ calls }, plan, now, since = -Infinity) {
  const i = plan ? plan.calls.findIndex((c) => c.stop === calls[0].stop) : 0;
  if (i < 1 || !calls[0].at) return [];
  const late = calls[0].at - plan.start - plan.calls[i].arrive;
  return plan.calls.slice(0, i).map(({ stop, dir, arrive, leave }) => {
    const [there, gone] = [arrive, leave].map((time) => Math.min(Math.round(plan.start + time + late), Math.floor(now) - GONE));
    return { stop, dir, arrive: there, leave: gone };
  }).filter(({ leave }) => leave > since - SET_OUT);
}

// Best arrivals with one ride, then two, then three. Returns the rides of the plan worth taking, or null.
// from, to: stop -> seconds to walk there first, or from there afterwards.
function quickest({ runs, walks }, from, to, ready) {
  const soon = runs.filter(({ start, calls }) => start + calls.at(-1).arrive > ready);
  let reached = new Map([...from].map(([stop, walk]) => [stop, { at: ready + walk }])); // stop -> how we got there with the rides so far
  const best = new Map();
  const plans = [];
  for (let ride = 1; ride <= MAX_RIDES; ride += 1) {
    const next = new Map();
    for (const run of soon) {
      let boarded = null;
      for (const [i, call] of run.calls.entries()) {
        const arrive = run.start + call.arrive;
        if (boarded && arrive < (best.get(call.stop) ?? Infinity)) {
          best.set(call.stop, arrive);
          next.set(call.stop, { at: arrive, dir: call.dir, ride: { run, on: boarded.i, off: i, before: boarded.before } });
        }
        const here = boardingAt(reached, walks, call);
        const leave = run.start + call.leave;
        if (here && here.at <= leave && !boarded) boarded = { i, before: here.state };
      }
    }
    for (const [stop, walk] of to) if (next.has(stop)) plans.push({ ride: next.get(stop).ride, at: next.get(stop).at + walk, count: ride });
    reached = next;
  }
  const rides = (state) => (state && state.ride ? [...rides(state.ride.before), state.ride] : []);
  const cost = (plan) => plan.at + plan.count * WORTH_CHANGING;
  const chosen = plans.reduce((a, b) => (!a || cost(b) < cost(a) ? b : a), null);
  return chosen && withMostSlack(rides(chosen)).map(({ run, on, off }) => ({
    line: run.line, ends: run.calls.at(-1).stop, from: run.calls[on].stop, leave: run.start + run.calls[on].leave, to: run.calls[off].stop, arrive: run.start + run.calls[off].arrive, stops: off - on, via: run.calls.slice(on, off + 1).map((c) => c.stop),
  }));
}

// Two trains often share several stations: change at the one that leaves the most time to make the connection.
function withMostSlack(plan) {
  const rides = plan.map((r) => ({ ...r }));
  rides.slice(1).forEach((next, i) => {
    const ride = rides[i];
    const slack = (off, on) => next.run.start + next.run.calls[on].leave - ride.run.start - ride.run.calls[off].arrive;
    let best = ride.run.calls[ride.off].stop === next.run.calls[next.on].stop ? slack(ride.off, next.on) : -Infinity;
    if (best === -Infinity) return; // these change by walking to another station
    ride.run.calls.forEach((call, off) => {
      const on = next.run.calls.findIndex((c) => c.stop === call.stop && c.dir === call.dir);
      if (off <= ride.on || on < 0 || on >= next.off || slack(off, on) <= best) return;
      best = slack(off, on);
      [ride.off, next.on] = [off, on];
    });
  });
  return rides;
}

// The earliest we could be ready for this train, given where earlier rides got us.
function boardingAt(reached, walks, { stop, dir }) {
  let found = null;
  const consider = (state, wait) => { if (state && (!found || state.at + wait < found.at)) found = { at: state.at + wait, state }; };
  const direct = reached.get(stop);
  if (direct) consider(direct, !direct.ride ? 0 : direct.dir === dir ? SAME_WAY_CHANGE : 180);
  for (const [other, wait] of walks.get(stop) || []) if (other !== stop) consider(reached.get(other), wait);
  return found;
}

module.exports = { readSubwayDays, withLiveTimes, quickest };
