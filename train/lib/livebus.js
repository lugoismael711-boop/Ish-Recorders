/* Where the buses really are: live times from NJ Transit and the MTA, laid over their timetables. Used by api/timetable.js.
   Both want a free login, which stays on the server: NJT_USERNAME and NJT_PASSWORD, and MTA_BUS_KEY. Without one, that
   company's buses keep their timetable. Light rail isn't here, as NJ Transit has no live times for it. */
const { shared, all, one } = require("../api/live");

const NJT = "https://pcsdata.njtransit.com/api/BUSDV2/";
const MTA = "https://gtfsrt.prod.obanyc.com/tripUpdates";
const FRESH_SECONDS = 25;
const LONGEST_DELAY = 5400;
const SAME_TRIP = 90; // seconds between the timetable's time for a bus and the live board's
const RETRY_LOGIN = 300000;

const isLive = (feed) => Boolean(feed === "njbus" ? process.env.NJT_USERNAME && process.env.NJT_PASSWORD : /^bus-/.test(feed) && process.env.MTA_BUS_KEY);

// "12/27/2026 09:33:07 AM", in New Jersey -> seconds since 1970
function newJerseyTime(text) {
  const [, month, day, year, hour, minute, second, half] = /^(\d+)\/(\d+)\/(\d+) (\d+):(\d+)(?::(\d+))? ?([AP])M/i.exec(text || "") || [];
  if (!year) return 0;
  const clock = (hour % 12) + (half.toUpperCase() === "P" ? 12 : 0);
  const guess = Date.UTC(year, month - 1, day, clock, minute, second || 0) / 1000;
  const isThen = (at) => Number(new Date(at * 1000).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" })) === clock;
  return [4, 5].map((hours) => guess + hours * 3600).find(isThen) || guess + 5 * 3600;
}

// ---- NJ Transit: a board for each stop ----
async function post(method, values) {
  const body = new FormData();
  for (const [name, value] of Object.entries(values)) body.set(name, value);
  const res = await fetch(NJT + method, { method: "POST", body, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`NJ Transit answered ${res.status}`);
  return res.json();
}

let login = { token: null, failed: 0 };
function token() {
  if (login.token) return login.token;
  if (Date.now() - login.failed < RETRY_LOGIN) return Promise.reject(new Error("NJ Transit login refused a moment ago"));
  const mine = post("authenticateUser", { username: process.env.NJT_USERNAME, password: process.env.NJT_PASSWORD }).then(({ Authenticated, UserToken }) => {
    if (!/^true$/i.test(Authenticated) || !UserToken) throw new Error("NJ Transit refused the login");
    return UserToken;
  });
  login = { token: mine, failed: 0 };
  mine.catch(() => { login = { token: null, failed: Date.now() }; });
  return mine;
}

// Tokens last about a day, and one that has run out is only noticed when it's refused.
async function boardAt(code, isRetry) {
  const mine = login.token;
  const answer = await post("getBusDV", { token: await token(), stop: code, direction: "", route: "", IP: "" });
  if (/token/i.test(answer.errorMessage || "") && !isRetry) {
    if (login.token === mine) login = { token: null, failed: 0 };
    return boardAt(code, true);
  }
  if (!Array.isArray(answer.DVTrip)) return []; // no buses for the next hour
  const now = Date.now() / 1000;
  return answer.DVTrip.flatMap((trip) => {
    const planned = newJerseyTime(trip.sched_dep_time);
    if (!planned || !/\d/.test(trip.vehicle_id || "")) return []; // no bus is on it yet
    const says = String(trip.departuretime || "");
    const [, wait] = /(\d+) min/i.exec(says) || [];
    const [clock] = /\d+:\d+ [AP]M/i.exec(says) || [];
    let at = wait ? now + wait * 60 : clock ? newJerseyTime(`${trip.sched_dep_time.split(" ")[0]} ${clock}`) : Math.max(now, /delay/i.test(says) ? planned : 0);
    if (clock && Math.abs(at - planned) > 43200) at += at < planned ? 86400 : -86400; // past midnight
    return [{ line: String(trip.public_route).trim(), planned, at, ...(/delay/i.test(says) && { delayed: true }) }];
  });
}

// ---- The MTA: every bus at once ----
const plainId = (id) => String(id).replace(/^MTA[A-Z ]*_/, "");
function readUpdates(buf) {
  const trips = new Map();
  for (const entity of all(buf, 2)) {
    const update = one(entity, 3);
    if (!update) continue;
    const calls = all(update, 2).map((call) => [plainId(one(call, 4)), one(one(call, 3), 2) || one(one(call, 2), 2) || 0]);
    trips.set(plainId(one(one(update, 1), 1)), new Map(calls.filter(([, at]) => at)));
  }
  return trips;
}

// ---- Both ----
// departures: [{ trip, at }] from one stop's timetable, going back far enough to include buses that are running late.
async function withLive(feed, { places }, stop, departures) {
  if (feed === "njbus") {
    const { code } = places.get(stop) || {};
    if (!code) return departures;
    const buses = await shared(`njt:${code}`, FRESH_SECONDS, () => boardAt(code));
    return departures.map((d) => {
      const bus = buses.find((b) => b.line === d.trip.route.route_short_name && Math.abs(b.planned - d.at) < SAME_TRIP);
      return bus ? { ...d, at: bus.at, isLive: true, delayed: bus.delayed } : d;
    });
  }
  const updates = await shared("mta buses", FRESH_SECONDS, async () => {
    const res = await fetch(`${MTA}?key=${encodeURIComponent(process.env.MTA_BUS_KEY)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`MTA Bus Time answered ${res.status}`);
    return readUpdates(Buffer.from(await res.arrayBuffer()));
  });
  return departures.map((d) => {
    const at = (updates.get(d.trip.id) || new Map()).get(stop);
    return at && Math.abs(at - d.at) < LONGEST_DELAY ? { ...d, at, isLive: true } : d;
  });
}

module.exports = { isLive, withLive, newJerseyTime, LONGEST_DELAY };
