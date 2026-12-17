/* =========================================================
   Telos — data.js
   ---------------------------------------------------------
   - Templates for assessment components
   - Factory functions that build new courses / components / items
   - An EMPTY starting state, plus optional demo data
     (loaded only when someone presses "Try demo data")
   - Saving to and loading from localStorage, plus JSON import
   No DOM code here.
   ========================================================= */
(function (global) {
  'use strict';
  const M = global.TelosMath;

  const STORAGE_KEY = 'telos.v1';

  /** Short random id, good enough for a local app. */
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

  // [component name, weight, expected number of items]
  const TEMPLATES = {
    A: { label: 'A', parts: [['Midterm', 25, 1], ['Final', 40, 1], ['Participation', 5, 1], ['Quiz', 10, 4], ['Project & Viva', 20, 1]] },
    B: { label: 'B', parts: [['Midterm', 25, 1], ['Final', 40, 1], ['Participation', 5, 1], ['Assignments/Projects', 15, 2], ['Quizzes', 15, 4]] },
    C: { label: 'C', parts: [['Midterm', 25, 1], ['Project', 25, 1], ['Quizzes', 10, 4], ['Final', 40, 1]] },
    blank: { label: 'Blank', parts: [] }
  };

  // ---------- factories ----------

  /** "Quizzes" -> "Quiz", "Assignments/Projects" -> "Assignment" (for item names). */
  function singular(name) {
    const first = String(name).split('/')[0].trim();
    return first.replace(/zes$/i, 'z').replace(/s$/i, '');
  }

  function makeItem(name, outOf) {
    // obtained = null means "not taken yet"
    return { id: uid(), name, date: '', obtained: null, outOf: outOf ?? 10, assume: null };
  }

  function makeComponent(name, weight, expected) {
    expected = expected || 1;
    const items = [];
    for (let i = 1; i <= expected; i++) {
      // a single exam is usually marked out of its weight (Midterm out of 25)
      items.push(makeItem(expected > 1 ? `${singular(name)} ${i}` : name, expected > 1 ? 10 : weight));
    }
    return { id: uid(), name, weight, expected, bestN: null, items };
  }

  const blankExam = () => ({ date: '', start: '', end: '', room: '', done: false });

  /** Replace a course's components with a template. */
  function applyTemplate(course, key) {
    const t = TEMPLATES[key] || TEMPLATES.blank;
    course.components = t.parts.map((p) => makeComponent(p[0], p[1], p[2]));
    return course;
  }

  function makeCourse(fields, templateKey) {
    const c = Object.assign({
      id: uid(),
      code: '',
      name: 'New course',
      section: '',
      instructor: '',
      credits: 3,
      status: '',                                   // '' = graded, or W / I / S / AW
      goal: { type: 'letter', letter: 'A-' },       // or { type: 'percent', value: 82 }
      scale: M.cloneScale(),
      components: [],
      schedule: [],                                 // [{ day: 'Mon', start: '13:40', end: '15:00', room: 'PD208' }]
      exams: { mid: blankExam(), final: blankExam() },
      whatIf: { mid: '', scenarios: '' }
    }, fields || {});
    if (templateKey) applyTemplate(c, templateKey);
    return c;
  }

  function makeSemester(name) {
    return { id: uid(), name: name || 'New semester', finalsDone: false, movedToHistory: false, courses: [] };
  }

  // ---------- demo data ----------
  // A real ULAB transcript, shown as "Demo student". Marks in the
  // current semester are SAMPLE marks so people can see how it works.

  // name, credits, GPA, "CODE GRADE CREDITS, ..."
  const PAST = [
    ['243', 8.0, 3.29, 'CSE1102 B- 1, GEF1101 A 3, MAT1101 C+ 3, PHY1102 A+ 1'],
    ['251', 13.0, 2.89, 'CSE1201 C 3, CSE1202 B- 1, CSE1203 B- 3, PHY1101 B+ 3, UCC1101 B+ 3'],
    ['252', 7.0, 3.57, 'CSE1301 A+ 3, CSE1302 A 1, PHY1301 B 3'],
    ['253', 14.0, 3.11, 'CSE2101 C+ 3, CSE2102 A+ 1, CSE2201 B+ 3, CSE2202 B+ 1, EEE1101 B 3, MAT1201 B+ 3'],
    ['261', 11.0, 3.38, 'CSE2301 B 3, CSE2302 A 1, EEE1301 B 3, EEE1302 A- 1, GEF1201 A- 3'],
    ['262', 14.0, 2.90, 'CSE2103 D 3, CSE2104 A+ 1, CSE2303 A- 3, CSE3102 B+ 1, CSE3205 C+ 3, UCC1201 B+ 3']
  ];

  function seedPast() {
    return PAST.map(([name, credits, gpa, list]) => ({
      id: uid(),
      name,
      credits,
      gpa,
      courses: list.split(',').map((s) => {
        const [code, grade, cr] = s.trim().split(/\s+/);
        return { code, grade, credits: Number(cr) };
      })
    }));
  }

  const slot = (day, start, end, room) => ({ day, start, end, room });

  /** Put sample marks into a course: { 'Midterm': [18], 'Quizzes': [8, 7, 9] } */
  function sampleMarks(course, marks) {
    course.components.forEach((comp) => {
      const list = marks[comp.name];
      if (!list) return;
      list.forEach((v, i) => { if (comp.items[i]) comp.items[i].obtained = v; });
    });
    return course;
  }

  function seedCurrent() {
    const s = makeSemester('Fall 2026 (263)');
    s.courses = [
      makeCourse({ code: 'CSE2200', name: 'Design Project I', credits: 1, section: '1',
        schedule: [slot('Thu', '08:00', '10:00', 'PB205')] }, 'blank'),
      makeCourse({ code: 'CSE2203', name: 'Computer Organization and Architecture', credits: 3, section: '3',
        schedule: [slot('Mon', '13:40', '15:00', 'PD208'), slot('Wed', '13:40', '15:00', 'PD208')] }, 'B'),
      makeCourse({ code: 'CSE3103', name: 'System Analysis and Design', credits: 3, section: '4',
        schedule: [slot('Mon', '12:15', '13:35', 'PC206'), slot('Wed', '12:15', '13:35', 'PC206')] }, 'A'),
      makeCourse({ code: 'EEE1102', name: 'Electrical Circuits I Lab', credits: 1, section: '3',
        schedule: [slot('Wed', '09:25', '10:45', 'PA102'), slot('Wed', '10:50', '12:10', 'PA102')] }, 'blank'),
      makeCourse({ code: 'GED2159', name: 'Professional Ethics', credits: 3, section: '1',
        schedule: [slot('Mon', '15:05', '16:25', 'PC206'), slot('Wed', '15:05', '16:25', 'PC206')] }, 'blank'),
      makeCourse({ code: 'STA2101', name: 'Statistics and Probability', credits: 3, section: '2',
        schedule: [slot('Sun', '16:30', '17:50', 'PB205'), slot('Tue', '16:30', '17:50', 'PB205')] }, 'C')
    ];
    const by = (code) => s.courses.find((c) => c.code === code);
    sampleMarks(by('CSE2203'), { Midterm: [20], Participation: [5], 'Assignments/Projects': [9, 8], Quizzes: [9, 8, 9, 8] });
    by('CSE2203').goal = { type: 'letter', letter: 'B+' };
    sampleMarks(by('CSE3103'), { Midterm: [20], Participation: [5], Quiz: [7, 8, 9, 7], 'Project & Viva': [16] });
    sampleMarks(by('STA2101'), { Midterm: [19], Project: [22], Quizzes: [8, 9, 7, 8] });
    by('STA2101').goal = { type: 'letter', letter: 'B+' };
    return s;
  }

  function seedNext() {
    const s = makeSemester('Spring 2027 (271)');
    s.courses = [
      makeCourse({ code: 'CSE2305', name: 'Operating Systems', credits: 3, section: '2',
        schedule: [slot('Mon', '10:50', '12:10', 'PC206'), slot('Wed', '10:50', '12:10', 'PC206')] }, 'A'),
      makeCourse({ code: 'CSE2306', name: 'Operating Systems Lab', credits: 1, section: '2',
        schedule: [slot('Thu', '12:20', '14:20', 'PB104')] }, 'blank'),
      makeCourse({ code: 'CSE3101', name: 'Microprocessor and Microcontroller', credits: 3, section: '1',
        schedule: [slot('Sun', '09:25', '10:45', 'PA209'), slot('Tue', '09:25', '10:45', 'PA209')] }, 'A'),
      makeCourse({ code: 'CSE3203', name: 'Software Engineering', credits: 3, section: '5',
        schedule: [slot('Mon', '08:00', '09:20', 'PA403'), slot('Wed', '08:00', '09:20', 'PA403')] }, 'A'),
      makeCourse({ code: 'CSE3206', name: 'Computer Networks Lab', credits: 1, section: '2',
        schedule: [slot('Thu', '10:10', '12:10', 'PB104')] }, 'blank'),
      makeCourse({ code: 'SSC2243', name: 'Environment and Sustainability', credits: 3, section: '3',
        schedule: [slot('Sun', '08:00', '09:20', 'PA210'), slot('Tue', '08:00', '09:20', 'PA210')] }, 'blank')
    ];
    return s;
  }

  const DEFAULT_SETTINGS = { prevCGPA: 0, prevCredits: 0, degreeCredits: 140, goalCGPA: 3.5, defaultLikely: 75 };

  /** What a new visitor starts with: one empty semester, nothing else. */
  function emptyState() {
    const s = makeSemester('My semester');
    return { version: 1, demo: false, settings: Object.assign({}, DEFAULT_SETTINGS), past: [], semesters: [s], currentSemesterId: s.id };
  }

  /** "Try demo data" */
  function demoState() {
    const current = seedCurrent();
    return {
      version: 1,
      demo: true,
      settings: { prevCGPA: 3.14, prevCredits: 67, degreeCredits: 140, goalCGPA: 3.3, defaultLikely: 75 },
      past: seedPast(),
      semesters: [current, seedNext()],
      currentSemesterId: current.id
    };
  }

  // ---------- normalize (fills in anything missing, e.g. from an old backup) ----------

  function normalize(st) {
    const base = emptyState();
    const out = {
      version: 1,
      demo: !!st.demo,
      settings: Object.assign({}, base.settings, st.settings || {}),
      past: Array.isArray(st.past) ? st.past : base.past,
      semesters: Array.isArray(st.semesters) && st.semesters.length ? st.semesters : base.semesters,
      currentSemesterId: st.currentSemesterId
    };
    out.past.forEach((p) => { p.id = p.id || uid(); p.courses = p.courses || []; });
    out.semesters.forEach((s) => {
      s.id = s.id || uid();
      s.courses = s.courses || [];
      s.courses = s.courses.map((c) => {
        const full = makeCourse(c);
        full.exams = Object.assign({ mid: blankExam(), final: blankExam() }, c.exams || {});
        full.whatIf = Object.assign({ mid: '', scenarios: '' }, c.whatIf || {});
        full.components.forEach((comp) => { comp.id = comp.id || uid(); comp.items = comp.items || []; comp.items.forEach((i) => { i.id = i.id || uid(); }); });
        return full;
      });
    });
    if (!out.semesters.some((s) => s.id === out.currentSemesterId)) out.currentSemesterId = out.semesters[0].id;
    return out;
  }

  // ---------- storage ----------

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) {
      console.warn('Telos: could not read saved data, starting fresh.', e);
    }
    return emptyState();
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  /** Parse a backup file. Throws an Error with a friendly message if it's not a Telos backup. */
  function importState(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON.'); }
    if (!parsed || !Array.isArray(parsed.semesters) || typeof parsed.settings !== 'object') {
      throw new Error('That file does not look like a Telos backup.');
    }
    return normalize(parsed);
  }

  global.TelosData = {
    STORAGE_KEY, TEMPLATES, uid,
    makeItem, makeComponent, makeCourse, makeSemester, applyTemplate, blankExam,
    emptyState, demoState, normalize, loadState, saveState, importState
  };
})(typeof window !== 'undefined' ? window : globalThis);
