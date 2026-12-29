/* Makes ../highways.json: the highways around New York, from Overture Maps' open data. Run it by hand when they change,
   which is rare: node tools/highways.js (it needs hyparquet, as the build does, and takes a few minutes).
   Each is { name, also, refs, toll, lines }: the name on its signs, others it goes by, its numbers as Google Maps writes them,
   and an encoded line for each way along it, in the direction of travel. */
const { writeFileSync } = require("fs");
const { readArea } = require("../lib/openmap");

const AREA = [-74.65, 40.4, -73.45, 41.2];
const SHAPE_METERS = 12; // how far a line may be from the real road
const SHORTEST_METERS = 700;
const CORRIDOR = /^(West Side Highway|West Street|1[12]th Avenue|Joe DiMaggio Highway)$/;

const N = (test) => ({ name }) => test.test(name);
const R = (...refs) => ({ refs: own, name }) => refs.some((r) => own.includes(r)) && !/bridge|tunnel/i.test(name);
const HIGHWAYS = [
  ["NJ Turnpike", N(/^New Jersey Turnpike(?! Newark)/), ["I-95"], [], "Toll"],
  ["Newark Bay Extension", N(/Newark Bay Extension/), ["I-78"], ["Turnpike Extension"], "Toll"],
  ["Garden State Pkwy", N(/^Garden State Parkway/), ["GSP"], ["GSP"], "Toll"],
  ["Palisades Pkwy", N(/^Palisades Interstate Parkway/), [], ["Palisades Interstate Pkwy"]],
  ["Pulaski Skyway", N(/^Pulaski Skyway/), ["US-1", "US-9"]],
  ["I-78", (s) => R("I 78")(s) && !/Newark Bay Extension/.test(s.name), ["I-78"]],
  ["I-80", R("I 80", "I 80E", "I 80W"), ["I-80"]],
  ["I-280", R("I 280"), ["I-280"]],
  ["I-287", (s) => R("I 287")(s) && !/Thruway|Cross Westchester/.test(s.name), ["I-287"]],
  ["US-1/9", (s) => R("US 1-9")(s) && !/Skyway/.test(s.name), ["US-1", "US-9"], ["US-1&9", "Tonnelle Ave"]],
  ["US-1/9 Truck", R("US:Truck 1"), ["US-1 Truck", "US-9 Truck", "US-1 TRUCK"], ["Truck 1/9", "Lincoln Hwy"]],
  ["US-22", R("US 22"), ["US-22"]],
  ["US-46", R("US 46"), ["US-46"]],
  ...["3", "4", "17", "18", "20", "21", "23", "24", "35", "36", "120", "139", "208", "440", "495"].map((n) => [`NJ-${n}`, R(`NJ ${n}`), [`NJ-${n}`], n === "21" ? ["McCarter Hwy"] : []]),
  ["West Side Hwy", ({ name, refs }) => CORRIDOR.test(name) && refs.includes("NY 9A"), ["NY-9A"], ["West St", "12th Ave", "11th Ave", "Joe DiMaggio Hwy"]],
  ["Henry Hudson Pkwy", N(/^Henry Hudson Parkway/), ["NY-9A"], ["Hudson Pkwy"]],
  ["FDR Dr", N(/^FDR Drive/), [], ["FDR"]],
  ["Harlem River Dr", N(/^Harlem River Drive/), []],
  ["Trans-Manhattan Expy", N(/^Trans-Manhattan/), ["I-95"]],
  ["Cross Bronx Expy", N(/^Cross Bronx Expressway/), ["I-95", "I-295"], ["Cross Bronx"]],
  ["Major Deegan Expy", N(/^Major Deegan/), ["I-87"], ["Deegan", "Major Deegan"]],
  ["Bruckner Expy", N(/^Bruckner Expressway/), ["I-278", "I-95"]],
  ["Throgs Neck Expy", N(/^Throgs Neck Expressway/), ["I-695", "I-295"]],
  ["Bronx River Pkwy", N(/^Bronx River Parkway/), []],
  ["Hutchinson River Pkwy", N(/^Hutchinson River/), ["I-678"], ["Hutch"]],
  ["Mosholu Pkwy", N(/^Mosholu Parkway/), []],
  ["Saw Mill River Pkwy", N(/^Saw Mill River Parkway/), [], ["Saw Mill Pkwy", "Saw Mill"]],
  ["Sprain Brook Pkwy", N(/^Sprain Brook/), [], ["Sprain"]],
  ["Cross County Pkwy", N(/^Cross County Parkway/), []],
  ["Cross Westchester Expy", N(/^Cross Westchester/), ["I-287"]],
  ["Taconic State Pkwy", N(/^Taconic State/), [], ["Taconic"]],
  ["I-684", R("I 684"), ["I-684"]],
  ["NY Thruway", N(/^New York State Thruway/), ["I-87", "I-287"], ["New York State Thruway", "Thruway"], "Toll"],
  ["New England Thruway", N(/^New England Thruway/), ["I-95"], [], "Toll northbound"],
  ["Brooklyn Queens Expy", N(/^Brooklyn.Queens Expressway/), ["I-278"], ["BQE"]],
  ["Gowanus Expy", N(/^Gowanus/), ["I-278"]],
  ["Prospect Expy", N(/^Prospect Expressway/), ["NY-27"]],
  ["Long Island Expy", N(/^Long Island Expressway/), ["I-495"], ["LIE"]],
  ["Grand Central Pkwy", N(/^Grand Central Parkway/), [], ["GCP"]],
  ["Van Wyck Expy", N(/^Van Wyck/), ["I-678"], ["Van Wyck"]],
  ["Whitestone Expy", N(/^Whitestone Expressway/), ["I-678"]],
  ["Cross Island Pkwy", N(/^Cross Island/), []],
  ["Clearview Expy", N(/^Clearview/), ["I-295"]],
  ["Belt Pkwy", N(/^Belt Parkway/), [], ["Belt", "Shore Pkwy"]],
  ["Jackie Robinson Pkwy", N(/^Jackie Robinson/), []],
  ["JFK Expy", N(/^JFK Expressway/), []],
  ["Nassau Expy", N(/^Nassau Expressway/), ["NY-878"]],
  ["Northern State Pkwy", N(/^Northern State/), []],
  ["Southern State Pkwy", N(/^Southern State/), []],
  ["Meadowbrook State Pkwy", N(/^Meadowbrook/), []],
  ["Wantagh State Pkwy", N(/^Wantagh/), []],
  ["Seaford Oyster Bay Expy", N(/^Seaford/), ["NY-135"]],
  ["Sunrise Hwy", N(/Sunrise Highway/), ["NY-27"]],
  ["Staten Island Expy", N(/^Staten Island/), ["I-278"]],
  ["West Shore Expy", N(/^West Shore/), ["NY-440"]],
  ["MLK Expy", N(/^Dr. Martin Luther King Jr. Expressway/), ["NY-440"]],
  ["Korean War Veterans Pkwy", N(/^Korean War/), []],
];

