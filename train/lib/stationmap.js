/* The outline of each subway station, and of PATH's in Manhattan, with the ways in and out, elevators and escalators, from
   the MTA's open data. There's no floor plan in it, only where everything is. */
const DATA = "https://data.ny.gov/resource/";
exports.SOURCES = Object.fromEntries(Object.entries({
  stations: "39hk-dx4f", // every subway station, and which ones are joined into one complex
  shapes: "vkng-7ivg",
  doors: "i9wp-a4ja",
  lifts: "94fv-bak7",
}).map(([name, id]) => [name, `${DATA}${id}.json?$limit=5000`]));

const STEPS = 1e5; // in a degree, so each is about a meter
const STRAIGHT = 1.5; // points this close to a straight line are left out
const FAR_METERS = 1000; // more than that from its station is a mistake

const metersBetween = ([a, b], [c, d]) => Math.hypot(a - c, (b - d) * Math.cos((a * Math.PI) / 180)) * 111195;

function isInside([lat, lng], ring) {
  let inside = false;
  ring.forEach(([y, x], i) => {
    const [y2, x2] = ring.at(i - 1);
    if (y > lat !== y2 > lat && lng < ((x2 - x) * (lat - y)) / (y2 - y) + x) inside = !inside;
  });
  return inside;
}

// Leaves out the points of a line that hardly bend it.
function thin(points) {
  if (points.length < 3) return points;
  const [[ax, ay], [bx, by]] = [points[0], points.at(-1)];
  const length = Math.hypot(bx - ax, by - ay);
  const off = points.map(([x, y]) => (length ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length : Math.hypot(x - ax, y - ay)));
  const most = off.indexOf(Math.max(...off));
  return off[most] > STRAIGHT ? [...thin(points.slice(0, most + 1)).slice(0, -1), ...thin(points.slice(most))] : [points[0], points.at(-1)];
}

const sentence = (text) => text[0].toUpperCase() + text.slice(1);
const ringsOf = ({ type, coordinates }) => (type === "Polygon" ? [coordinates] : coordinates).map(([outer]) => outer.map(([lng, lat]) => [lat, lng]));

// One for each complex: { at, shapes: [[lines, [x, y, x, y, ...]]], doors: [[x, y, 1 if it's only a way out]], lifts: [[x, y, text]] },
// where x and y count steps to the east and north of "at". stationmap.js draws them.
exports.readStationMaps = ({ stations, shapes, doors, lifts }) => {
  const list = stations.map((s) => ({ id: s.complex_id, lines: s.daytime_routes.split(" "), at: [Number(s.gtfs_latitude), Number(s.gtfs_longitude)] }));
  const complexes = new Map();
  for (const { id, at } of list) if (!complexes.has(id)) complexes.set(id, { at, shapes: [], doors: [], lifts: [] });
  const place = ({ at }, [lat, lng]) => [Math.round((lng - at[1]) * STEPS), Math.round((lat - at[0]) * STEPS)];
  const isNear = ({ at }, spot) => metersBetween(at, spot) < FAR_METERS;

  for (const { agency, shape } of shapes) {
    if (!/NYCT|PATH/.test(agency)) continue;
    const rings = ringsOf(shape);
    const away = (s) => (rings.some((ring) => isInside(s.at, ring)) ? 0 : Math.min(...rings.flat().map((point) => metersBetween(point, s.at))));
    const [first, ...rest] = list.map((s) => ({ ...s, away: away(s) })).sort((a, b) => a.away - b.away);
    const complex = complexes.get(first.id);
    const joined = [first, ...rest.filter((s) => s.id === first.id && !s.away)];
    const lines = [...new Set([...(agency === "PATH" ? [] : joined.flatMap((s) => s.lines)), ...(/PATH/.test(agency) ? ["PATH"] : [])])];
    for (const ring of rings) complex.shapes.push([lines.join(" "), thin(ring.map((point) => place(complex, point))).flat()]);
  }
  for (const d of doors) {
    const complex = complexes.get(d.complex_id);
    const at = [Number(d.entrance_latitude), Number(d.entrance_longitude)];
    if (complex && isNear(complex, at)) complex.doors.push([...place(complex, at), ...(d.entry_allowed === "YES" ? [] : [1])]);
  }
  for (const l of lifts) {
    const complex = complexes.get(l.station_complex_mrn);
    const at = [Number(l.x_coordinate), Number(l.y_coordinate)]; // their x is the latitude
    if (!complex || !/-In Service/.test(l.service_status) || !isNear(complex, at)) continue;
    const text = (l.notes || "").replace(/\s+/g, " ").trim();
    complex.lifts.push([...place(complex, at), `${l.elevator_or_escalator}${text ? `: ${sentence(text)}` : ""}`]);
  }
  return [...complexes.values()];
};
