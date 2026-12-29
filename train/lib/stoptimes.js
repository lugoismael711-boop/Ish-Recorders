/* Every departure from a stop, from a published timetable. Used by build.js and api/timetable.js. */
const { rows, readCalendar } = require("./timetable");

const SUBWAY = "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_supplemented.zip"; // includes changes planned for this week
const mta = (name) => `https://rrgtfsfeeds.s3.amazonaws.com/gtfs_${name}.zip`;
const BUSES = {
  njbus: "https://www.njtransit.com/bus_data.zip",
  "bus-bx": mta("bx"), "bus-m": mta("m"), "bus-b": mta("b"), "bus-q": mta("q"), "bus-si": mta("si"), "bus-co": mta("busco"),
};
const busStopId = (feed, id) => `${feed === "njbus" ? "NB" : "MB"}-${id}`;

const KEEP = /^(HBLR|JFK|LGA|NYC|NY|NJ|PA|SBS|LIRR|PATH|YMCA|VA|UN|II|III)$/;
const tidy = (text) => text.replace(/\s+/g, " ").trim().split(/(?<=[ /-])/).map((word) => {
  const bare = word.replace(/[ /-]$/, "");
  if (KEEP.test(bare) || /^[A-Z]?\d+[A-Z]?$/.test(bare)) return word;
  return /^(via|at|and|of|to|the)$/i.test(bare) ? word.toLowerCase() : word.toLowerCase().replace(/[a-z]/, (c, i, w) => (/\d/.test(w[i - 1] || "") ? c : c.toUpperCase()));
}).join("");
// "81L EXCHANGE PL-Exact Fare" on route 81 -> "Exchange Pl"
const busSign = (raw, line) => tidy(raw.replace(/-(Exact|Free) Far.*$/i, "").replace(new RegExp(`^${line}\\w{0,2} (Cc )?`, "i"), ""));

// trips: what each one is and where it ends. stops: stop -> [trip number, seconds, trip number, seconds, ...]
function readStopTimes(files) {
  const routes = new Map(rows(files["routes.txt"]()).map((r) => [r.route_id, r]));
  const trips = [];
  const numbers = new Map();
  for (const t of rows(files["trips.txt"]())) {
    numbers.set(t.trip_id, trips.length);
    trips.push({ id: t.trip_id, route: routes.get(t.route_id), dir: t.direction_id, sign: t.trip_headsign || "", service: t.service_id, end: "" });
  }
  // This file is huge, so only the columns that matter are read, line by line.
  const text = files["stop_times.txt"]();
  const columns = text.slice(0, text.indexOf("\n")).trim().split(",");
  const [tripAt, stopAt, leaveAt] = ["trip_id", "stop_id", "departure_time"].map((c) => columns.indexOf(c));
  const width = Math.max(tripAt, stopAt, leaveAt) + 1;
  const stops = new Map();
  let [lastTrip, number, stop, seconds] = ["", -1, "", 0];
  for (let at = text.indexOf("\n") + 1, end; at < text.length; at = end + 1) {
    end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    const cells = text.slice(at, end).split(",", width);
    if (cells.length < width) continue;
    if (cells[tripAt] === lastTrip) { // so the call before wasn't the trip's last
      if (!stops.has(stop)) stops.set(stop, []);
      stops.get(stop).push(number, seconds);
    } else {
      if (number >= 0) trips[number].end = stop;
      lastTrip = cells[tripAt];
      number = numbers.get(lastTrip);
    }
    stop = cells[stopAt].trim();
    const [h, m, s] = cells[leaveAt].split(":");
    seconds = h * 3600 + m * 60 + Number(s);
  }
  if (number >= 0) trips[number].end = stop;
  const places = new Map(rows(files["stops.txt"]()).map((s) => [s.stop_id, { code: s.stop_code, name: s.stop_name, at: [Number(s.stop_lat), Number(s.stop_lon)] }]));
  return { trips, stops, places, ...readCalendar(files) };
}

// The stops of the trip on a line that leaves a "from" stop closest to a time and later calls at a "to" stop.
// Both lists hold stops near the right place, nearest first. isFirst: the next to leave instead. isWhole: with the rest of its stops.
const CLOSE_ENOUGH = 1800;
const LONGEST_WAIT = 5400;
function callsBetween({ trips, stops, places, runningOn }, line, from, to, days, at, { isFirst, isWhole } = {}) {
  const reaches = new Map(); // trip -> when it's last at a "to" stop, as buses the other way pass close by too
  for (const stop of to) {
    const list = stops.get(stop) || [];
    for (let i = 0; i < list.length; i += 2) reaches.set(list[i], Math.max(list[i + 1], reaches.get(list[i]) || 0));
  }
  let best = null;
  const running = days.map(({ date, start }) => ({ services: runningOn(date), start }));
  for (const stop of from) {
    if (best) break;
    const list = stops.get(stop) || [];
    for (const { services, start } of running) {
      for (let i = 0; i < list.length; i += 2) {
        const trip = trips[list[i]];
        const wait = start + list[i + 1] - at;
        const off = isFirst && wait < 0 ? Infinity : Math.abs(wait);
        if (off < (best ? best.off : isFirst ? LONGEST_WAIT : CLOSE_ENOUGH) && trip.route.route_short_name === line && services.has(trip.service) && (reaches.get(list[i]) > list[i + 1] || to.includes(trip.end))) best = { number: list[i], start, stop, off };
      }
    }
  }
  if (!best) return null;
  const calls = [];
  for (const [stop, list] of stops) for (let i = 0; i < list.length; i += 2) if (list[i] === best.number) calls.push({ stop, at: best.start + list[i + 1] });
  calls.sort((a, b) => a.at - b.at);
  calls.push({ stop: trips[best.number].end }); // its last stop, where only the arrival is known
  const first = calls.findIndex((c) => c.stop === best.stop);
  const last = to.map((stop) => calls.findIndex((c, i) => i > first && c.stop === stop)).find((i) => i > 0);
  return !last ? null : (isWhole ? calls : calls.slice(first, last + 1)).map((c) => ({ ...c, name: tidy(places.get(c.stop).name.replace(/\//, " & ")), place: places.get(c.stop).at }));
}

// days: [{ date: "20261226", start: seconds since 1970 }]
function departuresFrom({ trips, stops, runningOn }, stop, days, from, until) {
  const list = stops.get(stop) || [];
  const found = [];
  for (const { date, start } of days) {
    const running = runningOn(date);
    for (let i = 0; i < list.length; i += 2) {
      const at = start + list[i + 1];
      if (at >= from && at < until && running.has(trips[list[i]].service)) found.push({ trip: trips[list[i]], at });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

module.exports = { SUBWAY, BUSES, busStopId, tidy, busSign, readStopTimes, departuresFrom, callsBetween };
