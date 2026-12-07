// =====================================================================
//  entries.js – list of all days, add / edit / delete sessions and days off
// =====================================================================

const entriesList = document.getElementById("entries-list");
const showOlderBtn = document.getElementById("show-older");
const DAYS_PER_PAGE = 14;
let daysShown = DAYS_PER_PAGE;

// ---------- The list ----------

function renderEntries() {
  const data = loadData();

  // all days that have a session or a day off, newest first
  const allDays = [...new Set([
    ...data.sessions.map(s => dateKey(s.start)),
    ...data.specialDays.map(d => d.date),
    ...data.homeOffice
  ])].sort().reverse();

  if (allDays.length === 0) {
    entriesList.innerHTML = `<p class="empty-note">No entries yet. Start the timer on "Today" or add work time here.</p>`;
    showOlderBtn.hidden = true;
    return;
  }

  entriesList.innerHTML = allDays.slice(0, daysShown).map(key => {
    const info = dayInfo(data, key);
    const special = specialDayOn(data, key);
    const diff = info.work - effectiveTarget(data, key);
    const diffClass = diff >= 0.5 ? "positive" : diff <= -0.5 ? "negative" : "";

    const home = isHomeOffice(data, key) ? "🏠 Home office" : "";
    const times = info.sessions.length
      ? `${fmtClock(info.firstStart)} – ${info.running ? "now" : fmtClock(info.lastEnd)} · Break ${fmtMinutes(info.brk)}`
      : "";
    const meta = [home, times].filter(Boolean).join(" · ");

    return `
      <div class="day-card">
        <div class="day-card-head">
          <strong>${fmtDate(key)}</strong>
          ${info.sessions.length
            ? `<span>${fmtMinutes(info.work)} <span class="diff ${diffClass}">${fmtMinutes(diff, true)}</span></span>`
            : ""}
        </div>
        ${meta ? `<div class="day-meta">${meta}</div>` : ""}

        ${special ? `
          <button class="entry-row special" data-kind="special" data-id="${special.id}">
            <span>${DAY_TYPES[special.type].icon} ${DAY_TYPES[special.type].label}
              ${special.note ? `<span class="note">${escapeHtml(special.note)}</span>` : ""}</span>
            <span class="edit-icon">✏️</span>
          </button>` : ""}

        ${info.sessions.map(s => `
          <button class="entry-row" data-kind="session" data-id="${s.id}">
            <span>${fmtClock(s.start)} – ${s.end ? fmtClock(s.end) : "now"}
              ${s.note ? `<span class="note">${escapeHtml(s.note)}</span>` : ""}</span>
            <span class="duration">${fmtMinutes(sessionMinutes(s))} <span class="edit-icon">✏️</span></span>
          </button>`).join("")}
      </div>`;
  }).join("");

  showOlderBtn.hidden = allDays.length <= daysShown;
}

showOlderBtn.addEventListener("click", () => {
  daysShown += DAYS_PER_PAGE;
  renderEntries();
});

// Tap an entry -> open it for editing
entriesList.addEventListener("click", e => {
  const row = e.target.closest(".entry-row");
  if (!row) return;
  if (row.dataset.kind === "session") openSessionDialog(row.dataset.id);
  else openSpecialDialog(row.dataset.id);
});

// ---------- Helpers for the pop-ups ----------

