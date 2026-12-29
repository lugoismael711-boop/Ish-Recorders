/* What's open when. A week is seven days from Sunday, each with the minutes of the day it's open: ";540-1020;540-720,780-1020;…"
   (lib/hours.js writes them). */
window.trainHours = (() => {
  "use strict";

  const DAY = 1440;
  const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const SOON = 60; // minutes before closing

  const daysOf = (week) => week.split(";").map((day) => day.split(",").filter(Boolean).map((r) => r.split("-").map(Number)));
  const clock = (m) => (m % 720 ? "" : m % DAY ? "noon" : "midnight") || `${Math.floor(m / 60) % 12 || 12}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""} ${m % DAY < 720 ? "AM" : "PM"}`;
  const isAllDay = (ranges) => ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === DAY;

  // Federal holidays, when banks and libraries close: [month, day] or [month, weekday, which one (-1 is the last)]
  const HOLIDAYS = [
    ["New Year's Day", 0, 1], ["Martin Luther King Jr. Day", 0, 1, 3], ["Presidents' Day", 1, 1, 3], ["Memorial Day", 4, 1, -1], ["Juneteenth", 5, 19],
    ["Independence Day", 6, 4], ["Labor Day", 8, 1, 1], ["Columbus Day", 9, 1, 2], ["Veterans Day", 10, 11], ["Thanksgiving", 10, 4, 4], ["Christmas", 11, 25],
  ];
  function holidayOn(date) {
    const [month, day, weekday] = [date.getMonth(), date.getDate(), date.getDay()];
    const daysInMonth = new Date(date.getFullYear(), month + 1, 0).getDate();
    const found = HOLIDAYS.find(([, m, d, which]) => {
      if (which) return m === month && d === weekday && (which > 0 ? Math.ceil(day / 7) === which : day + 7 > daysInMonth);
      return (m === month && d === day) || (weekday === 1 && m === month && d === day - 1); // one on a Sunday is kept on Monday too
    });
    return found ? found[0] : "";
  }

  // { isOpen, text, isSoon, next }: next is when it opens again, in minutes from the start of today
  function stateAt(week, now) {
    const days = daysOf(week);
    const minute = now.getHours() * 60 + now.getMinutes();
    const dayAt = (ahead) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
      const ranges = days[date.getDay()];
      return { date, ranges: isAllDay(ranges) || !holidayOn(date) ? ranges : [] };
    };
    if (days.every(isAllDay)) return { isOpen: true, text: "Open 24 hours" };
    const range = dayAt(0).ranges.find(([from, to]) => minute >= from && minute < to);
    if (range) {
      let end = range[1];
      if (end === DAY) end += (dayAt(1).ranges.find(([from]) => from === 0) || [0, 0])[1]; // on past midnight
      const left = end - minute;
      return { isOpen: true, isSoon: left <= SOON, text: left <= SOON ? `Closes at ${clock(end)}, in ${left} min` : `Open until ${clock(end)}` };
    }
    const holiday = days[now.getDay()].length ? holidayOn(now) : "";
    for (let ahead = 0; ahead <= 10; ahead += 1) {
      const { date, ranges } = dayAt(ahead);
      const first = ranges.find(([from]) => ahead || from > minute);
      if (first) {
        const when = `${ahead > 1 ? `${NAMES[date.getDay()]} ` : ""}${clock(first[0])}${ahead === 1 ? " tomorrow" : ""}`;
        return { isOpen: false, next: ahead * DAY + first[0], when, text: holiday ? `Probably closed for ${holiday}` : `Closed until ${when}` };
      }
    }
    return { isOpen: false, text: "Closed for now" };
  }

  // The week in a few lines, days with the same hours together: [["Mon–Fri", "9 AM–5 PM"], …]
  function lines(week) {
    const days = daysOf(week);
    const found = [];
    for (const d of [1, 2, 3, 4, 5, 6, 0]) {
      const hours = isAllDay(days[d]) ? "Open 24 hours" : days[d].map(([from, to]) => `${clock(from)}–${clock(to)}`).join(", ") || "Closed";
      const last = found.at(-1);
      if (last && last[2] === hours) last[1] = NAMES[d];
      else found.push([NAMES[d], NAMES[d], hours]);
    }
    return found.map(([first, last, hours]) => [first === last ? first : `${first}–${last}`, hours]);
  }

  return { stateAt, lines, holidayOn };
})();
