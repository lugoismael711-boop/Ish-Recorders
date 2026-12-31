/* Every stop on a ride, and what can be caught at each one.
   GET /api/stops?line=1&from=130&to=101&at=1798301880            the stops of the train leaving closest to "at"
                 &run=20261231_043050_4..N for that very train, &seen=B06.1798302300 for the one that was at this stop then
                 &first=1 for the first to get there of those leaving after "at", &whole=1 for all of a bus's stops
   GET /api/stops?all=1&from=A12,D13&to=A24&at=1798301880        every train between subway or light rail stations after "at"
   GET /api/stops?next=127.1798302120,PATH-14S.1798302300         the next trains from each station after each time
   Only stop codes are sent here, never an address or a location. */
const { get, lightRailRuns, pathDepartures, timetableDay, PATH_LINES } = require("./live");
const { subwayRuns } = require("./express");
const { unzip } = require("../lib/timetable");
const { quickest } = require("../lib/express");
const { BUSES, readStopTimes, callsBetween } = require("../lib/stoptimes");

const CLOSE_ENOUGH = 1800; // seconds between the train asked about and the one found
const SEEN_CLOSE = 300; // the same, for the train someone was on at a stop
const ANOTHER = 600; // a train that has left and is this far off is another one, so only its way and pace say something
const LONGEST_WAIT = 5400;
const MOST_TRAINS = 16;
const MAX_AHEAD = 60 * 86400;
const kindOf = (stop) => /^(PATH|LR|NB|MB)-/.exec(stop)?.[1] || "subway";

const lightRail = async (at) => (await lightRailRuns(at)).map(({ line, dir, start, calls }) => ({ line, start, id: "timetable", calls: calls.map((c) => ({ stop: c.stop, dir, arrive: c.seconds, leave: c.seconds })) }));

const keyOf = (run) => run.key || (run.date && `${run.date}_${run.id}`); // the same for a train in the timetable and in the feed

// key: only that train. seen: [stop, time], for the train that was there then.
function stopsBetween(runs, lines, from, to, at, now, { isFirst, key, seen }) {
  let best = null;
  for (const run of runs) {
    if (!lines.includes(run.line) || (key && keyOf(run) !== key)) continue;
    const calls = [...(run.before || []), ...run.calls];
    const on = calls.findIndex((c) => c.stop === from);
    const off = on < 0 ? -1 : calls.findIndex((c, i) => i > on && c.stop === to);
    if (off < 0) continue;
    const there = seen ? calls.findIndex((c, i) => i >= on && i <= off && c.stop === seen[0]) : on;
    if (there < 0) continue;
    const wait = run.start + calls[there].leave - (seen ? seen[1] : at);
    if (isFirst ? wait < 0 || wait > LONGEST_WAIT : !key && Math.abs(wait) >= (seen ? SEEN_CLOSE : CLOSE_ENOUGH)) continue;
    const score = isFirst ? run.start + calls[off].arrive : Math.abs(wait);
    if (!best || score < best.score) best = { score, wait, run, calls, on, off };
  }
  if (!best) return null;
  const { wait, run, calls, on, off } = best;
  if (!isFirst && !key && !seen && at < now && Math.abs(wait) > ANOTHER) {
    const stops = calls.slice(on, off + 1).map((c, i) => ({ id: c.stop, at: Math.round(run.start + (i ? c.arrive : c.leave) - wait) }));
    return { stops, dir: calls[on].dir, line: run.line, ends: calls.at(-1).stop, scheduled: true };
  }
  const behind = run.before ? run.before.length : calls.length; // the rest is still to come, also when it should have been there by now
  const stops = calls.map((c, i) => ({ id: c.stop, at: Math.max(run.start + (i > on ? c.arrive : c.leave), i < behind ? 0 : Math.ceil(now)) }));
  return { stops: stops.slice(on, off + 1), dir: calls[on].dir, line: run.line, ends: calls.at(-1).stop, ...(keyOf(run) && { run: keyOf(run) }), ...(run.id && { scheduled: true }) };
}

