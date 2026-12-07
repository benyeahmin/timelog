// =====================================================================
//  data.js – saving/loading + all the time calculations
// =====================================================================
//
// Everything is stored in ONE place on the phone (localStorage):
//
// {
//   version: 1,
//   sessions:    [ { id, start, end, note } ]          start/end = timestamps, end = null while running
//   specialDays: [ { id, date: "2026-12-24", type: "vacation" | "sick" | "holiday", note } ]
//   schedules:   [ { id, validFrom: "2026-12-01", minutes: [Mon, Tue, Wed, Thu, Fri, Sat, Sun] } ]
//   homeOffice:  [ "2026-12-07", ... ]                 days you worked from home
// }

const DATA_KEY = "timelog.data";

// Days off (count as a full working day)
const DAY_TYPES = {
  vacation: { label: "Vacation",       icon: "🌴" },
  sick:     { label: "Sick",           icon: "🤒" },
  holiday:  { label: "Public holiday", icon: "🎉" }
};

// Every kind of day, with its color in the overview (see style.css: .kind-...)
const DAY_KINDS = {
  office:   { label: "Office",         icon: "🏢" },
  home:     { label: "Home office",    icon: "🏠" },
  vacation: DAY_TYPES.vacation,
  sick:     DAY_TYPES.sick,
  holiday:  DAY_TYPES.holiday
};

const DEFAULT_DAY_MINUTES = 7 * 60 + 54;   // 7h 54m

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function defaultData() {
  const m = DEFAULT_DAY_MINUTES;
  return {
    version: 2,
    sessions: [],
    specialDays: [],
    schedules: [
      { id: newId(), validFrom: "2000-01-01", minutes: [m, m, m, m, m, 0, 0] } // Mon–Fri 7h 54m
    ],
    homeOffice: []
  };
}

// Brings data saved by older app versions up to date
function upgradeData(data) {
  if (!data.homeOffice) data.homeOffice = [];
  if ((data.version || 1) < 2) {
    // the untouched old default (Mon–Fri 8h) becomes Mon–Fri 7h 54m
    const s = data.schedules;
    if (s.length === 1 && s[0].minutes.join() === "480,480,480,480,480,0,0") {
      const m = DEFAULT_DAY_MINUTES;
      s[0].minutes = [m, m, m, m, m, 0, 0];
    }
    data.version = 2;
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
  }
  return data;
}

function loadData() {
  const raw = localStorage.getItem(DATA_KEY);
  if (raw) return upgradeData(JSON.parse(raw));

  // First start: create fresh data and take over entries from the very first app version
  const data = defaultData();
  const old = localStorage.getItem("timelog.entries");
  if (old) {
    for (const e of JSON.parse(old)) {
      data.sessions.push({ id: newId(), start: e.start, end: e.end, note: "" });
    }
  }
  saveData(data);
  return data;
}

function saveData(data) {
  localStorage.setItem(DATA_KEY, JSON.stringify(data));
  document.dispatchEvent(new Event("datachange"));   // tells all screens to refresh
}

// ---------- Dates ----------
// Days are handled as text keys like "2026-12-07" (easy to compare and sort).

function dateKey(timestampOrDate) {
  const d = new Date(timestampOrDate);
  return d.getFullYear() + "-" +
         String(d.getMonth() + 1).padStart(2, "0") + "-" +
         String(d.getDate()).padStart(2, "0");
}

function todayKey() {
  return dateKey(Date.now());
}

function keyToDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

// 0 = Monday ... 6 = Sunday
function weekdayIndex(key) {
  return (keyToDate(key).getDay() + 6) % 7;
}

// ---------- Target hours ----------

function sortedSchedules(data) {
  return data.schedules.slice().sort((a, b) => a.validFrom.localeCompare(b.validFrom));
}

// The schedule that applies on a given day. The oldest one covers everything before it.
function scheduleFor(data, key) {
  const list = sortedSchedules(data);
  let result = list[0];
  for (const s of list) {
    if (s.validFrom <= key) result = s;
  }
  return result;
}

function targetMinutes(data, key) {
  return scheduleFor(data, key).minutes[weekdayIndex(key)];
}

function specialDayOn(data, key) {
  return data.specialDays.find(s => s.date === key);
}

function isHomeOffice(data, key) {
  return data.homeOffice.includes(key);
}

function setHomeOffice(data, key, on) {
  data.homeOffice = data.homeOffice.filter(k => k !== key);
  if (on) data.homeOffice.push(key);
}

// What kind of day is it? "vacation" | "sick" | "holiday" | "home" | "office" | null
function dayKind(data, key, worked) {
  const special = specialDayOn(data, key);
  if (special) return special.type;
  if (isHomeOffice(data, key)) return "home";
  if (worked > 0) return "office";
  return null;
}

// The first day the app knows anything about (targets only count from here on)
function firstTrackedDay(data) {
  const days = [
    ...data.sessions.map(s => dateKey(s.start)),
    ...data.specialDays.map(s => s.date),
    ...data.homeOffice
  ].sort();
  return days[0] || null;
}

