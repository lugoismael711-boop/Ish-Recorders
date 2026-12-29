/* Writes street and town names from different lists the same way, short enough for one line on a phone. */
const SHORT = {
  street: "St", avenue: "Ave", road: "Rd", drive: "Dr", place: "Pl", lane: "Ln", court: "Ct", boulevard: "Blvd", terrace: "Ter", parkway: "Pkwy", highway: "Hwy",
  square: "Sq", turnpike: "Tpke", expressway: "Expy", plaza: "Plz", circle: "Cir",
};
const FULL = { bch: "Beach", conc: "Concourse" };
const SIDES = { north: "N", south: "S", east: "E", west: "W" };
const capital = (word) => word.toLowerCase().replace(/(^|[-(/]|'(?=[a-z]{2}))([a-z])/g, (all, before, letter) => before + letter.toUpperCase()).replace(/^Mc([a-z])/, (all, letter) => `Mc${letter.toUpperCase()}`);

function ordinal(number) {
  const last = number % 100 > 10 && number % 100 < 14 ? 0 : number % 10;
  return number + (["th", "st", "nd", "rd"][last] || "th");
}

// "E 149 ST" and "East 149th Street" -> "E 149th St"
function tidyStreet(text) {
  const words = text.trim().split(/\s+/);
  return words.map((word, i) => {
    const bare = word.toLowerCase().replace(/\.$/, "");
    const next = (words[i + 1] || "").toLowerCase().replace(/\.$/, "");
    const isHouse = !i && words.slice(2).some((w) => !/^(n|s|e|w|north|south|east|west|ext|extension)\.?$/i.test(w)); // "165 Court St", "100 Avenue A"
    if (!isHouse && /^\d+$/.test(bare) && /^(st|street|ave|avenue|rd|road|dr|drive|pl|place|ln|lane|ct|court|ter|terrace)$/.test(next)) return ordinal(Number(bare));
    if (/^\d/.test(bare)) return bare.replace(/[a-z]$/, (c) => (/\d[a-z]$/.test(bare) ? c.toUpperCase() : c));
    if (FULL[bare]) return FULL[bare];
    if (bare === "ave" && !i) return "Avenue"; // Avenue A
    if (SIDES[bare] && ((i === 0 && next && !/^(st|street|ave|avenue|rd|road|dr|drive|pl|place|blvd|boulevard|side|end)$/.test(next)) || (i && i === words.length - 1))) return SIDES[bare];
    const isName = SHORT[next] || Object.values(SHORT).some((short) => short.toLowerCase() === next); // Court St, Terrace Ave
    if (SHORT[bare] && i && !isName) return SHORT[bare];
    if (/^(of|the|and|at)$/.test(bare) && i) return bare;
    return capital(word.replace(/\.$/, ""));
  }).join(" ").replace(/^J F Kennedy/, "John F Kennedy");
}

// New York City's list leaves out the town, but the ZIP code tells the borough.
const BOROUGHS = [[/^10[0-2]/, "New York"], [/^103/, "Staten Island"], [/^104/, "Bronx"], [/^112/, "Brooklyn"], [/^11[01346]/, "Queens"]];
const isQueens = (zip) => /^11[01346]/.test(zip);
const tidyTown = (town, zip) => (town ? town.trim().split(/\s+/).map(capital).join(" ") : (BOROUGHS.find(([zips]) => zips.test(zip)) || [0, ""])[1]);
const stateOf = (zip) => (/^0[78]/.test(zip) ? "NJ" : /^(1[0-4]|005|06390)/.test(zip) ? "NY" : "");

// In Queens, 41-25 is a house between 41st and 42nd: 4125
function houseNumber(text, zip) {
  const [, first, second] = /^(\d+)(?:-(\d+))?/.exec(text || "") || [];
  return isQueens(zip) && second ? Number(first) * 100 + Number(second) : Number(first) || 0;
}

module.exports = { capital, tidyStreet, tidyTown, stateOf, houseNumber };
