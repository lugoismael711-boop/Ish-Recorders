/* Where to stand on the platform: the car nearest the way out, as saved after riding it. Kept only in this browser. */
window.trainSpots = (() => {
  "use strict";

  const STORE = "trainhome.platforms"; // "spots" is where home is
  const PARTS = [["front", "Front"], ["middle", "Middle"], ["back", "Back"]];
  const PART_OF_CAR = { front: 1 / 6, back: 5 / 6 }; // how far along it that door is
  const STEP_FEET = 2.5;
  // How many cars a line's trains have, and their length in feet. Where there are two kinds, the usual one comes first.
  // From the MTA's records of the cars each line ran in 2026: data.ny.gov/d/bx99-sb4y
  const LONG = [8, 75];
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

  // What the saved spot says: { part } of the train, or { car, cars, feet, door }, where feet is a car's length.
  function describe({ part, car, cars, feet, door }, kinds, text) {
    if (part) return [part === "middle" ? "Stand in the " : "Stand toward the ", el("b", { textContent: part }), ` for ${text}`];
    const along = (car - 1 + (PART_OF_CAR[door] || 1 / 2)) * feet;
    const other = kinds.find(([n, size]) => size !== feet && n * size === cars * feet); // as long, so it stops at the same place
    const otherCar = other && Math.ceil(along / other[1]);
    return [
      "Board ", el("b", { textContent: `car ${car} of ${cars}` }), door ? ` by its ${door} door` : "", ` for ${text}`,
      el("div", { className: "sub", textContent: `About ${Math.round(along / 10) * 10} ft, or ${Math.round(along / STEP_FEET / 5) * 5} steps, from the front of the train.${other && otherCar !== car ? ` If it has ${other[0]} cars, that's car ${otherCar}.` : ""}` }),
    ];
  }

  function save(ride, spot) {
    spots = [...spots.filter((s) => !isSame(s, ride)), ...(spot ? [{ ...ride, ...spot }] : [])];
    try { localStorage.setItem(STORE, JSON.stringify(spots)); } catch { /* storage blocked */ }
  }

  // For a ride and what comes after it: what to show where they get on, and where they get off. Null for a bus.
  function spotsFor(t, next, goal) {
    const { departureStop, arrivalStop } = t.stopDetails || {};
    const [from, off] = [placeOf(departureStop), placeOf(arrivalStop)];
    if (!isTrain(t) || !from || !off) return null;
    const { key: to, text } = reasonOf(next, goal);
    const ride = { line: lineOf(t), from, off, to };
    const kinds = kindsOf(t, ride.line);
    const key = JSON.stringify(ride);
    const [on, after] = [el("div", { className: "stand" }), el("div")];
    const ask = (which) => {
      const before = asking;
      asking = which;
      if (before.draw) before.draw();
      draw();
    };
    const show = (...nodes) => after.replaceChildren(...nodes.filter(Boolean));
    const choices = (list, isPicked, onPick) => list.map(([value, label]) => {
      const pick = el("button", { type: "button", ariaPressed: String(isPicked(value)), textContent: label });
      pick.addEventListener("click", () => onPick(value));
      return pick;
    });
    const draw = () => {
      const isOpen = asking.key === key;
      if (isOpen) asking.draw = draw;
      const spot = spots.find((s) => isSame(s, ride)) || {};
      const { part, car, door } = spot;
      const isSet = Boolean(part || car);
      on.replaceChildren(...(isSet ? describe(spot, kinds, text) : []));
      const button = el("button", { type: "button", className: "link", ariaExpanded: String(isOpen), textContent: isSet ? `Best spot: ${part || `car ${car}`}` : "Save where to stand" });
      button.addEventListener("click", () => ask({ key: isOpen ? "" : key }));
      if (!isOpen) return after.replaceChildren(button);
      const keep = (changed) => {
        save(ride, changed);
        draw();
      };
      if (!kinds.length) {
        return after.replaceChildren(button,
          el("div", { className: "sub", textContent: `Which part of the train was closest to ${text}?` }),
          el("div", { className: "chips" }, ...choices(PARTS, (value) => value === part, (value) => { save(ride, value !== part && { part: value }); ask({ key: "" }); })),
          el("p", { className: "hint", textContent: `Front is the end the train is heading toward.${part ? " Tap the same one again to remove it." : ""}` }));
      }
      const saved = kinds.findIndex(([n, size]) => n === spot.cars && size === spot.feet);
      const kind = asking.kind ?? Math.max(0, saved);
      const [cars, feet] = kinds[kind];
      const picked = saved === kind ? car : 0;
      const done = el("button", { type: "button", className: "link", textContent: "Done" });
      done.addEventListener("click", () => ask({ key: "" }));
      return show(button,
        kinds.length > 1 ? el("div", { className: "sub", textContent: "How many cars did it have?" }) : null,
        kinds.length > 1 ? el("div", { className: "chips" }, ...choices(kinds.map(([n, size], i) => [i, `${n}${size === LONG[1] ? " long" : ""} cars`]), (i) => i === kind, (i) => { asking.kind = i; draw(); })) : null,
        el("div", { className: "sub", textContent: `Which car was closest to ${text}? Car 1 is at the front.` }),
        el("div", { className: "chips cars" }, ...choices(Array.from({ length: cars }, (_, i) => [i + 1, String(i + 1)]), (n) => n === picked, (n) => keep(n !== picked && { car: n, cars, feet }))),
        ...(picked ? [
          el("div", { className: "sub", textContent: "Which door of that car? Skip this if you're not sure." }),
          el("div", { className: "chips" }, ...choices(PARTS, (value) => value === door, (value) => keep({ car, cars, feet, ...(value !== door && { door: value }) }))),
        ] : []),
        done);
    };
    draw();
    return { on, after };
  }

  return { spotsFor };
})();
