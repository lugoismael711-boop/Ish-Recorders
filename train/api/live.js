/* Live departures and delays: GET /api/live?stops=A51,PATH-WTC&feeds=ace,path[&calls=1]
   Only station codes are sent here, never an address or a location. */
const { NJ_TRANSIT, unzip, readLightRail } = require("../lib/timetable");

const MTA = "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/";
const PATH = "https://www.panynj.gov/bin/portauthority/";
const LIGHT_RAIL_NOTICES = "https://www.njtransit.com/rss/LightRailAdvisories_feed.xml";
const SUBWAY_FEEDS = { gtfs: "gtfs", ace: "gtfs-ace", bdfm: "gtfs-bdfm", g: "gtfs-g", jz: "gtfs-jz", nqrw: "gtfs-nqrw", l: "gtfs-l", si: "gtfs-si" };
// PATH reports a train's line only by its color.
const PATH_LINES = {
  "D93A30": ["NWK", "HAR", "JSQ", "GRV", "EXP", "WTC"],
  "FF9900": ["JSQ", "GRV", "NEW", "CHR", "09S", "14S", "23S", "33S"],
  "4D92FB": ["HOB", "CHR", "09S", "14S", "23S", "33S"],
  "4D92FB,FF9900": ["JSQ", "GRV", "NEW", "HOB", "CHR", "09S", "14S", "23S", "33S"],
  "65C100": ["HOB", "NEW", "EXP", "WTC"],
};
// NJ Transit runs weekend service on New Year's Day, but its timetable file lists a weekday.
const NEW_YEAR_WEEKDAY = { HBLR: 6, NLR: 6, RVLN: 0 };
const STALE_SECONDS = 300;
const WINDOW_SECONDS = 2 * 3600;
const PER_LINE = 8;

