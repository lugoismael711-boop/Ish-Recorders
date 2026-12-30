/* Writes stations.json (subway, PATH and light rail stations) hubs.json (Amtrak, Greyhound and FlixBus stops)
   and buses/ (local bus stops, by area) from published timetables, streets/ (for finishing addresses) and atms.json
   from Overture Maps' open data, libraries.json from a federal survey, and shipping.json (UPS, USPS and FedEx) and the
   opening hours of all of them from the sources in lib/hours.js, and stationmaps.json from the MTA's open data. Runs on
   each deploy. */
const { writeFileSync, mkdirSync } = require("fs");
const { NJ_TRANSIT, unzip, rows, lineOrder, readLightRail } = require("./lib/timetable");
const { BUSES, busStopId, tidy, readStopTimes } = require("./lib/stoptimes");
const { FEEDS: LONG_DISTANCE, readStops } = require("./lib/longdistance");
const { readArea } = require("./lib/openmap");
const { readLibraries } = require("./lib/libraries");
const { COLLECTED, LIBRARIES, SHIPPERS, readCollected, readMapped, jerseyCity, weeksFor, listStores } = require("./lib/hours");
const { tidyStreet, tidyTown, stateOf, houseNumber } = require("./lib/streets");
const { keysOf } = require("./suggest");
const { SOURCES: STATION_MAPS, readStationMaps } = require("./lib/stationmap");
const { stampFiles } = require("./lib/version");

const SUBWAY = "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip";
const DIRECTIONS = "https://data.ny.gov/resource/39hk-dx4f.json?$limit=1000"; // MTA's station list: direction names on signs, and which lines stop by day
const FEEDS = { "1234567": "gtfs", ACE: "ace", BDFM: "bdfm", G: "g", JZ: "jz", NQRW: "nqrw", L: "l" };
const SPECIAL_FEEDS = { GS: "gtfs", FS: "ace", H: "ace", SI: "si" };
const PATH_STATIONS = [
  ["NWK", "Newark Penn Station", 40.7345, -74.1638], ["HAR", "Harrison", 40.7394, -74.1559], ["JSQ", "Journal Square", 40.733, -74.0629],
  ["GRV", "Grove Street", 40.7197, -74.0425], ["NEW", "Newport", 40.727, -74.0338], ["EXP", "Exchange Place", 40.7168, -74.0324],
  ["HOB", "Hoboken", 40.7359, -74.0292], ["WTC", "World Trade Center", 40.7127, -74.0119], ["CHR", "Christopher Street", 40.733, -74.0071],
  ["09S", "9th Street", 40.7342, -73.9991], ["14S", "14th Street", 40.7374, -73.9968], ["23S", "23rd Street", 40.7429, -73.9928],
  ["33S", "33rd Street", 40.7491, -73.9883],
];

function feedOf(route) {
  if (SPECIAL_FEEDS[route]) return SPECIAL_FEEDS[route];
  const group = Object.keys(FEEDS).find((g) => g.includes(route[0]));
  return FEEDS[group];
}

// Some of these files are large, and a dropped connection shouldn't stop a deploy.
async function get(url, read, headers, tries = 4) {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await read(res);
  } catch (err) {
    if (tries === 1) throw new Error(`${url}: ${err.message}`, { cause: err });
    console.log(`Trying again: ${url} (${err.message})`);
    await new Promise((done) => setTimeout(done, 3000));
    return get(url, read, headers, tries - 1);
  }
}
const download = (url) => get(url, async (res) => unzip(Buffer.from(await res.arrayBuffer())));

