/* "Station map" under a station in the directions: its outline, ways in and out, elevators and escalators, on the street map.
   From stationmaps.json, which lib/stationmap.js makes. */
window.trainStationMap = (() => {
  "use strict";

  const { el, metersBetween, rideName } = window.trainLive.kit;
  const STEP = 1e-5; // degrees
  const AROUND_METERS = 350; // what's drawn
  const NEAR_METERS = 250; // what counts as this station
  const KEY = [["", "Way in and out"], ["out", "Exit only"], ["lift", "Elevator or escalator"]];

  let lent = null; // from train.js: loadMaps
  let data = null;
  const load = () => {
    data ||= fetch("stationmaps.json").then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }).catch((err) => { data = null; throw err; });
    return data;
  };

  const placeOf = (stop) => {
    const { latitude, longitude } = ((stop || {}).location || {}).latLng || {};
    return latitude ? [latitude, longitude] : null;
  };
  // The subway, and PATH on the New York side
  function hasMap(t, [, lng]) {
    const { vehicle = {}, agencies = [] } = t.transitLine || {};
    if (/BUS|FERRY|TRAM/.test(vehicle.type)) return false;
    return rideName(t) === "PATH" ? lng > -74.02 : agencies.some((a) => /\bMTA\b|new york city transit/i.test(a.name) && !/metro-north|long island/i.test(a.name));
  }
  const isSamePlace = (a, b) => Boolean(placeOf(a) && placeOf(b)) && metersBetween(placeOf(a), placeOf(b)) < NEAR_METERS;

  // Everything around a stop: { shapes: [{ lines, points, isHere }], doors: [{ at, isOut }], lifts: [{ at, text }], edges }
  function lookAround(all, stop, line) {
    const [shapes, doors, lifts] = [[], [], []];
    for (const complex of all) {
      const at = (x, y) => [complex.at[0] + y * STEP, complex.at[1] + x * STEP];
      if (metersBetween(complex.at, stop) > 3 * AROUND_METERS) continue;
      const add = (list, thing, away) => { if (away < AROUND_METERS) list.push({ ...thing, complex, away }); };
      for (const [lines, flat] of complex.shapes) {
        const points = Array.from({ length: flat.length / 2 }, (_, i) => at(flat[2 * i], flat[2 * i + 1]));
        add(shapes, { lines, points }, Math.min(...points.map((point) => metersBetween(point, stop))));
      }
      for (const [x, y, isOut] of complex.doors) add(doors, { at: at(x, y), isOut: Boolean(isOut) }, metersBetween(at(x, y), stop));
      for (const [x, y, text] of complex.lifts) add(lifts, { at: at(x, y), text }, metersBetween(at(x, y), stop));
    }
    const byDistance = (a, b) => a.away - b.away;
    const isOn = (shape) => shape.lines.split(" ").includes(line);
    const here = shapes.filter((s) => s.away < NEAR_METERS).sort((a, b) => isOn(b) - isOn(a) || byDistance(a, b))[0];
    if (here) here.isHere = true;
    const seen = [stop, ...(here ? here.points : []), ...doors.filter((d) => d.away < NEAR_METERS && (!here || !here.lines || d.complex === here.complex)).map((d) => d.at)];
    const [lats, lngs] = [0, 1].map((i) => seen.map((at) => at[i]));
    return { shapes, doors, lifts: lifts.filter((l) => l.away < NEAR_METERS).sort(byDistance), edges: { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lngs), east: Math.max(...lngs) } };
  }
  const middleOf = ({ points }) => [0, 1].map((i) => (Math.min(...points.map((p) => p[i])) + Math.max(...points.map((p) => p[i]))) / 2);

  // ---- Without the street map: before it's here, and without service ----
  function drawing({ shapes, doors, lifts, edges }) {
    const [lat, lng] = [(edges.north + edges.south) / 2, (edges.west + edges.east) / 2];
    const across = 111195 * Math.cos((lat * Math.PI) / 180);
    const place = ([a, b]) => [(b - lng) * across, (lat - a) * 111195].map((n) => Number(n.toFixed(1)));
    const [wide, high] = [(edges.east - edges.west) * across, (edges.north - edges.south) * 111195];
    const unit = Math.max(wide / 320, high / 250, 0.3) * 1.15; // meters in a pixel
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", [-160, -140, 320, 280].map((n) => n * unit).join(" "));
    svg.setAttribute("aria-hidden", "true");
    const labels = [];
    const label = (shape) => {
      const [x, y] = place(middleOf(shape));
      if (labels.some((l) => Math.abs(l.x - x) < 50 * unit && Math.abs(l.y - y) < 18 * unit)) return;
      labels.push({ x, y, lines: shape.lines });
    };
    [...shapes].sort((a, b) => Boolean(b.isHere) - Boolean(a.isHere)).forEach(label);
    svg.innerHTML = shapes.map((s) => `<polygon class="${s.isHere ? "here" : ""}" points="${s.points.map(place)}" stroke-width="${2 * unit}"/>`).join("")
      + lifts.map(({ at }) => { const [x, y] = place(at); return `<rect x="${x - 6 * unit}" y="${y - 6 * unit}" width="${12 * unit}" height="${12 * unit}" rx="${3 * unit}"/>`; }).join("")
      + doors.map(({ at, isOut }) => { const [x, y] = place(at); return `<circle class="${isOut ? "out" : ""}" cx="${x}" cy="${y}" r="${5 * unit}" stroke-width="${3 * unit}"/>`; }).join("")
      + labels.map(({ x, y, lines }) => `<text x="${x}" y="${y}" font-size="${15 * unit}" stroke-width="${4 * unit}" dominant-baseline="central" text-anchor="middle">${lines}</text>`).join("");
    return svg;
  }

  // ---- On the street map. There's one, moved to whichever station is open. ----
  let map = null;
  let drawn = [];
  const mapBox = el("div", { className: "map" });
  const { color, mapScheme } = window.trainEras;
  async function streetMap({ shapes, doors, lifts, edges }, tell) {
    await lent.loadMaps();
    const g = window.google.maps;
    return () => {
      if (!map || map.scheme !== mapScheme()) {
        mapBox.replaceChildren();
        map = Object.assign(new g.Map(mapBox, { disableDefaultUI: true, zoomControl: true, clickableIcons: false, colorScheme: mapScheme() }), { scheme: mapScheme() });
      }
      for (const thing of drawn) thing.setMap(null);
      const [accent, quiet, lift, paper] = ["--accent", "--text-dim", "--ok", "--surface"].map(color);
      const point = ([lat, lng]) => ({ lat, lng });
      const dot = (path, fillColor, strokeColor, scale) => ({ path, scale, fillColor, fillOpacity: 1, strokeColor, strokeWeight: 3 });
      drawn = [
        ...shapes.map((s) => new g.Polygon({ map, paths: s.points.map(point), clickable: false, fillColor: s.isHere ? accent : quiet, fillOpacity: s.isHere ? 0.3 : 0.15, strokeColor: s.isHere ? accent : quiet, strokeWeight: 2 })),
        ...shapes.map((s) => new g.Marker({ map, position: point(middleOf(s)), clickable: false, icon: { path: g.SymbolPath.CIRCLE, scale: 0 }, label: { text: s.lines, color: color("--text"), fontWeight: "700", fontSize: s.isHere ? "15px" : "12px", className: "line-label" } })),
        ...doors.map((d) => new g.Marker({ map, position: point(d.at), clickable: false, icon: dot(g.SymbolPath.CIRCLE, d.isOut ? paper : accent, accent, 6) })),
        ...lifts.map((l) => {
          const marker = new g.Marker({ map, position: point(l.at), title: l.text, icon: dot("M-1-1H1V1H-1Z", lift, paper, 7) });
          marker.addListener("click", () => tell(l.text));
          return marker;
        }),
      ];
      map.fitBounds(edges, 24);
      return mapBox;
    };
  }

  // ---- The link, and what it opens ----
  let open = { key: "" }; // the one that's open, which stays so when the directions are redrawn

  async function fill(box, t, stop) {
    box.replaceChildren(el("p", { className: "hint", textContent: "Loading the map…" }));
    let around;
    try {
      around = lookAround(await load(), placeOf(stop), rideName(t).replace(/X$/, ""));
    } catch {
      box.replaceChildren(el("p", { className: "hint", textContent: "The station map couldn't load. Try again with service." }));
      return;
    }
    if (!around.shapes.length && !around.doors.length) {
      box.replaceChildren(el("p", { className: "hint", textContent: "There's no map for this station." }));
      return;
    }
    const about = el("p", { className: "sub", hidden: true });
    const tell = (text) => { about.textContent = text; about.hidden = false; };
    const sketch = drawing(around);
    const key = KEY.filter(([kind]) => (kind === "lift" ? around.lifts.length : kind ? around.doors.some((d) => d.isOut) : true));
    box.replaceChildren(sketch, about, el("p", { className: "hint key" }, ...key.map(([className, text]) => el("span", {}, el("i", { className }), text))),
      ...(around.lifts.length ? [el("details", {}, el("summary", { textContent: `Elevators and escalators (${around.lifts.length})` }), el("ul", {}, ...[...new Set(around.lifts.map((l) => l.text))].map((textContent) => el("li", { textContent }))))] : []));
    const show = await streetMap(around, tell).catch(() => null);
    if (show && open.box === box) sketch.replaceWith(show());
  }

  // For the end of a ride: the link to its map, or null where there is none. before: the stop they got off at just before.
  function linkFor(t, stop, key, before) {
    const at = placeOf(stop);
    if (!at || !hasMap(t, at) || isSamePlace(before, stop)) return null;
    const button = el("button", { type: "button", className: "link", ariaExpanded: "false", textContent: "Station map" });
    const holder = el("div", {}, button);
    const attach = () => {
      button.ariaExpanded = "true";
      holder.append(open.box);
      open.close = () => { button.ariaExpanded = "false"; open.box.remove(); open = { key: "" }; };
    };
    if (open.key === key) attach();
    button.addEventListener("click", () => {
      const isOpen = open.key === key;
      if (open.key) open.close();
      if (isOpen) return;
      open = { key, box: el("div", { className: "floor" }) };
      attach();
      fill(open.box, t, stop);
    });
    return holder;
  }

  return { setUp: (tools) => { lent = tools; }, linkFor, keep: () => { load().catch(() => {}); } }; // keep: sw.js has it from then on
})();
