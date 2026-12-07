// =====================================================================
//  today.js – the "Today" screen: Start/Stop, timer, notes, balance
// =====================================================================

const toggleBtn = document.getElementById("toggle");
const noteInput = document.getElementById("note-input");

function runningSession(data) {
  return data.sessions.find(s => s.end === null);
}

function renderToday() {
  const data = loadData();
  const today = todayKey();
  const running = runningSession(data);

  // --- Overtime balance (all days before today) ---
  const balance = overtimeBalance(data, today);
  const balanceEl = document.getElementById("balance");
  balanceEl.textContent = fmtMinutes(balance, true);
  balanceEl.className = balance >= 0.5 ? "positive" : balance <= -0.5 ? "negative" : "";

  // --- Vacation / sick / holiday banner ---
  const special = specialDayOn(data, today);
  const banner = document.getElementById("special-banner");
  banner.hidden = !special;
  if (special) {
    const t = DAY_TYPES[special.type];
    banner.textContent = `${t.icon} Today: ${t.label}`;
  }

  // --- Clock + button ---
  // The big timer shows today's WORK time (automatic breaks already taken off).
  const info = dayInfo(data, today);
  const statusEl = document.getElementById("status");
  const timerEl = document.getElementById("timer");
  timerEl.textContent = fmtTimer(info.work * 60000);
  timerEl.classList.toggle("paused", info.inBreak);

  if (running) {
    toggleBtn.textContent = "Stop";
    toggleBtn.classList.add("running");
    if (info.inBreak) {
      const breakEnd = Date.now() + info.breakLeft * 60000;
      statusEl.textContent = `☕ Automatic break until ${fmtClock(breakEnd)}`;
    } else {
      const startedToday = dateKey(running.start) === today;
      statusEl.textContent = "Working since " +
        (startedToday ? "" : fmtDate(dateKey(running.start)) + ", ") + fmtClock(running.start);
    }
    // show the running session's note (but don't overwrite while you're typing)
    if (document.activeElement !== noteInput) noteInput.value = running.note || "";
  } else {
    toggleBtn.textContent = "Start";
    toggleBtn.classList.remove("running");
    statusEl.textContent = info.sessions.length ? "Not working right now" : "Not working";
  }

  // --- Home office button ---
  const homeBtn = document.getElementById("home-toggle");
  const home = isHomeOffice(data, today);
  homeBtn.classList.toggle("on", home);
  homeBtn.textContent = home ? "🏠 Home office today ✓" : "🏠 Home office today";

  // --- Start · End · Break · Work ---
  document.getElementById("today-start").textContent = info.firstStart ? fmtClock(info.firstStart) : "–";
  document.getElementById("today-end").textContent = info.running ? "now" : (info.lastEnd ? fmtClock(info.lastEnd) : "–");
  document.getElementById("today-break").textContent = fmtMinutes(info.brk);
  document.getElementById("today-work").textContent = fmtMinutes(info.work);

  // --- Today's total + progress bar ---
  const worked = info.work;
  const target = effectiveTarget(data, today);
  document.getElementById("today-total").textContent =
    target > 0 ? `${fmtMinutes(worked)} / ${fmtMinutes(target)}` : fmtMinutes(worked);
  const percent = target > 0 ? Math.min(100, (worked / target) * 100) : (worked > 0 ? 100 : 0);
  const bar = document.getElementById("progress-bar");
  bar.style.width = percent + "%";
  bar.classList.toggle("done", target > 0 && worked >= target);

  const left = document.getElementById("today-left");
  if (target === 0) left.textContent = special ? "Day off – no target today" : "No target today";
  else if (worked >= target) left.textContent = `Target reached · ${fmtMinutes(worked - target, true)} overtime`;
  else left.textContent = `${fmtMinutes(target - worked)} left`;

  // --- List of today's sessions (newest on top) ---
  const list = document.getElementById("today-list");
  const todays = data.sessions.filter(s => dateKey(s.start) === today).reverse();
  list.innerHTML = todays.length === 0
    ? `<li class="empty">No sessions yet today</li>`
    : todays.map(s => `
        <li>
          <div>
            <div>${fmtClock(s.start)} – ${s.end ? fmtClock(s.end) : "now"}</div>
            ${s.note ? `<div class="note">${escapeHtml(s.note)}</div>` : ""}
          </div>
          <div class="duration">${fmtMinutes(sessionMinutes(s))}</div>
        </li>`).join("");
}

// Start / Stop
toggleBtn.addEventListener("click", () => {
  const data = loadData();
  const running = runningSession(data);
  if (running) {
    running.end = Date.now();
    running.note = noteInput.value.trim();
    noteInput.value = "";
  } else {
    data.sessions.push({ id: newId(), start: Date.now(), end: null, note: noteInput.value.trim() });
  }
  saveData(data);
  noteInput.blur();
  renderToday();
});

// Typing a note while working saves it to the running session
noteInput.addEventListener("input", () => {
  const data = loadData();
  const running = runningSession(data);
  if (running) {
    running.note = noteInput.value.trim();
    saveData(data);
  }
});

// Home office on / off for today
document.getElementById("home-toggle").addEventListener("click", () => {
  const data = loadData();
  const today = todayKey();
  const on = !isHomeOffice(data, today);
  setHomeOffice(data, today, on);
  saveData(data);
  toast(on ? "🏠 Today is a home office day" : "Home office removed");
});

// Enter key closes the keyboard
noteInput.addEventListener("keydown", e => {
  if (e.key === "Enter") noteInput.blur();
});

document.addEventListener("datachange", renderToday);
renderToday();
setInterval(renderToday, 1000); // tick every second
