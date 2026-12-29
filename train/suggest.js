/* Finishes an address while it's typed, from an open list of streets that build.js splits into small files.
   Only the first two letters of the street are asked for, never the address. */
(() => {
  "use strict";

  const FORMS = [
    ["st", "street", "saint"], ["ave", "avenue"], ["rd", "road"], ["dr", "drive"], ["pl", "place"], ["ln", "lane"], ["ct", "court"], ["blvd", "boulevard"],
    ["n", "north"], ["s", "south"], ["e", "east"], ["w", "west"], ["ter", "terrace"], ["pkwy", "parkway"], ["hwy", "highway"], ["sq", "square"], ["tpke", "turnpike"],
    ["expy", "expressway"], ["plz", "plaza"], ["cir", "circle"], ["bch", "beach"], ["mt", "mount"], ["ft", "fort"],
  ];
  const ALSO = [[/\b(john|j) f kennedy\b|\bjfk\b/, "jfk john f kennedy"], [/\bm(artin)? l(uther)? k(ing)?\b|\bmlk\b/, "mlk martin luther king jr"]];
  const STATES = { ny: ["new", "york"], nj: ["new", "jersey"] };
  // Too common to look a street up by, unless its name has nothing else. Not beach, mount or fort: those come first.
  const COMMON = new Set([...FORMS.slice(0, -3).flat(), "av", "the", "of"]);

  // "E 149th St." -> e, 149, st
  const split = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").replace(/(\d+)(st|nd|rd|th)\b/g, "$1").split(/[^a-z0-9]+/).filter(Boolean);
  // A street's words in every way someone may write them
  function wordsOf(street) {
    const words = split(street);
    const names = ALSO.filter(([name]) => name.test(words.join(" "))).flatMap(([, also]) => also.split(" "));
    return [...new Set([...words, ...names, ...FORMS.filter((forms) => forms.some((f) => words.includes(f))).flat()])];
  }
  const keyOf = (word) => word.slice(0, 2);

  // The files a street belongs in
  function keysOf(street) {
    const all = wordsOf(street);
    const own = all.filter((w) => !COMMON.has(w));
    return [...new Set((own.length ? own : all).map(keyOf))];
  }

  if (typeof module !== "undefined") {
    module.exports = { keysOf };
    return;
  }

  const SHOWN = 5;
  const { el, metersBetween } = window.trainLive.kit;
  const files = new Map();
  function load(key) {
    if (!files.has(key)) {
      const file = fetch(`streets/${key}.json`).then((res) => {
        if (res.status === 404) return []; // no street starts like that
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      }).then((towns) => towns.flatMap(([town, lat, lng, streets]) => {
        const [, city, state] = /^(.*), (\w\w) \d+$/.exec(town);
        const about = { town, city: `${city}, ${state}`, at: [lat / 100, lng / 100] };
        const townWords = [...split(town), ...STATES[state.toLowerCase()]];
        const list = [];
        for (let i = 0; i < streets.length; i += 3) list.push({ ...about, street: streets[i], low: streets[i + 1], high: streets[i + 2], words: [...wordsOf(streets[i]), ...townWords] });
        return list;
      }));
      file.catch(() => files.delete(key));
      files.set(key, file);
    }
    return files.get(key);
  }

  // The best few addresses for what's typed so far, those near a place first.
  async function find(text, near) {
    const [, number = "", unit, rest] = /^\s*(?:(\d+(?:-(\d+))?[a-z]?)\s+)?(.*)$/i.exec(text);
    const typed = split(rest).filter((w) => !/^(usa?|united|states)$/.test(w));
    const word = typed.find((w) => !COMMON.has(w)) || typed[0];
    if (rest.trim().length < 2 || /^[\d-]+$/.test(rest.trim())) return []; // nothing yet, or still at the house number
    const house = parseInt(number, 10);
    const inQueens = unit && house * 100 + Number(unit); // 41-25 is between 41-01 and 41-99
    const found = new Map(); // street and town -> its best match
    for (const s of await load(keyOf(word))) {
      if (!typed.every((t) => s.words.some((w) => w.startsWith(t)))) continue;
      const has = (n) => n >= s.low && n <= s.high;
      const match = { ...s, fit: unit && has(inQueens) ? 2 : !number || has(house) ? 1 : 0, exact: typed.filter((t) => s.words.includes(t)).length, away: metersBetween(near, s.at) };
      const key = `${s.street}|${s.city}`;
      const other = found.get(key);
      if (!other || match.fit > other.fit) found.set(key, match);
      else if (match.fit === other.fit) other.town = other.city; // more than one ZIP code fits, so leave it out
    }
    return [...found.values()].sort((a, b) => b.fit - a.fit || b.exact - a.exact || a.away - b.away).slice(0, SHOWN)
      .map(({ street, town }) => ({ street: [number, street].filter(Boolean).join(" "), town }));
  }

  // Shows suggestions under a text box. getNear: the place to look around first.
  function attach(input, list, getNear) {
    let turn = 0; // only the newest text may show its suggestions
    const close = () => { turn += 1; list.replaceChildren(); };
    input.addEventListener("input", async () => {
      const mine = (turn += 1);
      const found = await find(input.value, getNear()).catch(() => []); // without them, the address can still be typed out
      if (mine !== turn) return;
      list.replaceChildren(...found.map(({ street, town }) => {
        const pick = el("button", { type: "button", className: "go" }, el("span", { className: "name", textContent: street }), el("span", { className: "address", textContent: town }));
        pick.addEventListener("click", () => {
          input.value = `${street}, ${town}`;
          close();
        });
        return el("li", {}, pick);
      }));
    });
    return { close };
  }

  window.trainSuggest = { attach, find };
})();
