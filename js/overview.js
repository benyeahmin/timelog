// =====================================================================
//  overview.js – Week, Month and Calendar views
// =====================================================================

const ovBody = document.getElementById("ov-body");
const ovTitle = document.getElementById("ov-title");
const calActions = document.getElementById("cal-actions");

let ovView = "week";                         // "week" | "month" | "calendar"
let weekStart = mondayOf(todayKey());        // Monday of the week shown
let monthCursor = todayKey().slice(0, 7);    // "2026-12" – month shown in Month + Calendar
let selectedDays = new Set();                // days tapped in the calendar

// ---------- Switching views + previous / next ----------

document.querySelectorAll("#ov-views button").forEach(btn => {
  btn.addEventListener("click", () => {
    ovView = btn.dataset.view;
    document.querySelectorAll("#ov-views button").forEach(b => b.classList.toggle("active", b === btn));
    selectedDays.clear();
    renderOverview();
  });
});

function shiftMonth(cursor, n) {
  const [y, m] = cursor.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

document.getElementById("ov-prev").addEventListener("click", () => movePeriod(-1));
document.getElementById("ov-next").addEventListener("click", () => movePeriod(1));

function movePeriod(n) {
  if (ovView === "week") weekStart = addDays(weekStart, 7 * n);
  else monthCursor = shiftMonth(monthCursor, n);
  selectedDays.clear();
  renderOverview();
}

// ---------- Small building blocks ----------

function statCard(label, value, cls = "") {
  return `<div class="stat-card"><small>${label}</small><strong class="${cls}">${value}</strong></div>`;
}

function diffClass(min) {
  return min >= 0.5 ? "positive" : min <= -0.5 ? "negative" : "";
}

function monthRange(cursor) {
  const first = cursor + "-01";
  const [y, m] = cursor.split("-").map(Number);
  const last = dateKey(new Date(y, m, 0));   // day 0 of next month = last day of this month
  return [first, last];
}

function legend() {
  return `<div class="legend">${Object.entries(DAY_KINDS).map(([kind, k]) =>
    `<span><i class="dot kind-${kind}"></i>${k.label}</span>`).join("")}</div>`;
}

// ---------- Week ----------

function renderWeek(data) {
  const weekEnd = addDays(weekStart, 6);
  const short = key => keyToDate(key).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  ovTitle.textContent = `Week ${weekNumber(weekStart)} · ${short(weekStart)} – ${short(weekEnd)}`;

  const stats = periodStats(data, weekStart, weekEnd);
  const worked = workedByDay(data);
  const first = firstTrackedDay(data);
  const today = todayKey();

  let rows = "";
  for (let i = 0; i < 7; i++) {
    const key = addDays(weekStart, i);
    const w = worked[key] || 0;
    const kind = dayKind(data, key, w);
    const target = first && key >= first ? effectiveTarget(data, key) : 0;
    const showDiff = first && key >= first && key <= today && (w > 0 || target > 0);
    rows += `
      <div class="ov-row ${key === today ? "is-today" : ""}">
        <i class="dot ${kind ? "kind-" + kind : ""}"></i>
        <span class="ov-day">${WEEKDAYS[i]} <small>${keyToDate(key).getDate()}.</small></span>
        <span class="ov-kind">${kind ? DAY_KINDS[kind].icon : ""}</span>
        <span class="ov-work">${w > 0 ? fmtMinutes(w) : (kind && kind !== "home" ? DAY_KINDS[kind].label : "–")}</span>
        <span class="ov-diff ${showDiff ? diffClass(w - target) : ""}">${showDiff ? fmtMinutes(w - target, true) : ""}</span>
      </div>`;
  }

  ovBody.innerHTML = `
    <div class="stat-grid">
      ${statCard("Work", fmtMinutes(stats.work))}
      ${statCard("Target", fmtMinutes(stats.target))}
      ${statCard("Overtime", fmtMinutes(stats.overtime, true), diffClass(stats.overtime))}
    </div>
    <div class="card ov-list">${rows}</div>
    <p class="hint">Overtime counts finished days (until yesterday).</p>`;
}

// ---------- Month ----------

function renderMonth(data) {
  const [first, last] = monthRange(monthCursor);
  ovTitle.textContent = keyToDate(first).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const stats = periodStats(data, first, last);

  // one row per week that touches this month
  let weeks = "";
  for (let mon = mondayOf(first); mon <= last; mon = addDays(mon, 7)) {
    const from = mon < first ? first : mon;
    const to = addDays(mon, 6) > last ? last : addDays(mon, 6);
    const w = periodStats(data, from, to);
    weeks += `
      <button class="ov-row ov-week" data-week="${mon}">
        <span class="ov-day">Week ${weekNumber(mon)} <small>${keyToDate(from).getDate()}.–${keyToDate(to).getDate()}.</small></span>
        <span class="ov-work">${fmtMinutes(w.work)}</span>
        <span class="ov-diff ${diffClass(w.overtime)}">${w.overtime || w.work ? fmtMinutes(w.overtime, true) : ""}</span>
      </button>`;
  }

  const k = stats.kinds;
  ovBody.innerHTML = `
    <div class="stat-grid">
      ${statCard("Work", fmtMinutes(stats.work))}
      ${statCard("Target", fmtMinutes(stats.target))}
      ${statCard("Overtime", fmtMinutes(stats.overtime, true), diffClass(stats.overtime))}
    </div>
    <div class="kind-counts">
      ${Object.entries(DAY_KINDS).map(([kind, d]) =>
        `<div class="kind-count kind-${kind}"><span>${d.icon}</span><strong>${k[kind]}</strong><small>${d.label}</small></div>`).join("")}
    </div>
    <div class="card ov-list">${weeks}</div>
    <p class="hint">Tap a week to see its days.</p>`;
}

// Month view: tap a week -> open it in the week view
ovBody.addEventListener("click", e => {
  const week = e.target.closest(".ov-week");
  if (week) {
    weekStart = week.dataset.week;
    document.querySelector('#ov-views button[data-view="week"]').click();
  }
});

// ---------- Calendar ----------

function renderCalendar(data) {
  const [first, last] = monthRange(monthCursor);
  ovTitle.textContent = keyToDate(first).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const worked = workedByDay(data);
  const today = todayKey();

  let cells = WEEKDAYS.map(d => `<div class="cal-head">${d.slice(0, 2)}</div>`).join("");
  for (let i = 0; i < weekdayIndex(first); i++) cells += `<div></div>`;   // empty cells before the 1st

  for (let key = first; key <= last; key = addDays(key, 1)) {
    const w = worked[key] || 0;
    const kind = dayKind(data, key, w);
    const classes = ["cal-day", kind ? "kind-" + kind : "",
      key === today ? "is-today" : "", selectedDays.has(key) ? "selected" : ""].join(" ");
    cells += `
      <button class="${classes}" data-day="${key}">
        <span class="cal-num">${keyToDate(key).getDate()}</span>
        <span class="cal-sub">${kind && kind !== "office" && kind !== "home" ? DAY_KINDS[kind].icon : (w > 0 ? (w / 60).toFixed(1) : "")}</span>
      </button>`;
  }

  // details of the selected day (when exactly one is selected)
  let details = "";
  if (selectedDays.size === 1) {
    const key = [...selectedDays][0];
    const info = dayInfo(data, key);
    const kind = dayKind(data, key, info.work);
    details = `
      <div class="card day-details">
        <strong>${fmtDate(key)}</strong> ${kind ? `<span class="pill kind-${kind}">${DAY_KINDS[kind].icon} ${DAY_KINDS[kind].label}</span>` : ""}
        ${info.sessions.length
          ? `<div class="muted small">${fmtClock(info.firstStart)} – ${info.running ? "now" : fmtClock(info.lastEnd)} · Break ${fmtMinutes(info.brk)} · Work ${fmtMinutes(info.work)}</div>`
          : `<div class="muted small">No work time</div>`}
      </div>`;
  }

  ovBody.innerHTML = `
    <div class="calendar">${cells}</div>
    ${legend()}
    ${details}
    <p class="hint">Tap days to select them (several at once for a whole vacation), then choose what they are.</p>`;

  // bottom bar with the actions
  calActions.hidden = selectedDays.size === 0;
  document.getElementById("cal-selected-count").textContent =
    selectedDays.size === 1 ? "1 day selected" : `${selectedDays.size} days selected`;
}

// Tap a day -> select / unselect it
ovBody.addEventListener("click", e => {
  const day = e.target.closest(".cal-day");
  if (!day) return;
  const key = day.dataset.day;
  if (selectedDays.has(key)) selectedDays.delete(key);
  else selectedDays.add(key);
  renderOverview();
});

// Bottom bar buttons: mark the selected days
calActions.addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === "cancel") { selectedDays.clear(); renderOverview(); return; }

  const data = loadData();
  for (const key of selectedDays) {
    if (action === "home") {
      data.specialDays = data.specialDays.filter(d => d.date !== key);   // a home office day isn't a day off
      setHomeOffice(data, key, true);
    } else if (action === "clear") {
      data.specialDays = data.specialDays.filter(d => d.date !== key);
      setHomeOffice(data, key, false);
    } else {
      const existing = specialDayOn(data, key);
      if (existing) existing.type = action;
      else data.specialDays.push({ id: newId(), date: key, type: action, note: "" });
      setHomeOffice(data, key, false);
    }
  }
  const count = selectedDays.size;
  selectedDays.clear();
  saveData(data);
  toast(action === "clear" ? `${count} day(s) cleared` : `${count} day(s) marked as ${DAY_KINDS[action].label} ✓`);
});

// ---------- Draw the current view ----------

function renderOverview() {
  const data = loadData();
  calActions.hidden = true;
  if (ovView === "week") renderWeek(data);
  else if (ovView === "month") renderMonth(data);
  else renderCalendar(data);
}

document.addEventListener("datachange", renderOverview);
renderOverview();
setInterval(() => { if (ovView !== "calendar") renderOverview(); }, 60000); // refresh once a minute
