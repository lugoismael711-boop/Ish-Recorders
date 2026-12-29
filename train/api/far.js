/* Amtrak, Greyhound and FlixBus trips: GET /api/far?from=F-NYD6,A-NYP&to=F-GEN6,A-ROC&at=1798293480
   Answers with trips leaving in the 36 hours after "at", from their published timetables (not live).
   Only station codes are sent here, never an address or a location. */
const { get, timetableDay } = require("./live");
const { unzip, readCalendar } = require("../lib/timetable");
const { FEEDS, readTrips, journeys } = require("../lib/longdistance");

const WINDOW = 36 * 3600;
const LONGEST_TRIP_DAYS = 3;
const MAX_AHEAD = 101 * 86400;

const load = (feed) => get(feed.url, async (res) => {
  const files = unzip(Buffer.from(await res.arrayBuffer()));
  return { trips: readTrips(files, feed), ...readCalendar(files) };
}, 6 * 3600, 20000);

// The timetable days a trip leaving in the window could belong to, and when each one's clock starts.
function daysFor(at, timeZone) {
  const days = [];
  for (let shift = -LONGEST_TRIP_DAYS; shift <= WINDOW / 86400 + 1; shift += 1) {
    const moment = at + shift * 86400;
    const day = timeZone === "UTC" ? { date: new Date(moment * 1000).toISOString().slice(0, 10), start: Math.floor(moment / 86400) * 86400 } : timetableDay(moment);
    days.push({ date: day.date.replace(/-/g, ""), start: day.start });
  }
  return days;
}

module.exports = async (req, res) => {
  const query = new URL(req.url, "http://localhost").searchParams;
  const stops = (name) => new Set((query.get(name) || "").split(",").filter((v) => /^[AF]-\w{1,8}$/.test(v)).slice(0, 30));
  const [from, to, at, now] = [stops("from"), stops("to"), Number(query.get("at")), Date.now() / 1000];
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (!from.size || !to.size || !(at > now - 600 && at < now + MAX_AHEAD)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "Bad request" }));
  }
  const trips = [];
  let down = 0;
  await Promise.all(FEEDS.map(async (feed) => {
    try {
      const timetable = await load(feed);
      trips.push(...journeys(timetable, daysFor(at, timetable.timeZone), from, to, at, at + WINDOW));
    } catch (err) {
      console.error(feed.url, err.message);
      down += 1;
    }
  }));
  if (down === FEEDS.length) {
    res.statusCode = 502;
    return res.end(JSON.stringify({ error: "Timetables not available" }));
  }
  trips.sort((a, b) => a.on[0][1] - b.on[0][1]);
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
  return res.end(JSON.stringify({ trips: trips.slice(0, 250), until: Math.round(at + WINDOW) }));
};
