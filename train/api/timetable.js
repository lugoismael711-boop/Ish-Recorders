/* Departures from published timetables, with live times for buses where there are any: GET /api/timetable?stops=NB-2668&feeds=njbus&hours=2
   Add &line=81&dir=1 for one line in one direction, or &at=1798293480 to start later than now.
   Works for buses, the subway and light rail.
   Only stop codes are sent here, never an address or a location. */
const { get, lightRailDepartures, timetableDay, SUBWAY_FEEDS } = require("./live");
const { unzip } = require("../lib/timetable");
const { SUBWAY, BUSES, busStopId, busSign, readStopTimes, departuresFrom } = require("../lib/stoptimes");
const { isLive, withLive, LONGEST_DELAY } = require("../lib/livebus");

const MAX_HOURS = 24;
const MAX_AHEAD = 60 * 86400;
// The "#" keeps these apart from api/express.js, which reads the same subway file its own way.
const load = (url) => get(`${url}#departures`, async (res) => readStopTimes(unzip(Buffer.from(await res.arrayBuffer()))), 6 * 3600, 20000);

function busDeparture({ route, dir, sign }) {
  const name = route.route_short_name;
  const color = /^(000000)?$/.test(route.route_color || "") ? "#2B5797" : `#${route.route_color}`;
  const to = busSign(sign, name);
  return { line: `bus ${name}`, name, dir, to, sign: to, color };
}

module.exports = async (req, res) => {
  const query = new URL(req.url, "http://localhost").searchParams;
  const list = (name, limit) => (query.get(name) || "").split(",").filter((v) => /^[\w-]{1,14}$/.test(v)).slice(0, limit);
  const [stops, feeds, line, dir] = [new Set(list("stops", 40)), list("feeds", 12), query.get("line"), query.get("dir")];
  const now = Math.max(Date.now() / 1000, Math.min(Number(query.get("at")) || 0, Date.now() / 1000 + MAX_AHEAD));
  const until = now + Math.min(MAX_HOURS, Number(query.get("hours")) || 2) * 3600;
  const days = [-86400, 0, 86400].map((shift) => timetableDay(now + shift)).map(({ date, start }) => ({ date: date.replace(/-/g, ""), start }));

  const departures = Object.fromEntries([...stops].map((s) => [s, []]));
  const add = (stop, d) => {
    if (d.at >= now - 20 && d.at < until && (!line || d.line === line) && (!dir || d.dir === dir)) departures[stop].push({ line: d.line, dir: d.dir, at: Math.round(d.at), to: d.to, ...(!d.isLive && { scheduled: true }), ...(d.delayed && { delayed: true }), ...(d.name && { name: d.name, sign: d.sign, color: d.color }) });
  };
  const down = [];
  const sources = new Set(feeds.map((f) => (SUBWAY_FEEDS[f] ? "subway" : f)));
  await Promise.all([...sources].map(async (source) => {
    try {
      if (source === "lightrail") return await lightRailDepartures(stops, now, add);
      if (source === "subway") {
        const timetable = await load(SUBWAY);
        for (const stop of stops) for (const way of ["N", "S"]) for (const { trip, at } of departuresFrom(timetable, stop + way, days, now - 20, until)) add(stop, { line: trip.route.route_id, dir: way, at, to: trip.end.slice(0, -1) });
      } else if (BUSES[source]) {
        const timetable = await load(BUSES[source]);
        const prefix = busStopId(source, "");
        const isNow = now - Date.now() / 1000 < 60 && isLive(source);
        await Promise.all([...stops].filter((stop) => stop.startsWith(prefix)).map(async (stop) => {
          const id = stop.slice(prefix.length);
          const planned = departuresFrom(timetable, id, days, now - (isNow ? LONGEST_DELAY : 20), until);
          const list = isNow ? await withLive(source, timetable, id, planned).catch((err) => { console.error(`live ${source}`, err.message); return planned; }) : planned;
          for (const { trip, ...d } of list) add(stop, { ...busDeparture(trip), ...d });
        }));
      }
    } catch (err) {
      console.error(source, err.message);
      down.push(source);
    }
    return null;
  }));
  for (const stop of stops) departures[stop].sort((a, b) => a.at - b.at);
  if (down.length && down.length === sources.size) res.statusCode = 502;
  else res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ now: Math.round(now), departures, down }));
};
