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
// }

const DATA_KEY = "timelog.data";

const DAY_TYPES = {
  vacation: { label: "Vacation",       icon: "🌴" },
  sick:     { label: "Sick",           icon: "🤒" },
  holiday:  { label: "Public holiday", icon: "🎉" }
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function defaultData() {
  return {
    version: 1,
    sessions: [],
    specialDays: [],
    schedules: [
      { id: newId(), validFrom: "2000-01-01", minutes: [480, 480, 480, 480, 480, 0, 0] } // Mon–Fri 8h
    ]
  };
}

function loadData() {
  const raw = localStorage.getItem(DATA_KEY);
  if (raw) return JSON.parse(raw);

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
  const worked = workedByDay(data);
  const days = [...Object.keys(worked), ...data.specialDays.map(s => s.date)].sort();
  if (days.length === 0) return 0;

  let total = 0;
  for (let key = days[0]; key < untilKey; key = addDays(key, 1)) {
    total += (worked[key] || 0) - effectiveTarget(data, key);
  }
  return total; // minutes, can be negative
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