function timeValue(ts) {          // timestamp -> "08:15"
  const d = new Date(ts);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

function toTimestamp(dateStr, timeStr) {   // "2026-12-07" + "08:15" -> timestamp
  const [h, m] = timeStr.split(":").map(Number);
  const d = keyToDate(dateStr);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

// Cancel buttons close their pop-up
document.querySelectorAll("dialog [data-close]").forEach(btn => {
  btn.addEventListener("click", () => btn.closest("dialog").close());
});

// Tapping the dark area outside a pop-up closes it too
document.querySelectorAll("dialog").forEach(dialog => {
  dialog.addEventListener("click", e => {
    if (e.target === dialog) dialog.close();
  });
});

// ---------- Work session pop-up ----------

const sessionDialog = document.getElementById("session-dialog");
const sDate = document.getElementById("s-date");
const sStart = document.getElementById("s-start");
const sEnd = document.getElementById("s-end");
const sNote = document.getElementById("s-note");
const sDelete = document.getElementById("s-delete");
const sHome = document.getElementById("s-home");

// when you pick another date, show whether that day is a home office day
sDate.addEventListener("change", () => {
  if (sDate.value) sHome.checked = isHomeOffice(loadData(), sDate.value);
});
let editingSessionId = null;

function openSessionDialog(id = null) {
  editingSessionId = id;
  const data = loadData();
  const s = id ? data.sessions.find(x => x.id === id) : null;

  document.getElementById("session-title").textContent = s ? "Edit work time" : "Add work time";
  sDate.value = s ? dateKey(s.start) : todayKey();
  sStart.value = s ? timeValue(s.start) : "08:00";
  sEnd.value = s ? (s.end ? timeValue(s.end) : "") : "16:30";
  sNote.value = s ? (s.note || "") : "";
  sHome.checked = isHomeOffice(data, sDate.value);
  sDelete.hidden = !s;
  sessionDialog.showModal();
}

document.getElementById("add-session").addEventListener("click", () => openSessionDialog());

document.getElementById("session-form").addEventListener("submit", e => {
  e.preventDefault();
  const data = loadData();

  const start = toTimestamp(sDate.value, sStart.value);
  let end = null;
  if (sEnd.value) {
    end = toTimestamp(sDate.value, sEnd.value);
    if (end <= start) end += 24 * 60 * 60 * 1000;   // ends after midnight
  } else {
    // only one session may be running at a time
    const otherRunning = data.sessions.find(s => s.end === null && s.id !== editingSessionId);
    if (otherRunning) { toast("Another session is still running – set an end time"); return; }
    if (start > Date.now()) { toast("A running session can't start in the future"); return; }
  }

  if (editingSessionId) {
    const s = data.sessions.find(x => x.id === editingSessionId);
    Object.assign(s, { start, end, note: sNote.value.trim() });
  } else {
    data.sessions.push({ id: newId(), start, end, note: sNote.value.trim() });
  }
  setHomeOffice(data, sDate.value, sHome.checked);
  saveData(data);
  sessionDialog.close();
  toast("Saved ✓");
});

sDelete.addEventListener("click", () => {
  if (!confirm("Delete this work time?")) return;
  const data = loadData();
  data.sessions = data.sessions.filter(s => s.id !== editingSessionId);
  saveData(data);
  sessionDialog.close();
  toast("Deleted");
});

// ---------- Day off pop-up ----------

const specialDialog = document.getElementById("special-dialog");
const dDate = document.getElementById("d-date");
const dTo = document.getElementById("d-to");
const dToField = document.getElementById("d-to-field");
const dNote = document.getElementById("d-note");
const dDelete = document.getElementById("d-delete");
let editingSpecialId = null;

function openSpecialDialog(id = null) {
  editingSpecialId = id;
  const data = loadData();
  const d = id ? data.specialDays.find(x => x.id === id) : null;

  document.getElementById("special-title").textContent = d ? "Edit day off" : "Add day off";
  specialDialog.querySelector(`input[name="d-type"][value="${d ? d.type : "vacation"}"]`).checked = true;
  dDate.value = d ? d.date : todayKey();
  dTo.value = "";
  dToField.hidden = !!d;        // "Until" only when adding (for several days at once)
  dNote.value = d ? (d.note || "") : "";
  dDelete.hidden = !d;
  specialDialog.showModal();
}

document.getElementById("add-special").addEventListener("click", () => openSpecialDialog());

document.getElementById("special-form").addEventListener("submit", e => {
  e.preventDefault();
  const data = loadData();
  const type = specialDialog.querySelector('input[name="d-type"]:checked').value;
  let addedCount = 1;
  const note = dNote.value.trim();

  if (editingSpecialId) {
    if (data.specialDays.some(x => x.date === dDate.value && x.id !== editingSpecialId)) {
      toast("That day already has a day off");
      return;
    }
    Object.assign(data.specialDays.find(x => x.id === editingSpecialId), { type, date: dDate.value, note });
  } else {
    const last = dTo.value && dTo.value > dDate.value ? dTo.value : dDate.value;
    let added = 0;
    for (let key = dDate.value; key <= last; key = addDays(key, 1)) {
      if (dTo.value && targetMinutes(data, key) === 0) continue;   // skip weekends in a range
      const existing = specialDayOn(data, key);
      if (existing) Object.assign(existing, { type, note });        // replace what was there
      else data.specialDays.push({ id: newId(), date: key, type, note });
      added++;
    }
    if (added === 0) { toast("No working days in that range"); return; }
    addedCount = added;
  }
  saveData(data);
  specialDialog.close();
  toast(addedCount > 1 ? `${addedCount} days added ✓` : "Saved ✓");
});

dDelete.addEventListener("click", () => {
  if (!confirm("Delete this day off?")) return;
  const data = loadData();
  data.specialDays = data.specialDays.filter(x => x.id !== editingSpecialId);
  saveData(data);
  specialDialog.close();
  toast("Deleted");
});

// ---------- Keep the list up to date ----------
document.addEventListener("datachange", renderEntries);
renderEntries();