// ---------- Automatic breaks ----------
// Per day: after 6h of work, the next 30 min are break.
//          after 9h of work, the next 15 min are break.
// Change the numbers here if the rules ever change.
const BREAK_RULES = [
  { afterWork: 6 * 60, breakMinutes: 30 },
  { afterWork: 9 * 60, breakMinutes: 15 }
];

// Splits the time you were at work ("gross") into work + break.
// Returns { work, brk, inBreak, breakLeft } – all in minutes.
function splitWorkAndBreak(gross) {
  let work = 0;
  let used = 0;
  for (const rule of BREAK_RULES) {
    const workPart = Math.min(gross - used, rule.afterWork - work);
    if (workPart > 0) { work += workPart; used += workPart; }
    if (used >= gross) return { work, brk: used - work, inBreak: false, breakLeft: 0 };

    const breakPart = Math.min(gross - used, rule.breakMinutes);
    used += breakPart;
    if (used >= gross) {
      const left = rule.breakMinutes - breakPart;
      return { work, brk: used - work, inBreak: left > 0, breakLeft: left };
    }
  }
  work += gross - used;
  return { work, brk: gross - work, inBreak: false, breakLeft: 0 };
}

// ---------- Worked time ----------
// A session counts for the day it STARTED on.

function sessionMinutes(s, now = Date.now()) {
  return ((s.end ?? now) - s.start) / 60000;
}

// Time at work per day, before breaks are taken off
function grossByDay(data, now = Date.now()) {
  const result = {};
  for (const s of data.sessions) {
    const key = dateKey(s.start);
    result[key] = (result[key] || 0) + sessionMinutes(s, now);
  }
  return result;
}

// Real work time per day (breaks already taken off)
function workedByDay(data, now = Date.now()) {
  const gross = grossByDay(data, now);
  const result = {};
  for (const key in gross) result[key] = splitWorkAndBreak(gross[key]).work;
  return result;
}

function workedMinutes(data, key) {
  return workedByDay(data)[key] || 0;
}

// Everything about one day: first start, last end, break, work time
function dayInfo(data, key, now = Date.now()) {
  const sessions = data.sessions
    .filter(s => dateKey(s.start) === key)
    .sort((a, b) => a.start - b.start);
  const gross = sessions.reduce((sum, s) => sum + sessionMinutes(s, now), 0);
  const split = splitWorkAndBreak(gross);
  const running = sessions.some(s => s.end === null);
  return {
    sessions,
    firstStart: sessions.length ? sessions[0].start : null,
    lastEnd: sessions.length && !running ? Math.max(...sessions.map(s => s.end)) : null,
    running,
    gross,
    work: split.work,
    brk: split.brk,
    inBreak: running && split.inBreak,
    breakLeft: split.breakLeft
  };
}

// Target for a day: vacation / sick / holiday count as a full day already done
function effectiveTarget(data, key) {
  return specialDayOn(data, key) ? 0 : targetMinutes(data, key);
}

// Overtime from the first day with any entry, up to (but NOT including) "untilKey"
function overtimeBalance(data, untilKey) {
  const first = firstTrackedDay(data);
  if (!first) return 0;
  const worked = workedByDay(data);

  let total = 0;
  for (let key = first; key < untilKey; key = addDays(key, 1)) {
    total += (worked[key] || 0) - effectiveTarget(data, key);
  }
  return total; // minutes, can be negative
}

// Totals for a range of days (used by the overview)
function periodStats(data, fromKey, toKey) {
  const worked = workedByDay(data);
  const first = firstTrackedDay(data);
  const today = todayKey();
  const stats = { work: 0, target: 0, overtime: 0, kinds: { office: 0, home: 0, vacation: 0, sick: 0, holiday: 0 } };

  for (let key = fromKey; key <= toKey; key = addDays(key, 1)) {
    const w = worked[key] || 0;
    stats.work += w;
    const counts = first && key >= first;          // no targets before you started using the app
    if (counts) stats.target += effectiveTarget(data, key);
    if (counts && key < today) stats.overtime += w - effectiveTarget(data, key);
    const kind = dayKind(data, key, w);
    if (kind) stats.kinds[kind]++;
  }
  return stats;
}

// ISO week number (week starts Monday)
function weekNumber(key) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + 3 - weekdayIndex(key));         // Thursday of this week
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

function mondayOf(key) {
  return addDays(key, -weekdayIndex(key));
}

// ---------- Formatting ----------

// 125 -> "2h 05m"; with signed=true -> "+2h 05m" / "−2h 05m"
function fmtMinutes(min, signed = false) {
  const abs = Math.round(Math.abs(min));
  let sign = "";
  if (abs !== 0 && min < 0) sign = "−";
  else if (signed) sign = "+";
  return `${sign}${Math.floor(abs / 60)}h ${String(abs % 60).padStart(2, "0")}m`;
}

// timestamp -> "08:15"
function fmtClock(ts) {
  return new Date(ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}

// "2026-12-07" -> "Mon, 7 Dec"  (the year is only shown if it's not this year)
function fmtDate(key) {
  const date = keyToDate(key);
  const options = { weekday: "short", day: "numeric", month: "short" };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return date.toLocaleDateString("en-GB", options);
}

// milliseconds -> "02:47:13"
function fmtTimer(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
}

// Makes text safe to put into HTML (notes could contain < > etc.)
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text ?? "";
  return div.innerHTML;
}
