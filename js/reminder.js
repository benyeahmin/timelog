// =====================================================================
//  reminder.js – "Did you forget to stop?"
// =====================================================================
//
// 1) At 5 pm on a working day (Mon–Fri with a target, not vacation /
//    sick / holiday) – if you're still clocked in, the app asks you.
//    Note: a web app can only do this while it's open or was used recently.
//    If it was fully closed, you get asked as soon as you open it again.
// 2) If a session is still running from an earlier day, the app asks
//    when you actually stopped.

const REMINDER_HOUR = 17;   // 5 pm

const reminderDialog = document.getElementById("reminder-dialog");
const forgotDialog = document.getElementById("forgot-dialog");
const forgotTime = document.getElementById("forgot-time");

function reminderEnabled() {
  return localStorage.getItem("timelog.reminder") !== "off";
}

function isWorkingDay(data, key) {
  return targetMinutes(data, key) > 0 && !specialDayOn(data, key);
}

function reminderTime(key) {
  const d = keyToDate(key);
  d.setHours(REMINDER_HOUR, 0, 0, 0);
  return d.getTime();
}

function checkReminders() {
  if (document.querySelector("dialog[open]")) return;   // don't interrupt another pop-up
  const data = loadData();
  const running = runningSession(data);
  if (!running) return;
  const today = todayKey();
  const startKey = dateKey(running.start);

  // --- Forgotten from an earlier day ---
  if (startKey < today) {
    if (sessionStorage.getItem("timelog.forgotAsked") === running.id) return;
    document.getElementById("forgot-text").textContent =
      `You're still clocked in since ${fmtDate(startKey)}, ${fmtClock(running.start)}. When did you stop working that day?`;
    const suggestion = Math.max(reminderTime(startKey), running.start + 60 * 60000);
    forgotTime.value = timeValue(suggestion);
    forgotDialog.showModal();
    return;
  }

  // --- 5 pm on a working day ---
  if (!reminderEnabled()) return;
  if (!isWorkingDay(data, today)) return;
  if (Date.now() < reminderTime(today)) return;
  if (localStorage.getItem("timelog.remindedOn") === today) return;
  localStorage.setItem("timelog.remindedOn", today);

  document.getElementById("stop-at-5").hidden = running.start >= reminderTime(today);
  reminderDialog.showModal();
  showSystemNotification();
}

// Phone notification (only works while the app is open / in the background)
async function showSystemNotification() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification("TimeLog – it's 5 pm", {
      body: "You're still clocked in. Did you forget to stop?",
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png",
      tag: "timelog-5pm",
      vibrate: [200, 100, 200]
    });
  } catch (err) {
    console.warn(err);
  }
}

function stopRunning(endTimestamp) {
  const data = loadData();
  const running = runningSession(data);
  if (!running) return;
  running.end = Math.max(endTimestamp, running.start + 60000);
  saveData(data);
}

// --- 5 pm pop-up buttons ---
document.getElementById("stop-now").addEventListener("click", () => {
  stopRunning(Date.now());
  reminderDialog.close();
  toast("Stopped ✓");
});
document.getElementById("stop-at-5").addEventListener("click", () => {
  stopRunning(reminderTime(todayKey()));
  reminderDialog.close();
  toast("Stopped at 17:00 ✓");
});
document.getElementById("still-working").addEventListener("click", () => reminderDialog.close());

// --- "Forgot to stop" pop-up buttons ---
document.getElementById("forgot-save").addEventListener("click", () => {
  const data = loadData();
  const running = runningSession(data);
  if (!running || !forgotTime.value) return;
  let end = toTimestamp(dateKey(running.start), forgotTime.value);
  if (end <= running.start) end += 24 * 60 * 60000;   // after midnight
  stopRunning(end);
  forgotDialog.close();
  toast("Fixed ✓");
});
document.getElementById("forgot-dismiss").addEventListener("click", () => {
  const running = runningSession(loadData());
  if (running) sessionStorage.setItem("timelog.forgotAsked", running.id);
  forgotDialog.close();
});

// --- Settings: reminder on/off + allow notifications ---
const reminderToggle = document.getElementById("reminder-toggle");
const notifyBtn = document.getElementById("notify-permission");

function renderReminderSettings() {
  reminderToggle.checked = reminderEnabled();
  if (!("Notification" in window)) {
    notifyBtn.hidden = true;
  } else if (Notification.permission === "granted") {
    notifyBtn.textContent = "🔔 Notifications allowed";
    notifyBtn.disabled = true;
  } else if (Notification.permission === "denied") {
    notifyBtn.textContent = "🔕 Notifications blocked (allow them in Android settings)";
    notifyBtn.disabled = true;
  }
}

reminderToggle.addEventListener("change", () => {
  localStorage.setItem("timelog.reminder", reminderToggle.checked ? "on" : "off");
  toast(reminderToggle.checked ? "5 pm reminder on" : "5 pm reminder off");
});

notifyBtn.addEventListener("click", async () => {
  const result = await Notification.requestPermission();
  renderReminderSettings();
  if (result === "granted") toast("Notifications allowed ✓");
});

renderReminderSettings();

// Check when the app opens, when you come back to it, and every minute
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkReminders();
});
setTimeout(checkReminders, 800);
setInterval(checkReminders, 60000);
