/* The quickest subway ride between stations: GET /api/express?from=138.180,228.390&to=101.0&at=1798293480
   Each station has the seconds to walk there first, or from there afterwards. "at" is when that walk starts.
   &without=B,6X leaves lines out.
   Only station codes are sent here, never an address or a location. */
const { get, subwayTrips, timetableDay, SUBWAY_FEEDS } = require("./live");
const { unzip } = require("../lib/timetable");
const { readSubwayDays, withLiveTimes, quickest } = require("../lib/express");

const TIMETABLE = "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_supplemented.zip"; // includes changes planned for this week
const MAX_WAIT = 4 * 3600;
const LIVE_AHEAD = 2 * 3600; // later than this, live times say nothing yet

const planned = (at, key = "") => get(TIMETABLE + key, async (r) => {
  const days = [-86400, 0, 86400].map((shift) => timetableDay(at + shift)).map(({ date, start }) => ({ date: date.replace(/-/g, ""), start }));
  return readSubwayDays(unzip(Buffer.from(await r.arrayBuffer())), days, at);
}, 1800, 20000);

// Every subway train in the few hours after a moment, with live times where there are any.
async function subwayRuns(now, at = now) {
  if (at > now + LIVE_AHEAD) {
    const hour = Math.floor(at / 3600) * 3600;
    return planned(hour, `#${hour}`);
  }
  const live = [];
  const lines = new Set();
  const [{ runs, walks, stations }] = await Promise.all([
    planned(now),
    ...Object.keys(SUBWAY_FEEDS).map((feed) => subwayTrips(feed, now).then((trips) => {
      live.push(...trips);
      for (const { line } of trips) lines.add(line);
    }).catch((err) => console.error(feed, err.message))),
  ]);
  return { runs: withLiveTimes(runs, live, lines, now, stations), walks };
}

module.exports = async (req, res) => {
  const query = new URL(req.url, "http://localhost").searchParams;
  const places = (name) => new Map((query.get(name) || "").split(",").map((v) => /^(\w{1,6})\.(\d{1,4})$/.exec(v)).filter(Boolean).slice(0, 40).map(([, stop, walk]) => [stop, Number(walk)]));
  const [from, to, at, now] = [places("from"), places("to"), Number(query.get("at")), Date.now() / 1000];
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (!from.size || !to.size || !(at > now - 600 && at < now + MAX_WAIT)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "Bad request" }));
  }
  try {
    const without = (query.get("without") || "").split(",");
    const { runs, walks } = await subwayRuns(now);
    const rides = quickest({ runs: runs.filter((r) => !without.includes(r.line)), walks }, from, to, at);
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=15");
    return res.end(JSON.stringify({ rides }));
  } catch (err) {
    console.error(err);
    res.statusCode = 502;
    return res.end(JSON.stringify({ error: "Timetable not available" }));
  }
};
Object.assign(module.exports, { subwayRuns });
