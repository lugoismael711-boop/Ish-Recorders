/* Public libraries in New York and New Jersey, from the federal Public Libraries Survey's file of buildings. */
const { rows } = require("./timetable");
const { capital, tidyStreet, tidyTown } = require("./streets");

const WORDS = {
  lib: "Library", pub: "Public", twp: "Township", twsp: "Township", wash: "Washington", so: "South", no: "North", mem: "Memorial", jnt: "Joint", ctr: "Center",
  comm: "Community", ave: "Avenue", bldg: "Building", cen: "Central", sch: "School", dis: "District",
};
const CLOSED = "23"; // for now, when the survey was taken

// "FRANKLIN TWP. PUB. LIB./SOMERSET" -> "Franklin Township Public Library/Somerset"
function tidyName(text) {
  const name = text.trim().replace(/`/g, "'").replace(/\bP\.? ?L\b\.?/g, "PUBLIC LIBRARY").replace(/\.(?=\p{L}{2})/gu, ". ").replace(/\s*\(/g, " (")
    .replace(/[\p{L}\d'-]+\.?/gu, (word, at) => WORDS[word.toLowerCase().replace(/\.$/, "")] || (at && /^(of|the|and|at|for|in)$/i.test(word) ? word.toLowerCase() : capital(word)));
  return /librar|branch|center|annex|building|museum|society/i.test(name) ? name : `${name} Library`; // "Red Hook"
}

// "124 GRAND STREET, 2ND FLOOR" -> "124 Grand St, 2nd Floor"
function tidyAddress(text) {
  const [street, ...rest] = text.trim().split(/\s*,\s*/);
  const [, number = "", name] = /^(\d[\d-]*\s+)?(.*)$/.exec(street);
  return [number + tidyStreet(name), ...rest.map((part) => part.split(/\s+/).map(capital).join(" "))].join(", ");
}

// [name, street, town, latitude, longitude] of each. Mobile ones and those that weren't open are left out.
const readLibraries = (text) => rows(text)
  .filter((r) => /^(NY|NJ)$/.test(r.STABR) && /^(CE|BR)$/.test(r.C_OUT_TY) && r.STATSTRU !== CLOSED && r.HOURS !== "0")
  .map((r) => [tidyName(r.LIBNAME), tidyAddress(r.ADDRESS), `${tidyTown(r.CITY, r.ZIP)}, ${r.STABR} ${r.ZIP}`, Number(Number(r.LATITUDE).toFixed(5)), Number(Number(r.LONGITUD).toFixed(5))])
  .filter(([, , , lat, lng]) => lat && lng);

module.exports = { readLibraries };
