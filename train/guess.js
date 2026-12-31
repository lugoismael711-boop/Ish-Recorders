/* A guess of where to stand on a subway platform, for rides without a saved spot (spots.js): by the way out closest to where they're
   going, or by where the next train is. From platforms.json, which tools/platforms.js makes. Worked out here, so no address leaves the phone. */
window.trainGuess = (() => {
  "use strict";

  const ALIKE_METERS = 40; // ways out about as close count too, when the closest isn't at this platform
  const FOOT = 0.3048; // meters
  // How much longer than the train a platform may be, in meters, and how much shorter as measured. Trains stop about midway.
  const [SHORTER, SNUG, LOOSE] = [-15, 25, 60];
  const SPAN = 3; // cars. The stairs weren't measured, so naming a single one would promise too much
  const PARTS = ["front", "middle", "back"];
  const { metersBetween, loadStations, identify } = window.trainLive.kit;

  let data = null;
  const load = () => {
    data ||= fetch("platforms.json").then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }).catch((err) => { data = null; throw err; });
    return data;
  };

  // Which of a platform's two ways a ride goes: "N" or "S", as platforms.json has them, or undefined.
  function directionOf({ from, to, runs }, { turned = "" }, order) {
    const lines = from.lines.filter((l) => order[l] && order[l].includes(from.id) && order[l].includes(to.id));
    const line = lines.find(runs) || lines[0]; // at night a train may stop where only others do by day
    if (!line || from === to) return undefined;
    const isSouth = order[line].indexOf(from.id) < order[line].indexOf(to.id);
    return isSouth === turned.split(" ").includes(line) ? "N" : "S";
  }

  const latLngOf = (stop) => Object.values(((stop || {}).location || {}).latLng || {});

  // { isShared } when the next train stops at the same platform, { at, length } for the best place along it, in meters from the front,
  // or null. next: what comes after the ride, end: [lat, lng] of where the trip goes.
  async function placeFor(t, next, end) {
    const [platforms, stations] = await Promise.all([load(), loadStations()]);
    const sideOf = (ride, station) => {
      const about = ride && platforms[station.id];
      const dir = about && directionOf(ride, about, stations.order);
      return dir && about[dir] ? { about, side: dir === "N" ? 0 : 1, length: about[dir][0], number: about[dir][1] } : null;
    };
    const ride = identify(t, stations);
    const here = sideOf(ride, ride && ride.to);
    if (!here) return null;
    const { about, side, length, number } = here;
    const found = (at) => (Number.isFinite(at) ? { at, length } : null);
    let target = end;
    if (next) {
      const { vehicle = {} } = (next.t && next.t.transitLine) || {};
      const change = next.t && identify(next.t, stations);
      const there = sideOf(change, change && change.from);
      if (number && there && there.number === number) return { isShared: true };
      if (change) return found(((about.cross || {})[change.from.id] || [])[side]);
      if (!/BUS|FERRY/.test(vehicle.type)) return null;
      target = latLngOf(next.t.stopDetails.departureStop);
    }
    if (!target || target.length !== 2) return null;
    const doors = about.doors.map(([lat, lng, ...along]) => ({ away: metersBetween(target, [lat, lng]), at: along[side] })).sort((a, b) => a.away - b.away);
    const best = doors.find((d) => d.at !== null);
    return best && best.away < doors[0].away + ALIKE_METERS ? found(best.at) : null;
  }

  // The part of a train closest to that place: { part }, with { first, last } when the train fills the platform, so its cars can be told.
  function carsAt({ at, length }, [cars, feet]) {
    const train = cars * feet * FOOT;
    const spare = length - train;
    if (spare < SHORTER || spare > LOOSE) return null;
    const along = Math.max(0, Math.min(0.999, (at - spare / 2) / train));
    if (spare > SNUG) return { part: PARTS[Math.floor(along * PARTS.length)] };
    const first = Math.max(1, Math.min(cars - SPAN + 1, Math.floor(along * cars)));
    return { first, last: first + SPAN - 1, part: PARTS[Math.floor(((first + 0.5) / cars) * PARTS.length)] };
  }

  return { placeFor, carsAt };
})();