// ---- Fetching, shared between requests for a few seconds ----
const cache = new Map();
const MAX_CACHED = 60;
function shared(key, seconds, ask) {
  const hit = cache.get(key);
  if (hit && Date.now() < hit.until) return hit.value;
  const value = ask();
  value.catch(() => cache.delete(key));
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
  cache.set(key, { value, until: Date.now() + seconds * 1000 });
  return value;
}
const get = (url, read, seconds = 15, patience = 8000) => shared(url, seconds, async () => {
  const res = await fetch(url, { signal: AbortSignal.timeout(patience), headers: { "User-Agent": "Mozilla/5.0 (compatible; TrainTimes/1.0)" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return read(res);
});
const json = (res) => res.json();

// ---- Subway: GTFS-realtime, a protocol buffer ----
function* fields(buf) {
  let at = 0;
  const varint = () => {
    let value = 0;
    let scale = 1;
    let byte;
    do { byte = buf[at++]; value += (byte & 127) * scale; scale *= 128; } while (byte & 128);
    return value;
  };
  while (at < buf.length) {
    const tag = varint();
    const type = tag & 7;
    let value;
    if (type === 0) value = varint();
    else if (type === 2) { const size = varint(); value = buf.subarray(at, at + size); at += size; }
    else if (type === 1) at += 8;
    else if (type === 5) at += 4;
    else throw new Error("Unreadable feed");
    yield [tag >>> 3, value];
  }
}
const all = (buf, number) => { const found = []; if (buf) for (const [n, v] of fields(buf)) if (n === number) found.push(v); return found; };
const one = (buf, number) => all(buf, number)[0];

function readTrips(buf) {
  const trips = [];
  for (const entity of all(buf, 2)) {
    const update = one(entity, 3);
    if (!update) continue;
    const calls = all(update, 2).map((call) => ({
      stop: String(one(call, 4)).slice(0, -1),
      dir: String(one(call, 4)).slice(-1),
      at: one(one(call, 3), 2) || one(one(call, 2), 2) || 0,
    }));
    const about = one(update, 1);
    trips.push({ id: String(one(about, 1)), date: String(one(about, 3)), line: String(one(about, 5)), calls });
  }
  return { updated: one(one(buf, 1), 3) || 0, trips };
}

async function subwayTrips(feed, now) {
  const { updated, trips } = await get(`${MTA}nyct%2F${SUBWAY_FEEDS[feed]}`, async (res) => readTrips(Buffer.from(await res.arrayBuffer())));
  if (now - updated > STALE_SECONDS) throw new Error("Feed is out of date");
  return trips;
}

async function subwayDepartures(feed, stops, now, add) {
  for (const { line, calls } of await subwayTrips(feed, now)) {
    calls.forEach((call, i) => {
      if (i < calls.length - 1 && stops.has(call.stop)) add(call.stop, { line, dir: call.dir, at: call.at, to: calls.at(-1).stop, calls: calls.slice(i + 1).map((c) => c.stop) });
    });
  }
}

// ---- PATH ----
async function pathDepartures(stops, now, add) {
  const { results } = await get(`${PATH}ridepath.json`, json);
  let fresh = 0;
  for (const station of results) {
    for (const [dir, m] of station.destinations.flatMap((d) => d.messages.map((message) => [d.label, message]))) {
      const updated = Date.parse(m.lastUpdated) / 1000;
      const seconds = parseInt(m.secondsToArrival, 10);
      if (!(now - updated < STALE_SECONDS) || Number.isNaN(seconds)) continue;
      fresh += 1;
      const route = PATH_LINES[m.lineColor] || [];
      const [from, to] = [route.indexOf(station.consideredStation), route.indexOf(m.target)];
      const ahead = from < 0 || to < 0 ? [m.target] : from < to ? route.slice(from + 1, to + 1) : route.slice(to, from).reverse();
      const id = `PATH-${station.consideredStation}`;
      if (stops.has(id)) {
        add(id, {
          line: "PATH", dir, at: Math.round(updated + seconds), to: `PATH-${m.target}`, sign: m.headSign, color: `#${m.lineColor.split(",")[0]}`,
          calls: ahead.map((s) => `PATH-${s}`), ...(/delay/i.test(m.arrivalTimeMessage) && { delayed: true }),
        });
      }
    }
  }
  if (!fresh) throw new Error("No current PATH times");
}

// ---- Light rail: the published timetable. NJ Transit has no live times for it, even in its own feed for apps ----
// A timetable day in New Jersey, and the moment its clock starts (noon minus 12 hours, which allows for clock changes).
function timetableDay(seconds) {
  const date = new Date(seconds * 1000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const guess = Date.parse(`${date}T17:00:00Z`);
  const hour = Number(new Date(guess).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }));
  return { date, start: guess / 1000 - hour * 3600 };
}

function servicesOn(days, date, line) {
  const day = new Date(`${date}T12:00:00Z`);
  if (date.endsWith("-01-01")) while (day.getUTCDay() !== NEW_YEAR_WEEKDAY[line]) day.setUTCDate(day.getUTCDate() - 1);
  return days.get(day.toISOString().slice(0, 10).replace(/-/g, "")) || new Set();
}

// Every train the day before, the day of and the day after a moment, each with when its timetable day starts.
async function lightRailRuns(at) {
  const { trips, days } = await get(NJ_TRANSIT, async (res) => readLightRail(unzip(Buffer.from(await res.arrayBuffer()))), 6 * 3600);
  if (!days.has(timetableDay(at).date.replace(/-/g, ""))) throw new Error("Timetable is out of date");
  return [-86400, 0, 86400].map((shift) => timetableDay(at + shift)).flatMap(({ date, start }) => {
    const running = {};
    return trips.filter(({ line, service }) => (running[line] ||= servicesOn(days, date, line)).has(service)).map((trip) => ({ ...trip, start }));
  });
}

async function lightRailDepartures(stops, now, add) {
  for (const { line, dir, start, calls } of await lightRailRuns(now)) {
    calls.forEach((call, i) => {
      if (i < calls.length - 1 && stops.has(call.stop)) {
        add(call.stop, { line, dir, at: start + call.seconds, to: calls.at(-1).stop, calls: calls.slice(i + 1).map((c) => c.stop), scheduled: true });
      }
    });
  }
}

// ---- Delays and service changes ----
async function subwayAlerts(now) {
  const { entity } = await get(`${MTA}camsys%2Fsubway-alerts.json`, json, 60);
  const active = entity.filter(({ alert }) => alert && (alert.active_period || [{}]).some((p) => (p.start || 0) <= now && now <= (p.end || Infinity)));
  return active.map(({ alert }) => {
    const about = alert.informed_entity || [];
    const kind = (alert["transit_realtime.mercury_alert"] || {}).alert_type || "Service change";
    const text = ((alert.header_text || {}).translation || []).find((t) => t.language === "en");
    return {
      lines: [...new Set(about.map((e) => e.route_id).filter(Boolean))],
      stops: [...new Set(about.map((e) => e.stop_id).filter(Boolean))],
      kind: kind.replace(/^Planned - /, ""),
      planned: /^Planned/.test(kind),
      delay: !/^Planned/.test(kind) && /delay|suspend/i.test(`${kind} ${text && text.text}`),
      text: text ? text.text : "",
    };
  }).filter((a) => a.text);
}

// PATH's incident list holds what is wrong now; its messages are a running log, so only recent ones matter.
async function pathAlerts(now) {
  const [incidents, messages] = await Promise.all([get(`${PATH}everbridge/incidents?status=All&department=Path`, json, 60), get(`${PATH}alerts`, json, 60)]);
  const current = (incidents.data || []).map((i) => i.incidentMessage && i.incidentMessage.preMessage).filter(Boolean)
    .map((text) => ({ kind: "Delays", delay: true, text }));
  const recent = messages.map((m) => ({ sent: Number((/\d+/.exec(m.sentdate2) || [0])[0]) / 1000, m }))
    .filter(({ sent }) => now - sent < 3 * 3600).sort((a, b) => b.sent - a.sent).slice(0, 3)
    .map(({ sent, m }) => ({ kind: m.Subject || "Update", delay: false, text: m.SentMessage || m.Subject || "", sent: Math.round(sent) }));
  return [...current, ...recent].map((a) => ({ lines: ["PATH"], stops: [], planned: false, ...a }));
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (text) => String(text || "").replace(/<!\[CDATA\[|\]\]>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&(\w+);/g, (m, n) => ENTITIES[n] || m)
  .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

// Each notice's title is only its date; what it says is in the description.
async function lightRailAlerts() {
  const xml = await get(LIGHT_RAIL_NOTICES, (res) => res.text(), 120);
  if (!/<rss|<feed/i.test(xml)) throw new Error("Not a feed");
  const part = (item, tag) => plain((new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(item) || [])[1]);
  const notices = (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map((item) => {
    const text = part(item, "description");
    const [, name] = /^(HBLR|Hudson-Bergen|NLR|Newark|River ?LINE)/i.exec(text) || [];
    const line = name && { h: "HBLR", n: "NLR", r: "RVLN" }[name[0].toLowerCase()];
    const link = part(item, "URL") || part(item, "link");
    const [id] = /\d+$/.exec(link) || [];
    return {
      lines: line ? [line] : ["HBLR", "NLR", "RVLN"], stops: [], planned: false, delay: /delay|suspen/i.test(text),
      kind: text.replace(/^(HBLR|Hudson-Bergen|NLR|Newark|River ?LINE)( light rail)?:\s*/i, ""), text: `Posted ${part(item, "pubDate").replace(/ \d+:.*/, "")}.`,
      id, isFull: part(item, "link").endsWith(id), posted: Date.parse(part(item, "pubDate")) || 0, ...(link.startsWith("https://www.njtransit.com/") && { link }),
    };
  });
  // Skip repeats, and short alerts that only point to a full notice in the same list.
  return notices.filter((a, i) => a.kind && notices.findIndex((b) => b.kind === a.kind) === i && (a.isFull || !notices.some((b) => b.isFull && b.id === a.id)))
    .sort((a, b) => b.posted - a.posted).slice(0, 10);
}

module.exports = async (req, res) => {
  const query = new URL(req.url, "http://localhost").searchParams;
  const list = (name, limit) => (query.get(name) || "").split(",").filter((v) => /^[\w-]{1,12}$/.test(v)).slice(0, limit);
  const stops = new Set(list("stops", 40));
  const feeds = list("feeds", 12);
  const now = Date.now() / 1000;

  const departures = Object.fromEntries([...stops].map((s) => [s, []]));
  const add = (stop, d) => { if (d.at > now - 20 && d.at < now + WINDOW_SECONDS) departures[stop].push(d); };
  const down = new Set();
  const attempt = (name, work) => work.catch((err) => { console.error(name, err.message); down.add(name); return []; });

  const [, ...alerts] = await Promise.all([
    Promise.all(feeds.map((feed) => {
      if (feed === "path") return attempt("PATH times", pathDepartures(stops, now, add));
      if (feed === "lightrail") return attempt("light rail times", lightRailDepartures(stops, now, add));
      return SUBWAY_FEEDS[feed] && attempt("subway times", subwayDepartures(feed, stops, now, add));
    })),
    attempt("subway delays", subwayAlerts(now)),
    attempt("PATH delays", pathAlerts(now)),
    attempt("light rail notices", lightRailAlerts()),
  ]);

  for (const stop of stops) {
    const shown = {};
    departures[stop] = departures[stop].sort((a, b) => a.at - b.at).filter((d) => {
      const group = `${d.line}>${d.to}`;
      shown[group] = (shown[group] || 0) + 1;
      return shown[group] <= PER_LINE;
    });
    if (!query.has("calls")) for (const d of departures[stop]) delete d.calls;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=15");
  res.end(JSON.stringify({ now: Math.round(now), departures, alerts: alerts.flat(), down: [...down] }));
};
Object.assign(module.exports, { get, shared, all, one, readTrips, lightRailRuns, lightRailDepartures, pathDepartures, subwayTrips, timetableDay, SUBWAY_FEEDS, PATH_LINES });
