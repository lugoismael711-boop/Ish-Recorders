/* The bridges, tunnels, tolls and highways around someone, to mark Preferred or Not preferred. Part of "My preferences". */
window.trainRoadList = (() => {
  "use strict";

  const { el } = window.trainLive.kit;
  const maps = window.trainRoads;
  const MILE = 1609.344;
  const NEAR = 10 * MILE;
  const FAR = 25 * MILE;
  const MORE = 8;
  const KINDS = { crossing: ["Bridges & tunnels", (x) => x.kind === "crossing"], toll: ["With tolls", (x) => x.toll], highway: ["Highways", (x) => x.kind === "highway"] };
  const MARKS = { roads: ["★", "Preferred"], avoidRoads: ["✕", "Not preferred"] };

  // whereabouts(): { at, isHome }. markOf(name) and mark(name, field) read and change the marks: field is "roads", "avoidRoads" or "".
  function create({ whereabouts, markOf, mark }) {
    let kind = "crossing";
    let shown = 0; // how many, once they asked for more
    let found = null; // { list, isHome }
    let problem = "";
    const box = el("div", { className: "pane" });

    function markButton(road, field) {
      const [sign, meaning] = MARKS[field];
      const isOn = markOf(road.name) === field;
      const button = el("button", { type: "button", className: field, textContent: sign, ariaPressed: String(isOn), ariaLabel: `${road.name}: ${meaning}` });
      button.addEventListener("click", () => { mark(road.name, isOn ? "" : field); draw(); });
      return button;
    }
    const row = (road) => el("li", {},
      el("div", { className: "go" }, el("span", { className: "name", textContent: road.name }),
        el("span", { className: "address", textContent: [road.toll, road.away < 80 ? "Right here" : `${(road.away / MILE).toFixed(1)} mi`].filter(Boolean).join(" · ") })),
      el("div", { className: "mark" }, ...Object.keys(MARKS).map((field) => markButton(road, field))));

    function draw() {
      const kinds = Object.entries(KINDS).map(([id, [name]]) => {
        const chip = el("button", { type: "button", textContent: name, ariaPressed: String(id === kind) });
        chip.addEventListener("click", () => { kind = id; shown = 0; draw(); });
        return chip;
      });
      const all = found ? found.list.filter(KINDS[kind][1]) : [];
      const near = all.filter((x) => x.away <= NEAR);
      const limit = shown || Math.min(MORE, near.length);
      const more = all.length > limit ? el("button", { type: "button", className: "btn btn-ghost", textContent: limit < near.length ? "Show more" : "Show farther ones" }) : "";
      if (more) more.addEventListener("click", () => { shown = limit < near.length ? Math.min(limit + MORE, near.length) : limit + MORE; draw(); });
      box.replaceChildren(
        el("div", {}, el("span", { className: "hint", textContent: `Near ${found && found.isHome ? "home" : "me"}, within 10 miles, closest first` }), el("div", { className: "chips in-a-row" }, ...kinds)),
        found ? el("p", { className: "hint", textContent: "★ Preferred   ✕ Not preferred   Tap again to undo" }) : "",
        problem || !found ? el("p", { className: problem ? "status error" : "hint", textContent: problem || "Finding roads near you…" })
          : el("ul", { className: "destinations" }, ...all.slice(0, limit).map(row)),
        more);
    }

    draw();
    Promise.all([whereabouts(), maps.loadHighways()]).then(([{ at, isHome }]) => { found = { list: maps.roadsNear(at, FAR), isHome }; }, (err) => { problem = err.message || String(err); }).then(draw);
    return { element: box, draw };
  }

  return { create };
})();
