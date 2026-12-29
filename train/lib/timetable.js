/* Reads published timetables (GTFS zip files). Used by build.js and the api. */
const { inflateRawSync } = require("zlib");

const NJ_TRANSIT = "https://www.njtransit.com/rail_data.zip";
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const LIGHT_RAIL = { HBLR: "HBLR", NLR: "NLR", RVLN: "River LINE" };
// The timetable's direction 0 and 1 on each line. Newark's two branches meet, so its signs name places instead.
const DIRECTIONS = { HBLR: ["Northbound", "Southbound"], RVLN: ["Southbound", "Northbound"] };

function unzip(zip) {
  const files = {};
  let at = zip.readUInt32LE(zip.lastIndexOf("PK\x05\x06", undefined, "latin1") + 16);
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const [size, nameLength, extra, comment] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)];
    const compressed = zip.readUInt16LE(at + 10) !== 0;
    const local = zip.readUInt32LE(at + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    files[zip.toString("utf8", at + 46, at + 46 + nameLength)] = (encoding = "utf8") => {
      const data = zip.subarray(start, start + size);
      return (compressed ? inflateRawSync(data) : data).toString(encoding);
    };
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

function rows(text) {
  const split = (line) => (line.includes('"')
    ? [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"'))
    : line.split(","));
  const [head, ...lines] = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const names = split(head);
  return lines.map((line) => { const cells = split(line); return Object.fromEntries(names.map((n, i) => [n, cells[i]])); });
}

// One list of stations along a line, from the stations each kind of trip calls at. Branches follow where they split off.
function lineOrder(patterns) {
  const order = [];
  for (const stops of [...patterns].sort((a, b) => b.length - a.length)) {
    stops.forEach((stop, i) => {
      if (order.includes(stop)) return;
      const before = stops.slice(0, i).reverse().find((s) => order.includes(s));
      const after = stops.slice(i + 1).find((s) => order.includes(s));
      if (before) order.splice(order.indexOf(before) + 1, 0, stop);
      else if (after) order.splice(order.indexOf(after), 0, stop);
      else order.push(stop);
    });
  }
  return order;
}

// "LIBERTY STATE PARK-RIDE LIGHT RAIL STA" -> "Liberty State Park"
function stationName(raw) {
  return raw.replace(/\s+(HBLR|LIGHT RAIL)\b.*$/, "").replace(/-RIDE$/, "").replace(/\bCTR\b/, "CENTER").replace(/\bAVE$/, "AVENUE")
    .replace(/^PENN STATION$/, "NEWARK PENN STATION").replace(/^PARK AVENUE NEWARK$/, "PARK AVENUE")
    .toLowerCase().replace(/(^|[\s/-])([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Mlk|Njpac)\b/g, (m) => m.toUpperCase());
}

function readLightRail(files) {
  const routes = new Map(rows(files["routes.txt"]()).filter((r) => LIGHT_RAIL[r.route_short_name]).map((r) => [r.route_id, r]));
  const lines = Object.fromEntries([...routes.values()].map((r) => [r.route_short_name, [LIGHT_RAIL[r.route_short_name], `#${r.route_color}`, "#FFFFFF"]]));
  const trips = new Map(rows(files["trips.txt"]()).filter((t) => routes.has(t.route_id))
    .map((t) => [t.trip_id, { line: routes.get(t.route_id).route_short_name, service: t.service_id, dir: t.direction_id, calls: [] }]));
  const stops = new Map(rows(files["stops.txt"]()).map((s) => [s.stop_id, s]));

  // Newark Penn has separate arrival and departure stops: treat stops with one name and place as one station.
  const stations = new Map();
  const stationOf = (id) => {
    const s = stops.get(id);
    const key = `${stationName(s.stop_name)}@${s.stop_lat}`;
    if (!stations.has(key)) stations.set(key, { id: `LR-${id}`, name: stationName(s.stop_name), at: [Number(s.stop_lat), Number(s.stop_lon)], lines: [], feeds: ["lightrail"], directions: { 0: "Last Stop", 1: "Last Stop" } });
    return stations.get(key);
  };
  for (const r of rows(files["stop_times.txt"]())) {
    const trip = trips.get(r.trip_id);
    if (!trip) continue;
    const station = stationOf(r.stop_id);
    if (!station.lines.includes(trip.line)) station.lines.push(trip.line);
    const [h, m, s] = r.departure_time.split(":").map(Number);
    trip.calls.push({ order: Number(r.stop_sequence), stop: station.id, seconds: h * 3600 + m * 60 + s });
  }
  for (const trip of trips.values()) {
    trip.calls.sort((a, b) => a.order - b.order);
    trip.calls = trip.calls.filter((c, i) => !trip.calls[i + 1] || trip.calls[i + 1].stop !== c.stop);
  }

  // Where each station's trains end, in each direction.
  const byId = new Map([...stations.values()].map((s) => [s.id, s]));
  const ends = new Map();
  for (const { line, dir, calls } of trips.values()) {
    for (const c of calls.slice(0, -1)) {
      const key = `${c.stop} ${dir}`;
      if (!ends.has(key)) ends.set(key, { stop: c.stop, dir, line, counts: new Map() });
      const { counts } = ends.get(key);
      counts.set(calls.at(-1).stop, (counts.get(calls.at(-1).stop) || 0) + 1);
    }
  }
  for (const { stop, dir, line, counts } of ends.values()) {
    const names = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => byId.get(id).name);
    byId.get(stop).directions[dir] = DIRECTIONS[line] ? DIRECTIONS[line][dir] : `To ${names.join(", ")}`;
  }

  const order = Object.fromEntries(Object.keys(lines).map((line) => [line, lineOrder([...trips.values()].filter((t) => t.line === line && t.dir === "0").map((t) => t.calls.map((c) => c.stop)))]));

  const days = new Map();
  for (const { date, service_id: service } of rows(files["calendar_dates.txt"]())) {
    if (!days.has(date)) days.set(date, new Set());
    days.get(date).add(service);
  }
  return { lines, stations: [...stations.values()], trips: [...trips.values()], days, order };
}

// Which services run on a date like "20261226".
function readCalendar(files) {
  const calendar = files["calendar.txt"] ? rows(files["calendar.txt"]()) : [];
  const changes = files["calendar_dates.txt"] ? rows(files["calendar_dates.txt"]()) : [];
  const [{ agency_timezone: timeZone }] = rows(files["agency.txt"]());
  const known = new Map();
  const runningOn = (date) => {
    if (!known.has(date)) {
      const weekday = WEEKDAYS[new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}T12:00:00Z`).getUTCDay()];
      const running = new Set(calendar.filter((c) => c[weekday] === "1" && c.start_date <= date && date <= c.end_date).map((c) => c.service_id));
      for (const c of changes) if (c.date === date) running[c.exception_type === "1" ? "add" : "delete"](c.service_id);
      known.set(date, running);
    }
    return known.get(date);
  };
  return { timeZone, runningOn };
}

module.exports = { NJ_TRANSIT, unzip, rows, lineOrder, readLightRail, readCalendar };
