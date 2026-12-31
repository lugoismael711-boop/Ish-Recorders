/* Makes ../platforms.json: how far along each subway platform its ways out are, for the guess of where to stand in guess.js.
   From the platforms in Overture Maps' open data (which are OpenStreetMap's), and the entrances and tracks in the MTA's. There's no
   public list of where the stairs are, so each way out counts as being where it is along the platform. Run it by hand when stations
   change, which is rare: node tools/platforms.js (it needs hyparquet, as the build does, and takes a minute or two).

   { stop: { N: [length, number], S: [...], turned: "M", doors: [[latitude, longitude, meters from the front going N, going S]], cross: { stop: [N, S] } } }
   Two directions or stops with the same number share a platform; 0 is when that isn't sure. turned: lines whose trains going "N" head the
   other way here than most, as the M does in Brooklyn: for those it's N for S.
   cross: where the platform of another line passes over or under this one. */
const { writeFileSync } = require("fs");
const { readArea } = require("../lib/openmap");
const { unzip, rows } = require("../lib/timetable");
const { SOURCES } = require("../lib/stationmap");

const TIMETABLE = "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip";
const AREA = [-74.05, 40.55, -73.74, 40.92];
const SHORTEST = 85; // meters
const NEAR = 35; // of a platform to its station
const AROUND = 60; // the same, for every platform the station may have that way
const ALIGNED = 0.87; // the cosine of 30 degrees
const LINED_UP = 15; // stacked platforms whose ends are this close are as good as one
const [DOOR_ASIDE, DOOR_BEYOND] = [80, 120]; // how far a way out may be from the platform, to the side and past its end
const [SHARED_ASIDE, SHARED_BEYOND] = [45, 45]; // the same, where it may belong to another line's part of the station
const MOST_STATIONS = 2; // joined into one; in larger ones the way out says little about where to stand
const CROSS_ASIDE = 25;
const CROSSED = 0.7;

const [KX, KY] = [111195 * Math.cos((40.75 * Math.PI) / 180), 111195];
const flat = ([lng, lat]) => [(lng + 73.95) * KX, (lat - 40.75) * KY]; // in meters
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const right = (u) => [u[1], -u[0]]; // of someone heading that way

async function get(url, read, headers, tries = 5) {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await read(res);
  } catch (err) {
    if (tries === 1) throw new Error(`${url}: ${err.message}`, { cause: err });
    await new Promise((done) => setTimeout(done, 2000));
    return get(url, read, headers, tries - 1);
  }
}

function toLine(p, a, b) {
  const [ab, ap] = [minus(b, a), minus(p, a)];
  const size = dot(ab, ab);
  const t = size ? Math.max(0, Math.min(1, dot(ap, ab) / size)) : 0;
  return apart(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]);
}
function toRing(p, ring) {
  let inside = false;
  ring.forEach(([x, y], i) => {
    const [x2, y2] = ring.at(i - 1);
    if (y > p[1] !== y2 > p[1] && p[0] < ((x2 - x) * (p[1] - y)) / (y2 - y) + x) inside = !inside;
  });
  return inside ? 0 : Math.min(...ring.map((a, i) => toLine(p, a, ring.at(i - 1))));
}

async function readPlatforms() {
  const found = [];
  await readArea(get, "base/type=infrastructure", AREA, ["geometry", "class", "source_tags", "level"], (r) => r.class.forEach((kind, i) => {
    const { type, coordinates } = r.geometry[i];
    const tags = r.source_tags[i] || {};
    if (kind !== "platform" || type !== "Polygon" || !(tags.subway === "yes" || /Subway/.test(tags.network || ""))) return;
    const ring = coordinates[0].map(flat);
    let ends = [0];
    for (const a of ring) for (const b of ring) if (apart(a, b) > ends[0]) ends = [apart(a, b), a, b];
    const [length, a, b] = ends;
    if (length < SHORTEST) return;
    const middle = [0, 1].map((k) => (a[k] + b[k]) / 2);
    found.push({ ring, middle, way: minus(b, a).map((n) => n / length), level: Number(r.level[i]), stops: (tags["gtfs:stop_id"] || "").split(";").map((s) => s.trim()) });
  }));
  found.sort((a, b) => a.middle[0] - b.middle[0] || a.middle[1] - b.middle[1]);
  return found.map((p, i) => ({ ...p, number: i + 1 }));
}