const RAD = Math.PI / 180;
const flat = ([lat, lng]) => [lat * RAD * 6371000, lng * RAD * 6371000 * Math.cos(40.75 * RAD)];
const apart = (a, b) => { const [p, q] = [flat(a), flat(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1]); };
const lengthOf = (line) => line.slice(1).reduce((sum, p, i) => sum + apart(line[i], p), 0);

// Pieces laid end to end, following the straightest way on where they split.
function join(pieces) {
  const key = (p) => p.map((n) => n.toFixed(6)).join();
  const starts = new Map();
  const ends = new Set(pieces.map((p) => key(p.at(-1))));
  for (const piece of pieces) starts.set(key(piece[0]), [...(starts.get(key(piece[0])) || []), piece]);
  const used = new Set();
  const heading = (a, b) => { const [p, q] = [flat(a), flat(b)]; return Math.atan2(q[1] - p[1], q[0] - p[0]); };
  const walk = (first) => {
    const line = [...first];
    used.add(first);
    for (;;) {
      const now = heading(line.at(-2), line.at(-1));
      const turn = (p) => Math.abs(((heading(p[0], p[1]) - now + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      const [next] = (starts.get(key(line.at(-1))) || []).filter((p) => !used.has(p)).sort((a, b) => turn(a) - turn(b));
      if (!next || turn(next) > 1.2) return line;
      used.add(next);
      line.push(...next.slice(1));
    }
  };
  const lines = [];
  for (const piece of [...pieces.filter((p) => !ends.has(key(p[0]))), ...pieces]) if (!used.has(piece)) lines.push(walk(piece));
  return lines;
}

// Fewer points, none of them far from where the road really is.
function simplify(line) {
  if (line.length < 3) return line;
  const [a, b] = [flat(line[0]), flat(line.at(-1))];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const size = dx * dx + dy * dy;
  let [far, at] = [0, 0];
  line.forEach((point, i) => {
    const p = flat(point);
    const t = size ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / size)) : 0;
    const away = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    if (away > far) [far, at] = [away, i];
  });
  return far > SHAPE_METERS ? [...simplify(line.slice(0, at + 1)).slice(0, -1), ...simplify(line.slice(at))] : [line[0], line.at(-1)];
}

function encode(points) {
  let last = [0, 0];
  const one = (value) => {
    let rest = value < 0 ? ~(value << 1) : value << 1;
    let text = "";
    while (rest >= 32) { text += String.fromCharCode((32 | (rest & 31)) + 63); rest >>= 5; }
    return text + String.fromCharCode(rest + 63);
  };
  return points.map((point) => {
    const whole = point.map((n) => Math.round(n * 1e5));
    const text = one(whole[0] - last[0]) + one(whole[1] - last[1]);
    last = whole;
    return text;
  }).join("");
}

async function readSegments() {
  const get = async (url, read, headers, tries = 6) => {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await read(res);
    } catch (err) {
      if (tries === 1) throw err;
      await new Promise((done) => setTimeout(done, 2000));
      return get(url, read, headers, tries - 1);
    }
  };
  const list = [];
  await readArea(get, "transportation/type=segment", AREA, ["subtype", "class", "subclass", "names", "routes", "access_restrictions", "geometry"], (rows) => rows.geometry.forEach((geometry, i) => {
    if (rows.subtype[i] !== "road" || !/^(motorway|trunk)$/.test(rows.class[i])) return;
    const denied = (rows.access_restrictions[i] || []).filter((a) => a.access_type === "denied" && a.when && a.when.heading && !(a.when.mode || []).length && !a.when.during).map((a) => a.when.heading);
    list.push({ isRamp: rows.subclass[i] === "link", name: (rows.names[i] || {}).primary || "", refs: (rows.routes[i] || []).map((r) => `${(r.network || "").replace("US:", "")} ${r.ref}`), denied, points: geometry.coordinates });
  }));
  return list;
}

