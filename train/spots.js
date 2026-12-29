/* Where to stand on the platform: the part of the train nearest the way out, as saved after riding it. Kept only in this browser. */
window.trainSpots = (() => {
  "use strict";

  const STORE = "trainhome.platforms"; // "spots" is where home is
  const PARTS = [["front", "Front"], ["middle", "Middle"], ["back", "Back"]];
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

  function save(ride, part) {
    spots = [...spots.filter((spot) => !isSame(spot, ride)), ...(part ? [{ ...ride, part }] : [])];
    try { localStorage.setItem(STORE, JSON.stringify(spots)); } catch { /* storage blocked */ }
  }

  // For a ride and what comes after it: what to show where they get on, and where they get off. Null for a bus.
  function spotsFor(t, next, goal) {
    const { departureStop, arrivalStop } = t.stopDetails || {};
    const [from, off] = [placeOf(departureStop), placeOf(arrivalStop)];
    if (!isTrain(t) || !from || !off) return null;
    const { key: to, text } = reasonOf(next, goal);
    const ride = { line: lineOf(t), from, off, to };
    const key = JSON.stringify(ride);
    const [on, after] = [el("div", { className: "stand" }), el("div")];
    const ask = (which) => {
      const before = asking;
      asking = which;
      if (before.draw) before.draw();
      draw();
    };
    const draw = () => {
      const isOpen = asking.key === key;
      if (isOpen) asking.draw = draw;
      const { part } = spots.find((spot) => isSame(spot, ride)) || {};
      on.replaceChildren(...(part ? [part === "middle" ? "Stand in the " : "Stand toward the ", el("b", { textContent: part }), ` for ${text}`] : []));
      const button = el("button", { type: "button", className: "link", ariaExpanded: String(isOpen), textContent: part ? `Best spot: ${part}` : "Save where to stand" });
      button.addEventListener("click", () => ask({ key: isOpen ? "" : key }));
      const choice = ([value, label]) => {
        const pick = el("button", { type: "button", ariaPressed: String(part === value), textContent: label });
        pick.addEventListener("click", () => {
          save(ride, part === value ? "" : value);
          ask({ key: "" });
        });
        return pick;
      };
      after.replaceChildren(button, ...(isOpen ? [
        el("div", { className: "sub", textContent: `Which part of the train was closest to ${text}?` }),
        el("div", { className: "chips" }, ...PARTS.map(choice)),
        el("p", { className: "hint", textContent: `Front is the end the train is heading toward.${part ? " Tap the same one again to remove it." : ""}` }),
      ] : []));
    };
    draw();
    return { on, after };
  }

  return { spotsFor };
})();
