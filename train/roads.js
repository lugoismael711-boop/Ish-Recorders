/* What a drive is made of: the roads it takes, the river crossings, highways and tolls around New York, and the few points that hold it in place.
   A line is { points: [[lat, lng], ...], along: [meters from its start to each point], length }. */
window.trainRoads = (() => {
  "use strict";

  const { metersBetween } = window.trainLive.kit;
  const NEAR_METERS = 40; // closer than this is the same road
  const SAMPLE_METERS = 15;
  const CELL = 0.0006; // degrees, a little over NEAR_METERS

  // ---- Crossings ----
  // The middle of each, as [lat, lng, bearing] for each way across, as the two sides of a bridge are roads of their own.
  // "in" is toward Manhattan from New Jersey, and toward Staten Island, Brooklyn, Queens or the Bronx.
  const both = (lat, lng, bearing) => ({ in: [lat, lng, bearing], out: [lat, lng, (bearing + 180) % 360] });
  const WIDE = ["hudson", "east", "kill", "narrows", "jamaica"];
  const RIVERS = {
    hudson: "Cross the Hudson by", harlem: "Cross the Harlem River by", east: "Cross the East River by", kill: "To or from Staten Island by", // the others have no choice to offer
  };
  const CROSSINGS = [
    { river: "hudson", name: "Holland Tunnel", toll: "Toll into NY", in: [40.7275, -74.02147, 102], out: [40.72766, -74.02143, 282] },
    { river: "hudson", name: "Lincoln Tunnel", toll: "Toll into NY", in: [40.76281, -74.01079, 119], out: [40.76344, -74.01033, 299] },
    { river: "hudson", name: "GW Bridge", toll: "Toll into NY", also: /george washington (bridge|brg)|\bgwb?\b/, in: [40.85161, -73.95273, 105], out: [40.85174, -73.95269, 284] },
    { river: "hudson", name: "Cuomo Bridge", toll: "Toll southbound", also: /cuomo|tappan zee/, in: [41.0709, -73.89, 91], out: [41.07133, -73.89001, 269] },
    { river: "kill", name: "Goethals Bridge", toll: "Toll into NY", in: [40.63485, -74.19651, 125], out: [40.63508, -74.19629, 305] },
    { river: "kill", name: "Bayonne Bridge", toll: "Toll into NY", ...both(40.64182, -74.14218, 197) },
    { river: "kill", name: "Outerbridge", toll: "Toll into NY", also: /outerbridge/, in: [40.52477, -74.24669, 86], out: [40.52484, -74.24669, 266] },
    { river: "narrows", name: "Verrazzano Bridge", toll: "Toll", also: /verraz+ano/, in: [40.60654, -74.04466, 67], out: [40.60664, -74.04472, 247] },
    { river: "east", name: "Carey Tunnel", toll: "Toll", also: /carey|battery tunnel/, in: [40.69325, -74.01255, 164], out: [40.69328, -74.01239, 344] },
    { river: "east", name: "Brooklyn Bridge", in: [40.70607, -73.99695, 136], out: [40.70617, -73.9968, 316] },
    { river: "east", name: "Manhattan Bridge", in: [40.70747, -73.99088, 157], out: [40.70751, -73.99076, 337] },
    { river: "east", name: "Williamsburg Bridge", in: [40.71358, -73.97241, 112], out: [40.71371, -73.97234, 292] },
    { river: "east", name: "Midtown Tunnel", toll: "Toll", also: /midtown tunnel/, in: [40.74515, -73.96441, 132], out: [40.74528, -73.96426, 312] },
    { river: "east", name: "Queensboro Bridge", also: /queensboro/, in: [40.7568, -73.9545, 120], out: [40.75688, -73.95444, 300] },
    { river: "east", name: "RFK Bridge", toll: "Toll", also: /rfk|triborough|robert f kennedy (bridge|brg)/, in: [40.77984, -73.92692, 150], out: [40.7799, -73.92678, 330] },
    { river: "east", name: "Whitestone Bridge", toll: "Toll", also: /whitestone (bridge|brg)/, in: [40.8015, -73.8295, 154], out: [40.80155, -73.82936, 334] },
    { river: "east", name: "Throgs Neck Bridge", toll: "Toll", also: /throgs neck (bridge|brg)/, in: [40.8, -73.79371, 180], out: [40.8, -73.79354, 360] },
    { river: "harlem", name: "Henry Hudson Bridge", toll: "Toll", in: [40.87774, -73.92225, 49], out: [40.87773, -73.92223, 229] },
    { river: "harlem", name: "Broadway Bridge", in: [40.87371, -73.91088, 45], out: [40.87379, -73.91099, 225] },
    { river: "harlem", name: "University Hts Bridge", also: /university (heights|hts) (bridge|brg)/, ...both(40.86282, -73.91498, 119) },
    { river: "harlem", name: "Washington Bridge", in: [40.84691, -73.92831, 121], out: [40.84698, -73.92825, 301] },
    { river: "harlem", name: "Hamilton Bridge", also: /hamilton (bridge|brg)/, in: [40.8455, -73.9288, 107], out: [40.84565, -73.92873, 288] },
    { river: "harlem", name: "Macombs Dam Bridge", ...both(40.82809, -73.93397, 84) },
    { river: "harlem", name: "145th St Bridge", ...both(40.81951, -73.93309, 88) },
    { river: "harlem", name: "Madison Ave Bridge", in: [40.8141, -73.93308, 92], out: [40.81417, -73.93308, 272] },
    { river: "harlem", name: "Third Ave Bridge", out: [40.80743, -73.9328, 240] },
    { river: "harlem", name: "Willis Ave Bridge", in: [40.80361, -73.92866, 56] },
    { river: "harlem", name: "RFK Bridge", toll: "Toll", also: /rfk|triborough|robert f kennedy (bridge|brg)/, in: [40.80096, -73.9174, 29], out: [40.80102, -73.91754, 209] },
    { river: "jamaica", name: "Marine Pkwy Bridge", toll: "Toll", also: /marine pkwy (bridge|brg)|gil hodges/, in: [40.57896, -73.88843, 150], out: [40.57423, -73.88532, 330] },
    { river: "jamaica", name: "Cross Bay Bridge", toll: "Toll", also: /cross bay (bridge|brg|veterans)/, in: [40.59663, -73.82106, 178], out: [40.59657, -73.82093, 358] },
    { river: "newtown", name: "Kosciuszko Bridge", also: /kosciuszko (bridge|brg)/, in: [40.72762, -73.92902, 41], out: [40.72767, -73.92927, 221] },
    { river: "newtown", name: "Pulaski Bridge", also: /pulaski (bridge|brg)/, in: [40.73806, -73.95291, 5], out: [40.73818, -73.95301, 185] },
    { river: "hackensack", name: "Wittpenn Bridge", also: /wittpenn/, in: [40.74281, -74.08471, 117], out: [40.7429, -74.08467, 297] },
  ];

  // ---- Lines ----
  function lineOf(points) {
    const along = [0];
    for (let i = 1; i < points.length; i += 1) along.push(along[i - 1] + metersBetween(points[i - 1], points[i]));
    return { points, along, length: along.at(-1) };
  }

  // Google's encoded polylines, both ways.
  function decode(text) {
    const points = [];
    let [i, lat, lng] = [0, 0, 0];
    const next = () => {
      let [shift, value, byte] = [0, 0, 32];
      while (byte >= 32 && i < text.length) {
        byte = text.charCodeAt(i) - 63;
        value |= (byte & 31) << shift;
        shift += 5;
        i += 1;
      }
      return value & 1 ? ~(value >> 1) : value >> 1;
    };
    while (i < text.length) {
      lat += next();
      lng += next();
      points.push([lat / 1e5, lng / 1e5]);
    }
    return points;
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

  function pointAt(line, meters) {
    const { points, along } = line;
    let [low, high] = [0, along.length - 1];
    while (low < high) { const mid = (low + high) >> 1; if (along[mid] < meters) low = mid + 1; else high = mid; }
    if (!low) return points[0];
    const [a, b] = [points[low - 1], points[low]];
    const share = Math.min(1, (meters - along[low - 1]) / (along[low] - along[low - 1] || 1));
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  }

  function bearing([lat1, lng1], [lat2, lng2]) {
    return ((Math.atan2((lng2 - lng1) * Math.cos((lat1 * Math.PI) / 180), lat2 - lat1) * 180) / Math.PI + 360) % 360;
  }
  const bearingAt = (line, meters) => bearing(pointAt(line, Math.max(0, meters - 20)), pointAt(line, Math.min(line.length, meters + 20)));
  const turned = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

  // Points along a line, sorted into small squares, so that looking near a place is quick however long the line is.
  function squares(line) {
    if (line.squares) return line.squares;
    line.squares = new Map();
    for (let meters = 0; meters <= line.length; meters += SAMPLE_METERS) {
      const at = pointAt(line, meters);
      const key = `${Math.floor(at[0] / CELL)},${Math.floor(at[1] / CELL)}`;
      if (!line.squares.has(key)) line.squares.set(key, []);
      line.squares.get(key).push({ at, meters });
    }
    return line.squares;
  }

  // Each spot of a line within reach of a place: [{ at, meters, away }].
  function spotsNear(line, [lat, lng]) {
    const found = [];
    const [row, column] = [Math.floor(lat / CELL), Math.floor(lng / CELL)];
    for (let r = row - 1; r <= row + 1; r += 1) {
      for (let c = column - 1; c <= column + 1; c += 1) {
        for (const spot of squares(line).get(`${r},${c}`) || []) {
          const away = metersBetween(spot.at, [lat, lng]);
          if (away <= NEAR_METERS) found.push({ ...spot, away });
        }
      }
    }
    return found;
  }
  const closest = (spots) => spots.reduce((a, b) => (b.away < a.away ? b : a));

  // Where a line comes closest to a place, however far that is. after: only from there on, as a line can cross itself.
  function nearestOn(line, place, after = 0) {
    const step = Math.max(SAMPLE_METERS, line.length / 4000);
    let best = { away: Infinity };
    for (let meters = after; meters <= line.length; meters += step) {
      const at = pointAt(line, meters);
      const away = metersBetween(at, place);
      if (away < best.away) best = { at, meters, away };
    }
    return best;
  }

  // What's left of a line from some way along it.
  const restOf = (line, meters) => (meters ? lineOf([pointAt(line, meters), ...line.points.filter((_, i) => line.along[i] > meters)]) : line);

  const partOf = (line, from, to) => lineOf([pointAt(line, from), ...line.points.filter((_, i) => line.along[i] > from && line.along[i] < to), pointAt(line, to)]);

  // The stretches of a line that aren't on another one: [{ from, to }] in meters, the longest first.
  const GAP_METERS = 200;
  const STRETCH_METERS = 150;
  function stretchesOff(line, other) {
    const list = [];
    for (let meters = 0; meters <= line.length; meters += SAMPLE_METERS * 2) {
      if (spotsNear(other, pointAt(line, meters)).length) continue;
      const last = list.at(-1);
      if (last && meters - last.to < GAP_METERS) last.to = meters;
      else list.push({ from: meters, to: meters });
    }
    return list.filter((s) => s.to - s.from >= STRETCH_METERS).sort((a, b) => b.to - b.from - (a.to - a.from));
  }
  const SAME_METERS = 400;
  const total = (stretches) => stretches.reduce((sum, s) => sum + s.to - s.from, 0);
  const isSameWay = (a, b) => total(stretchesOff(a, b)) < SAME_METERS && total(stretchesOff(b, a)) < SAME_METERS;

  // ---- Names ----
  function simplify(text) {
    return String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/(\d+)(st|nd|rd|th)\b/g, "$1").replace(/[^a-z0-9]+/g, " ")
      .replace(/\bparkway\b/g, "pkwy").replace(/\bexpressway\b/g, "expy").replace(/\bhighway\b/g, "hwy").replace(/\bturnpike\b/g, "tpke").replace(/\bboulevard\b/g, "blvd")
      .replace(/\bstreet\b/g, "st").replace(/\bavenue\b/g, "ave").replace(/\bdrive\b/g, "dr").replace(/\broad\b/g, "rd").replace(/\bbrg\b/g, "bridge")
      .replace(/\bnew jersey\b/g, "nj").replace(/\bnew york\b/g, "ny").replace(/\b(the|route|rte|rt)\b/g, " ").replace(/ +/g, " ").trim();
  }
  const crossingNamed = (text) => { const words = simplify(text); return CROSSINGS.filter((x) => simplify(x.name) === words || (x.also && x.also.test(words)) || (words.length > 3 && ` ${simplify(x.name)} `.includes(` ${words} `))); };

  const hasWords = (name, words) => ` ${simplify(name)} `.includes(` ${words} `);

  // Whether a road is the one someone wrote down, as "I-78", "BQE" or "holland tunnel".
  function isRoad(road, wanted) {
    if (road.crossing && crossingNamed(wanted).includes(road.crossing)) return true;
    const words = simplify(wanted);
    if (!words) return false;
    const highway = highwayNamed(wanted);
    return Boolean(highway && (road.highways || []).includes(highway)) || road.names.some((name) => hasWords(name, words));
  }

  // ---- Highways ----
  // From highways.json: { name, also, refs, toll, lines }, with a line for each way along it. Signs often show just a number,
  // like I-95, which is the Cross Bronx here and the Turnpike there, so where a drive goes tells which one it is.
  let highways = [];
  let loading = null;
  function loadHighways() {
    loading = loading || fetch("highways.json").then((res) => res.json()).then((list) => {
      highways = list.map((h) => ({ ...h, words: [h.name, ...h.also].map(simplify), signs: [h.name, ...h.also, ...h.refs].map(simplify), lines: h.lines.map((text) => lineOf(decode(text))) }));
    }).catch(() => { loading = null; }); // the names alone will do
    return loading;
  }
  const highwayNamed = (wanted) => { const words = simplify(wanted); return highways.find((h) => h.words.includes(words)); };

  // What a road someone wrote down is called in the lists here, if it's in one.
  const knownAs = (wanted) => [...crossingNamed(wanted), highwayNamed(wanted), isZone(wanted) && { name: ZONE }].filter(Boolean).map((x) => x.name);

  const ON_IT_METERS = 400;
  function isOn(line, { from, to }, highway) {
    const step = 100;
    let on = 0;
    for (let meters = from; meters <= to; meters += step) if (highway.lines.some((l) => spotsNear(l, pointAt(line, meters)).length)) on += step;
    return on >= Math.min(ON_IT_METERS, (to - from) * 0.6);
  }
  function findHighways(line, road) {
    const names = road.names.map((name) => ` ${simplify(name)} `);
    return road.to - road.from < STRETCH_METERS ? [] : highways.filter((h) => h.signs.some((sign) => names.some((name) => name.includes(` ${sign} `))) && isOn(line, road, h));
  }

  // The streets of Manhattan south of 60th Street cost a toll of their own. The highways along both shores don't.
  const ZONE = "Congestion zone";
  const ZONE_EDGE = [[40.7725, -73.9925], [40.7625, -74.0005], [40.757, -74.0052], [40.7486, -74.0085], [40.7421, -74.0095], [40.729, -74.0108], [40.7258, -74.0115], [40.7174, -74.0133], [40.7117, -74.0155],
    [40.705, -74.016], [40.7015, -74.0125], [40.704, -74.0075], [40.7088, -73.9995], [40.7105, -73.987], [40.7125, -73.9775], [40.719, -73.974], [40.728, -73.972], [40.735, -73.9745], [40.7435, -73.9715], [40.7488, -73.9685], [40.7555, -73.962], [40.7597, -73.959]];
  const ZONE_METERS = 200;
  const isZone = (wanted) => /\bcongestion\b/i.test(wanted);
  function isInside([lat, lng], edge) {
    let isIn = false;
    edge.forEach(([a, b], i) => {
      const [c, d] = edge[(i || edge.length) - 1];
      if (a > lat !== c > lat && lng < ((d - b) * (lat - a)) / (c - a) + b) isIn = !isIn;
    });
    return isIn;
  }
  function usesZone(line) {
    const free = ["West Side Hwy", "FDR Dr"].map(highwayNamed).filter(Boolean);
    let inside = 0;
    for (let meters = 0; meters <= line.length && inside < ZONE_METERS; meters += SAMPLE_METERS * 2) {
      const at = pointAt(line, meters);
      if (isInside(at, ZONE_EDGE) && !free.some((h) => h.lines.some((l) => spotsNear(l, at).length))) inside += SAMPLE_METERS * 2;
    }
    return inside >= ZONE_METERS;
  }

  // The same as nearestOn, from the line's corners alone: quick, for asking about many places. { meters, away }
  function besides({ points, along }, [lat, lng]) {
    const scale = Math.cos((lat * Math.PI) / 180);
    let [best, meters] = [Infinity, 0];
    for (let i = 1; i < points.length; i += 1) {
      const [ax, ay] = [(points[i - 1][1] - lng) * scale, points[i - 1][0] - lat];
      const [dx, dy] = [(points[i][1] - points[i - 1][1]) * scale, points[i][0] - points[i - 1][0]];
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const off = (ax + t * dx) ** 2 + (ay + t * dy) ** 2;
      if (off < best) [best, meters] = [off, along[i - 1] + (along[i] - along[i - 1]) * t];
    }
    return { meters, away: (Math.sqrt(best) * Math.PI * 6371000) / 180 };
  }
  const distanceTo = (line, place) => besides(line, place).away;

  // Every crossing and highway around a place, the closest first: [{ name, kind, toll, away }].
  function roadsNear(place, reach) {
    const crossings = CROSSINGS.map((x) => ({ name: x.name, kind: "crossing", toll: x.toll, away: metersBetween(place, x.in || x.out) }));
    const list = [
      ...crossings.filter((x) => !crossings.some((other) => other.name === x.name && (other.away < x.away || (other.away === x.away && crossings.indexOf(other) < crossings.indexOf(x))))),
      ...highways.map((h) => ({ name: h.name, kind: "highway", toll: h.toll, away: Math.min(...h.lines.map((line) => distanceTo(line, place))) })),
      { name: ZONE, kind: "zone", toll: "Toll", away: isInside(place, ZONE_EDGE) ? 0 : distanceTo(lineOf([...ZONE_EDGE, ZONE_EDGE[0]]), place) },
    ];
    return list.filter((x) => x.away <= reach).sort((a, b) => a.away - b.away);
  }

  // Where to join a highway someone likes on the way along a line, or null when it's out of the way.
  function highwayOnWay(wanted, { points }) {
    const highway = highwayNamed(wanted);
    if (!highway) return null;
    const [start, end] = [points[0], points.at(-1)];
    const limit = metersBetween(start, end) * 1.3 + 2000;
    const heading = bearing(start, end);
    const spots = highway.lines.flatMap((line) => {
      const list = [];
      for (let meters = 200; meters < line.length; meters += 300) {
        const at = pointAt(line, meters);
        const way = metersBetween(start, at) + metersBetween(at, end);
        if (way < limit && turned(bearingAt(line, meters), heading) < 75) list.push({ line, at, way });
      }
      return list;
    });
    if (!spots.length) return null;
    const best = spots.reduce((a, b) => (b.way < a.way ? b : a));
    const alike = spots.filter((s) => s.line === best.line && s.way < best.way * 1.05 + 500);
    return alike[Math.floor(alike.length / 2)].at;
  }

  // The road a step is on, from "Merge onto I-95 N/New Jersey Tpke N toward ...": every name it goes by, without its direction.
  const NUMBERED = /^[A-Z]{1,3}-\d+\w*$/;
  function roadNames(instruction) {
    const [text] = String(instruction || "").split("\n");
    const found = /.*\b(?:onto|stay on|continue on|straight on|(?:north|south|east|west)\w* on)\s+(?:the\s+)?(.+)$/i.exec(text) || /\bon\s+(?:the\s+)?(.+)$/i.exec(text);
    if (!found) return [];
    const names = found[1].split(/\s+(?:toward|towards|via|for|at|follow|heading)\s|[,;(]/)[0].split("/")
      .map((name) => name.trim().replace(/^((?:.*\b(?:Pkwy|Expy|Hwy|Tpke|Thruway|Fwy|Dr))|[A-Z]{1,3}-\d+\w*)\s+(?:[NSEW]|North|South|East|West)$/, "$1")).filter((name) => name && !/^(ramp|exit)\b|\b(ramp|exit)$/i.test(name));
    return [...names.filter((name) => !NUMBERED.test(name)), ...names.filter((name) => NUMBERED.test(name))];
  }

  // The roads of a drive in order, each { name, names, from, to, meters, crossing }. steps: [{ meters, text }], as Google gives them.
  function roadsOf(line, steps) {
    const roads = [];
    const scale = line.length / (steps.reduce((sum, s) => sum + s.meters, 0) || 1);
    let from = 0;
    for (const { meters, text } of steps) {
      const names = roadNames(text);
      const to = from + meters * scale;
      const last = roads.at(-1);
      if (names.length) {
        if (last && last.names.some((name) => names.includes(name))) Object.assign(last, { to, meters: last.meters + to - from, names: [...new Set([...last.names, ...names])] });
        else roads.push({ name: names[0], names, from, to, meters: to - from });
      }
      from = to;
    }
    return roads;
  }

  // The crossings a line uses, in order: [{ crossing, way, meters }].
  function crossingsOf(line) {
    return CROSSINGS.flatMap((crossing) => ["in", "out"].flatMap((way) => {
      const spots = crossing[way] ? spotsNear(line, crossing[way]) : [];
      if (!spots.length) return [];
      const { meters } = closest(spots);
      return turned(bearingAt(line, meters), crossing[way][2]) < 60 ? [{ crossing, way, meters }] : [];
    })).sort((a, b) => a.meters - b.meters);
  }

  // Roads and crossings together, without naming a crossing twice.
  function allRoads(line, steps) {
    const roads = roadsOf(line, steps);
    for (const { crossing, meters } of crossingsOf(line)) {
      const own = roads.find((r) => crossingNamed(r.name).includes(crossing));
      if (own) Object.assign(own, { crossing, name: crossing.name, names: [crossing.name, ...own.names] });
      else roads.push({ name: crossing.name, names: [crossing.name], from: meters, to: meters, meters: 0, crossing });
    }
    for (const road of roads) road.highways = findHighways(line, road);
    return roads.sort((a, b) => a.from - b.from);
  }

  // As on a road sign, to fit on a phone.
  const SHORT = [[/\bNew Jersey\b/g, "NJ"], [/\bNew York\b/g, "NY"], [/\bParkway\b/g, "Pkwy"], [/\bTurnpike\b/g, "Tpke"], [/\bExpressway\b/g, "Expy"], [/\bHighway\b/g, "Hwy"], [/\bBoulevard\b/g, "Blvd"], [/\bStreet\b/g, "St"],
    [/\bAvenue\b/g, "Ave"], [/\b(?:Doctor |Dr\.? )?Martin Luther King,?(?: Jr\.?)?/g, "MLK"], [/\bJohn F\.? Kennedy\b/g, "JFK"], [/ (?:Roadway|(?:Eastern|Western) Spur|(?:Express|Local) (?:Roadway|Lanes?)|Extension)$/g, ""]];
  const shortName = (name) => SHORT.reduce((text, [from, to]) => text.replace(from, to), name);

  // The few worth showing: the crossings, and the longest others.
  const MAIN_METERS = 800;
  function mainRoads(roads, count) {
    const longest = roads.filter((r) => !r.crossing && r.meters >= MAIN_METERS).sort((a, b) => b.meters - a.meters);
    const seen = new Set();
    const chosen = [...roads.filter((r) => r.crossing), ...longest].filter((r) => !seen.has(shortName(r.name)) && seen.add(shortName(r.name))).slice(0, count);
    return roads.filter((r) => chosen.includes(r));
  }

  // ---- Holding a drive in place ----
  // Google Maps can't be handed a route, only points to go through. A phone's browser keeps 3 of them, and the app 9.
  const BROWSER_PINS = 3;
  const MAX_PINS = 9;
  const ROUNDS = 5;
  const PLACES = [0.5, 0.3, 0.7, 0.15, 0.85]; // where in its stretch a pin goes, if the one before doesn't work out

  // The part of a stretch to pin: the longest it stays on one road, above ground when it can.
  function pinnable({ roads }, stretch) {
    const parts = roads.map((r) => ({ from: Math.max(r.from, stretch.from), to: Math.min(r.to, stretch.to), isCovered: Boolean(r.crossing) || /tunnel|bridge|underpass/i.test(r.name) }))
      .filter((p) => p.to - p.from > STRETCH_METERS).sort((a, b) => a.isCovered - b.isCovered || b.to - b.from - (a.to - a.from));
    return parts[0] || stretch;
  }

  // Find points that make Google come back with the same drive, 3 if that's enough. drive: { line, roads }. rivals: the other
  // ways it might pick. ask(points): Google's drive through those points, or nothing. pins: ones to keep, as meters along the line.
  // joinWithin: how far along the drive someone who starts elsewhere may join it.
  async function hold(drive, { rivals = [], pins: first = [], ask, joinWithin = 0 }) {
    const { line } = drive;
    const pins = first.map((meters) => ({ meters, isKept: true }));
    const isIn = (stretch) => (pin) => pin.meters >= stretch.from && pin.meters <= stretch.to;
    const add = (stretch, isSpare = false) => {
      const part = pinnable(drive, stretch);
      pins.push({ part, isSpare, tried: 0, meters: part.from + (part.to - part.from) * PLACES[0] });
    };
    const move = (pin) => {
      pin.tried += 1;
      pin.meters = pin.part.from + (pin.part.to - pin.part.from) * PLACES[pin.tried % PLACES.length];
    };
    if (!first.length || !joinWithin) {
      for (const rival of rivals) {
        const off = stretchesOff(line, rival.line);
        if (off.length && !off.some((s) => pins.some(isIn(s))) && pins.length < BROWSER_PINS) add(off[0]);
      }
      // The rest go where it's furthest between them, so that traffic has less of the way left to change.
      while (pins.length < BROWSER_PINS) {
        const ends = [0, ...pins.map((pin) => pin.meters).sort((a, b) => a - b), line.length];
        const gaps = ends.slice(1).map((to, i) => ({ from: ends[i] + (to - ends[i]) * 0.2, to: to - (to - ends[i]) * 0.2 }));
        const widest = gaps.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
        if (widest.to - widest.from < STRETCH_METERS * 4) break;
        add(widest, true);
      }
      if (!pins.length) add({ from: line.length * 0.3, to: line.length * 0.7 });
    }
    const matters = (stretch) => stretch.from > SAMPLE_METERS * 2 || stretch.to > joinWithin;
    let best = null;
    for (let round = 0; round < ROUNDS; round += 1) {
      pins.sort((a, b) => a.meters - b.meters);
      const points = pins.map((pin) => pointAt(line, pin.meters));
      const got = await ask(points);
      if (!got) break;
      const missed = stretchesOff(line, got.line).filter(matters);
      const extra = stretchesOff(got.line, line).filter(matters);
      const off = total(missed) + total(extra);
      if (!best || off < best.off) best = { off, points, got };
      if (total(missed) < SAME_METERS && total(extra) < SAME_METERS) return { points, got, isExact: true };
      // Where it leaves the drive, and comes back to it.
      const left = extra.map((s) => {
        const from = nearestOn(line, pointAt(got.line, s.from)).meters;
        return { from, to: nearestOn(line, pointAt(got.line, s.to), from).meters };
      }).filter((s) => s.to - s.from > NEAR_METERS);
      const loose = (missed.length ? missed : left).filter((s) => !pins.some(isIn(s)));
      for (const stretch of loose.slice(0, 2)) {
        const spare = pins.findIndex((pin) => pin.isSpare);
        if (pins.length >= BROWSER_PINS && spare >= 0) pins.splice(spare, 1);
        if (pins.length < MAX_PINS) add(stretch);
      }
      if (loose.length) continue;
      // It goes through every pin and still wanders, so one of them is in a spot that sends it around.
      const isStray = (pin) => extra.some((s) => [s.from, s.to].some((meters) => metersBetween(pointAt(got.line, meters), pointAt(line, pin.meters)) < 1500));
      const loosePins = pins.filter((pin) => !pin.isKept);
      if (!loosePins.length) break;
      const strays = loosePins.filter(isStray);
      (strays.length ? strays : loosePins).forEach(move);
    }
    return best ? { points: best.points, got: best.got, isExact: false } : { points: pins.map((pin) => pointAt(line, pin.meters)), got: null, isExact: false };
  }

  // A point dropped by hand may land on the far side of a divided road, which sends the drive past it, around and back.
  // Then the drive's own side is where it first passes by: that spot, or null when all is well.
  function ownSide(line, at) {
    const spots = spotsNear(line, at).sort((a, b) => a.meters - b.meters);
    const passes = [];
    for (const spot of spots) {
      if (passes.length && spot.meters - passes.at(-1).at(-1).meters < NEAR_METERS * 4) passes.at(-1).push(spot);
      else passes.push([spot]);
    }
    return passes.length > 1 ? closest(passes[0]).at : null;
  }

  return {
    BROWSER_PINS, MAX_PINS, CROSSINGS, RIVERS, WIDE, lineOf, restOf, decode, encode, pointAt, partOf, bearing, bearingAt, turned, nearestOn, spotsNear, besides, distanceTo, stretchesOff, isSameWay, isRoad, crossingNamed, crossingsOf, allRoads, mainRoads, shortName,
    loadHighways, highwayNamed, knownAs, isInZone: (at) => isInside(at, ZONE_EDGE), highwayLines: () => highways.flatMap((h) => h.lines), highwayOnWay, roadsNear, isZone, usesZone, hold, ownSide, metersBetween,
  };
})();