function toHighways(segments) {
  const [west, south, east, north] = AREA;
  const inside = segments.filter((s) => !s.isRamp && s.points.some(([lng, lat]) => lng > west && lng < east && lat > south && lat < north))
    .map((s) => ({ ...s, key: `${s.points}` })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)); // they arrive in any order
  return HIGHWAYS.map(([name, test, refs, also = [], toll = ""]) => {
    const pieces = inside.filter(test).flatMap(({ points, denied }) => {
      const line = points.map(([lng, lat]) => [lat, lng]);
      return [...(denied.includes("forward") ? [] : [line]), ...(denied.includes("backward") ? [] : [[...line].reverse()])];
    });
    const lines = join(pieces).filter((line) => lengthOf(line) > SHORTEST_METERS).sort((a, b) => lengthOf(b) - lengthOf(a));
    return { name, also, refs, toll, lines: lines.map((line) => encode(simplify(line))) };
  }).filter((h) => h.lines.length);
}

module.exports = { toHighways, HIGHWAYS };
if (require.main === module) {
  readSegments().then((segments) => {
    const list = toHighways(segments);
    writeFileSync(`${__dirname}/../highways.json`, `[\n${list.map((h) => JSON.stringify(h)).join(",\n")}\n]\n`);
    console.log(`${list.length} highways`);
  });
}