// Bus stops in files of 1/20 degree squares, so a phone only fetches those around it.
async function writeBusStops() {
  const stops = new Map();
  for (const [feed, url] of Object.entries(BUSES)) {
    const files = await download(url);
    const { trips, stops: calls } = readStopTimes(files);
    for (const s of rows(files["stops.txt"]())) {
      if (!calls.has(s.stop_id)) continue;
      const id = busStopId(feed, s.stop_id);
      if (!stops.has(id)) stops.set(id, { id, name: tidy(s.stop_name.replace(/\//, " & ")), at: [Number(s.stop_lat), Number(s.stop_lon)], feeds: [], lines: [] });
      const stop = stops.get(id);
      stop.feeds.push(feed);
      const lines = new Set(stop.lines.map((l) => l.join()));
      const list = calls.get(s.stop_id);
      for (let i = 0; i < list.length; i += 2) lines.add(`${trips[list[i]].route.route_short_name},${trips[list[i]].dir}`);
      stop.lines = [...lines].sort().map((l) => l.split(","));
    }
  }
  const squares = new Map();
  for (const stop of stops.values()) {
    const key = stop.at.map((n) => Math.floor(n * 20)).join("_");
    squares.set(key, [...(squares.get(key) || []), stop]);
  }
  if (stops.size < 20000) throw new Error(`Only ${stops.size} bus stops found`);
  mkdirSync(`${__dirname}/buses`, { recursive: true });
  for (const [key, list] of squares) writeFileSync(`${__dirname}/buses/${key}.json`, JSON.stringify(list));
  console.log(`${stops.size} bus stops in ${squares.size} areas`);
}

// New York and New Jersey
const AREA = [-79.8, 38.9, -71.8, 45.1];

// Every street in them, once for each ZIP code it's in: [town, latitude and longitude times 100, [name, lowest house number, highest, ...]].
// They go in files by the first two letters of their names, so a phone only fetches the ones that fit what's typed.
async function writeStreets() {
  const towns = new Map(); // ZIP code -> its streets, and where it is
  await readArea(get, "addresses/type=address", AREA, ["number", "street", "postcode", "postal_city", "bbox"], (rows) => rows.street.forEach((street, i) => {
    const zip = (rows.postcode[i] || "").slice(0, 5);
    const state = stateOf(zip);
    if (!state || !street) return;
    const name = tidyStreet(street);
    const key = `${tidyTown(rows.postal_city[i], zip)}, ${state} ${zip}`;
    if (!towns.has(key)) towns.set(key, { count: 0, lat: 0, lng: 0, streets: new Map() });
    const town = towns.get(key);
    town.count += 1;
    town.lat += rows.bbox[i].ymin;
    town.lng += rows.bbox[i].xmin;
    const house = houseNumber(rows.number[i], zip);
    const range = town.streets.get(name);
    if (!range) town.streets.set(name, [house, house]);
    else if (house < range[0]) range[0] = house;
    else if (house > range[1]) range[1] = house;
  }));
  const files = new Map();
  let count = 0;
  for (const [name, town] of towns) {
    const parts = new Map();
    for (const [street, range] of town.streets) for (const key of keysOf(street)) parts.set(key, [...(parts.get(key) || []), street, ...range]);
    for (const [key, streets] of parts) files.set(key, [...(files.get(key) || []), [name, Math.round((town.lat / town.count) * 100), Math.round((town.lng / town.count) * 100), streets]]);
    count += town.streets.size;
  }
  if (count < 200000) throw new Error(`Only ${count} streets found`);
  mkdirSync(`${__dirname}/streets`, { recursive: true });
  for (const [key, list] of files) writeFileSync(`${__dirname}/streets/${key}.json`, JSON.stringify(list));
  console.log(`${count} streets in ${files.size} files`);
}

// Each bank's certificate number at the FDIC, how its branches and ATMs are named, and the file with its hours
const BANKS = {
  "Capital One": [4297, /capital one/i, "capital_one"], Chase: [628, /\bchase\b/i, "chase_us"], "Bank of America": [3510, /bank of america/i, "bank_of_america"],
  Citibank: [7213, /\bciti(bank)?\b/i, "citi"], "TD Bank": [18409, /\btd bank\b/i, "td_bank"], "Wells Fargo": [3511, /wells fargo/i, "wells_fargo_us"],
  "PNC Bank": [6384, /\bpnc\b/i, "pnc_bank_us"], Santander: [29950, /santander/i, "santander_us"],
};
const CERTS = `CERT:(${Object.values(BANKS).map(([cert]) => cert).join(" OR ")})`;
const CLOSED_BRANCHES = `https://api.fdic.gov/banks/history?${new URLSearchParams({
  filters: `${CERTS} AND OFF_PSTALP:(NY OR NJ) AND CHANGECODE_DESC:"Branch Closing"`, fields: "CERT,OFF_PADDR,OFF_PZIP5", limit: "10000",
})}`;
const BRANCHES = `https://api.fdic.gov/banks/locations?${new URLSearchParams({ filters: `${CERTS} AND STALP:(NY OR NJ)`, fields: "UNINUM,CERT,ADDRESS,ZIP,LATITUDE,LONGITUDE", limit: "10000" })}`;
const SAME_ATM_DEGREES = 0.0006; // about 60 meters
const ATM_KNOWN_MS = 2 * 365 * 86400000;

const nameOf = (cert) => Object.keys(BANKS).find((b) => BANKS[b][0] === Number(cert));

const collected = async (file) => readCollected(await get(`${COLLECTED}${file}.geojson`, (res) => res.json()));

// Writes shipping.json, and hours.json for the branches, which the app gets from the FDIC: { its number there: [the branch's week, its ATM's] }.
// Returns a way to look up the hours of the rest: hoursOf(kind, bank or "", list of { street, zip, at }) -> their weeks.
async function writeHours() {
  const byBank = {};
  const [mapped, libraries, branches, ...stores] = await Promise.all([
    readMapped(get, AREA), Promise.all(LIBRARIES.map(collected)).then((lists) => [...lists.flat(), ...jerseyCity()]),
    get(BRANCHES, (res) => res.json()).then(({ data }) => data.map(({ data: b }) => ({ id: b.UNINUM, bank: nameOf(b.CERT), street: b.ADDRESS || "", zip: b.ZIP, at: [b.LATITUDE, b.LONGITUDE] }))),
    ...Object.entries(SHIPPERS).map(async ([shipper, [file]]) => [shipper, listStores(shipper, await collected(file))]),
    ...Object.entries(BANKS).map(async ([bank, [, , file]]) => { byBank[bank] = await collected(file); }),
  ]);
  const hoursOf = (kind, bank, list) => weeksFor(list, (bank ? byBank[bank] : libraries).filter((p) => p.kind === kind), mapped.filter((p) => p.kind === kind && (!bank || BANKS[bank][1].test(p.name))));
  const hours = {};
  const counts = Object.keys(BANKS).map((bank) => {
    const list = branches.filter((b) => b.bank === bank);
    const [weeks, atms] = ["bank", "atm"].map((kind) => hoursOf(kind, bank, list));
    list.forEach((b, i) => { if (weeks[i] || atms[i]) hours[b.id] = atms[i] ? [weeks[i], atms[i]] : [weeks[i]]; });
    return `${bank} ${weeks.filter(Boolean).length} of ${list.length}`;
  });
  if (Object.keys(hours).length < branches.length / 2) throw new Error(`Too few hours found: ${counts.join(", ")}`);
  writeFileSync(`${__dirname}/hours.json`, JSON.stringify(hours));
  console.log(`Branches with hours: ${counts.join(", ")}`);

  const shipping = Object.fromEntries(stores.filter(Boolean));
  const totals = Object.entries(shipping).map(([shipper, list]) => `${shipper} ${list.length}`).join(", ");
  if (Object.values(shipping).some((list) => list.length < 100)) throw new Error(`Too few stores found: ${totals}`);
  writeFileSync(`${__dirname}/shipping.json`, JSON.stringify(shipping));
  console.log(`Stores: ${totals}`);
  return hoursOf;
}

// ATMs, apart from the ones at branches, which the app gets from the FDIC: { bank: [[street, town, latitude, longitude, week], ...] }.
// Left out are those nothing has confirmed for two years, and those where a branch has closed, as they usually went with it.
async function writeAtms(hoursOf) {
  const placeKey = (bank, street, zip) => [bank, zip, ...tidyStreet(street).toLowerCase().split(" ").slice(0, 2)].join(" ");
  const closed = new Set((await get(CLOSED_BRANCHES, (res) => res.json())).data.map(({ data: b }) => placeKey(nameOf(b.CERT), b.OFF_PADDR || "", b.OFF_PZIP5)));
  const found = [];
  await readArea(get, "places/type=place", AREA, ["names", "basic_category", "addresses", "bbox", "operating_status", "confidence", "sources"], (rows) => rows.names.forEach((names, i) => {
    const name = (names && names.primary) || "";
    if ((rows.basic_category[i] !== "atm" && !/\batm\b/i.test(name)) || /closed/i.test(`${rows.operating_status[i]} ${name}`)) return;
    const bank = Object.keys(BANKS).find((b) => BANKS[b][1].test(name));
    const { freeform: street, locality, postcode } = (rows.addresses[i] || [])[0] || {};
    const zip = (postcode || "").slice(0, 5);
    if (!bank || !street || !stateOf(zip) || /\d{5}$/.test(street)) return;
    if (Date.now() - new Date(rows.sources[i][0].update_time) > ATM_KNOWN_MS || closed.has(placeKey(bank, street, zip))) return;
    found.push({ bank, sure: rows.confidence[i], street: tidyStreet(street), town: `${tidyTown(locality, zip)}, ${stateOf(zip)} ${zip}`, lat: rows.bbox[i].ymin, lng: rows.bbox[i].xmin });
  }));
  const banks = Object.fromEntries(Object.keys(BANKS).map((b) => [b, []]));
  for (const { bank, street, town, lat, lng } of found.sort((a, b) => b.sure - a.sure)) { // the surest of those listed twice
    if (!banks[bank].some((a) => Math.hypot(a[2] - lat, a[3] - lng) < SAME_ATM_DEGREES || (a[0] === street && a[1] === town))) banks[bank].push([street, town, Number(lat.toFixed(5)), Number(lng.toFixed(5))]);
  }
  for (const [bank, list] of Object.entries(banks)) hoursOf("atm", bank, list.map(([street, town, ...at]) => ({ street, zip: town.slice(-5), at }))).forEach((week, i) => { if (week) list[i].push(week); });
  const counts = Object.entries(banks).map(([b, list]) => `${b} ${list.length}`).join(", ");
  if (Object.values(banks).flat().length < 500) throw new Error(`Too few ATMs found: ${counts}`);
  writeFileSync(`${__dirname}/atms.json`, JSON.stringify(banks));
  console.log(`ATMs: ${counts}`);
}

// A new file comes out every summer.
const LIBRARY_SURVEY = "https://www.imls.gov/research-evaluation/surveys/public-libraries-survey-pls";

async function writeLibraries(hoursOf) {
  const links = [...(await get(LIBRARY_SURVEY, (res) => res.text())).matchAll(/href="([^"]*pls_fy(\d{4})_csv\.zip)"/g)];
  if (!links.length) throw new Error("No library file found");
  const [, newest, year] = links.reduce((a, b) => (b[2] > a[2] ? b : a));
  const files = await download(new URL(newest, LIBRARY_SURVEY).href);
  const libraries = readLibraries(files[Object.keys(files).find((name) => /outlet.*\.csv$/i.test(name))]("latin1"));
  if (libraries.length < 1200) throw new Error(`Only ${libraries.length} libraries found`);
  const weeks = hoursOf("library", "", libraries.map(([, street, town, ...at]) => ({ street, zip: town.slice(-5), at })));
  writeFileSync(`${__dirname}/libraries.json`, JSON.stringify(libraries.map((library, i) => (weeks[i] ? [...library, weeks[i]] : library))));
  console.log(`${libraries.length} public libraries (${year}), ${weeks.filter(Boolean).length} with hours`);
}

async function writeStationMaps() {
  const sources = await Promise.all(Object.entries(STATION_MAPS).map(async ([name, url]) => [name, await get(url, (res) => res.json())]));
  const maps = readStationMaps(Object.fromEntries(sources));
  const [shapes, doors, lifts] = ["shapes", "doors", "lifts"].map((what) => maps.reduce((sum, m) => sum + m[what].length, 0));
  if (shapes < 450 || doors < 1800 || lifts < 500) throw new Error(`Too little for the station maps: ${shapes} outlines, ${doors} entrances, ${lifts} elevators and escalators`);
  writeFileSync(`${__dirname}/stationmaps.json`, JSON.stringify(maps));
  console.log(`${maps.length} station maps, with ${doors} entrances and ${lifts} elevators and escalators`);
}

async function main() {
  const [files, lightRail] = [await download(SUBWAY), readLightRail(await download(NJ_TRANSIT))];

  const lines = { PATH: ["PATH", "#0A57A4", "#FFFFFF"] };
  for (const r of rows(files["routes.txt"]())) lines[r.route_id] = [r.route_short_name, `#${r.route_color || "808183"}`, `#${r.route_text_color || "FFFFFF"}`];

  const routeOf = new Map(rows(files["trips.txt"]()).map((t) => [t.trip_id, t.route_id]));
  const served = {};
  const calls = new Map(); // southbound trip -> its stations in order
  const times = files["stop_times.txt"]();
  const columns = times.slice(0, times.indexOf("\n")).trim().split(",");
  const [tripAt, stopAt] = [columns.indexOf("trip_id"), columns.indexOf("stop_id")];
  for (const line of times.split("\n").slice(1)) {
    const cells = line.split(",");
    if (cells.length < 2) continue;
    const [trip, platform] = [cells[tripAt], cells[stopAt].trim()];
    (served[platform.slice(0, -1)] ||= new Set()).add(routeOf.get(trip));
    if (platform.endsWith("S")) calls.set(trip, [...(calls.get(trip) || []), platform.slice(0, -1)]);
  }

  const signs = new Map((await get(DIRECTIONS, (res) => res.json())).map((s) => [s.gtfs_stop_id, { N: s.north_direction_label, S: s.south_direction_label, day: s.daytime_routes.split(" ") }]));
  const walks = new Map();
  for (const t of rows(files["transfers.txt"]())) if (t.from_stop_id !== t.to_stop_id) walks.set(t.from_stop_id, [...(walks.get(t.from_stop_id) || []), [t.to_stop_id, Number(t.min_transfer_time) || 180]]);
  const stations = rows(files["stops.txt"]()).filter((s) => s.location_type === "1" && served[s.stop_id]).map((s) => {
    const routes = [...served[s.stop_id]].filter(Boolean).sort();
    const { day = [], ...directions } = signs.get(s.stop_id) || {};
    const byDay = routes.filter((r) => day.includes(lines[r][0]));
    return { id: s.stop_id, name: s.stop_name, at: [Number(s.stop_lat), Number(s.stop_lon)], lines: routes, feeds: [...new Set(routes.map(feedOf))], directions, byDay: byDay.length ? byDay : routes, walks: walks.get(s.stop_id) };
  });
  for (const [id, name, ...at] of PATH_STATIONS) {
    const directions = { ToNY: /WTC|33S/.test(id) ? "Last Stop" : "New York", ToNJ: id === "NWK" ? "Last Stop" : "New Jersey" };
    stations.push({ id: `PATH-${id}`, name, at, lines: ["PATH"], feeds: ["path"], directions });
  }
  stations.push(...lightRail.stations);
  Object.assign(lines, lightRail.lines);

  // The stations of each line in order, leaving out stops it only makes at night.
  const order = { ...lightRail.order, PATH: PATH_STATIONS.map(([id]) => `PATH-${id}`) };
  for (const line of new Set(stations.flatMap((s) => s.byDay || []))) {
    const stops = new Set(stations.filter((s) => (s.byDay || []).includes(line)).map((s) => s.id));
    const patterns = new Set([...calls].filter(([trip]) => routeOf.get(trip) === line).map(([, list]) => list.join()));
    order[line] = lineOrder([...patterns].map((p) => p.split(",").filter((s) => stops.has(s))));
  }
  if (stations.length < 500 || lightRail.stations.length < 50) throw new Error(`Only ${stations.length} stations found`);
  writeFileSync(`${__dirname}/stations.json`, JSON.stringify({ lines, order, stations }));
  console.log(`${stations.length} stations`);
  await writeStationMaps();

  const hubs = (await Promise.all(LONG_DISTANCE.map(async (feed) => readStops(await download(feed.url), feed)))).flat();
  if (hubs.length < 1000) throw new Error(`Only ${hubs.length} long-distance stops found`);
  writeFileSync(`${__dirname}/hubs.json`, JSON.stringify(hubs));
  console.log(`${hubs.length} long-distance stops`);
  await writeBusStops();
  await writeStreets();
  const hoursOf = await writeHours();
  await writeAtms(hoursOf);
  await writeLibraries(hoursOf);
  if (process.env.VERCEL || process.env.CI) stampFiles(__dirname); // not in a working copy
}

main().catch((err) => { console.error(err); process.exit(1); });