// "D10" -> { N, S: which way its trains head there, from the path most of the busiest line's take, turned: the lines that go the other way }
function readHeadings(files, places) {
  const paths = new Map();
  for (const r of rows(files["shapes.txt"]())) paths.set(r.shape_id, [...(paths.get(r.shape_id) || []), [Number(r.shape_pt_sequence), flat([Number(r.shape_pt_lon), Number(r.shape_pt_lat)])]]);
  const pathOf = new Map();
  const lineOf = new Map(); // path -> line
  for (const t of rows(files["trips.txt"]())) {
    pathOf.set(t.trip_id, t.shape_id);
    lineOf.set(t.shape_id, t.route_id);
  }
  const text = files["stop_times.txt"]();
  const columns = text.slice(0, text.indexOf("\n")).trim().split(",");
  const [tripAt, stopAt] = ["trip_id", "stop_id"].map((c) => columns.indexOf(c));
  const uses = new Map();
  for (const line of text.split("\n").slice(1)) {
    const cells = line.split(",");
    const path = paths.has(pathOf.get(cells[tripAt])) && pathOf.get(cells[tripAt]);
    if (!path) continue;
    const [, stop, dir] = cells[stopAt].trim().match(/^(.*)([NS])$/);
    if (!uses.has(stop)) uses.set(stop, []);
    const known = uses.get(stop).find((u) => u.path === path && u.dir === dir);
    if (known) known.count += 1;
    else uses.get(stop).push({ path, dir, line: lineOf.get(path), count: 1 });
  }
  const headingAt = (at, id) => {
    const path = paths.get(id).sort((a, b) => a[0] - b[0]).map(([, point]) => point);
    const away = path.map((p, i) => (i ? toLine(at, path[i - 1], p) : Infinity));
    let to = away.indexOf(Math.min(...away));
    let from = to - 1;
    while (from > 0 && apart(path[from], at) < 60) from -= 1;
    while (to < path.length - 1 && apart(path[to], at) < 60) to += 1;
    return minus(path[to], path[from]).map((n) => n / apart(path[from], path[to]));
  };
  const headings = new Map();
  for (const [stop, all] of uses) {
    const at = places.get(stop);
    if (!at) continue;
    const trains = new Map(); // of each line
    for (const { line, count } of all) trains.set(line, (trains.get(line) || 0) + count);
    const [busiest, ...others] = [...trains].sort((a, b) => b[1] - a[1]).map(([line]) => line);
    const wayOf = (line, dir) => {
      const [most] = all.filter((u) => u.line === line && u.dir === dir).sort((a, b) => b.count - a.count);
      return most && headingAt(at, most.path);
    };
    const [N, S] = ["N", "S"].map((dir) => wayOf(busiest, dir));
    const isTurned = (line) => [[N, "N"], [S, "S"]].some(([way, dir]) => way && wayOf(line, dir) && dot(way, wayOf(line, dir)) < -ALIGNED);
    headings.set(stop, { N, S, turned: others.filter(isTurned) });
  }
  return headings;
}

// The platform of a stop's trains one way: { front, back: meters from the station, platform, isSure }, or null.
function platformFor(stop, at, way, platforms) {
  const near = platforms.filter((p) => toRing(at, p.ring) < NEAR && Math.abs(dot(way, p.way)) > ALIGNED).map((platform) => {
    const along = platform.ring.map((q) => dot(minus(q, at), way));
    return { platform, front: Math.max(...along), back: Math.min(...along), aside: dot(minus(platform.middle, at), right(way)) };
  });
  if (!near.length) return null;
  const named = near.find((n) => n.platform.stops.includes(stop));
  // With more than two platforms, local and express trains may each have their own; with one above the other, two lines may, unless
  // they're marked as one for each way.
  const around = platforms.filter((p) => toRing(at, p.ring) < AROUND && Math.abs(dot(way, p.way)) > ALIGNED);
  const ways = ["N", "S"].map((dir) => around.filter((p) => p.stops.includes(stop.slice(0, -1) + dir)));
  const isSure = around.length === 1 || (around.length === 2 && (around[0].level === around[1].level || (ways.every((w) => w.length === 1) && ways[0][0] !== ways[1][0])));
  if (named || near.length === 1) return { ...(named || near[0]), isSure };
  const spread = (key) => Math.max(...near.map((n) => n[key])) - Math.min(...near.map((n) => n[key]));
  if (near.length === 2 && near[0].platform.level === near[1].platform.level) return { ...near.reduce((a, b) => (b.aside > a.aside ? b : a)), isSure }; // trains keep to the right
  return spread("front") < LINED_UP && spread("back") < LINED_UP ? { ...near[0], isSure: false } : null;
}

