/* Opening hours, from All the Places, an open project that collects them each week from the companies' and libraries' own sites,
   and from OpenStreetMap for the ones it lacks. Both write them as "Mo-Fr 09:00-17:00; Sa 09:00-13:00". Here a week is seven days
   from Sunday, each with the minutes of the day it's open: ";540-1020;540-720,780-1020;…". */
const { capital, tidyStreet, tidyTown, stateOf } = require("./streets");
const { readStreetMap } = require("./openmap");

const COLLECTED = "https://data.alltheplaces.xyz/runs/latest/output/";
const DAY = 1440;
const EARLIEST = 300; // nothing here opens before 5 AM
const SAME_PLACE_METERS = 100;
const EDITED_WITHIN_MS = 4 * 365 * 86400000; // hours nobody has touched for longer are often from before 2020

const LIBRARIES = ["new_york_public_library_us", "brooklyn_public_library_us", "monmouth_county_library_us", "ocean_county_library_us"];
// Jersey City's branches aren't in either source. These are from jclibrary.org in December 2026: 10 to 6, but noon to 8 on the
// day given here, and 9 to 5 on Fridays and Saturdays. The day for Kennedy Blvd and Martin Luther King Dr is from 2024.
const JERSEY_CITY = [
  ["678 Newark Ave", "07306", "Mo"], ["326 8th St", "07302", "Mo"], ["295 Johnston Ave", "07304", "Tu"], ["1841 Kennedy Blvd", "07305", "Tu"], ["275 Martin Luther King Dr", "07305", "We"],
  ["489 Bergen Ave", "07304", "We"], ["1017 West Side Ave", "07306", "We"], ["14 Zabriskie St", "07307", "Th"], ["546 West Side Ave", "07304", "Th"],
];
// Their own stores and counters. Drop boxes, and shops that take packages for them, are left out.
const SHIPPERS = { UPS: ["ups_store", /^The UPS Store/], USPS: ["usps", /^$/], FedEx: ["fedex", /^FedEx (Office|Ship Center|ShipSite)(?!.*Coming Soon)/] };

const CODES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const DAYS = String.raw`(?:${CODES.join("|")}|PH)(?:-(?:${CODES.join("|")}))?`;
const TIMES = String.raw`\d\d?:\d\d-\d\d:\d\d`;
const RULE = new RegExp(String.raw`^(?:(${DAYS}(?:\s*,\s*${DAYS})*)\s*:?\s*)?(off|closed|${TIMES}(?:\s*,\s*${TIMES})*)$`, "i");
const minutes = (time) => Number(time.split(":")[0]) * 60 + Number(time.split(":")[1]);

// A week, or "" for hours with rules this can't follow, such as seasons, or a slip, such as 01:00 for 1 PM
function readWeek(text) {
  if (!text) return "";
  if (text.trim() === "24/7") return Array(7).fill(`0-${DAY}`).join(";");
  const week = CODES.map(() => []);
  for (const rule of text.split(/;|(?<=:\d\d)\s*,\s*(?=[A-Z])/).map((r) => r.trim()).filter(Boolean)) {
    const [, days, times] = RULE.exec(rule) || [];
    if (!times) return "";
    const open = /\d/.test(times) ? times.split(",").map((t) => t.trim().split("-").map(minutes)) : [];
    if (open.some(([from, to]) => from < EARLIEST && !(from === 0 && to === DAY))) return "";
    for (const part of (days || "Mo-Su").split(/\s*,\s*/).filter((d) => d !== "PH")) {
      const [first, last = first] = part.split("-").map((d) => CODES.indexOf(d));
      for (let d = first; ; d = (d + 1) % 7) {
        week[d] = open;
        if (d === last) break;
      }
    }
  }
  const split = CODES.map(() => []);
  week.forEach((ranges, d) => ranges.forEach(([from, to]) => {
    split[d].push([from, to > from ? to : DAY]);
    if (to <= from && to) split[(d + 1) % 7].push([0, to]); // past midnight
  }));
  return split.map((ranges) => ranges.sort((a, b) => a[0] - b[0]).map((r) => r.join("-")).join(",")).join(";");
}

