/* Drawing a drive on the map with a finger. A drawn line is never quite on the roads, so points are found on the roads
   it means, until Google's drive through those points runs along the line. */
window.trainDraw = (() => {
  "use strict";

  const maps = window.trainRoads;
  const { lineOf, pointAt, nearestOn, metersBetween, turned, bearing, distanceTo, spotsNear } = maps;
  const sum = (stretches) => stretches.reduce((total, s) => total + s.to - s.from, 0);

  // ---- From a drawn line to a drive ----
  const ROUNDS = 8;
  const CLOSE_METERS = 300;
  const PLACES = [0.5, 0.25, 0.75, 0.38, 0.62];
  const PARALLEL = 35; // degrees

  // Where a line runs, from start to end: [{ at, meters }]
  function samples(line, step) {
    const list = [];
    for (let meters = 0; meters < line.length; meters += step) list.push({ at: pointAt(line, meters), meters });
    list.push({ at: line.points.at(-1), meters: line.length });
    return list;
  }
  function stretches(spots, isOff) {
    const list = [];
    spots.forEach((spot, i) => {
      if (!isOff(spot)) return;
      const last = list.at(-1);
      if (last && last.end === i - 1) Object.assign(last, { to: spot.meters, end: i });
      else list.push({ from: spot.meters, to: spot.meters, end: i });
    });
    return list.sort((a, b) => b.to - b.from - (a.to - a.from));
  }

  // Which part of a drive a drawn line replaces: { drawn, from, to } in meters along the drive. from or to is null when the
  // line doesn't start or end by the drive. Then the way to it, or from it, is Google's to choose.
  function partOf(stroke, line, join) {
    const ends = [stroke[0], stroke.at(-1)].map((at) => nearestOn(line, at)).map((spot) => (spot.away < join ? spot.meters : null));
    const [from, to] = ends;
    const [start, end] = [line.points[0], line.points.at(-1)];
    const isBackward = from !== null && to !== null ? from > to
      : from !== null ? line.length - from < join
        : to !== null ? to < join
          : metersBetween(start, stroke[0]) + metersBetween(stroke.at(-1), end) > metersBetween(start, stroke.at(-1)) + metersBetween(stroke[0], end);
    return isBackward ? { drawn: lineOf([...stroke].reverse()), from: to, to: from } : { drawn: lineOf(stroke), from, to };
  }

  // stroke: [[lat, lng]] as drawn. reach: how far off a finger may be, in meters. pins: the drive's points now. known: other
  // drives around. ask(points): Google's drive through them. Resolves to { pins, got, isClose }.
  async function follow(stroke, { line, pins: before, known, reach, ask }) {
    const join = reach * 2;
    const { drawn, from, to } = partOf(stroke, line, join);
    const [head, tail] = [from === null ? null : maps.partOf(line, 0, from), to === null ? null : maps.partOf(line, to, line.length)];
    const headLength = head ? head.length : 0;
    const allowed = (meters) => (meters < join || drawn.length - meters < join ? join : reach);
    // How far a line runs to one side of the drawn one, over a stretch: a shaky finger goes to both, a wrong road only to one.
    const sideOf = (l, s) => {
      const on = maps.besides(l, s.at);
      const isLeft = turned(bearing(s.at, pointAt(l, on.meters)), s.way + 90) > 90;
      return { ...on, side: isLeft ? -on.away : on.away };
    };
    const around = Math.max(1, Math.round((reach * 2) / Math.max(40, Math.min(reach / 2, drawn.length / 20))));
    const drift = (sides, i) => { const near = sides.slice(Math.max(0, i - around), i + around + 1); return Math.abs(near.reduce((total, s) => total + s.side, 0) / near.length); };
    const directionAt = (l, meters, around) => bearing(pointAt(l, Math.max(0, meters - around)), pointAt(l, Math.min(l.length, meters + around)));
    const step = Math.max(40, Math.min(reach / 2, drawn.length / 20));
    const spots = samples(drawn, step).map((s) => ({ ...s, way: directionAt(drawn, s.meters, Math.max(150, reach)) }));

    // Points that stay: those on the parts of the drive that weren't drawn over.
    let pins = before.map((pin) => ({ pin, meters: nearestOn(line, pin.at).meters })).filter(({ meters }) => (from !== null && meters < from) || (to !== null && meters > to))
      .map(({ pin, meters }) => ({ ...pin, order: meters < (from === null ? -1 : from) ? meters : headLength + drawn.length + meters - to, isKept: true }));

    // The crossings it goes over, from one side to the other, not just by. Where bridges are side by side, the closest one.
    // Those over the narrow rivers are too near each other for a line drawn from far away to tell which.
    const isOver = ([lat, lng, way], { meters }, half) => {
      const ahead = (at) => { const off = turned(bearing([lat, lng], at), way); return metersBetween([lat, lng], at) * Math.cos((off * Math.PI) / 180); };
      return ahead(pointAt(drawn, Math.max(0, meters - half * 1.5))) < -half && ahead(pointAt(drawn, Math.min(drawn.length, meters + half * 1.5))) > half;
    };
    const crossed = maps.CROSSINGS.flatMap((x) => ["in", "out"].flatMap((way) => {
      if (!x[way]) return [];
      const isWide = maps.WIDE.includes(x.river);
      if (!isWide && reach > 300) return [];
      const near = spots.map((s) => ({ ...s, away: metersBetween(s.at, x[way]) })).filter((s) => s.away < (isWide ? Math.max(reach * 1.3, 250) : Math.min(reach, 250)));
      if (!near.length) return [];
      const spot = near.reduce((a, b) => (b.away < a.away ? b : a));
      if (!isOver(x[way], spot, isWide ? 700 : 200)) return [];
      return [{ at: x[way].slice(0, 2), name: x.name, river: x.river, order: headLength + spot.meters, away: spot.away }];
    }));
    pins.push(...crossed.filter((x) => !crossed.some((other) => other !== x && Math.abs(other.order - x.order) < reach * 3 && (other.away < x.away || (other.away === x.away && other.name < x.name)))));

    // The road a stretch of the line means: a highway or a drive that runs along it the closest. Otherwise the spot itself.
    const roads = [...known, line, ...maps.highwayLines()];
    const spoiled = []; // spots that sent the drive the wrong way
    function pinFor(stretch) {
      const part = spots.filter((s) => s.meters >= stretch.from && s.meters <= stretch.to);
      const tried = spoiled.filter((s) => s.order - headLength >= stretch.from - reach && s.order - headLength <= stretch.to + reach).length;
      const middle = stretch.from + (stretch.to - stretch.from) * PLACES[tried % PLACES.length];
      let best = null;
      for (const road of roads) {
        if (distanceTo(road, pointAt(drawn, middle)) > reach * 1.6) continue;
        const along = part.flatMap((s) => {
          const on = sideOf(road, s);
          return on.away < reach * 1.2 && turned(maps.bearingAt(road, on.meters), s.way) < PARALLEL ? [{ ...on, drawn: s.meters }] : [];
        });
        if (along.length < part.length * 0.4) continue;
        const mean = (of) => along.reduce((total, r) => total + of(r), 0) / along.length;
        const away = Math.abs(mean((r) => r.side)) + mean((r) => r.away) / 3 + (reach * (part.length - along.length)) / part.length;
        if (!best || away < best.away) best = { road, away, spot: along.reduce((a, b) => (Math.abs(b.drawn - middle) < Math.abs(a.drawn - middle) ? b : a)) };
      }
      return best ? { at: pointAt(best.road, best.spot.meters), order: headLength + best.spot.drawn } : { at: pointAt(drawn, middle), order: headLength + middle };
    }

    const wantedLength = headLength + drawn.length + (tail ? tail.length : 0) + (head ? 0 : metersBetween(line.points[0], drawn.points[0]) * 1.5) + (tail ? 0 : metersBetween(drawn.points.at(-1), line.points.at(-1)) * 1.5);
    const isOnKept = (at) => [head, tail].some((l) => l && spotsNear(l, at).length);
    function compare(got) {
      const sides = spots.map((s) => sideOf(got.line, s));
      const isEnd = (s) => s.meters < join || drawn.length - s.meters < join;
      const missed = stretches(spots.map((s, i) => ({ ...s, i })), (s) => sides[s.i].away > allowed(s.meters) || (!isEnd(s) && drift(sides, s.i) > reach * 0.45));
      const lost = [head, tail].flatMap((l, i) => (l && l.length > 200 ? maps.stretchesOff(l, got.line).filter((s) => (i ? s.to > join : s.from < l.length - join)).map((s) => ({ ...s, on: l })) : []));
      const [first, last] = [head ? 0 : nearestOn(got.line, drawn.points[0]).meters, tail ? got.line.length : nearestOn(got.line, drawn.points.at(-1)).meters];
      const extra = stretches(samples(got.line, 60), (s) => s.meters >= first && s.meters <= last && distanceTo(drawn, s.at) > reach * 1.4 && !isOnKept(s.at));
      const strayed = sum(lost) + sum(extra) + sum(stretches(spots.map((s, i) => ({ ...s, i })), (s) => sides[s.i].away > allowed(s.meters) * 1.2)); // what someone would see
      return { missed, lost, extra, strayed, off: sum(missed) + sum(lost) + sum(extra) + Math.max(0, got.line.length - wantedLength * 1.15 - 500) };
    }

    let best = null;
    for (let round = 0; round < ROUNDS; round += 1) {
      pins.sort((a, b) => a.order - b.order);
      if (!pins.length) pins.push(pinFor({ from: 0, to: drawn.length }));
      const got = await ask(pins.map((pin) => pin.at));
      const loose = pins.filter((pin) => !pin.isKept);
      const drop = (pin) => { spoiled.push(pin); pins = pins.filter((p) => p !== pin); };
      if (!got) {
        if (!loose.length) break;
        drop(loose.at(-1));
        continue;
      }
      const { missed, lost, extra, strayed, off } = compare(got);
      if (!best || off < best.off) best = { off, strayed, pins: [...pins], got };
      if (off < CLOSE_METERS) break;
      roads.unshift(got.line);
      // A detour of its own: the point it's there for is in a bad spot.
      const isDetour = sum(extra) > CLOSE_METERS;
      const offOf = (pin) => Math.min(...extra.map((s) => distanceTo(maps.partOf(got.line, s.from, s.to), pin.at)));
      const [stray] = isDetour ? loose.map((pin) => ({ pin, away: offOf(pin) })).filter((x) => x.away < reach * 3).sort((a, b) => a.away - b.away) : [];
      if (stray) drop(stray.pin);
      const wanted = [...missed.map((s) => ({ size: s.to - s.from, pin: () => pinFor(s) })), ...lost.map((s) => ({
        size: s.to - s.from, pin: () => ({ at: pointAt(s.on, (s.from + s.to) / 2), order: (s.from + s.to) / 2 + (s.on === head ? 0 : headLength + drawn.length), isAuto: true }),
      }))].sort((a, b) => b.size - a.size).slice(0, 2);
      const count = pins.length;
      for (const { pin } of wanted) {
        for (let i = 0; i < PLACES.length && pins.length < maps.MAX_PINS; i += 1) {
          const next = pin();
          if (![...pins, ...spoiled].some((p) => metersBetween(p.at, next.at) < 100)) { pins.push(next); break; }
          spoiled.push(next); // there already, so somewhere else along it
        }
      }
      if (pins.length === count && !stray) break; // nothing left to try
    }
    if (!best) return null;
    return { got: best.got, isClose: best.strayed < Math.max(CLOSE_METERS * 2, drawn.length * 0.05), pins: best.pins.map(({ order, away, isKept, ...pin }) => (isKept || pin.isAuto ? pin : { at: pin.at, name: pin.name, isDrawn: true })) };
  }

  // ---- The finger ----
  const RADIAN = 180 / Math.PI;
  const SHORTEST_PIXELS = 30;
  const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + lat / RADIAN / 2));
  const metersPerPixel = (map) => (156543 * Math.cos(map.getCenter().lat() / RADIAN)) / 2 ** map.getZoom();
  function placeAt(map, { clientWidth, clientHeight }, [x, y]) {
    const center = map.getCenter();
    const size = (256 * 2 ** map.getZoom()) / (2 * Math.PI);
    const up = mercator(center.lat()) - (y - clientHeight / 2) / size;
    return [(2 * Math.atan(Math.exp(up)) - Math.PI / 2) * RADIAN, center.lng() + ((x - clientWidth / 2) / size) * RADIAN];
  }

  // A clear sheet over a map, where one finger draws. Two still move and zoom the map. onDraw([[lat, lng]], meters per pixel)
  function sheet(canvas, { getMap, onDraw }) {
    const fingers = new Map();
    let stroke = null; // [[x, y]] while one finger draws
    let pinch = null; // { x, y, apart } while two are down
    const brush = canvas.getContext("2d");
    const spot = (event) => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
    const clear = () => { canvas.width = canvas.clientWidth * window.devicePixelRatio; canvas.height = canvas.clientHeight * window.devicePixelRatio; }; // which also wipes it
    function paint() {
      clear();
      brush.scale(window.devicePixelRatio, window.devicePixelRatio);
      Object.assign(brush, { strokeStyle: window.trainEras.color("--warn"), lineWidth: 5, lineCap: "round", lineJoin: "round" });
      brush.beginPath();
      for (const [x, y] of stroke) brush.lineTo(x, y);
      brush.stroke();
    }
    function hold() {
      const [[ax, ay], [bx, by]] = [...fingers.values()];
      return { x: (ax + bx) / 2, y: (ay + by) / 2, apart: Math.hypot(ax - bx, ay - by) };
    }
    canvas.addEventListener("pointerdown", (event) => {
      if (!getMap()) return;
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, spot(event));
      if (fingers.size === 1) stroke = [spot(event)];
      else if (stroke) { stroke = null; clear(); }
      pinch = fingers.size === 2 ? hold() : null;
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!fingers.has(event.pointerId)) return;
      fingers.set(event.pointerId, spot(event));
      if (stroke) { stroke.push(spot(event)); paint(); return; }
      if (!pinch || fingers.size !== 2) return;
      const [map, now] = [getMap(), hold()];
      map.panBy(pinch.x - now.x, pinch.y - now.y);
      const grown = now.apart / pinch.apart;
      const zoom = grown > 1.5 ? 1 : grown < 1 / 1.5 ? -1 : 0;
      if (zoom) map.setZoom(Math.round(map.getZoom()) + zoom);
      pinch = { ...now, apart: zoom ? now.apart : pinch.apart };
    });
    function lift(event) {
      if (!fingers.delete(event.pointerId)) return;
      pinch = null;
      const drawn = stroke;
      stroke = null;
      if (!drawn) return;
      clear();
      const length = drawn.reduce((total, at, i) => (i ? total + Math.hypot(at[0] - drawn[i - 1][0], at[1] - drawn[i - 1][1]) : 0), 0);
      if (event.type === "pointerup" && length >= SHORTEST_PIXELS) onDraw(drawn.map((at) => placeAt(getMap(), canvas, at)), metersPerPixel(getMap()));
    }
    canvas.addEventListener("pointerup", lift);
    canvas.addEventListener("pointercancel", lift);
    return { show: (isOn) => { canvas.hidden = !isOn; fingers.clear(); stroke = pinch = null; if (isOn) clear(); } };
  }

  return { follow, sheet };
})();