// The next trains between some stations, whichever line they're on, in the order they leave.
async function trainsBetween(query, now) {
  const [from, to] = ["from", "to"].map((name) => (query.get(name) || "").split(",").filter((v) => /^[\w-]{1,14}$/.test(v)).slice(0, 8));
  const at = Number(query.get("at"));
  const kind = kindOf(from[0]);
  if (!to.length || !(at > now - 600 && at < now + MAX_AHEAD) || !["subway", "LR"].includes(kind)) return null;
  const runs = kind === "LR" ? await lightRail(at) : (await subwayRuns(now, at)).runs;
  const trains = [];
  for (const run of runs) {
    const on = run.calls.findIndex((c) => from.includes(c.stop));
    const off = on < 0 ? -1 : run.calls.findIndex((c, i) => i > on && to.includes(c.stop));
    if (off < 0) continue;
    const leave = Math.round(run.start + run.calls[on].leave);
    if (leave < at || leave > at + LONGEST_WAIT) continue;
    trains.push({ line: run.line, ends: run.calls.at(-1).stop, from: run.calls[on].stop, to: run.calls[off].stop, leave, arrive: Math.round(run.start + run.calls[off].arrive), stops: off - on, ...(run.id && { scheduled: true }) });
  }
  return { trains: trains.sort((a, b) => a.leave - b.leave).slice(0, MOST_TRAINS) };
}

// PATH shares no timetable, so its stops come without times. "count" tells its two ways to 33rd Street apart.
function pathStops(from, to, count) {
  const [a, b] = [from, to].map((s) => s.slice(5));
  const ways = Object.values(PATH_LINES).filter((l) => l.includes(a) && l.includes(b)).map((l) => {
    const [i, j] = [l.indexOf(a), l.indexOf(b)];
    return i < j ? l.slice(i, j + 1) : l.slice(j, i + 1).reverse();
  }).sort((x, y) => Math.abs(x.length - 1 - count) - Math.abs(y.length - 1 - count) || x.length - y.length);
  return ways.length ? { stops: ways[0].map((s) => ({ id: `PATH-${s}` })) } : null;
}

async function busStops(line, from, to, at, feeds, options) {
  const prefix = `${kindOf(from[0])}-`;
  const plain = (list) => list.map((s) => s.slice(prefix.length));
  const days = [-86400, 0].map((shift) => timetableDay(at + shift)).map(({ date, start }) => ({ date: date.replace(/-/g, ""), start }));
  for (const feed of feeds.filter((f) => BUSES[f])) {
    const timetable = await get(`${BUSES[feed]}#departures`, async (r) => readStopTimes(unzip(Buffer.from(await r.arrayBuffer()))), 6 * 3600, 20000);
    const calls = callsBetween(timetable, line, plain(from), plain(to), days, at, options);
    if (calls) return { scheduled: true, stops: calls.map(({ stop, at: time, name, place }) => ({ id: prefix + stop, at: time, name, place })) };
  }
  return null;
}

// "127.1798302120,PATH-14S.1798302300" as [stop, time] each.
const readAsked = (text) => (text || "").split(",").map((v) => /^([\w-]{1,14})\.(\d{10})$/.exec(v)).filter(Boolean).map(([, stop, at]) => [stop, Number(at)]);