const jerseyCity = () => JERSEY_CITY.map(([street, zip, late]) => ({ kind: "library", street, zip, at: [0, 0], week: readWeek(`Mo-Th 10:00-18:00; ${late} 12:00-20:00; Fr-Sa 09:00-17:00`) }));

// Places in New York and New Jersey from one of All the Places' files: [{ kind, name, street, city, zip, at, week }, …]
function readCollected({ features }) {
  return features.filter((f) => f.geometry).map(({ properties: p, geometry: { coordinates: [lng, lat] } }) => {
    const [street, city] = (p["addr:full"] || "").split(/\s*,\s*/);
    return {
      kind: p.amenity, name: p.name || "", branch: p.branch || "", street: p["addr:street_address"] || p["@addr:street_address"] || street || "", city: p["addr:city"] || city || "",
      zip: (p["addr:postcode"] || (/\b(\d{5})(-\d{4})?$/.exec(p["addr:full"] || "") || [0, ""])[1]).slice(0, 5), at: [lat, lng], week: readWeek(p.opening_hours),
    };
  }).filter((p) => stateOf(p.zip));
}

// The banks, ATMs and libraries with hours on OpenStreetMap
async function readMapped(get, area) {
  const found = [];
  const columns = ["amenity", "name", "brand", "addr:housenumber", "addr:street", "addr:postcode", "opening_hours", "last_edited", "bbox"];
  await readStreetMap(get, "amenity", area, columns, (rows) => rows.amenity.forEach((kind, i) => {
    if (!/^(bank|atm|library)$/.test(kind) || Date.now() - new Date(rows.last_edited[i]) > EDITED_WITHIN_MS) return;
    const week = readWeek(rows.opening_hours[i]);
    const { xmin, xmax, ymin, ymax } = rows.bbox[i];
    if (week) found.push({ kind, name: [rows.brand[i], rows.name[i]].filter(Boolean).join(" "), street: [rows["addr:housenumber"][i], rows["addr:street"][i]].filter(Boolean).join(" "), zip: rows["addr:postcode"][i] || "", at: [(ymin + ymax) / 2, (xmin + xmax) / 2], week });
  }));
  return found;
}

const metersBetween = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111195;
// "37-02 82nd St", 11372 -> "11372 3702"
function doorOf({ street, zip }) {
  const [number] = /^\d[\d-]*/.exec(street) || [""];
  return zip && number ? `${zip} ${number.replace(/-/g, "")}` : "";
}

// The week of each place in a list ("" if unknown), from the known one at its address, or else the closest one right there.
// The first source that knows a place is the one to believe.
function weeksFor(list, ...sources) {
  const weeks = list.map(() => "");
  for (const source of sources) {
    const known = source.filter((k) => k.week);
    const doors = new Map(known.map((k) => [doorOf(k), k]));
    doors.delete("");
    const found = list.map((place) => doors.get(doorOf(place)));
    const free = known.filter((k) => !found.includes(k));
    list.forEach((place, i) => {
      if (weeks[i]) return;
      const near = found[i] ? [] : free.map((k) => [metersBetween(place.at, k.at), k]).filter(([away]) => away < SAME_PLACE_METERS).sort((a, b) => a[0] - b[0]);
      const match = found[i] || (near[0] && near[0][1]);
      if (match) weeks[i] = match.week;
    });
  }
  return weeks;
}

const POST_OFFICE = /\b(post office|station|branch|annex|center|unit)$/i;
// [name, street, town, latitude, longitude, week] of each. A post office without hours has no counter, so it's left out.
function listStores(shipper, collected) {
  return collected.filter((p) => SHIPPERS[shipper][1].test(p.name) && (p.week || shipper !== "USPS")).map((p) => {
    const branch = p.branch.split(/\s+/).map(capital).join(" ");
    const name = shipper === "USPS" ? `${branch}${POST_OFFICE.test(branch) ? "" : " Post Office"}` : p.name.replace(" Print & Ship Center", "");
    return [name, tidyStreet(p.street), `${tidyTown(p.city, p.zip)}, ${stateOf(p.zip)} ${p.zip}`, Number(p.at[0].toFixed(5)), Number(p.at[1].toFixed(5)), p.week];
  });
}

module.exports = { COLLECTED, LIBRARIES, SHIPPERS, readWeek, readCollected, readMapped, jerseyCity, weeksFor, listStores };
