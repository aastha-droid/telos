/* =========================================================
   Telos — urms.js
   ---------------------------------------------------------
   Turns text copied from ULAB's URMS pages (or read from a
   screenshot) into Telos data. PURE functions, no DOM.

   - parseResultText(text):   the "Result" page
       -> past grades, semester-wise GPA, CGPA, credits,
          plus registered courses that have no grade yet
   - parseScheduleText(text): the "Class Schedule" page
       -> courses with section, days, times and rooms

   Works line by line, so it copes with both a copied table
   (tab-separated) and screenshot text (space-separated).
   The app always shows the result for checking before saving.
   ========================================================= */
(function (global) {
  'use strict';

  const GRADE = '(A\\+|A-|A|B\\+|B-|B|C\\+|C|D|F|W|I|S|AW)';
  const DAY_RE = '(SUN|MON|TUE|WED|THU|FRI|SAT)[A-Z]*';
  const TIME = '(\\d{1,2}[:.]\\d{2}\\s*[AP]\\.?M\\.?)';
  const DAYS = { SUN: 'Sun', MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat' };

  const lines = (text) => String(text || '').split(/\r?\n/).map((l) => l.replace(/[\t ]+/g, ' ').trim()).filter(Boolean);
  const code = (s) => String(s).toUpperCase().replace(/\s+/g, '');

  /** ULAB semester code -> name: "263" -> "Fall 2026 (263)". Last digit: 1 Spring, 2 Summer, 3 Fall. */
  function semesterName(c) {
    const m = /^(\d{2})([123])$/.exec(String(c).trim());
    if (!m) return String(c);
    return `${{ 1: 'Spring', 2: 'Summer', 3: 'Fall' }[m[2]]} 20${m[1]} (${c})`;
  }

  /** "2:20 PM" -> "14:20" */
  function to24(t) {
    const m = /(\d{1,2})[:.](\d{2})\s*([AP])/i.exec(t);
    if (!m) return '';
    let h = Number(m[1]) % 12;
    if (/p/i.test(m[3])) h += 12;
    return `${String(h).padStart(2, '0')}:${m[2]}`;
  }

  // ---------- Result page ----------

  function parseResultText(text) {
    const out = { cgpa: null, credits: null, semesters: [], courses: [] };
    const all = String(text || '');
    const cg = /CGPA\s*[:：]\s*(\d(?:\.\d+)?)/i.exec(all);
    if (cg) out.cgpa = Number(cg[1]);
    const cr = /Total\s+Credit\s+Hours\s+completed\s*[:：]?\s*(\d+(?:\.\d+)?)/i.exec(all);
    if (cr) out.credits = Number(cr[1]);

    const courseRe = new RegExp(`^(\\d{3})\\s+([A-Z]{2,4}\\s?\\d{3,4})\\s+(.+?)\\s+(\\d{1,2}\\.\\d)\\s*${GRADE}?(?:\\s.*)?$`, 'i');
    const semRe = /^(\d{3})\s+(\d{1,2}(?:\.\d)?)\s+(\d\.\d{2})\s+(\d\.\d{2})$/;

    for (const line of lines(text)) {
      const s = semRe.exec(line);
      if (s) {
        out.semesters.push({ code: s[1], credits: Number(s[2]), gpa: Number(s[3]), cgpa: Number(s[4]) });
        continue;
      }
      const c = courseRe.exec(line);
      if (c) {
        let title = c[3].trim();
        let type = '';
        const t = /\s+(GED Elective.*|GED|CORE)$/i.exec(title);
        if (t) { type = t[1]; title = title.slice(0, t.index).trim(); }
        out.courses.push({
          sem: c[1],
          code: code(c[2]),
          title,
          type,
          credits: Number(c[4]),
          grade: c[5] ? c[5].toUpperCase() : ''
        });
      }
    }
    return out;
  }

  /**
   * Group a parsed result into Telos past semesters (graded) and
   * registered semesters (no grades yet).
   */
  function resultToTelos(res) {
    const bySem = {};
    res.courses.forEach((c) => { (bySem[c.sem] = bySem[c.sem] || []).push(c); });
    const past = [];
    const registered = [];
    Object.keys(bySem).sort().forEach((sem) => {
      const list = bySem[sem];
      const graded = list.some((c) => c.grade);
      const summary = res.semesters.find((s) => s.code === sem);
      if (graded) {
        past.push({
          name: sem,
          credits: summary ? summary.credits : null,
          gpa: summary ? summary.gpa : null,
          courses: list.filter((c) => c.grade).map((c) => ({ code: c.code, title: c.title, grade: c.grade, credits: c.credits }))
        });
      } else {
        registered.push({ code: sem, name: semesterName(sem), courses: list.map((c) => ({ code: c.code, title: c.title, credits: c.credits })) });
      }
    });
    return { past, registered, cgpa: res.cgpa, credits: res.credits };
  }

  // ---------- Schedule page ----------

  function parseScheduleText(text) {
    const out = { semester: '', courses: [] };
    const sm = /Semester\s*[:：]\s*(\d{3})/i.exec(String(text || ''));
    if (sm) out.semester = sm[1];

    const full = new RegExp(`^([A-Z]{2,4}\\s?\\d{4})\\s+(.+?)\\s+(\\d{1,2})\\s+${DAY_RE}\\s+${TIME}\\s*[-–]\\s*${TIME}\\s+([A-Z]{2}\\s?\\d{3})`, 'i');
    const cont = new RegExp(`^${DAY_RE}\\s+${TIME}\\s*[-–]\\s*${TIME}\\s+([A-Z]{2}\\s?\\d{3})`, 'i');
    let last = null;

    for (const line of lines(text)) {
      const f = full.exec(line);
      if (f) {
        last = {
          code: code(f[1]),
          title: f[2].trim(),
          section: String(Number(f[3])),
          schedule: [{ day: DAYS[f[4].toUpperCase()], start: to24(f[5]), end: to24(f[6]), room: code(f[7]) }]
        };
        out.courses.push(last);
        continue;
      }
      const c = cont.exec(line);
      if (c && last) last.schedule.push({ day: DAYS[c[1].toUpperCase()], start: to24(c[2]), end: to24(c[3]), room: code(c[4]) });
    }
    return out;
  }

  global.TelosURMS = { semesterName, to24, parseResultText, resultToTelos, parseScheduleText };
})(typeof window !== 'undefined' ? window : globalThis);