async function ride(query, now) {
  const list = (name) => (query.get(name) || "").split(",").filter((v) => /^[\w-]{1,14}$/.test(v)).slice(0, 8);
  const [lines, from, to, at] = [list("line"), list("from"), list("to"), Number(query.get("at"))];
  if (!lines.length || !from.length || !to.length || !(at > now - 6 * 3600 && at < now + MAX_AHEAD)) return null;
  const kind = kindOf(from[0]);
  const isFirst = query.has("first");
  if (kind === "PATH") return pathStops(from[0], to[0], Number(query.get("count")));
  const which = { isFirst, key: (/^\d{8}_[\w.]{1,24}$/.exec(query.get("run")) || [])[0], seen: readAsked(query.get("seen"))[0] };
  if (kind === "LR") return stopsBetween(await lightRail(at), lines, from[0], to[0], at, now, which);
  if (kind !== "subway") return busStops(lines[0], from, to, at, list("feeds"), { isFirst, isWhole: query.has("whole") });
  const subway = await subwayRuns(now, at);
  const found = stopsBetween(subway.runs, lines, from[0], to[0], at, now, which);
  if (!found || isFirst || found.stops[0].at < now) return found; // nothing is faster than the train they're on
  const plan = quickest(subway, new Map([[from[0], 0]]), new Map([[to[0], 0]]), found.stops[0].at);
  const saves = plan && plan.length > 1 ? found.stops.at(-1).at - plan.at(-1).arrive : 0;
  return { ...found, ...(saves >= 60 && { faster: { saves, rides: plan } }) };
}

// asked: [stop, time]. The first train of each line in each direction, at each stop, from each time on.
async function nextTrains(asked, now) {
  const next = Object.fromEntries(asked.map(([stop, at]) => [`${stop}.${at}`, []]));
  const down = [];
  const attempt = (name, work) => work.catch((err) => { console.error(name, err.message); down.push(name); });
  const of = (kind) => asked.filter(([stop]) => kindOf(stop) === kind);
  const fromRuns = (runs, wanted) => {
    const byStop = new Map();
    for (const [stop, at] of wanted) byStop.set(stop, [...(byStop.get(stop) || []), at]);
    const best = new Map();
    for (const run of runs) {
      run.calls.slice(0, -1).forEach((call) => {
        const leave = run.start + call.leave;
        for (const at of byStop.get(call.stop) || []) {
          const key = `${call.stop}.${at} ${run.line} ${call.dir}`;
          if (leave < at || leave > at + LONGEST_WAIT || (best.has(key) && best.get(key).at <= leave)) continue;
          best.set(key, { line: run.line, dir: call.dir, at: Math.round(leave), to: run.calls.at(-1).stop, ...(run.id && { scheduled: true }) });
        }
      });
    }
    for (const [key, train] of best) next[key.split(" ")[0]].push(train);
  };
  const [subway, rail, path] = [of("subway"), of("LR"), of("PATH")];
  await Promise.all([
    subway.length && attempt("subway", subwayRuns(now, Math.min(...subway.map(([, at]) => at))).then(({ runs }) => fromRuns(runs, subway))),
    rail.length && attempt("light rail", lightRail(rail[0][1]).then((runs) => fromRuns(runs, rail))),
    path.length && attempt("PATH", (async () => {
      const found = [];
      await pathDepartures(new Set(path.map(([stop]) => stop)), now, (stop, d) => found.push({ stop, ...d }));
      found.sort((a, b) => a.at - b.at);
      for (const [stop, at] of path) {
        const list = next[`${stop}.${at}`];
        for (const { stop: s, line, dir, at: time, to, sign, color } of found) if (s === stop && time >= at && !list.some((d) => d.to === to)) list.push({ line, dir, at: time, to, sign, color });
      }
    })()),
  ]);
  for (const list of Object.values(next)) list.sort((a, b) => a.at - b.at);
  return { next, down };
}

module.exports = async (req, res) => {
  const query = new URL(req.url, "http://localhost").searchParams;
  const now = Date.now() / 1000;
  const asked = readAsked(query.get("next")).filter(([, at]) => at < now + MAX_AHEAD).slice(0, 150);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    const answer = asked.length ? await nextTrains(asked, now) : await (query.has("all") ? trainsBetween : ride)(query, now);
    if (answer) res.setHeader("Cache-Control", "public, max-age=0, s-maxage=15");
    else res.statusCode = 404;
    return res.end(JSON.stringify(answer || { error: "No such trip found" }));
  } catch (err) {
    console.error(err);
    res.statusCode = 502;
    return res.end(JSON.stringify({ error: "Times not available" }));
  }
};
Object.assign(module.exports, { stopsBetween });
