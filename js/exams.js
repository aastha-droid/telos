/* =========================================================
   Telos — exams.js
   ---------------------------------------------------------
   Reads ULAB's exam-schedule spreadsheet and works out a
   student's exam routine. PURE functions only (no DOM), so
   they can be tested in test.html.

   The sheet is a timetable grid:
     Day / Time | 8:00 am - 10:00 am | 10:15 am - 12:15 pm | ...
     Tuesday    | STA 2101 / 0542-014-2101 - 2 - PB 205 - ASR | ...
     15/12/2026 | ...
   Each cell = course code(s) - section - room - faculty initials.
   After the grid there is a "Faculty Members" list
   ("ASR - Atanu Shuvam Roy") used to show full names.

   The app turns the .xlsx into `rows` (an array of rows, each an
   array of cell strings) with the SheetJS library, then calls
   parseExamSheet(rows).
   ========================================================= */
(function (global) {
  'use strict';

  const ROOM_RE = /\b(P[A-D])\s*-?\s*(\d{3})\b/i;              // PA 201, PB204, PC 206 ...
  const CODE_RE = /\b([A-Z]{2,4})\s*(\d{3,5})\b/g;             // STA 2101, MSJ 11374, GEF2101
  const ISCED_RE = /\b\d{4}\s*-\s*\d{3}\s*-+\s*(\d{4}L?)(?![\dA-Z])/i; // 0613-014-1203 -> 1203
  const TIME_RE = /(\d{1,2})[:.](\d{2})\s*(am|pm)/gi;
  const DATE_RE = /(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/;

  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

  /** "CSE 2203" / "cse2203" -> "CSE2203" */
  function normCode(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  /** "01" -> "1", " 4l " -> "4L" */
  function normSection(s) {
    const t = String(s ?? '').toUpperCase().replace(/\s+/g, '');
    const m = /^0*(\d+)(L?)$/.exec(t);
    return m ? m[1] + m[2] : t;
  }

  /** "3:15 pm" -> "15:15" */
  function to24(h, m, ap) {
    let hh = Number(h) % 12;
    if (/pm/i.test(ap)) hh += 12;
    return `${String(hh).padStart(2, '0')}:${m}`;
  }

  /** "8:00 am - 10:00 am" -> { start: "08:00", end: "10:00" } */
  function parseSlot(text) {
    const times = [];
    let m;
    TIME_RE.lastIndex = 0;
    while ((m = TIME_RE.exec(String(text))) !== null) times.push(to24(m[1], m[2], m[3]));
    return times.length >= 2 ? { start: times[0], end: times[1] } : null;
  }

  /** "Tuesday 15/12/2026" -> "2026-12-15" (the sheet writes day/month/year) */
  function parseDate(text) {
    const m = DATE_RE.exec(String(text));
    if (!m) return null;
    return `${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
  }

  /**
   * One grid cell -> { codes, section, room, faculty, note } or null.
   * Copes with the sheet's quirks: missing spaces ("-2-PA 408"),
   * only the new code ("CSE / 0613-014-1203"), lab sections ("4L"),
   * and notes ("(for SSE)", "( PB 106)").
   */
  function parseCell(raw) {
    const text = clean(raw);
    if (!text) return null;
    const room = ROOM_RE.exec(text);
    if (!room) return null;

    const before = text.slice(0, room.index).replace(/[\s-]+$/, '');
    const after = text.slice(room.index + room[0].length);

    // section = the last number (optionally with L) before the room
    const sec = /(?:^|[\s-])(\d{1,2}L?)$/i.exec(before);
    if (!sec) return null;
    const coursePart = before.slice(0, sec.index);

    // course codes written with letters
    const codes = [];
    let m;
    CODE_RE.lastIndex = 0;
    while ((m = CODE_RE.exec(coursePart.toUpperCase())) !== null) codes.push(m[1] + m[2]);
    // only a prefix + new-style code, e.g. "CSE / 0613-014-1203" -> CSE1203
    if (!codes.length) {
      const prefix = /^\s*([A-Z]{2,4})\s*\//i.exec(coursePart);
      const isced = ISCED_RE.exec(coursePart);
      if (prefix && isced) codes.push(prefix[1].toUpperCase() + isced[1].toUpperCase());
    }
    if (!codes.length) return null;

    const fac = /^[\s-]*([A-Za-z][A-Za-z.]*)/.exec(after.replace(/\([^)]*\)/g, ' '));
    const notes = (text.match(/\(([^)]*)\)/g) || []).map((n) => clean(n.slice(1, -1))).filter(Boolean);
    return {
      codes: [...new Set(codes)],
      section: normSection(sec[1]),
      room: `${room[1].toUpperCase()} ${room[2]}`,
      faculty: fac ? fac[1] : '',
      note: notes.join('; ')
    };
  }

  /**
   * Whole sheet -> { title, kind, semester, exams: [...], faculty: {initials: name} }
   * Each exam: { code, codes, section, date, start, end, room, faculty, facultyName, note }
   */
  function parseExamSheet(rows) {
    const out = { title: '', kind: 'final', semester: '', updated: '', exams: [], faculty: {} };
    let slots = [];
    let date = null;
    let inFaculty = false;

    for (const row of rows || []) {
      const cells = (row || []).map(clean);
      const first = cells[0] || '';
      const joined = cells.join(' ');

      if (!out.title) {
        const t = /(mid[\s-]*term|final)\s+exam[^]*?\b(spring|summer|fall)\s+(\d{4})/i.exec(joined);
        if (t) {
          out.title = clean(joined);
          out.kind = /mid/i.test(t[1]) ? 'mid' : 'final';
          out.semester = `${t[2][0].toUpperCase()}${t[2].slice(1).toLowerCase()} ${t[3]}`;
        }
      }
      const up = /updated\s+on\s+(.+)/i.exec(joined);
      if (up) out.updated = 'Updated ' + clean(up[1]);
      if (/faculty\s+members/i.test(first)) { inFaculty = true; continue; }

      if (inFaculty) {
        // "AsFK - Ashraful Kadir" in any column
        cells.forEach((c) => {
          const f = /^([A-Za-z][A-Za-z.]*)\s*-\s*(.+)$/.exec(c);
          if (f) out.faculty[f[1].toLowerCase()] = clean(f[2]);
        });
        continue;
      }

      // header row with the time slots
      if (/day\s*\/?\s*time/i.test(first)) {
        slots = cells.map((c, i) => (i === 0 ? null : parseSlot(c)));
        continue;
      }
      // a new day starts when column A has a date
      const d = parseDate(first);
      if (d) date = d;
      if (!date || !slots.length) continue;

      for (let i = 1; i < cells.length; i++) {
        const slot = slots[i];
        if (!slot) continue;
        const cell = parseCell(cells[i]);
        if (!cell) continue;
        out.exams.push({
          code: cell.codes[0],
          codes: cell.codes,
          section: cell.section,
          date,
          start: slot.start,
          end: slot.end,
          room: cell.room,
          faculty: cell.faculty,
          facultyName: '',
          note: cell.note
        });
      }
    }
    out.exams.forEach((e) => { e.facultyName = out.faculty[e.faculty.toLowerCase()] || ''; });
    return out;
  }

  /** All sheet exams for a course code (any of its codes), optionally one section. */
  function findExams(sheetExams, code, section) {
    const c = normCode(code);
    const s = section ? normSection(section) : null;
    return (sheetExams || []).filter((e) => e.codes.some((x) => normCode(x) === c) && (!s || e.section === s));
  }

  // ---------- the routine: order, gaps, clashes ----------

  const toDate = (date, time) => new Date(`${date}T${time || '00:00'}`);

  /** Midnights between two moments, i.e. how many nights you get to sleep in between. */
  function nightsBetween(a, b) {
    const da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const db = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((db - da) / 864e5);
  }

  /** 1020 minutes -> "17 h", 45 -> "45 min", 1455 -> "1 day 0 h" */
  function fmtGap(minutes) {
    const m = Math.round(Math.abs(minutes));
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h < 48) return r ? `${h} h ${r} min` : `${h} h`;
    const d = Math.floor(h / 24);
    return `${d} day${d > 1 ? 's' : ''} ${h % 24} h`;
  }

  /**
   * items: [{ date, start, end, ...anything }] (items without a date are ignored)
   * now:   Date
   * Returns { items (sorted, each with startAt/endAt/gapBefore), clashes, tightest, first, last }
   * gapBefore: { minutes, nights, level: 'clash'|'tight'|'sameday'|'ok', text }
   */
  function buildRoutine(items, now) {
    const list = (items || [])
      .filter((x) => x.date)
      .map((x) => Object.assign({}, x, { startAt: toDate(x.date, x.start), endAt: toDate(x.date, x.end || x.start) }))
      .sort((a, b) => a.startAt - b.startAt);

    let tightest = null;
    let clashes = 0;
    list.forEach((x, i) => {
      if (i === 0) {
        const mins = (x.startAt - now) / 60000;
        x.gapBefore = { minutes: mins, nights: nightsBetween(now, x.startAt), level: 'first', text: mins > 0 ? `${fmtGap(mins)} from now` : 'already started' };
        return;
      }
      const prev = list[i - 1];
      const mins = (x.startAt - prev.endAt) / 60000;
      const nights = nightsBetween(prev.endAt, x.startAt);
      let level;
      let text;
      if (mins < 0) { level = 'clash'; text = 'Clash: overlaps the previous exam'; clashes++; }
      else if (mins < 120) { level = 'tight'; text = `${fmtGap(mins)} gap · back-to-back`; }
      else if (nights === 0) { level = 'sameday'; text = `${fmtGap(mins)} gap · same day`; }
      else { level = 'ok'; text = `${fmtGap(mins)} gap · ${nights === 1 ? 'one night' : nights + ' nights'} to prepare`; }
      x.gapBefore = { minutes: mins, nights, level, text };
      if (!tightest || mins < tightest.minutes) tightest = { minutes: mins, text: mins < 0 ? 'clash' : fmtGap(mins) };
    });

    return {
      items: list,
      clashes,
      tightest,
      first: list[0] || null,
      last: list[list.length - 1] || null
    };
  }

  /** Build an .ics calendar file (floating local times) for the routine. */
  function toICS(items, label) {
    const stamp = (d, t) => d.replace(/-/g, '') + 'T' + (t || '00:00').replace(':', '') + '00';
    const esc = (s) => String(s || '').replace(/[,;\\]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Telos//Exam routine//EN', 'CALSCALE:GREGORIAN'];
    (items || []).filter((x) => x.date).forEach((x, i) => {
      lines.push('BEGIN:VEVENT',
        `UID:telos-${x.date}-${x.start}-${i}@telos`,
        `DTSTAMP:${stamp(x.date, x.start)}`,
        `DTSTART:${stamp(x.date, x.start)}`,
        `DTEND:${stamp(x.date, x.end || x.start)}`,
        `SUMMARY:${esc(`${x.code} ${label || 'exam'}${x.title ? ' · ' + x.title : ''}`)}`,
        `LOCATION:${esc(x.room)}`,
        `DESCRIPTION:${esc(`Section ${x.section || '-'}${x.facultyName ? ' · ' + x.facultyName : ''}`)}`,
        'BEGIN:VALARM', 'TRIGGER:-PT12H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(x.code + ' exam tomorrow')}`, 'END:VALARM',
        'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  global.TelosExams = {
    normCode, normSection, parseSlot, parseDate, parseCell, parseExamSheet, findExams,
    nightsBetween, fmtGap, buildRoutine, toICS
  };
})(typeof window !== 'undefined' ? window : globalThis);
