// =====================================================================
//  export.js – CSV, PDF timesheet, backup / restore
// =====================================================================

const exportDialog = document.getElementById("export-dialog");
const exFrom = document.getElementById("ex-from");
const exTo = document.getElementById("ex-to");
const exName = document.getElementById("ex-name");
const exNameField = document.getElementById("ex-name-field");
const exHint = document.getElementById("ex-hint");
let exportFormat = "csv";   // "csv" | "pdf"

// ---------- Helpers ----------

// 474 -> "7:54", with signed=true -> "+7:54" / "-7:54"
function fmtHM(min, signed = false) {
  const abs = Math.round(Math.abs(min));
  const sign = abs !== 0 && min < 0 ? "-" : (signed ? "+" : "");
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

// "2026-12-07" -> "07.12.2026"
function fmtDE(key) {
  const [y, m, d] = key.split("-");
  return `${d}.${m}.${y}`;
}

function lastKnownDay(data) {
  const days = [...data.sessions.map(s => dateKey(s.start)), ...data.specialDays.map(s => s.date), ...data.homeOffice].sort();
  const last = days[days.length - 1];
  return last && last > todayKey() ? last : todayKey();
}

// One row per day in the period (only days that matter: worked, day off or a working day)
function timesheetRows(data, fromKey, toKey) {
  const first = firstTrackedDay(data);
  const today = todayKey();
  const rows = [];
  if (!first) return rows;

  for (let key = fromKey < first ? first : fromKey; key <= toKey; key = addDays(key, 1)) {
    const info = dayInfo(data, key);
    const special = specialDayOn(data, key);
    const target = effectiveTarget(data, key);
    if (!info.sessions.length && !special && !isHomeOffice(data, key) && target === 0) continue; // empty weekend

    const kind = dayKind(data, key, info.work);
    rows.push({
      key,
      weekday: WEEKDAYS[weekdayIndex(key)],
      type: kind ? DAY_KINDS[kind].label : (key >= today ? "" : "No entry"),
      start: info.firstStart ? fmtClock(info.firstStart) : "",
      end: info.running ? "running" : (info.lastEnd ? fmtClock(info.lastEnd) : ""),
      brk: info.brk,
      work: info.work,
      target,
      diff: key < today ? info.work - target : null,   // only finished days count
      note: [special?.note, ...info.sessions.map(s => s.note)].filter(Boolean).join(" / ")
    });
  }
  return rows;
}

function totalsOf(rows) {
  return {
    work: rows.reduce((a, r) => a + r.work, 0),
    target: rows.reduce((a, r) => a + r.target, 0),
    diff: rows.reduce((a, r) => a + (r.diff ?? 0), 0),
    brk: rows.reduce((a, r) => a + r.brk, 0)
  };
}

// Save a file to the phone (Downloads) – or open the share menu
async function deliverFile(blob, filename, share) {
  if (share) {
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        return;
      } catch (err) {
        if (err.name === "AbortError") return;   // you closed the share menu
      }
    }
    toast("Sharing isn't available here – saving instead");
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast(`Saved: ${filename}`);
}

// ---------- The "which period?" pop-up ----------

function setRange(range) {
  const data = loadData();
  const today = todayKey();
  const month = today.slice(0, 7);
  if (range === "thisMonth") {
    exFrom.value = month + "-01";
    exTo.value = monthRange(month)[1];
  } else if (range === "lastMonth") {
    const last = shiftMonth(month, -1);
    [exFrom.value, exTo.value] = monthRange(last);
  } else if (range === "thisYear") {
    exFrom.value = today.slice(0, 4) + "-01-01";
    exTo.value = today.slice(0, 4) + "-12-31";
  } else if (range === "all") {
    exFrom.value = firstTrackedDay(data) || today;
    exTo.value = lastKnownDay(data);
  }
  document.querySelectorAll(".quick-ranges button").forEach(b => b.classList.toggle("active", b.dataset.range === range));
  updateExportHint();
}