async function main() {
  const [platforms, files, stations, doors] = await Promise.all([readPlatforms(), get(TIMETABLE, async (r) => unzip(Buffer.from(await r.arrayBuffer()))), get(SOURCES.stations, (r) => r.json()), get(SOURCES.doors, (r) => r.json())]);
  const list = stations.map((s) => ({ id: s.gtfs_stop_id, complex: s.complex_id, at: flat([Number(s.gtfs_longitude), Number(s.gtfs_latitude)]) }));
  const headings = readHeadings(files, new Map(list.map((s) => [s.id, s.at])));
  for (const s of list) {
    s.ways = headings.get(s.id) || {};
    for (const dir of ["N", "S"]) if (s.ways[dir]) s[dir] = platformFor(s.id + dir, s.at, s.ways[dir], platforms);
  }
  const out = {};
  for (const s of list) {
    const dirs = ["N", "S"].filter((dir) => s[dir]);
    if (!dirs.length) continue;
    const joined = list.filter((o) => o.complex === s.complex);
    const along = (point, dir) => (s[dir] ? s[dir].front - dot(minus(point, s.at), s.ways[dir]) : null);
    const round = (n) => (n === null ? null : Math.round(n));
    const [maxAside, maxBeyond] = joined.length > 1 ? [SHARED_ASIDE, SHARED_BEYOND] : [DOOR_ASIDE, DOOR_BEYOND];
    const exits = joined.length > MOST_STATIONS ? [] : doors.filter((d) => d.complex_id === s.complex && d.exit_allowed === "YES").map((d) => {
      const at = [Number(d.entrance_longitude), Number(d.entrance_latitude)];
      const spots = ["N", "S"].map((dir) => {
        if (!s[dir]) return null;
        const [far, size] = [along(flat(at), dir), s[dir].front - s[dir].back];
        const aside = Math.abs(dot(minus(flat(at), s[dir].platform.middle), right(s.ways[dir])));
        return aside > maxAside || far < -maxBeyond || far > size + maxBeyond ? null : round(Math.max(0, Math.min(size, far)));
      });
      return [Number(at[1].toFixed(5)), Number(at[0].toFixed(5)), ...spots];
    });
    const cross = {};
    for (const o of joined.length > MOST_STATIONS ? [] : joined) {
      const other = o.N || o.S;
      if (o === s || !other || Math.abs(dot(other.platform.way, s[dirs[0]].platform.way)) > CROSSED) continue;
      const spots = ["N", "S"].map((dir) => {
        if (!s[dir]) return null;
        // the closest point of this platform's middle line to the other platform
        const { platform: { middle, way }, front, back } = s[dir];
        const points = Array.from({ length: Math.ceil(front - back) + 1 }, (_, i) => [0, 1].map((k) => middle[k] + way[k] * (i - (front - back) / 2)));
        const away = points.map((p) => toRing(p, other.platform.ring));
        const least = Math.min(...away);
        if (least > CROSS_ASIDE) return null;
        const close = points.filter((_, i) => away[i] < least + 1);
        return round(Math.max(0, Math.min(front - back, along(close[Math.floor(close.length / 2)], dir))));
      });
      if (spots.some((n) => n !== null)) cross[o.id] = spots;
    }
    out[s.id] = {
      ...Object.fromEntries(dirs.map((dir) => [dir, [round(s[dir].front - s[dir].back), s[dir].isSure ? s[dir].platform.number : 0]])),
      ...(s.ways.turned.length && { turned: s.ways.turned.join(" ") }), doors: exits, ...(Object.keys(cross).length && { cross }),
    };
  }
  const known = Object.values(out);
  if (known.length < 440) throw new Error(`Only ${known.length} stations with a platform`);
  writeFileSync(`${__dirname}/../platforms.json`, `{\n${Object.entries(out).map(([id, about]) => `${JSON.stringify(id)}:${JSON.stringify(about)}`).join(",\n")}\n}\n`);
  console.log(`${platforms.length} platforms, ${known.length} stations, ${known.filter((s) => s.doors.some((d) => d[2] !== null || d[3] !== null)).length} with ways out, ${known.filter((s) => s.cross).length} with a crossing`);
}

main().catch((err) => { console.error(err); process.exit(1); });
