// =====================================================================
//  settings.js – target hours (schedules)
// =====================================================================
//
// A "schedule" = target hours for each weekday, valid from a certain date.
// When you change jobs, add a new schedule. Older days keep their old
// targets, so the overtime you already earned doesn't change.

const scheduleList = document.getElementById("schedule-list");
let openScheduleId = null;   // the card that's unfolded (closed by default to keep Settings short)

function renderSettings() {
  const data = loadData();
  const list = sortedSchedules(data).reverse();   // newest first
  const current = scheduleFor(data, todayKey());

  scheduleList.innerHTML = list.map((s, i) => {
    const isOldest = i === list.length - 1;
    const weekTotal = s.minutes.reduce((a, b) => a + b, 0);
    const title = isOldest ? "From the start" : "From " + fmtDate(s.validFrom);
    return `
      <details class="card schedule" data-id="${s.id}" ${s.id === openScheduleId ? "open" : ""}>
        <summary>
          <span>${title}${s.id === current.id ? ' <span class="badge">current</span>' : ""}</span>
          <span class="muted">${fmtMinutes(weekTotal)}/week</span>
        </summary>

        ${isOldest ? "" : `
          <label class="field">
            <span>Valid from</span>
            <input type="date" class="valid-from" value="${s.validFrom}">
          </label>`}

        <div class="hours-grid">
          ${WEEKDAYS.map((day, d) => `
            <label class="hour-row">
              <span>${day}</span>
              <input type="number" class="hours" data-day="${d}" inputmode="decimal"
                     min="0" max="24" step="0.25" value="${+(s.minutes[d] / 60).toFixed(2)}">
              <span class="muted">h</span>
            </label>`).join("")}
        </div>
        <p class="hint">Tip: 7.9 = 7h 54m · 7.5 = 7h 30m</p>

        <div class="card-actions">
          <button class="btn btn-primary save-schedule">Save</button>
          ${list.length > 1 ? `<button class="btn btn-danger delete-schedule">Delete</button>` : ""}
        </div>
      </details>`;
  }).join("");
}

// Does this schedule apply to any day before today that has entries?
function coversPastEntries(data, schedule) {
  const today = todayKey();
  const days = [...data.sessions.map(s => dateKey(s.start)), ...data.specialDays.map(s => s.date)];
  return days.some(key => key < today && scheduleFor(data, key).id === schedule.id);
}

// One click handler for all buttons inside the list
scheduleList.addEventListener("click", e => {
  const card = e.target.closest(".schedule");
  if (!card) return;
  const data = loadData();
  const schedule = data.schedules.find(s => s.id === card.dataset.id);

  if (e.target.classList.contains("save-schedule")) {
    // read the hour fields
    const newMinutes = schedule.minutes.slice();
    card.querySelectorAll(".hours").forEach(input => {
      let hours = parseFloat(String(input.value).replace(",", "."));
      if (isNaN(hours) || hours < 0) hours = 0;
      if (hours > 24) hours = 24;
      newMinutes[Number(input.dataset.day)] = Math.round(hours * 60);
    });

    // Changing hours of a schedule that already covers past days recalculates them -> ask first
    const hoursChanged = newMinutes.join() !== schedule.minutes.join();
    if (hoursChanged && coversPastEntries(data, schedule)) {
      const ok = confirm(
        "This schedule already applies to days you tracked, so their overtime will be recalculated " +
        "with the new hours.\n\nIf your hours change from a certain date on, tap Cancel and use " +
        "\"+ New schedule\" instead – then past days keep their old hours.\n\nChange past days anyway?"
      );
      if (!ok) return;
    }
    schedule.minutes = newMinutes;
    // read the date (not for the oldest schedule)
    const dateInput = card.querySelector(".valid-from");
    if (dateInput) {
      if (!dateInput.value) { toast("Pick a date"); return; }
      if (data.schedules.some(s => s.id !== schedule.id && s.validFrom === dateInput.value)) {
        toast("Another schedule already starts on that day");
        return;
      }
      schedule.validFrom = dateInput.value;
    }
    saveData(data);
    openScheduleId = null;
    // remember which card is unfolded
scheduleList.addEventListener("toggle", e => {
  if (e.target.open) openScheduleId = e.target.dataset.id;
  else if (openScheduleId === e.target.dataset.id) openScheduleId = null;
}, true);

renderSettings();
    renderToday();
    toast("Saved ✓");
  }

  if (e.target.classList.contains("delete-schedule")) {
    if (!confirm("Delete this schedule?")) return;
    data.schedules = data.schedules.filter(s => s.id !== schedule.id);
    saveData(data);
    // remember which card is unfolded
scheduleList.addEventListener("toggle", e => {
  if (e.target.open) openScheduleId = e.target.dataset.id;
  else if (openScheduleId === e.target.dataset.id) openScheduleId = null;
}, true);

renderSettings();
    renderToday();
    toast("Deleted");
  }
});

// "+ New schedule" -> starts today, copies the current hours
document.getElementById("add-schedule").addEventListener("click", () => {
  const data = loadData();
  const today = todayKey();
  if (data.schedules.some(s => s.validFrom === today)) {
    toast("There's already a schedule starting today");
    return;
  }
  const current = scheduleFor(data, today);
  const created = { id: newId(), validFrom: today, minutes: current.minutes.slice() };
  data.schedules.push(created);
  openScheduleId = created.id;
  saveData(data);
  // remember which card is unfolded
scheduleList.addEventListener("toggle", e => {
  if (e.target.open) openScheduleId = e.target.dataset.id;
  else if (openScheduleId === e.target.dataset.id) openScheduleId = null;
}, true);

renderSettings();
  toast("New schedule added – adjust it and tap Save");
});

// remember which card is unfolded
scheduleList.addEventListener("toggle", e => {
  if (e.target.open) openScheduleId = e.target.dataset.id;
  else if (openScheduleId === e.target.dataset.id) openScheduleId = null;
}, true);

renderSettings();