function updateExportHint() {
  if (!exFrom.value || !exTo.value || exFrom.value > exTo.value) {
    exHint.textContent = "Pick a start and end date.";
    return;
  }
  const rows = timesheetRows(loadData(), exFrom.value, exTo.value);
  const t = totalsOf(rows);
  exHint.textContent = rows.length
    ? `${rows.length} days · Work ${fmtMinutes(t.work)} · Overtime ${fmtMinutes(t.diff, true)}`
    : "No entries in this period.";
}

function openExportDialog(format) {
  exportFormat = format;
  document.getElementById("export-title").textContent = format === "pdf" ? "🧾 PDF timesheet" : "📄 Export CSV";
  exNameField.hidden = format !== "pdf";
  exName.value = localStorage.getItem("timelog.name") || "";
  setRange("thisMonth");
  exportDialog.showModal();
}

document.querySelectorAll(".quick-ranges button").forEach(btn =>
  btn.addEventListener("click", () => setRange(btn.dataset.range)));

[exFrom, exTo].forEach(input => input.addEventListener("change", () => {
  document.querySelectorAll(".quick-ranges button").forEach(b => b.classList.remove("active"));
  updateExportHint();
}));

document.getElementById("export-csv").addEventListener("click", () => openExportDialog("csv"));
document.getElementById("export-pdf").addEventListener("click", () => openExportDialog("pdf"));

document.querySelectorAll("#export-form [data-deliver]").forEach(btn => {
  btn.addEventListener("click", async () => {
    if (!exFrom.value || !exTo.value || exFrom.value > exTo.value) { toast("Pick a valid period"); return; }
    const share = btn.dataset.deliver === "share";
    localStorage.setItem("timelog.name", exName.value.trim());
    btn.disabled = true;
    try {
      if (exportFormat === "csv") await exportCSV(exFrom.value, exTo.value, share);
      else await exportPDF(exFrom.value, exTo.value, share);
      exportDialog.close();
    } catch (err) {
      console.error(err);
      toast("Export failed: " + err.message);
    } finally {
      btn.disabled = false;
    }
  });
});

// ---------- CSV (opens in Excel / Google Sheets) ----------
// German Excel expects ";" between columns and "," as decimal separator.

async function exportCSV(fromKey, toKey, share) {
  const data = loadData();
  const rows = timesheetRows(data, fromKey, toKey);
  const cell = v => {
    const s = String(v ?? "");
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const decimal = min => (min / 60).toFixed(2).replace(".", ",");

  const lines = [
    ["Date", "Weekday", "Type", "Start", "End", "Break", "Work", "Work (hours)", "Target", "Difference", "Note"].join(";"),
    ...rows.map(r => [
      fmtDE(r.key), r.weekday, r.type, r.start, r.end,
      fmtHM(r.brk), fmtHM(r.work), decimal(r.work), fmtHM(r.target),
      r.diff === null ? "" : fmtHM(r.diff, true), r.note
    ].map(cell).join(";"))
  ];
  const t = totalsOf(rows);
  lines.push(["Total", "", "", "", "", fmtHM(t.brk), fmtHM(t.work), decimal(t.work), fmtHM(t.target), fmtHM(t.diff, true), ""].join(";"));

  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  await deliverFile(blob, `timelog_${fromKey}_to_${toKey}.csv`, share);
}

// ---------- PDF timesheet ----------

// The PDF library is big, so it's only loaded the first time you make a PDF
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("couldn't load " + src));
    document.head.appendChild(s);
  });
}

async function loadPdfLibrary() {
  if (!window.jspdf) {
    await loadScript("lib/jspdf.umd.min.js");
    await loadScript("lib/jspdf.plugin.autotable.min.js");
  }
  return window.jspdf.jsPDF;
}

