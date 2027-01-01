// The monthly complaints report (IT Rules 2021, rule 18(3)). One line a month, typed by the owner under Site:
// 2026-12, received, decided, action taken (optional). Used by the site builder and checked by the panel before saving.
const LINE = /^(\d{4}-(?:0[1-9]|1[0-2]))\s*,\s*(\d{1,5})\s*,\s*(\d{1,5})\s*(?:,\s*(.*))?$/;
export function readReport(text) {
  const months = new Map(), bad = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(LINE);
    if (!m || months.has(m[1])) bad.push(line); else months.set(m[1], { month: m[1], received: Number(m[2]), decided: Number(m[3]), action: (m[4] || '').trim() });
  }
  return { months: [...months.values()].sort((a, b) => b.month.localeCompare(a.month)), bad };
}
