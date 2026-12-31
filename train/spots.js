/* Where to stand on the platform: the car nearest the way out, as saved after riding it, or until then a guess (guess.js). Kept only in this browser. */
window.trainSpots = (() => {
  "use strict";

  const STORE = "trainhome.platforms"; // "spots" is where home is
  const PARTS = ["front", "middle", "back"];
  const ORDER = ["", "1st", "2nd", "3rd", "4th"];
  const STEP_FEET = 2.5;
  // How many cars a line's trains have, and their length in feet. Where there are two kinds, the usual one comes first.
  // From the MTA's records of the cars each line ran in 2026: data.ny.gov/d/bx99-sb4y
  const LONG = [8, 75];
  const doorsOf = (feet) => (feet < 60 ? 3 : 4); // on each side of a car
  const TRAINS = [["1 2 3 4 5 6", [10, 51]], ["7", [11, 51]], ["A E F R", [10, 60]], ["B D N Q W", LONG, [10, 60]], ["C", [8, 60], [10, 60]], ["J Z L M", [8, 60]]];
  const SAME_TRACKS = ["2 3", "4 5", "J Z"]; // these always share a platform
  const SAME_STATION_METERS = 200;
  const SAME_WAY = Math.PI / 4; // the front is at the other end for a train coming from the other way
  const { el, metersBetween } = window.trainLive.kit;

  let spots = [];
  try { spots = JSON.parse(localStorage.getItem(STORE)) || []; } catch { /* storage blocked */ }
  let asking = { key: "" }; // the ride being asked about, which stays open when the directions are redrawn, and how to redraw it

  const typeOf = (t) => ((t.transitLine || {}).vehicle || {}).type || "";
  const isTrain = (t) => !/BUS|FERRY|CABLE|GONDOLA|FUNICULAR/.test(typeOf(t));
  function lineOf(t) {
    const { nameShort, name, agencies = [] } = t.transitLine || {};
    const about = [nameShort, name, ...agencies.map((a) => a.name)].join(" ");
    if (/\bpath\b|trans-hudson/i.test(about)) return "PATH";
    if (/light ?rail|\bhblr\b/i.test(about)) return "light rail";
    const line = nameShort || name || "";
    return SAME_TRACKS.find((lines) => lines.split(" ").includes(line)) || line;
  }

  // The kinds of train it may be: [cars, feet each]. None for those that come in too many sizes, or are only a car or two.
  function kindsOf(t, line) {
    if (line === "PATH") return /newark|\bnwk\b/i.test(`${(t.transitLine || {}).name} ${(t.transitLine || {}).nameShort} ${t.headsign}`) ? [[9, 51], [8, 51]] : [[8, 51], [9, 51]];
    const [first] = line.replace(/X$/, "").split(" ");
    return (TRAINS.find(([lines]) => lines.split(" ").includes(first)) || []).slice(1);
  }

  // What they get off for: { key, text }, the next ride or the way out to the place.
  function reasonOf(next, goal) {
    if (!next) return { key: goal.home ? "home" : goal.address, text: "your exit" };
    if (!next.t) return { key: "car", text: "the car" };
    const line = lineOf(next.t);
    const { nameShort, name } = next.t.transitLine || {};
    if (!isTrain(next.t)) return { key: `bus ${line}`, text: `the ${nameShort || name || "next"} ${/FERRY/.test(typeOf(next.t)) ? "ferry" : "bus"}` };
    return { key: line, text: `the ${/^(PATH|light rail)$/.test(line) ? line : nameShort || name || "next train"}` };
  }

  const placeOf = (stop) => {
    const { latitude, longitude } = ((stop || {}).location || {}).latLng || {};
    return latitude ? [latitude, longitude] : null;
  };
  const headingOf = ({ from, off }) => Math.atan2((off[1] - from[1]) * Math.cos((off[0] * Math.PI) / 180), off[0] - from[0]);
  const isSame = (spot, ride) => spot.line === ride.line && spot.to === ride.to && metersBetween(spot.off, ride.off) < SAME_STATION_METERS
    && Math.abs(((headingOf(spot) - headingOf(ride) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) < SAME_WAY;

  // A drawing of a train, or of one of its cars, heading left. labels: what's on each piece, picked: the number of one, onPick: what tapping one does.
  function drawing(kind, labels, picked, onPick) {
    const pieces = labels.map(([text, name], i) => {
      const piece = el(onPick ? "button" : "span", { className: i + 1 === picked ? "picked" : "", textContent: text });
      if (onPick) {
        Object.assign(piece, { type: "button", ariaPressed: String(i + 1 === picked), ariaLabel: name });
        piece.addEventListener("click", () => onPick(i + 1));
      }
      return piece;
    });
    return el("div", { className: `train ${kind}` }, ...pieces);
  }
  const carsOf = (cars) => Array.from({ length: cars }, (_, i) => [String(i + 1), `Car ${i + 1}`]);
  const small = (cars, picked) => drawing("small", Array(cars).fill([""]), picked);
  function hatched(cars, first, last) {
    const train = small(cars);
    for (const piece of [...train.children].slice(first - 1, last)) piece.className = "maybe";
    return train;
  }

  // What the saved spot says: { part } of the train, or { car, cars, feet, door }, where feet is a car's length and doors count from the front.
  function describe({ part, car, cars, feet, door }, kinds, text) {
    if (part) return [part === "middle" ? "Stand in the " : "Stand toward the ", el("b", { textContent: part }), ` for ${text}`, small(PARTS.length, PARTS.indexOf(part) + 1)];
    const along = (car - 1 + (door ? (door - 1 / 2) / doorsOf(feet) : 1 / 2)) * feet;
    const other = kinds.find(([n, size]) => size !== feet && n * size === cars * feet); // as long, so it stops at the same place
    const otherCar = other && Math.ceil(along / other[1]);
    return [
      "Board ", el("b", { textContent: `car ${car} of ${cars}` }), door ? ", " : "", door ? el("b", { textContent: `${ORDER[door]} door` }) : "", `${door ? "," : ""} for ${text}`,
      small(cars, car),
      el("div", { className: "sub", textContent: `About ${Math.round(along / 10) * 10} ft, or ${Math.round(along / STEP_FEET / 5) * 5} steps, from the front of the train.${other && otherCar !== car ? ` If it has ${other[0]} cars, that's car ${otherCar}.` : ""}` }),
    ];
  }

  // The same for a guess, always said to be one. Nothing when the train's size leaves it too unsure.
  const TOWARD = { front: "toward the front", middle: "near the middle", back: "toward the back" };
  function suggest(place, kinds, text) {
    if (place.isShared) return [el("b", { textContent: "Any car" }), ` works for ${text}, at the same platform`];
    const [likely, other] = kinds.map((kind) => window.trainGuess.carsAt(place, kind));
    if (!likely) return [];
    const sub = (textContent) => el("div", { className: "sub", textContent });
    const { part, first, last } = likely;
    if (!first) return ["Try the ", el("b", { textContent: part }), ` of the train for ${text}`, hatched(PARTS.length, PARTS.indexOf(part) + 1, PARTS.indexOf(part) + 1), sub("Our guess from the map.")];
    const [[cars], [others] = []] = kinds;
    return [
      "Try ", el("b", { textContent: `cars ${first}–${last} of ${cars}` }), ` for ${text}`, hatched(cars, first, last),
      sub(`Our guess from the map: ${TOWARD[part]}.${other && other.first && other.last !== last ? ` If it has ${others} cars, try ${other.first}–${other.last}.` : ""}`),
    ];
  }

  function save(ride, spot) {
    spots = [...spots.filter((s) => !isSame(s, ride)), ...(spot ? [{ ...ride, ...spot }] : [])];
    try { localStorage.setItem(STORE, JSON.stringify(spots)); } catch { /* storage blocked */ }
  }

  // For a ride and what comes after it: what to show where they get on, and where they get off. Null for a bus. end: [lat, lng] of the goal.
  function spotsFor(t, next, goal, end) {
    const { departureStop, arrivalStop } = t.stopDetails || {};
    const [from, off] = [placeOf(departureStop), placeOf(arrivalStop)];
    if (!isTrain(t) || !from || !off) return null;
    const { key: to, text } = reasonOf(next, goal);
    const ride = { line: lineOf(t), from, off, to };
    const kinds = kindsOf(t, ride.line);
    const key = JSON.stringify(ride);
    const [on, after] = [el("div", { className: "stand" }), el("div")];
    let guess = null;
    const ask = (which) => {
      const before = asking;
      asking = which;
      if (before.draw) before.draw();
      draw();
    };
    const draw = () => {
      const isOpen = asking.key === key;
      if (isOpen) asking.draw = draw;
      const spot = spots.find((s) => isSame(s, ride)) || {};
      const { part, car, door } = spot;
      const isSet = Boolean(part || car);
      on.replaceChildren(...(isSet ? describe(spot, kinds, text) : guess ? suggest(guess, kinds, text) : []));
      const button = el("button", { type: "button", className: "link", ariaExpanded: String(isOpen), textContent: isSet ? `Best spot: ${part || `car ${car}`}` : "Save where to stand" });
      button.addEventListener("click", () => ask({ key: isOpen ? "" : key }));
      after.replaceChildren(button, ...(isOpen ? [picker(spot)] : []));
    };
    const keep = (spot) => {
      save(ride, spot);
      draw();
    };
    const line = (textContent) => el("div", { className: "sub", textContent });
    const source = () => (guess ? el("div", { className: "hint" }, "Our guess uses platforms from ", el("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener", textContent: "OpenStreetMap" }), " and the MTA.") : null);
    function picker({ part, car, cars, feet, door }) {
      const done = el("button", { type: "button", className: "link", textContent: "Done" });
      done.addEventListener("click", () => ask({ key: "" }));
      if (!kinds.length) {
        const now = PARTS.indexOf(part) + 1;
        return el("div", { className: "picker" }, line(`Tap the part of the train closest to ${text}.`),
          drawing("parts", PARTS.map((p) => [p[0].toUpperCase() + p.slice(1), `The ${p}`]), now, (n) => keep(n !== now && { part: PARTS[n - 1] })), source(), done);
      }
      const saved = kinds.findIndex(([n, size]) => n === cars && size === feet);
      const kind = asking.kind ?? Math.max(0, saved);
      const [count, size] = kinds[kind];
      const now = saved === kind ? car : 0;
      const sizes = kinds.map(([n, length], i) => {
        const pick = el("button", { type: "button", ariaPressed: String(i === kind), textContent: `${n}${length === LONG[1] ? " long" : ""} cars` });
        pick.addEventListener("click", () => { asking.kind = i; draw(); });
        return pick;
      });
      return el("div", { className: "picker" },
        sizes.length > 1 ? el("div", { className: "chips" }, ...sizes) : null,
        line(`Tap the car closest to ${text}.`),
        drawing("cars", carsOf(count), now, (n) => keep(n !== now && { car: n, cars: count, feet: size })),
        el("div", { className: "sub ends-of" }, el("span", { textContent: "◀ Front" }), el("span", { textContent: "Back" })),
        now ? line(`Car ${now}: tap the closest door, or skip this.`) : null,
        now ? drawing(now === 1 ? "doors first" : "doors", ORDER.slice(1, doorsOf(size) + 1).map((nth) => [nth, `${nth} door`]), door, (n) => keep({ car, cars, feet, ...(n !== door && { door: n }) })) : null,
        source(), done);
    }
    draw();
    window.trainGuess.placeFor(t, next, end).then((place) => {
      guess = place;
      if (guess) draw();
    }).catch(() => {}); // offline, or a train that's not in the lists
    return { on, after };
  }

  return { spotsFor };
})();
