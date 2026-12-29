/* Amtrak, Greyhound and FlixBus timetables. Used by build.js and api/far.js. */
const { rows } = require("./timetable");

const FEEDS = [
  { url: "https://content.amtrak.com/content/gtfs/GTFS.zip", prefix: "A-", code: "stop_id" },
  { url: "https://gtfs.gis.flix.tech/gtfs_generic_us.zip", prefix: "F-", code: "stop_code" }, // FlixBus and Greyhound share one file
];
const COMPANIES = { "GREYHOUND-us": "Greyhound", "FLIXBUS-us": "FlixBus" };

// Every trip, with where and when it stops in seconds from the start of its timetable day.
function readTrips(files, { prefix, code }) {
  const stopId = new Map(rows(files["stops.txt"]()).map((s) => [s.stop_id, prefix + s[code]]));
  // Amtrak's file also lists other railroads' commuter trains, which it doesn't sell on their own.
  const routes = new Map(rows(files["routes.txt"]()).filter((r) => r.route_long_name !== "Commuter Rail").map((r) => [r.route_id, r]));
  const trips = new Map();
  for (const t of rows(files["trips.txt"]())) {
    const route = routes.get(t.route_id);
    if (!route) continue;
    const by = COMPANIES[route.agency_id];
    trips.set(t.trip_id, { by: by || "Amtrak", name: by ? route.route_short_name : `${route.route_long_name} ${t.trip_short_name}`.trim(), bus: route.route_type === "3", service: t.service_id, calls: [] });
  }
  const seconds = (clock) => { const [h, m, s] = clock.split(":"); return h * 3600 + m * 60 + Number(s); };
  for (const c of rows(files["stop_times.txt"]())) {
    const trip = trips.get(c.trip_id);
    if (trip) trip.calls.push({ stop: stopId.get(c.stop_id), order: Number(c.stop_sequence), arrive: seconds(c.arrival_time), leave: seconds(c.departure_time), on: c.pickup_type !== "1", off: c.drop_off_type !== "1" });
  }
  for (const trip of trips.values()) trip.calls.sort((a, b) => a.order - b.order);
  return [...trips.values()].filter((t) => t.calls.length > 1);
}

function readStops(files, feed) {
  const companies = new Map();
  for (const { by, calls } of readTrips(files, feed)) for (const { stop } of calls) companies.set(stop, (companies.get(stop) || new Set()).add(by));
  return rows(files["stops.txt"]()).map((s) => ({ s, id: feed.prefix + s[feed.code] })).filter(({ id }) => companies.has(id)).map(({ s, id }) => ({
    id, name: s.stop_name.replace(/ Amtrak Station$/, "").replace(/^Ny /, "NY ").trim(), at: [Number(s.stop_lat), Number(s.stop_lon)], zone: s.stop_timezone, by: [...companies.get(id)].sort(),
  }));
}

// Trips calling at one of the "from" stops and later at one of the "to" stops. days: [{ date, start }].
function journeys({ trips, runningOn }, days, from, to, earliest, latest) {
  const found = [];
  const usable = trips.filter((t) => t.calls.some((c) => c.on && from.has(c.stop)) && t.calls.some((c) => c.off && to.has(c.stop)));
  for (const { date, start } of days) {
    const running = runningOn(date);
    for (const { by, name, bus, service, calls } of usable) {
      if (!running.has(service)) continue;
      const on = calls.filter((c) => c.on && from.has(c.stop) && start + c.leave >= earliest && start + c.leave < latest);
      const off = on.length ? calls.filter((c) => c.off && to.has(c.stop) && c.order > on[0].order) : [];
      if (off.length) found.push({ by, name, bus, on: on.map((c) => [c.stop, start + c.leave, c.order]), off: off.map((c) => [c.stop, start + c.arrive, c.order]) });
    }
  }
  return found;
}

module.exports = { FEEDS, readTrips, readStops, journeys };