async function exportPDF(fromKey, toKey, share) {
  const jsPDF = await loadPdfLibrary();
  const data = loadData();
  const rows = timesheetRows(data, fromKey, toKey);
  const t = totalsOf(rows);
  const name = exName.value.trim();

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setFontSize(18);
  doc.text("Timesheet", 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(90);
  const header = [name, `${fmtDE(fromKey)} - ${fmtDE(toKey)}`].filter(Boolean).join("   |   ");
  doc.text(header, 14, 25);

  const kindColors = {
    "Vacation": [218, 251, 225], "Sick": [255, 235, 233], "Public holiday": [255, 248, 197], "Home office": [251, 239, 255]
  };

  doc.autoTable({
    startY: 30,
    head: [["Date", "Day", "Type", "Start", "End", "Break", "Work", "Target", "+/-", "Note"]],
    body: rows.map(r => [
      fmtDE(r.key), r.weekday, r.type, r.start, r.end,
      r.brk ? fmtHM(r.brk) : "", r.work ? fmtHM(r.work) : "", fmtHM(r.target),
      r.diff === null ? "" : fmtHM(r.diff, true), r.note
    ]),
    foot: [["Total", "", "", "", "", fmtHM(t.brk), fmtHM(t.work), fmtHM(t.target), fmtHM(t.diff, true), ""]],
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [31, 111, 235] },
    footStyles: { fillColor: [230, 234, 239], textColor: 20, fontStyle: "bold" },
    columnStyles: { 9: { cellWidth: 40 } },
    didParseCell: cell => {
      if (cell.section !== "body") return;
      const color = kindColors[rows[cell.row.index].type];
      if (color) cell.cell.styles.fillColor = color;
      if (cell.column.index === 8 && typeof cell.cell.raw === "string") {
        if (cell.cell.raw.startsWith("+") && cell.cell.raw !== "+0:00") cell.cell.styles.textColor = [26, 127, 55];
        if (cell.cell.raw.startsWith("-")) cell.cell.styles.textColor = [207, 34, 46];
      }
    }
  });

  // Summary under the table
  const count = type => rows.filter(r => r.type === type).length;
  let y = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(10);
  doc.setTextColor(30);
  const summary = [
    `Work: ${fmtHM(t.work)} h     Target: ${fmtHM(t.target)} h     Overtime: ${fmtHM(t.diff, true)} h`,
    `Office days: ${count("Office")}   Home office: ${count("Home office")}   Vacation: ${count("Vacation")}   ` +
    `Sick: ${count("Sick")}   Public holidays: ${count("Public holiday")}`,
    `Breaks: 30 min after 6 h of work, 15 min more after 9 h.   Created ${fmtDE(todayKey())} with TimeLog.`
  ];
  for (const line of summary) {
    if (y > 285) { doc.addPage(); y = 20; }
    doc.text(line, 14, y);
    y += 6;
  }

  const blob = doc.output("blob");
  await deliverFile(blob, `timesheet_${fromKey}_to_${toKey}.pdf`, share);
}

// ---------- Backup / restore ----------

document.getElementById("backup-save").addEventListener("click", () => backup(false));
document.getElementById("backup-share").addEventListener("click", () => backup(true));

async function backup(share) {
  const data = loadData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  await deliverFile(blob, `timelog-backup_${todayKey()}.json`, share);
  localStorage.setItem("timelog.lastBackup", todayKey());
  renderBackupInfo();
}

const restoreInput = document.getElementById("restore-file");
document.getElementById("backup-restore").addEventListener("click", () => restoreInput.click());

restoreInput.addEventListener("change", async () => {
  const file = restoreInput.files[0];
  restoreInput.value = "";
  if (!file) return;
  try {
    const backupData = JSON.parse(await file.text());
    if (!Array.isArray(backupData.sessions) || !Array.isArray(backupData.schedules) || !backupData.schedules.length) {
      throw new Error("not a TimeLog backup");
    }
    backupData.specialDays = backupData.specialDays || [];
    const ok = confirm(
      `Restore this backup?\n\n${backupData.sessions.length} work sessions, ${backupData.specialDays.length} days off.\n\n` +
      "Everything currently in the app will be REPLACED. (Tip: make a backup first.)"
    );
    if (!ok) return;
    localStorage.setItem(DATA_KEY, JSON.stringify(backupData));
    saveData(loadData());            // upgrades old backups + refreshes all screens
    renderSettings();
    toast("Backup restored ✓");
  } catch (err) {
    toast("Couldn't read that file: " + err.message);
  }
});

function renderBackupInfo() {
  const last = localStorage.getItem("timelog.lastBackup");
  document.getElementById("backup-info").textContent = last
    ? `Last backup: ${fmtDate(last)}`
    : "No backup yet. Your data only lives on this phone – make one now and then.";
}
renderBackupInfo();
