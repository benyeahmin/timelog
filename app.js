// ---------- Storage ----------
// Every entry looks like: { start: <timestamp>, end: <timestamp or null> }
// end = null means "currently running".
const STORAGE_KEY = "timelog.entries";

function loadEntries() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
}

function saveEntries(entries) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

// ---------- Helpers ----------
function formatDuration(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function formatTime(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function isToday(ts) {
  return new Date(ts).toDateString() === new Date().toDateString();
}

function runningEntry(entries) {
  return entries.find(e => e.end === null);
}

// ---------- UI ----------
const toggleBtn = document.getElementById("toggle");
const timerEl = document.getElementById("timer");
const statusEl = document.getElementById("status");
const listEl = document.getElementById("entries");
const totalEl = document.getElementById("today-total");

function render() {
  const entries = loadEntries();
  const running = runningEntry(entries);

  // Button + timer
  if (running) {
    toggleBtn.textContent = "Stop";
    toggleBtn.classList.add("running");
    statusEl.textContent = "Working since " + formatTime(running.start);
    timerEl.textContent = formatDuration(Date.now() - running.start);
  } else {
    toggleBtn.textContent = "Start";
    toggleBtn.classList.remove("running");
    statusEl.textContent = "Not working";
    timerEl.textContent = "00:00:00";
  }

  // Today's entries + total
  const today = entries.filter(e => isToday(e.start));
  let totalMs = 0;
  listEl.innerHTML = "";
  for (const e of today.slice().reverse()) {
    const end = e.end ?? Date.now();
    totalMs += end - e.start;
    const li = document.createElement("li");
    li.innerHTML = `<span>${formatTime(e.start)} – ${e.end ? formatTime(e.end) : "now"}</span>
                    <span>${formatDuration(end - e.start).slice(0, 5)}</span>`;
    listEl.appendChild(li);
  }
  const h = Math.floor(totalMs / 3600000);
  const m = String(Math.floor((totalMs % 3600000) / 60000)).padStart(2, "0");
  totalEl.textContent = `${h}h ${m}m`;
}

toggleBtn.addEventListener("click", () => {
  const entries = loadEntries();
  const running = runningEntry(entries);
  if (running) {
    running.end = Date.now();
  } else {
    entries.push({ start: Date.now(), end: null });
  }
  saveEntries(entries);
  render();
});

render();
setInterval(render, 1000); // tick the timer every second

// ---------- Slide bar / swipeable screens ----------
const pager = document.querySelector(".pager");
const tabButtons = document.querySelectorAll(".tabs button");
const indicator = document.querySelector(".tab-indicator");
let currentScreen = 0;   // the app always opens on "Today"

// Tap a tab -> slide to that screen
tabButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    const i = Number(btn.dataset.index);
    pager.scrollTo({ left: i * pager.clientWidth, behavior: "smooth" });
  });
});

// While swiping -> move the white line along with your finger
pager.addEventListener("scroll", () => {
  const position = pager.scrollLeft / pager.clientWidth;   // e.g. 1.5 = halfway between screen 2 and 3
  indicator.style.transform = `translateX(${position * 100}%)`;

  const current = Math.round(position);
  tabButtons.forEach((btn, i) => btn.classList.toggle("active", i === current));
  currentScreen = current;
});

// Keep the same screen when the phone is rotated
window.addEventListener("resize", () => {
  pager.scrollLeft = currentScreen * pager.clientWidth;
});

// ---------- Offline support ----------
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js");
}

// When a new version of the app has been installed, reload once to use it.
if ("serviceWorker" in navigator) {
  const hadOldVersion = !!navigator.serviceWorker.controller; // false on the very first visit
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded || !hadOldVersion) return;
    reloaded = true;
    location.reload();
  });
}
