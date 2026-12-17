/* =========================================================
   Telos — app.js  (the user interface)
   ---------------------------------------------------------
   How it works, in three rules:
   1. All data lives in one object `S` (saved to localStorage).
   2. Inputs carry data-scope / data-key attributes that say
      WHICH object and WHICH field they edit. One 'change'
      listener writes the value, saves, and re-draws the page.
   3. Buttons carry data-action="..." handled in ACTIONS below.
   Every number comes from TelosMath (math.js).
   ========================================================= */
(function () {
  'use strict';
  const M = window.TelosMath;
  const D = window.TelosData;
  const X = window.TelosExams;
  const U = window.TelosURMS;

  let S = D.loadState();

  // UI-only state (not saved with your data)
  const ui = {
    tab: localStorage.getItem('telos.tab') || 'gpa',
    courseId: null,
    modal: localStorage.getItem('telos.welcomed') ? null : 'welcome',
    q: '',              // exam search box
    imp: null,          // URMS import: { text, busy, msg, result, schedule }
    animate: true,
    retake: '',
    retakeGrade: 'A'
  };

  const $ = (id) => document.getElementById(id);
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MODES = ['best', 'likely', 'worst'];
  const MODE_LABEL = { best: 'Best', likely: 'Likely', worst: 'Worst' };
  const STATUS_OPTIONS = [['', 'Graded'], ['W', 'W (withdrawn)'], ['I', 'I (incomplete)'], ['S', 'S (satisfactory)'], ['AW', 'AW (admin withdrawal)']];

  // Course titles for the exam search (the sheet only has codes).
  // Courses you add yourself are searchable by their titles too.
  const COURSE_TITLES = {
    CSE1101: 'Computer Fundamentals', CSE1102: 'Introduction to Programming', CSE1201: 'Structured Programming', CSE1202: 'Structured Programming Lab',
    CSE1203: 'Discrete Mathematics', CSE1301: 'Data Structures', CSE1302: 'Data Structures Lab', CSE2101: 'Digital Logic Design',
    CSE2102: 'Digital Logic Design Lab', CSE2103: 'Object Oriented Programming', CSE2104: 'Object Oriented Programming Lab',
    CSE2200: 'Design Project I', CSE2201: 'Algorithms', CSE2202: 'Algorithms Lab', CSE2203: 'Computer Organization and Architecture',
    CSE2301: 'Database Management System', CSE2302: 'Database Management System Lab', CSE2303: 'Automata and Theory of Computation',
    CSE2305: 'Operating Systems', CSE2306: 'Operating Systems Lab', CSE3101: 'Microprocessor and Microcontroller',
    CSE3102: 'Microprocessor and Microcontroller Lab', CSE3103: 'System Analysis and Design', CSE3203: 'Software Engineering',
    CSE3205: 'Computer Networks', CSE3206: 'Computer Networks Lab', EEE1101: 'Electrical Circuits I', EEE1102: 'Electrical Circuits I Lab',
    EEE1301: 'Electronics Circuits I', EEE1302: 'Electronics Circuits Lab I', GED2159: 'Professional Ethics', GEF1101: 'Academic English I',
    GEF1201: 'Academic English II', MAT1101: 'Differential and Integral Calculus', MAT1201: 'Co-ordinate Geometry and Linear Algebra',
    PHY1101: 'Physics I', PHY1102: 'Physics I Lab', PHY1301: 'Physics II', SSC2243: 'Environment and Sustainability',
    STA2101: 'Statistics and Probability', UCC1101: 'Bangla Bhasha O Sahitya', UCC1201: 'History of the Emergence of Independent Bangladesh'
  };
  function learnTitles() {
    S.semesters.forEach((s) => s.courses.forEach((c) => {
      const k = X.normCode(c.code);
      if (k && c.name && c.name !== c.code && c.name !== 'New course') COURSE_TITLES[k] = COURSE_TITLES[k] || c.name;
    }));
  }

  // ================= loading libraries + the exam sheet =================
  // Libraries are only downloaded when needed, so the site stays fast.
  const SHEETJS = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  const scripts = {};
  function loadScript(src) {
    if (!scripts[src]) {
      scripts[src] = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.onload = resolve;
        el.onerror = () => { delete scripts[src]; reject(new Error('Could not download a helper library. Check your internet connection.')); };
        document.head.appendChild(el);
      });
    }
    return scripts[src];
  }

  // status: 'loading' | 'ready' | 'none';  source: 'published' (data/exams.xlsx) | 'uploaded'
  const sheet = { status: 'loading', data: null, source: '', error: '' };
  const SHEET_KEY = 'telos.sheet';

  /** .xlsx bytes -> parsed exam sheet (see exams.js) */
  async function parseXlsx(buf) {
    await loadScript(SHEETJS);
    const wb = window.XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    const parsed = X.parseExamSheet(rows);
    if (!parsed.exams.length) throw new Error("Couldn't find any exams in that file. Is it the exam routine sheet?");
    return parsed;
  }

  async function loadSheet() {
    const saved = localStorage.getItem(SHEET_KEY);
    if (saved) {
      try { Object.assign(sheet, { data: JSON.parse(saved), source: 'uploaded', status: 'ready' }); render(); return; } catch (e) { localStorage.removeItem(SHEET_KEY); }
    }
    try {
      const res = await fetch('data/exams.xlsx', { cache: 'no-cache' });
      if (!res.ok) throw new Error('No exam sheet is published right now.');
      Object.assign(sheet, { data: await parseXlsx(await res.arrayBuffer()), source: 'published', status: 'ready' });
    } catch (e) {
      Object.assign(sheet, { status: 'none', data: null, error: location.protocol === 'file:' ? 'The exam sheet loads when the site runs on a server (see README).' : e.message });
    }
    render();
  }

  // ================= formatting helpers =================

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
  const f2 = (x) => (isNum(x) ? x.toFixed(2) : '—');
  const f1 = (x) => (isNum(x) ? x.toFixed(1) : '—');
  const trim = (x) => (isNum(x) ? String(Math.round(x * 100) / 100) : '—'); // 21.38 instead of 21.3750
  const num = M.toNum;

  function fmtTime(t) {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  }
  const fmtRange = (a, b) => (a ? (b ? `${fmtTime(a)} – ${fmtTime(b)}` : fmtTime(a)) : 'Time not set');
  const fmtDate = (d) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const parseDay = (s) => (s ? new Date(s + 'T00:00') : null);
  const minutes = (t) => { if (!t) return 0; const [h, m] = t.split(':').map(Number); return h * 60 + m; };

  function countdown(ms) {
    if (ms < 0) return ms > -3 * 3600e3 ? 'in progress' : 'passed';
    const m = Math.floor(ms / 60000);
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    if (d > 0) return `in ${d}d ${h}h`;
    if (h > 0) return `in ${h}h ${m % 60}m`;
    return `in ${m % 60}m`;
  }

  const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;

  // ================= state accessors =================

  const sem = () => S.semesters.find((s) => s.id === S.currentSemesterId) || S.semesters[0];
  function getCourse(id) {
    for (const s of S.semesters) {
      const c = s.courses.find((x) => x.id === id);
      if (c) return c;
    }
    return null;
  }
  const getComp = (cid, mid) => { const c = getCourse(cid); return c && c.components.find((x) => x.id === mid); };
  const isNG = (c) => M.NON_GRADED.includes(c.status);
  const goalLabel = (c) => (c.goal.type === 'percent' ? `${trim(M.goalPercent(c))}%` : c.goal.letter);
  const likelyPct = () => num(S.settings.defaultLikely) ?? 75;

  // ================= saving =================

  let savedTimer;
  function save() {
    try {
      D.saveState(S);
      const el = $('saved');
      el.classList.add('on');
      clearTimeout(savedTimer);
      savedTimer = setTimeout(() => el.classList.remove('on'), 900);
    } catch (e) {
      toast('Could not save — storage may be full or blocked.');
    }
  }
  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // ================= form field builders =================
  // ids = { cid, mid, iid, idx, exam, pid } — whichever the field needs.

  function attrs(scope, key, ids, type) {
    ids = ids || {};
    const k = [scope, key, ids.cid, ids.mid, ids.iid, ids.idx, ids.exam, ids.pid].join('|');
    let a = `data-scope="${scope}" data-key="${key}" data-type="${type}" data-k="${esc(k)}"`;
    for (const [n, v] of Object.entries(ids)) if (v !== undefined && v !== null) a += ` data-${n}="${esc(v)}"`;
    return a;
  }

  function input(scope, key, ids, value, o) {
    o = o || {};
    const type = o.type || (o.num ? 'number' : 'text');
    return `<input class="in ${o.cls || ''}" type="${type}" ${o.num ? 'step="any" inputmode="decimal"' : ''}
      ${attrs(scope, key, ids, o.num ? 'num' : 'str')} value="${esc(value ?? '')}"
      placeholder="${esc(o.ph || '')}" aria-label="${esc(o.label || key)}" ${o.disabled ? 'disabled' : ''} ${o.live ? 'data-live="1"' : ''}>`;
  }

  function select(scope, key, ids, value, options, o) {
    o = o || {};
    const opts = options.map(([v, label]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(label)}</option>`).join('');
    return `<select class="in ${o.cls || ''}" ${attrs(scope, key, ids, o.num ? 'num' : 'str')} aria-label="${esc(o.label || key)}">${opts}</select>`;
  }

  function checkbox(scope, key, ids, value, label) {
    return `<label class="check"><input type="checkbox" ${attrs(scope, key, ids, 'bool')} ${value ? 'checked' : ''}><span class="box"></span>${esc(label || '')}</label>`;
  }

  /** A labelled field wrapper. */
  const fld = (label, html, cls) => `<label class="fld ${cls || ''}"><span>${esc(label)}</span>${html}</label>`;

  // ================= writing a field back into S =================

  function resolve(ds) {
    const c = ds.cid ? getCourse(ds.cid) : null;
    switch (ds.scope) {
      case 'settings': return S.settings;
      case 'sem': return S.semesters.find((s) => s.id === ds.pid) || sem();
      case 'course': return c;
      case 'goal': return c && c.goal;
      case 'comp': return getComp(ds.cid, ds.mid);
      case 'item': { const m = getComp(ds.cid, ds.mid); return m && m.items.find((i) => i.id === ds.iid); }
      case 'sched': return c && c.schedule[+ds.idx];
      case 'exam': return c && c.exams[ds.exam];
      case 'scale': return c && c.scale[+ds.idx];
      case 'whatif': return c && c.whatIf;
      case 'past': return S.past.find((p) => p.id === ds.pid);
      case 'pastc': { const p = S.past.find((x) => x.id === ds.pid); return p && p.courses[+ds.idx]; }
      case 'ui': return ui;
      default: return null;
    }
  }

  function applyField(el) {
    const ds = el.dataset;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (ds.type === 'num') {
      v = v === '' ? null : Number(v);
      if (v !== null && !Number.isFinite(v)) v = null;
    }
    // special cases first
    if (ds.scope === 'cursem') { S.currentSemesterId = v; ui.courseId = null; return; }
    if (ds.scope === 'goalsel') {
      const c = getCourse(ds.cid);
      c.goal = v === 'custom' ? { type: 'percent', value: M.goalPercent(c) } : { type: 'letter', letter: v };
      return;
    }
    const obj = resolve(ds);
    if (!obj) return;
    obj[ds.key] = v;
    // when "expected items" goes up, add empty "not taken yet" items to match
    if (ds.scope === 'comp' && ds.key === 'expected' && v) {
      while (obj.items.length < v) obj.items.push(D.makeItem(`${obj.name} ${obj.items.length + 1}`, 10));
    }
  }

  // ================= projections shared by several tabs =================

  function semesterProjection(s) {
    const per = s.courses.map((c) => ({ c, sc: M.courseScenarios(c, likelyPct()) }));
    const gpa = {};
    const cg = {};
    MODES.forEach((m) => {
      const r = M.semesterGPA(per.map((p) => ({ gp: isNG(p.c) ? null : p.sc[m].gp, credits: p.c.credits })));
      gpa[m] = r;
      cg[m] = s.movedToHistory
        ? num(S.settings.prevCGPA)
        : M.cgpa(num(S.settings.prevCGPA) || 0, num(S.settings.prevCredits) || 0, r.points, r.credits);
    });
    return { per, gpa, cgpa: cg };
  }

  /** Real results after finals: unfinished items count as 0. */
  function actualResult(c) {
    const st = M.courseStats(c);
    const pct = st.earned;
    const l = M.letterFromPercent(pct, c.scale);
    const open = st.per.reduce((a, p) => a + p.unfinishedCount, 0);
    return { pct, letter: l.letter, gp: l.gp, goal: M.goalPercent(c), open };
  }

  function examWhen(ex) { return ex && ex.date ? new Date(`${ex.date}T${ex.start || '00:00'}`) : null; }

  function allExams(s) {
    // dated exams from the sheet or typed in by you (see routineFor below)
    return routineFor(s).items.map((x) => ({
      c: x.c, kind: x.kind, when: examWhen(x),
      ex: { done: x.done, start: x.start, end: x.end, room: x.room }
    }));
  }

  // ================= TODAY =================

  function viewToday() {
    const s = sem();
    const now = new Date();
    const today = DAYS[now.getDay()];
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const classesOn = (day) => {
      const list = [];
      s.courses.forEach((c) => (c.schedule || []).forEach((sl) => { if (sl.day === day) list.push({ c, sl }); }));
      return list.sort((a, b) => minutes(a.sl.start) - minutes(b.sl.start));
    };
    const classes = classesOn(today);
    const proj = semesterProjection(s);

    let classHtml;
    if (classes.length) {
      classHtml = `<ol class="timeline">${classes.map(({ c, sl }) => {
        const st = minutes(sl.start), en = minutes(sl.end);
        const state = nowMin >= en ? 'past' : nowMin >= st ? 'now' : 'next';
        return `<li class="tl ${state}">
          <div class="tl-time">${fmtTime(sl.start)}<small>${fmtTime(sl.end)}</small></div>
          <div class="tl-body">
            <div><b>${esc(c.code)}</b> ${esc(c.name)} ${state === 'now' ? pill('ok', 'Now') : ''}</div>
            <div class="muted small">Sec ${esc(c.section || '—')} · Room ${esc(sl.room || '—')}</div>
          </div></li>`;
      }).join('')}</ol>`;
    } else {
      let next = '';
      for (let d = 1; d <= 7; d++) {
        const day = DAYS[(now.getDay() + d) % 7];
        const list = classesOn(day);
        if (list.length) { next = `Next classes: <b>${day}</b> — ${list.map((x) => `${esc(x.c.code)} ${fmtTime(x.sl.start)}`).join(', ')}`; break; }
      }
      classHtml = `<p class="empty">No classes today.</p>${next ? `<p class="muted small">${next}</p>` : ''}`;
    }

    // exams in the next 14 days
    const soonExams = allExams(s)
      .filter((e) => !e.ex.done && e.when && e.when - now > -3 * 3600e3 && e.when - now < 14 * 864e5)
      .sort((a, b) => a.when - b.when);

    // items with a date from 7 days ago to 14 days ahead that have no marks yet
    const due = [];
    const t0 = startOfDay(now);
    s.courses.forEach((c) => c.components.forEach((comp) => comp.items.forEach((it) => {
      const d = parseDay(it.date);
      if (!d || M.isFinished(it)) return;
      const days = Math.round((d - t0) / 864e5);
      if (days >= -7 && days <= 14) due.push({ c, comp, it, d, days });
    })));
    due.sort((a, b) => a.d - b.d);

    return `
      <section class="card hero">
        <div class="eyebrow">Hēmera · goddess of the day</div>
        <h1 class="title glow">${fmtDate(now)}</h1>
        <div class="kpis">
          <div class="kpi"><span>Semester GPA · likely</span><b class="glow">${f2(proj.gpa.likely.gpa)}</b></div>
          <div class="kpi"><span>CGPA · likely</span><b class="glow">${f2(proj.cgpa.likely)}</b></div>
          <div class="kpi"><span>Exams in 14 days</span><b>${soonExams.length}</b></div>
        </div>
      </section>
      <section class="card">
        <h2>Classes · ${esc(today)}</h2>
        ${classHtml}
      </section>
      <section class="card">
        <h2>Upcoming exams</h2>
        ${soonExams.length ? soonExams.map((e) => {
          const ms = e.when - now;
          return `<div class="row-line ${ms < 48 * 3600e3 ? 'soon' : ''}">
            <div><b>${esc(e.c.code)}</b> ${e.kind === 'mid' ? 'Midterm' : 'Final'}
              <div class="muted small">${fmtShort(e.when)} · ${fmtRange(e.ex.start, e.ex.end)} · ${esc(e.ex.room || 'Room —')}</div></div>
            ${pill(ms < 48 * 3600e3 ? 'warn' : 'neutral', countdown(ms))}
          </div>`;
        }).join('') : `<p class="empty">No exams in the next two weeks.</p>`}
      </section>
      <section class="card">
        <h2>Items due</h2>
        ${due.length ? due.map((x) => `
          <div class="row-line ${x.days < 0 ? 'overdue' : ''}" data-action="open-course" data-cid="${x.c.id}">
            <div><b>${esc(x.c.code)}</b> ${esc(x.it.name)}
              <div class="muted small">${esc(x.comp.name)} · ${fmtShort(x.d)}</div></div>
            ${x.days < 0 ? pill('warn', 'Enter marks') : pill(x.days <= 2 ? 'warn' : 'neutral', x.days === 0 ? 'Today' : x.days === 1 ? 'Tomorrow' : `in ${x.days}d`)}
          </div>`).join('') : `<p class="empty">Nothing dated in the next two weeks. Give items a date in COURSES to see them here.</p>`}
      </section>`;
  }

  // ================= COURSES list =================

  function progressBar(st, goal) {
    const e = Math.min(100, st.earned);
    const l = Math.min(100 - e, st.lost);
    return `<div class="bar" title="Earned ${f1(st.earned)} · Lost ${f1(st.lost)} · Goal ${trim(goal)}">
      <span class="seg earned" style="width:${e}%"></span><span class="seg lost" style="width:${l}%"></span>
      <span class="goalmark" style="left:${Math.min(100, goal)}%"></span></div>`;
  }

  function reqPill(r) {
    if (r.status === 'secured') return pill('ok', 'Goal secured');
    if (r.status === 'impossible') return pill('bad', `Out of reach · max ${r.highest.letter}`);
    if (r.status === 'missed') return pill('bad', 'Goal missed');
    return pill(r.requiredPct > 90 ? 'warn' : 'ok', `Need ${f1(r.requiredPct)}%`);
  }

  function viewCourses() {
    if (ui.courseId && getCourse(ui.courseId)) return viewCourseDetail(getCourse(ui.courseId));
    const s = sem();
    const cards = s.courses.map((c) => {
      const r = M.courseRequirement(c);
      const sc = M.courseScenarios(c, likelyPct());
      const avg = r.stats.currentAverage;
      return `<button class="card course-card" data-action="open-course" data-cid="${c.id}">
        <div class="cc-top">
          <div><div class="code">${esc(c.code || 'NO CODE')}</div><div class="cname">${esc(c.name)}</div></div>
          <div class="cc-goal"><span class="muted small">Goal</span><b class="glow">${esc(goalLabel(c))}</b></div>
        </div>
        ${progressBar(r.stats, r.goal)}
        <div class="cc-meta">
          <span>${trim(num(c.credits))} cr · Sec ${esc(c.section || '—')}</span>
          <span>Avg so far <b>${avg === null ? '—' : f1(avg * 100) + '%'}</b></span>
          <span>Likely <b>${sc.likely.letter}</b></span>
        </div>
        <div class="cc-pills">${isNG(c) ? pill('neutral', `${c.status} · not counted`) : reqPill(r)}${!r.stats.weightOK ? pill('warn', `Weights ${trim(r.stats.totalWeight)}/100`) : ''}</div>
      </button>`;
    }).join('');
    return `
      <div class="section-head"><div><span class="myth">The labours of the semester</span><h1 class="title glow">${esc(s.name)}</h1></div><button class="btn primary" data-action="add-course">+ Add course</button></div>
      <p class="muted">${s.courses.length} courses · ${trim(s.courses.reduce((a, c) => a + (isNG(c) ? 0 : num(c.credits) || 0), 0))} credits. Tap a course to plan it.</p>
      <div class="course-grid">${cards || '<p class="empty card">No courses yet. Add one to start planning.</p>'}</div>`;
  }

  // ================= COURSE detail =================

  function viewCourseDetail(c) {
    const r = M.courseRequirement(c);
    const ids = { cid: c.id };
    const letters = c.scale.filter((x) => !M.NON_GRADED.includes(x.letter)).map((x) => [x.letter, `${x.letter} (${trim(num(x.min))}%+)`]);

    // ---- hero: the big answer ----
    let big, msg;
    if (r.status === 'secured') {
      big = 'Goal secured';
      msg = `The laurel is yours. You have already banked ${f1(r.stats.earned)} points — enough for <b>${esc(goalLabel(c))}</b> even with 0 on everything left.`;
    } else if (r.status === 'impossible') {
      big = `${f1(r.requiredPct)}%`;
      msg = `<b class="bad-text">The ${esc(goalLabel(c))} goal is no longer reachable</b> — it would need more than full marks on everything left.
             Highest grade still reachable: <b>${r.highest.letter}</b> (${f1(r.stats.maxReachable)}%).`;
    } else if (r.status === 'missed') {
      big = `${f1(r.stats.earned)}%`;
      msg = `All work is marked. Final: <b>${M.letterFromPercent(r.stats.earned, c.scale).letter}</b>, ${f1(r.needed)} points short of ${esc(goalLabel(c))}.`;
    } else {
      big = `${f1(r.requiredPct)}%`;
      msg = `average needed on everything still to come to reach <b>${esc(goalLabel(c))}</b> (${trim(r.goal)}%). Highest still reachable: <b>${r.highest.letter}</b>.`;
    }

    return `
      <div class="section-head">
        <button class="btn ghost" data-action="back">← Courses</button>
        <div class="muted small">${esc(sem().name)}</div>
      </div>

      <section class="card hero">
        <div class="eyebrow">${esc(c.code)} · ${esc(c.name)}</div>
        <div class="myth">Your telos: ${esc(goalLabel(c))}</div>
        <div class="bignum ${r.status === 'impossible' || r.status === 'missed' ? 'bad-text' : 'glow'}">${big}</div>
        <p>${msg}</p>
        ${progressBar(r.stats, r.goal)}
        <div class="kpis four">
          <div class="kpi"><span>Earned</span><b>${f2(r.stats.earned)}</b></div>
          <div class="kpi"><span>Lost</span><b>${f2(r.stats.lost)}</b></div>
          <div class="kpi"><span>Remaining</span><b>${f2(r.stats.remaining)}</b></div>
          <div class="kpi"><span>Needed</span><b>${f2(Math.max(0, r.needed))}</b></div>
        </div>
        ${isNG(c) ? `<p class="note">Status ${esc(c.status)}: this course is not counted in credits or GPA.</p>` : ''}
      </section>

      <section class="card">
        <h2>Course details</h2>
        <div class="grid3">
          ${fld('Code', input('course', 'code', ids, c.code))}
          ${fld('Name', input('course', 'name', ids, c.name), 'span2')}
          ${fld('Section', input('course', 'section', ids, c.section))}
          ${fld('Instructor', input('course', 'instructor', ids, c.instructor))}
          ${fld('Credits', input('course', 'credits', ids, c.credits, { num: true }))}
          ${fld('Goal grade', select('goalsel', 'goal', ids, c.goal.type === 'percent' ? 'custom' : c.goal.letter, [...letters, ['custom', 'Custom %']]))}
          ${c.goal.type === 'percent' ? fld('Goal %', input('goal', 'value', ids, c.goal.value, { num: true })) : ''}
          ${fld('Status', select('course', 'status', ids, c.status, STATUS_OPTIONS))}
        </div>
      </section>

      <section class="card">
        <div class="section-head"><h2>Assessment components</h2><button class="btn small" data-action="add-comp" data-cid="${c.id}">+ Component</button></div>
        ${!r.stats.weightOK ? `<p class="note warn">Weights add up to <b>${trim(r.stats.totalWeight)}</b>, not 100. ${r.stats.totalWeight < 100 ? `The missing ${trim(100 - r.stats.totalWeight)} points are treated as work still to come.` : 'Please fix the weights.'}</p>` : ''}
        <div class="templates">
          <span class="muted small">${c.components.length ? 'Replace with template:' : 'Start from a template:'}</span>
          ${Object.entries(D.TEMPLATES).map(([k, t]) => `<button class="btn small ghost" data-action="apply-template" data-cid="${c.id}" data-tpl="${k}">${t.label}</button>`).join('')}
        </div>
        ${c.components.map((comp) => compBlock(c, comp, r)).join('') || '<p class="empty">No components yet. Pick a template above or add one.</p>'}
      </section>

      ${idealTable(c)}

      <section class="card" id="whatif-card">
        <span class="myth">Consult the Oracle</span>
        <h2>What-if planner</h2>
        <p class="muted small">Uses each unfinished item's “assume I score” value. Blank means 100% for quizzes, projects, assignments and participation, and ${trim(likelyPct())}% for anything else.</p>
        ${whatIfInputs(c)}
        <div id="whatif-results">${whatIfResults(c)}</div>
      </section>

      <details class="card">
        <summary><h2>Weekly schedule</h2></summary>
        ${(c.schedule || []).map((sl, i) => `
          <div class="sched-row">
            ${select('sched', 'day', { cid: c.id, idx: i }, sl.day, DAYS.map((d) => [d, d]))}
            ${input('sched', 'start', { cid: c.id, idx: i }, sl.start, { type: 'time', label: 'Start' })}
            ${input('sched', 'end', { cid: c.id, idx: i }, sl.end, { type: 'time', label: 'End' })}
            ${input('sched', 'room', { cid: c.id, idx: i }, sl.room, { ph: 'Room' })}
            <button class="icon-btn del" data-action="del-sched" data-cid="${c.id}" data-idx="${i}" aria-label="Delete class time">×</button>
          </div>`).join('')}
        <button class="btn small" data-action="add-sched" data-cid="${c.id}">+ Class time</button>
      </details>

      <details class="card">
        <summary><h2>Grade scale</h2></summary>
        <p class="muted small">Lowest % for each letter and its grade point. W, I, S and AW are never counted.</p>
        <div class="scale-grid">
          <span class="th">Letter</span><span class="th">Min %</span><span class="th">Grade point</span>
          ${c.scale.map((row, i) => `
            ${input('scale', 'letter', { cid: c.id, idx: i }, row.letter)}
            ${input('scale', 'min', { cid: c.id, idx: i }, row.min, { num: true })}
            ${input('scale', 'gp', { cid: c.id, idx: i }, row.gp, { num: true })}`).join('')}
        </div>
        <button class="btn small ghost" data-action="reset-scale" data-cid="${c.id}">Reset to default scale</button>
      </details>

      <div class="danger-zone"><button class="btn danger" data-action="del-course" data-cid="${c.id}">Delete course</button></div>`;
  }

  function compBlock(c, comp, r) {
    const s = M.componentStats(comp);
    const ids = { cid: c.id, mid: comp.id };
    const defAssume = M.defaultAssumePct(comp, likelyPct());
    const iva = M.idealVsActual(c).find((x) => x.id === comp.id);

    // "What you need next": the course-wide required average applied to the next open item
    const nextItem = comp.items.find((i) => !M.isFinished(i));
    let next = '';
    if (nextItem && s.unfinishedCount > 0) {
      const out = num(nextItem.outOf) || 0;
      if (r.status === 'reachable') {
        next = `<div class="next">Next: <b>${esc(nextItem.name)}</b> — aim for <b class="glow">${trim((r.requiredPct / 100) * out)} / ${trim(out)}</b> (${f1(r.requiredPct)}%) to stay on course.
          ${iva && iva.pace !== null ? `<span class="muted">To hit your goal inside this component alone: ${f1(Math.max(0, iva.pace))}% average on its remaining items.</span>` : ''}</div>`;
      } else if (r.status === 'secured') {
        next = `<div class="next">Goal already secured — anything on <b>${esc(nextItem.name)}</b> is a bonus.</div>`;
      } else {
        next = `<div class="next bad-text">Even full marks on ${esc(nextItem.name)} can't reach the goal now. Aim for ${r.highest.letter}.</div>`;
      }
    } else if (nextItem) {
      next = `<div class="next muted">The best ${s.counted} items already count; this one can only replace a lower score.</div>`;
    }

    const rows = comp.items.map((it) => {
      const done = M.isFinished(it);
      const iids = { cid: c.id, mid: comp.id, iid: it.id };
      return `<div class="item-row ${done ? 'done' : ''}">
        <div class="c-name">${input('item', 'name', iids, it.name, { label: 'Item name' })}</div>
        <div class="c-date">${input('item', 'date', iids, it.date, { type: 'date', label: 'Date' })}</div>
        <div class="c-obt">${input('item', 'obtained', iids, it.obtained, { num: true, ph: 'got', label: 'Marks obtained' })}</div>
        <div class="c-out">${input('item', 'outOf', iids, it.outOf, { num: true, ph: 'out of', label: 'Out of' })}</div>
        <div class="c-as">${done ? '<span class="muted small">—</span>' : input('item', 'assume', iids, it.assume, { num: true, ph: `assume ${trim(defAssume)}%`, label: 'Assume I score (%)' })}</div>
        <div class="c-st">${done ? `<span class="score">${f1(M.itemFraction(it) * 100)}%</span>` : '<span class="muted small">not taken</span>'}</div>
        <div class="c-del"><button class="icon-btn del" data-action="del-item" data-cid="${c.id}" data-mid="${comp.id}" data-iid="${it.id}" aria-label="Delete item">×</button></div>
      </div>`;
    }).join('');

    return `<div class="comp">
      <div class="comp-head">
        ${fld('Component', input('comp', 'name', ids, comp.name), 'grow')}
        ${fld('Weight', input('comp', 'weight', ids, comp.weight, { num: true }))}
        ${fld('Expected items', input('comp', 'expected', ids, comp.expected, { num: true }))}
        ${fld('Count best N', input('comp', 'bestN', ids, comp.bestN, { num: true, ph: 'all' }))}
        <button class="icon-btn del" data-action="del-comp" data-cid="${c.id}" data-mid="${comp.id}" aria-label="Delete component">×</button>
      </div>
      <div class="comp-stats">
        <span>Earned <b>${f2(s.earned)}</b> / ${trim(s.weight)}</span>
        <span>Lost <b>${f2(s.lost)}</b></span>
        <span>Left <b>${f2(s.remaining)}</b></span>
        <span>Each item worth <b>${f2(s.worth)}</b></span>
        <span>${s.finishedCount}/${s.slots} done</span>
      </div>
      <div class="items">
        <div class="item-row item-head"><span>Item</span><span>Date</span><span>Got</span><span>Out of</span><span>Assume %</span><span>Score</span><span></span></div>
        ${rows}
      </div>
      ${next}
      <button class="btn small ghost" data-action="add-item" data-cid="${c.id}" data-mid="${comp.id}">+ Item</button>
    </div>`;
  }

  function idealTable(c) {
    const rows = M.idealVsActual(c);
    if (!rows.length) return '';
    const cls = (r) => (r.doneWeight <= 1e-9 ? '' : r.diff >= -0.005 ? 'ok-text' : r.diff >= -0.1 * r.doneWeight ? 'warn-text' : 'bad-text');
    return `<section class="card">
      <h2>Ideal vs actual</h2>
      <p class="muted small">Ideal = what you'd have by now if you scored exactly your goal (${trim(M.goalPercent(c))}%) on everything already marked.</p>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Component</th><th>Weight</th><th>Ideal so far</th><th>Actual</th><th>Difference</th><th>Pace needed</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td>${esc(r.name)}</td><td>${trim(r.weight)}</td>
          <td>${r.doneWeight > 1e-9 ? f2(r.idealSoFar) : '—'}</td>
          <td>${r.doneWeight > 1e-9 ? f2(r.actual) : '—'}</td>
          <td class="${cls(r)}">${r.doneWeight > 1e-9 ? (r.diff >= 0 ? '+' : '') + f2(r.diff) : 'not started'}</td>
          <td>${r.pace === null ? 'done' : r.pace <= 0 ? '<span class="ok-text">secured</span>' : `<span class="${r.pace > 100 ? 'bad-text' : ''}">${f1(r.pace)}%</span>`}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </section>`;
  }

  // ---- what-if ----

  function midInfo(c) {
    const comp = c.components.find(M.isMidComp);
    if (!comp) return null;
    const st = M.componentStats(comp);
    const open = comp.items.find((i) => !M.isFinished(i));
    const outOf = num((open || comp.items[0] || {}).outOf) || num(comp.weight) || 100;
    return { comp, done: st.unfinishedCount === 0, outOf };
  }

  function whatIfInputs(c) {
    const mi = midInfo(c);
    if (!mi) return '';
    if (mi.done) return `<p class="muted small">Midterm is already marked, so the planner uses your real score.</p>`;
    return `<div class="grid2">
      ${fld(`Mid scenario (marks out of ${trim(mi.outOf)})`, input('whatif', 'mid', { cid: c.id }, c.whatIf.mid, { num: true, ph: `blank = ${trim(likelyPct())}%`, live: true }))}
      ${fld('Compare midterm scores (comma separated)', input('whatif', 'scenarios', { cid: c.id }, c.whatIf.scenarios, { ph: 'e.g. 16, 18, 20', live: true }))}
    </div>`;
  }

  function finalLine(wf, c) {
    if (wf.status === 'secured') return `<div class="bignum glow">Goal secured</div><p>Under these assumptions you reach ${esc(goalLabel(c))} even with 0 on the final.</p>`;
    if (wf.status === 'impossible') {
      return `<div class="bignum bad-text">${trim(wf.marks)} <small>/ ${trim(wf.outOf)}</small></div>
        <p>That's ${f1(wf.neededPct)}% — more than full marks, so ${esc(goalLabel(c))} is out of reach under these assumptions.</p>`;
    }
    return `<div class="bignum glow">${trim(wf.marks)} <small>/ ${trim(wf.outOf)}</small></div>
      <p>needed on the final (<b>${f1(wf.neededPct)}%</b>) to reach ${esc(goalLabel(c))}.</p>`;
  }

  function whatIfResults(c) {
    const mi = midInfo(c);
    const midMarks = num(c.whatIf.mid);
    const midFraction = mi && !mi.done && midMarks !== null ? midMarks / mi.outOf : null;
    const wf = M.whatIfFinal(c, { midFraction, likelyPct: likelyPct() });
    if (!wf) return `<p class="empty">Add a component with “Final” in its name to use the planner.</p>`;
    if (wf.done) return `<p>The final is already marked. Projected total: <b class="glow">${f1(wf.total)}%</b> (${M.letterFromPercent(wf.total, c.scale).letter}).</p>`;

    let table = '';
    if (mi && !mi.done) {
      let list = String(c.whatIf.scenarios || '').split(/[,\s]+/).filter((s) => s !== '').map(Number).filter((x) => Number.isFinite(x) && x >= 0);
      if (!list.length) list = [0.6, 0.7, 0.8, 0.9].map((p) => Math.round(p * mi.outOf));
      table = `<div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Midterm</th><th>Needed on final</th><th>As %</th><th></th></tr></thead>
        <tbody>${list.map((m) => {
          const w = M.whatIfFinal(c, { midFraction: m / mi.outOf, likelyPct: likelyPct() });
          const cls = w.status === 'impossible' ? 'bad-text' : w.status === 'secured' ? 'ok-text' : w.neededPct > 85 ? 'warn-text' : '';
          return `<tr><td>${trim(m)} / ${trim(mi.outOf)}</td>
            <td class="${cls}">${w.status === 'secured' ? 'secured' : `${trim(w.marks)} / ${trim(w.outOf)}`}</td>
            <td class="${cls}">${w.status === 'secured' ? '—' : f1(w.neededPct) + '%'}</td>
            <td>${w.status === 'impossible' ? pill('bad', 'not possible') : ''}</td></tr>`;
        }).join('')}</tbody></table></div>`;
    }
    return `${finalLine(wf, c)}<p class="muted small">Everything except the final adds up to ${f1(wf.others + wf.finalEarned)} points under these assumptions.</p>${table}`;
  }

  // ================= EXAMS (the front page) =================
  // The routine comes from the university's exam sheet (data/exams.xlsx),
  // matched to YOUR courses by course code + section.

  /** The sheet exam for a course, or null (no match, or section not chosen yet). */
  function sheetMatch(c) {
    if (!sheet.data || !c.code) return null;
    const list = X.findExams(sheet.data.exams, c.code, c.section || null);
    return c.section || list.length === 1 ? list[0] || null : null;
  }

  /**
   * Every exam we know a date for, for one semester.
   * A date you typed in yourself wins over the sheet.
   * Also returns courses the sheet doesn't have (missing) and
   * courses whose section we still need (pick).
   */
  function routineFor(s) {
    const kindSheet = sheet.data ? sheet.data.kind : null;
    const items = [];
    const missing = [];
    const pick = [];
    s.courses.forEach((c) => ['mid', 'final'].forEach((kind) => {
      const ex = c.exams[kind];
      let src = null;
      if (ex.date) {
        src = { date: ex.date, start: ex.start, end: ex.end, room: ex.room, facultyName: '', note: '', manual: true };
      } else if (kind === kindSheet && c.code) {
        const m = sheetMatch(c);
        if (m) src = Object.assign({}, m);
        else {
          const any = X.findExams(sheet.data.exams, c.code);
          (any.length ? pick : missing).push({ c, options: any });
        }
      }
      if (src) items.push(Object.assign(src, { c, kind, code: c.code, title: c.name, section: c.section, done: ex.done }));
    }));
    return { items, missing, pick };
  }

  const KIND_LABEL = { mid: 'Midterm', final: 'Final' };
  const GAP_ICON = {
    ok: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',                 // moon: a night to prepare
    sameday: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',               // clock
    tight: '<path d="M12 4l9 16H3zM12 10v4.5M12 17.5v.01"/>',                            // warning
    clash: '<path d="M12 4l9 16H3zM12 10v4.5M12 17.5v.01"/>'
  };
  const gapLine = (g) => `<div class="gap gap-${g.level}"><svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${GAP_ICON[g.level] || GAP_ICON.ok}</g></svg>${esc(g.text)}</div>`;

  /** "Need 31.3 / 40 on the final for A-" when the course has marks set up. */
  function needLine(x) {
    if (x.kind !== 'final' || !x.c.components.length) return '';
    const wf = M.whatIfFinal(x.c, { likelyPct: likelyPct() });
    if (!wf || wf.done) return '';
    const goal = esc(goalLabel(x.c));
    if (wf.status === 'secured') return `<div class="x-need ok-text">${goal} is safe even with 0 on the final</div>`;
    if (wf.status === 'impossible') return `<div class="x-need bad-text">${goal} is out of reach · check the planner</div>`;
    return `<div class="x-need">Need <b>${trim(wf.marks)} / ${trim(wf.outOf)}</b> on the final for ${goal}</div>`;
  }

  function examCard(x, now) {
    const ms = x.startAt - now;
    const over = x.endAt < now;
    const soon = !over && ms <= 48 * 3600e3;
    const who = [x.section ? `Sec ${esc(x.section)}` : '', `Room ${esc(x.room || '—')}`, esc(x.facultyName || x.faculty || '')].filter(Boolean).join(' · ');
    const ids = { cid: x.c.id, exam: x.kind };
    return `<div class="card xcard ${soon ? 'soon' : ''} ${over ? 'over' : ''} ${x.gapBefore && x.gapBefore.level === 'tight' ? 'tight' : ''}">
      <div class="x-top">
        <span class="x-when"><b>${fmtShort(x.startAt)}</b> · ${fmtRange(x.start, x.end)}</span>
        ${over ? pill('neutral', 'finished') : pill(soon ? 'warn' : 'neutral', countdown(ms))}
      </div>
      <div class="x-course"><b>${esc(x.code)}</b> ${esc(x.title && x.title !== x.code ? x.title : '')} ${x.kind === 'mid' ? `<span class="tag">Midterm</span>` : ''}</div>
      <div class="x-meta">${who}${x.note ? ` · <i>${esc(x.note)}</i>` : ''}${x.manual ? ' · <i>your date</i>' : ''}</div>
      ${needLine(x)}
      <div class="x-foot">${checkbox('exam', 'done', ids, x.done, 'Done')}</div>
    </div>`;
  }

  /** Search box results: every sheet entry for what you typed. */
  function searchResults(q) {
    if (!sheet.data) return '';
    const raw = String(q || '').trim();
    if (raw.length < 2) return '';
    const nq = X.normCode(raw);
    const words = raw.toLowerCase();
    const codes = new Set();
    sheet.data.exams.forEach((e) => e.codes.forEach((code) => {
      const title = (COURSE_TITLES[code] || '').toLowerCase();
      if (code.includes(nq) || (words.length >= 3 && title.includes(words))) codes.add(code);
    }));
    const list = [...codes].sort().slice(0, 8);
    if (!list.length) return `<p class="muted small">Nothing in the exam sheet matches “${esc(raw)}”. Labs and project courses often have no written final.</p>`;
    const mine = new Set(sem().courses.map((c) => `${X.normCode(c.code)}|${c.section}`));
    return list.map((code) => {
      const rows = X.findExams(sheet.data.exams, code).sort((a, b) => a.section.localeCompare(b.section, undefined, { numeric: true }));
      return `<div class="sr-course"><div class="sr-title"><b>${esc(code)}</b> ${esc(COURSE_TITLES[code] || '')}</div>
        <div class="sr-secs">${rows.map((e) => {
          const added = mine.has(`${code}|${e.section}`);
          return `<button class="sec-btn ${added ? 'on' : ''}" data-action="add-exam" data-code="${esc(code)}" data-sec="${esc(e.section)}" ${added ? 'disabled' : ''}>
            <b>Sec ${esc(e.section)}</b><span>${fmtShort(new Date(e.date + 'T00:00'))} · ${fmtTime(e.start)}</span><span>${esc(e.room)}</span>${added ? '<em>added</em>' : ''}</button>`;
        }).join('')}</div></div>`;
    }).join('');
  }

  function viewExams() {
    const s = sem();
    const now = new Date();
    const r = routineFor(s);
    const active = r.items.filter((x) => !x.done);
    const routine = X.buildRoutine(active, now);
    const done = r.items.filter((x) => x.done);
    const next = routine.items.find((x) => x.endAt > now);
    const sd = sheet.data;
    const heading = sd ? `${sd.kind === 'mid' ? 'Midterm' : 'Final'} exams · ${esc(sd.semester)}` : 'Your exams';

    let hero;
    if (next) {
      const ms = next.startAt - now;
      const days = X.nightsBetween(now, next.startAt);
      const big = ms < 0 ? 'Exam in progress' : days === 0 ? `Next exam today, ${fmtTime(next.start)}` : days === 1 ? 'Next exam tomorrow' : `Next exam in ${days} days`;
      const first = routine.items[0];
      const last = routine.items[routine.items.length - 1];
      hero = `<h1 class="title glow">${big}</h1>
        <p class="hero-sub"><b>${esc(next.code)}</b> · ${fmtShort(next.startAt)} · ${fmtRange(next.start, next.end)} · ${esc(next.room || '')}</p>
        <div class="kpis">
          <div class="kpi"><span>Exams left</span><b>${routine.items.filter((x) => x.endAt > now).length}</b></div>
          <div class="kpi"><span>Span</span><b>${first.startAt.getDate()}–${last.startAt.getDate()} ${last.startAt.toLocaleDateString('en-GB', { month: 'short' })}</b></div>
          <div class="kpi"><span>Tightest gap</span><b class="${routine.tightest && routine.tightest.minutes < 120 ? 'bad-text' : ''}">${routine.tightest ? esc(routine.tightest.text) : '—'}</b></div>
        </div>`;
    } else {
      hero = `<h1 class="title glow">${r.items.length ? 'All exams done' : 'Find your exams'}</h1>
        <p class="hero-sub">${r.items.length ? 'Nothing left in this routine. Rest well.' : 'Type a course code below, tap your section, and your routine builds itself.'}</p>`;
    }

    const sheetNote = sheet.status === 'loading' ? '<p class="muted small">Loading the exam sheet…</p>'
      : sd ? `<p class="muted small">From “${esc(sd.title || 'exam sheet')}”${sd.updated ? ` · ${esc(sd.updated)}` : ''}${sheet.source === 'uploaded' ? ' · your uploaded file' : ''}. Always double-check with the official notice.</p>`
      : `<p class="muted small">${esc(sheet.error || 'No exam sheet is published right now.')} You can add exam dates yourself below.</p>`;

    const search = sd ? `<section class="card">
        <h2>Add your courses</h2>
        <input id="exam-search" class="in search" type="search" data-k="exam-search" placeholder="Course code, like CSE2203" value="${esc(ui.q)}" autocomplete="off" aria-label="Search the exam sheet">
        <div id="search-results">${searchResults(ui.q)}</div>
      </section>` : '';

    const pickHtml = r.pick.length ? `<section class="card">
        <h2>Which section are you in?</h2>
        ${r.pick.map(({ c, options }) => `<div class="sr-course"><div class="sr-title"><b>${esc(c.code)}</b> ${esc(c.name !== c.code ? c.name : '')}${c.section ? ` <span class="muted small">· sec ${esc(c.section)} isn't in the sheet</span>` : ''}</div>
          <div class="sr-secs">${options.slice().sort((a, b) => a.section.localeCompare(b.section, undefined, { numeric: true })).map((e) => `<button class="sec-btn" data-action="set-section" data-cid="${c.id}" data-sec="${esc(e.section)}"><b>Sec ${esc(e.section)}</b><span>${fmtShort(new Date(e.date + 'T00:00'))} · ${fmtTime(e.start)}</span><span>${esc(e.room)}</span></button>`).join('')}</div></div>`).join('')}
      </section>` : '';

    const list = routine.items.map((x, i) => `${i > 0 ? gapLine(x.gapBefore) : ''}${examCard(x, now)}`).join('');
    const routineHtml = routine.items.length ? `<section class="routine">
        <div class="section-head"><h2>Your routine</h2><button class="btn small" data-action="ics">Add to calendar</button></div>
        ${routine.clashes ? `<div class="card alert">Two of your exams overlap. Tell your department right away so they can reschedule one.</div>` : ''}
        ${list}
      </section>` : '';

    const missingHtml = r.missing.length ? `<p class="muted small">Not in the exam sheet: ${r.missing.map((m) => `<b>${esc(m.c.code)}</b>`).join(', ')}. Labs and projects usually have no written final; ask your faculty.</p>` : '';
    const doneHtml = done.length ? `<details class="card"><summary>Done (${done.length})</summary>${done.map((x) => `<div class="row-line"><div><b>${esc(x.code)}</b> ${KIND_LABEL[x.kind]} <span class="muted small">· ${esc(x.date)}</span></div>${checkbox('exam', 'done', { cid: x.c.id, exam: x.kind }, true, 'Done')}</div>`).join('')}</details>` : '';

    return `<section class="card hero">
        <div class="eyebrow">The agōn · ${heading}</div>
        ${hero}
      </section>
      ${routineHtml}
      ${missingHtml}
      ${pickHtml}
      ${search}
      ${doneHtml}
      <section class="card">
        <h2>Exam sheet</h2>
        ${sheetNote}
        ${sheet.source === 'uploaded' ? '<div class="btn-row"><button class="btn small" data-action="clear-sheet">Go back to the official sheet</button></div>' : ''}
        <details class="exam-edit"><summary>Midterms and dates you add yourself</summary>
          ${s.courses.length ? s.courses.map((c) => ['mid', 'final'].map((kind) => {
            const ex = c.exams[kind];
            const ids = { cid: c.id, exam: kind };
            return `<div class="manual-row"><div><b>${esc(c.code || c.name)}</b> ${KIND_LABEL[kind]}</div>
              <div class="grid4">
                ${fld('Date', input('exam', 'date', ids, ex.date, { type: 'date' }))}
                ${fld('Start', input('exam', 'start', ids, ex.start, { type: 'time' }))}
                ${fld('End', input('exam', 'end', ids, ex.end, { type: 'time' }))}
                ${fld('Room', input('exam', 'room', ids, ex.room))}
              </div></div>`;
          }).join('')).join('') : '<p class="muted small">Add a course first.</p>'}
        </details>
        <details class="advanced"><summary>Advanced</summary>
          <p class="muted small">You don't need this. The official sheet loads for everyone automatically.
            Only use it if you have a newer exam sheet than the one shown above. It's used in this browser only.</p>
          <button class="btn small" data-action="upload-sheet">Use my own sheet file</button>
        </details>
      </section>`;
  }

  // ================= GPA =================

  function viewGPA() {
    const s = sem();
    const st = S.settings;
    const proj = semesterProjection(s);
    const prev = num(st.prevCGPA) || 0;
    const prevCr = num(st.prevCredits) || 0;
    const degree = num(st.degreeCredits) || 0;
    const semCredits = proj.gpa.likely.credits;

    // ---- per-course: projections or real results ----
    let courseSection;
    let topNums;
    if (s.finalsDone) {
      const res = s.courses.map((c) => ({ c, r: actualResult(c) }));
      const g = M.semesterGPA(res.map(({ c, r }) => ({ gp: isNG(c) ? null : r.gp, credits: c.credits })));
      const newCg = s.movedToHistory ? prev : M.cgpa(prev, prevCr, g.points, g.credits);
      topNums = `<div class="kpis"><div class="kpi"><span>Semester GPA</span><b class="glow xl">${f2(g.gpa)}</b></div>
        <div class="kpi"><span>CGPA</span><b class="glow xl">${f2(newCg)}</b></div>
        <div class="kpi"><span>Credits</span><b>${trim(g.credits)}</b></div></div>`;
      courseSection = `<div class="result-grid">${res.map(({ c, r }) => {
        const diff = r.pct - r.goal;
        return `<div class="card result">
          <div class="code">${esc(c.code)}</div><div class="cname">${esc(c.name)}</div>
          <div class="result-main"><b class="glow">${r.letter}</b><span>${f1(r.pct)}% · GP ${f2(r.gp)}</span></div>
          ${isNG(c) ? pill('neutral', `${c.status} · not counted`) : diff >= -1e-9 ? pill('ok', `Goal ${goalLabel(c)} reached (+${f1(diff)})`) : pill('bad', `Missed ${goalLabel(c)} by ${f1(-diff)} pts`)}
          ${r.open ? `<p class="muted small">${r.open} item(s) still have no marks (counted as 0).</p>` : ''}
        </div>`;
      }).join('')}</div>`;
    } else {
      topNums = `<div class="scen3">${MODES.map((m) => `<div class="kpi ${m}"><span>${MODE_LABEL[m]} GPA</span><b class="${m === 'likely' ? 'glow xl' : 'xl'}">${f2(proj.gpa[m].gpa)}</b><small>CGPA ${f2(proj.cgpa[m])}</small></div>`).join('')}</div>`;
      courseSection = `<div class="tbl-wrap"><table class="tbl scen">
        <thead><tr><th>Course</th><th>Cr</th><th>Best</th><th>Likely</th><th>Worst</th><th>Confidence</th></tr></thead>
        <tbody>${proj.per.map(({ c, sc }) => `<tr>
          <td><b>${esc(c.code)}</b>${isNG(c) ? ` <span class="muted small">(${c.status})</span>` : ''}</td><td>${trim(num(c.credits))}</td>
          ${MODES.map((m) => `<td><b class="${m === 'likely' ? 'glow-soft' : ''}">${sc[m].letter}</b> <span class="muted small">${f1(sc[m].pct)}% · ${f2(sc[m].gp)}</span></td>`).join('')}
          <td>${pill(sc.confidence === 'high' ? 'ok' : sc.confidence === 'medium' ? 'warn' : 'neutral', `${sc.confidence} · ${Math.round(sc.finishedShare * 100)}% done`)}</td>
        </tr>`).join('')}</tbody></table></div>
        <p class="muted small">Best = 100% on everything left. Likely = your average per component so far (your overall average if a component has nothing marked, ${trim(likelyPct())}% if nothing is marked). Worst = 0% on everything left.</p>`;
    }

    // ---- goal CGPA ----
    const goal = num(st.goalCGPA);
    let goalHtml = '';
    if (goal !== null) {
      const plan = M.goalCgpaPlan(goal, prev, prevCr, degree);
      const afterRem = degree - prevCr - semCredits;
      const afterNeed = afterRem > 0 && !s.movedToHistory
        ? (goal * degree - prev * prevCr - proj.gpa.likely.points) / afterRem : null;
      goalHtml = plan.remaining <= 0 ? `<p class="note">No credits left in the degree (credits completed ≥ degree total).</p>` : `
        <div class="kpis">
          <div class="kpi"><span>Average GPA needed on remaining ${trim(plan.remaining)} cr</span><b class="${plan.possible ? 'glow' : 'bad-text'} xl">${plan.alreadyThere ? '0.00' : f2(plan.neededAvg)}</b></div>
          <div class="kpi"><span>Max possible CGPA (4.00 on everything left)</span><b class="glow xl">${f2(plan.maxCgpa)}</b></div>
        </div>
        ${!plan.possible ? `<p class="note bad">A ${f2(goal)} CGPA is <b>impossible</b> — even 4.00 on every remaining credit gives ${f2(plan.maxCgpa)}.</p>` : ''}
        ${afterNeed !== null ? `<p class="muted small">If this semester goes as “likely” (${f2(proj.gpa.likely.gpa)}), you'd then need <b>${f2(afterNeed)}</b> over the last ${trim(afterRem)} credits${afterNeed > 4 ? ' — not possible' : ''}.</p>` : ''}`;
    }

    // ---- CGPA what-if table ----
    const whatRows = [2.5, 3.0, 3.5, 3.8, 4.0].map((g) => {
      const v = M.cgpa(prev, prevCr, g * semCredits, semCredits);
      return `<tr><td>${g.toFixed(2)}</td><td class="${v >= prev ? 'ok-text' : 'bad-text'}">${f2(v)}</td><td class="muted">${v - prev >= 0 ? '+' : ''}${(v - prev).toFixed(3)}</td></tr>`;
    }).join('');

    // ---- retake ----
    const pastOptions = [['', 'Pick a past course…']];
    S.past.forEach((p) => p.courses.forEach((pc, i) => pastOptions.push([`${p.id}:${i}`, `${p.name} · ${pc.code} · ${pc.grade} (${pc.credits} cr)`])));
    let retakeHtml = '';
    if (ui.retake) {
      const [pid, idx] = ui.retake.split(':');
      const p = S.past.find((x) => x.id === pid);
      const pc = p && p.courses[+idx];
      if (pc) {
        const oldGP = M.gradePoint(pc.grade);
        const newGP = M.gradePoint(ui.retakeGrade) ?? 0;
        const after = M.retakeEffect(prev, prevCr, num(pc.credits) || 0, oldGP, newGP);
        const withSem = s.movedToHistory ? after : M.cgpa(after, prevCr + (oldGP === null ? num(pc.credits) || 0 : 0), proj.gpa.likely.points, semCredits);
        retakeHtml = `<div class="kpis">
          <div class="kpi"><span>CGPA now</span><b>${f2(prev)}</b></div>
          <div class="kpi"><span>After retake (${esc(pc.grade)} → ${esc(ui.retakeGrade)})</span><b class="glow xl">${f2(after)}</b><small class="${after >= prev ? 'ok-text' : 'bad-text'}">${after - prev >= 0 ? '+' : ''}${(after - prev).toFixed(3)}</small></div>
          <div class="kpi"><span>…plus this semester (likely)</span><b>${f2(withSem)}</b></div>
        </div>`;
      }
    }
    const gradeOpts = M.DEFAULT_SCALE.map((r) => [r.letter, `${r.letter} (${r.gp.toFixed(2)})`]);

    // nothing entered yet: show how to start instead of a page of zeros
    if (!S.past.length && !prevCr && !s.courses.length) {
      return `<section class="card hero">
          <div class="eyebrow">Nikē · the road to victory</div>
          <h1 class="title glow">Where is your CGPA heading?</h1>
          <p class="hero-sub">Telos projects your semester GPA and CGPA before results come out, tells you what you need on each final, and shows what it takes to reach your goal.</p>
        </section>
        <section class="card">
          <h2>Start in a minute</h2>
          <div class="btn-col">
            <button class="btn primary" data-action="open-import">Import my URMS Result page</button>
            <button class="btn" data-action="load-demo">Try demo data</button>
          </div>
          <h3>Or type your current CGPA</h3>
          <div class="grid4">
            ${fld('CGPA now', input('settings', 'prevCGPA', {}, st.prevCGPA || '', { num: true, ph: '3.14' }))}
            ${fld('Credits completed', input('settings', 'prevCredits', {}, st.prevCredits || '', { num: true, ph: '67' }))}
            ${fld('Degree credits', input('settings', 'degreeCredits', {}, st.degreeCredits, { num: true }))}
            ${fld('Goal CGPA', input('settings', 'goalCGPA', {}, st.goalCGPA, { num: true }))}
          </div>
          <p class="muted small">Then add this semester's courses in COURSES.</p>
        </section>`;
    }

    return `
      <div class="section-head"><div><span class="myth">Nikē · the road to victory</span><h1 class="title glow">CGPA · ${esc(s.name)}</h1></div>
        <button class="btn ${s.finalsDone ? 'ghost' : 'primary'}" data-action="toggle-finals">${s.finalsDone ? 'Back to projections' : 'Finals done? Show real results'}</button></div>

      <section class="card hero">
        <div class="eyebrow">${s.finalsDone ? 'Real results' : 'Projection'} · ${trim(semCredits)} credits</div>
        ${topNums}
      </section>

      <section class="card"><h2>${s.finalsDone ? 'Result per course' : 'Per-course scenarios'}</h2>${courseSection}</section>

      <section class="card">
        <h2>Your record</h2>
        <div class="grid4">
          ${fld('Previous CGPA', input('settings', 'prevCGPA', {}, st.prevCGPA, { num: true }))}
          ${fld('Credits completed', input('settings', 'prevCredits', {}, st.prevCredits, { num: true }))}
          ${fld('Degree total credits', input('settings', 'degreeCredits', {}, st.degreeCredits, { num: true }))}
          ${fld('Default likely %', input('settings', 'defaultLikely', {}, st.defaultLikely, { num: true }))}
        </div>
        <button class="btn small ghost" data-action="sync-prev">Recalculate CGPA &amp; credits from history</button>
      </section>

      <section class="card">
        <h2>Goal CGPA</h2>
        <div class="grid4">${fld('Goal CGPA at graduation', input('settings', 'goalCGPA', {}, st.goalCGPA, { num: true }))}</div>
        ${goalHtml}
      </section>

      <div class="two-col">
        <section class="card">
          <h2>CGPA what-if</h2>
          <p class="muted small">If this semester's ${trim(semCredits)} credits come out at…</p>
          <table class="tbl"><thead><tr><th>Semester GPA</th><th>New CGPA</th><th>Change</th></tr></thead><tbody>${whatRows}</tbody></table>
        </section>
        <section class="card">
          <h2>Retake what-if</h2>
          <p class="muted small">A retake replaces the old grade, so your credits stay the same.</p>
          <div class="grid2">
            ${fld('Past course', select('ui', 'retake', {}, ui.retake, pastOptions))}
            ${fld('New expected grade', select('ui', 'retakeGrade', {}, ui.retakeGrade, gradeOpts))}
          </div>
          ${retakeHtml}
        </section>
      </div>

      <section class="card"><h2>CGPA over time</h2>${cgpaChart(s, proj)}</section>

      <details class="card">
        <summary><h2>Past semesters</h2></summary>
        ${S.past.map(pastBlock).join('')}
        <button class="btn small" data-action="add-past">+ Past semester</button>
      </details>

      <section class="card">
        <h2>Close this semester</h2>
        ${s.movedToHistory
          ? `<p class="muted">This semester is already in your history and in your CGPA.</p>`
          : `<p class="muted small">After results are out: adds this semester's real grades to your history and updates previous CGPA and credits.</p>
             <button class="btn" data-action="finalize-sem">Move ${esc(s.name)} into history</button>`}
      </section>`;
  }

  function pastBlock(p) {
    const calc = M.pastSemesterGPA(p.courses);
    const gradeOpts = [...M.DEFAULT_SCALE.map((r) => [r.letter, r.letter]), ...M.NON_GRADED.map((g) => [g, g])];
    const ids = { pid: p.id };
    return `<div class="past">
      <div class="past-head">
        ${fld('Semester', input('past', 'name', ids, p.name))}
        ${fld('Credits', input('past', 'credits', ids, p.credits, { num: true }))}
        ${fld('GPA', input('past', 'gpa', ids, p.gpa, { num: true }))}
        <button class="icon-btn del" data-action="del-past" data-pid="${p.id}" aria-label="Delete past semester">×</button>
      </div>
      <div class="past-courses">
        ${p.courses.map((pc, i) => `<div class="pc-row">
          ${input('pastc', 'code', { pid: p.id, idx: i }, pc.code, { ph: 'Code' })}
          ${select('pastc', 'grade', { pid: p.id, idx: i }, pc.grade, gradeOpts)}
          ${input('pastc', 'credits', { pid: p.id, idx: i }, pc.credits, { num: true, ph: 'Cr' })}
          <button class="icon-btn del" data-action="del-pastc" data-pid="${p.id}" data-idx="${i}" aria-label="Delete course">×</button>
        </div>`).join('')}
      </div>
      <div class="past-foot">
        <button class="btn small ghost" data-action="add-pastc" data-pid="${p.id}">+ Course</button>
        ${p.courses.length ? `<span class="muted small">From courses: GPA ${f2(calc.gpa)}, ${trim(calc.credits)} cr
          ${Math.abs(calc.gpa - (num(p.gpa) || 0)) > 0.005 || calc.credits !== num(p.credits) ? `<button class="btn small ghost" data-action="use-calc" data-pid="${p.id}">Use these</button>` : '✓ matches'}</span>` : ''}
      </div>
    </div>`;
  }

  // ---- SVG line chart (no library) ----
  function cgpaChart(s, proj) {
    const hist = M.cgpaHistory(S.past);
    const projected = !s.movedToHistory && proj.gpa.likely.credits > 0;
    const pts = hist.map((h) => ({ name: h.name, v: h.cgpa }));
    const m = /\((\w+)\)/.exec(s.name);
    if (projected) pts.push({ name: m ? m[1] : 'Next', v: proj.cgpa.likely, lo: proj.cgpa.worst, hi: proj.cgpa.best, proj: true });
    if (pts.length < 1) return '<p class="empty">Add past semesters to see your CGPA over time.</p>';

    const W = 640, H = 240, L = 44, R = 20, T = 18, B = 34;
    const vals = pts.flatMap((p) => [p.v, p.lo ?? p.v, p.hi ?? p.v]);
    let lo = Math.max(0, Math.floor((Math.min(...vals) - 0.1) * 10) / 10);
    let hi = Math.min(4, Math.ceil((Math.max(...vals) + 0.1) * 10) / 10);
    if (hi - lo < 0.4) { lo = Math.max(0, lo - 0.2); hi = Math.min(4, hi + 0.2); }
    const x = (i) => L + (pts.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (pts.length - 1));
    const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
    const step = hi - lo > 1.2 ? 0.5 : 0.2;
    let grid = '';
    for (let g = Math.ceil(lo / step) * step; g <= hi + 1e-9; g += step) {
      grid += `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" class="gridline"/><text x="${L - 8}" y="${y(g) + 4}" class="axis" text-anchor="end">${g.toFixed(1)}</text>`;
    }
    const real = pts.filter((p) => !p.proj);
    const line = real.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.v)}`).join(' ');
    const last = real.length - 1;
    const pj = projected ? pts[pts.length - 1] : null;
    const pi = pts.length - 1;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="CGPA over time">
      <defs>
        <linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#8e6518"/><stop offset="1" stop-color="#c99a35"/></linearGradient>
      </defs>
      ${grid}
      ${real.length > 1 ? `<path d="${line}" fill="none" stroke="url(#lg)" stroke-width="2.5"/>` : ''}
      ${pj && last >= 0 ? `<path d="M${x(last)},${y(real[last].v)} L${x(pi)},${y(pj.v)}" stroke="#17304d" stroke-width="2" stroke-dasharray="5 5" fill="none" opacity=".8"/>
        <line x1="${x(pi)}" x2="${x(pi)}" y1="${y(pj.hi)}" y2="${y(pj.lo)}" stroke="#17304d" stroke-width="6" stroke-linecap="round" opacity=".18"/>` : ''}
      ${pts.map((p, i) => `
        <circle cx="${x(i)}" cy="${y(p.v)}" r="${p.proj ? 5.5 : 4}" class="${p.proj ? 'pt proj' : 'pt'}"/>
        <text x="${x(i)}" y="${y(p.v) - 11}" text-anchor="middle" class="val">${p.v.toFixed(2)}</text>
        <text x="${x(i)}" y="${H - 10}" text-anchor="middle" class="axis">${esc(p.name)}${p.proj ? '*' : ''}</text>`).join('')}
    </svg>
    ${pj ? `<p class="muted small">* Projected after ${esc(s.name)}: likely ${f2(pj.v)} (range ${f2(pj.lo)} – ${f2(pj.hi)}).</p>` : ''}`;
  }

  // ================= settings modal =================

  function viewModal() {
    if (ui.modal === 'welcome') return viewWelcome();
    if (ui.modal === 'import') return viewImport();
    if (ui.modal !== 'settings') return '';
    return `<div class="overlay" data-action="close-modal">
      <div class="sheet card" role="dialog" aria-modal="true" aria-label="Settings" data-stop="1">
        <div class="section-head"><h2>Semesters &amp; data</h2><button class="icon-btn" data-action="close-modal" aria-label="Close">×</button></div>
        <h3>Semesters</h3>
        ${S.semesters.map((s) => `<div class="sem-row">
          ${input('sem', 'name', { pid: s.id }, s.name, { label: 'Semester name' })}
          <span class="muted small">${s.courses.length} courses</span>
          <button class="icon-btn del" data-action="del-sem" data-pid="${s.id}" aria-label="Delete semester">×</button>
        </div>`).join('')}
        <button class="btn small" data-action="add-sem">+ Semester</button>
        <h3>Backup</h3>
        <p class="muted small">Your data is saved automatically in this browser only. Export a backup now and then — clearing browser data deletes it.</p>
        <div class="btn-row">
          <button class="btn primary" data-action="export">Export JSON</button>
          <button class="btn" data-action="import">Import JSON</button>
          <button class="btn" data-action="open-import">Import from URMS</button>
          <button class="btn" data-action="load-demo">Load demo data</button>
          <button class="btn danger" data-action="reset">Erase everything</button>
        </div>
        <p class="muted small"><a href="test.html">Run the math tests →</a></p>
      </div>
    </div>`;
  }

  const sheetWrap = (label, body) => `<div class="overlay" data-action="close-modal">
      <div class="sheet card" role="dialog" aria-modal="true" aria-label="${esc(label)}" data-stop="1">${body}</div></div>`;

  function viewWelcome() {
    return sheetWrap('Welcome', `
      <div class="section-head"><div><span class="myth">τέλος · the goal</span><h2>Welcome to Telos</h2></div><button class="icon-btn" data-action="close-modal" aria-label="Close">×</button></div>
      <ol class="guide">
        <li><b>See where your CGPA is heading.</b> Your semester GPA and CGPA, best, likely and worst case, before results come out. Set a goal CGPA and see exactly what it takes, or what a retake would do.</li>
        <li><b>Know what you need in every course.</b> Enter your quiz and midterm marks. Telos tells you the exact marks you need on the final for the grade you want.</li>
        <li><b>See your exam routine.</b> Tap your courses and get dates, rooms, a countdown, and how much time you have between exams.</li>
      </ol>
      <p class="muted small">Everything stays in this browser. Nothing is uploaded, and there's no login. Telos never asks for your URMS password.</p>
      <div class="btn-col">
        <button class="btn primary" data-action="open-import">Start with my URMS results (copy or screenshot)</button>
        <button class="btn" data-action="load-demo">Try demo data</button>
        <button class="btn" data-action="start-exams">Just show my exams</button>
      </div>`);
  }

  function viewImport() {
    const st = ui.imp || (ui.imp = { text: '', busy: false, msg: '', preview: null });
    let preview = '';
    const p = st.preview;
    if (p && p.type === 'result') {
      const t = p.telos;
      preview = `<div class="card inset"><h3>Found on your Result page</h3>
        <p>CGPA <b>${f2(t.cgpa)}</b> · ${trim(t.credits)} credits · ${t.past.length} finished semesters</p>
        ${t.past.map((x) => `<div class="muted small">${esc(x.name)}: GPA ${f2(x.gpa)} · ${x.courses.map((c) => `${esc(c.code)} ${esc(c.grade)}`).join(', ')}</div>`).join('')}
        ${t.registered.map((x) => `<p class="small"><b>${esc(x.name)}</b> (registered): ${x.courses.map((c) => esc(c.code)).join(', ')}</p>`).join('')}
        <button class="btn primary" data-action="import-apply">Add to Telos</button></div>`;
    } else if (p && p.type === 'schedule') {
      preview = `<div class="card inset"><h3>Found on your Schedule page${p.data.semester ? ` · ${esc(U.semesterName(p.data.semester))}` : ''}</h3>
        ${p.data.courses.map((c) => `<div class="small"><b>${esc(c.code)}</b> ${esc(c.title)} · sec ${esc(c.section)} · ${c.schedule.map((s) => `${s.day} ${fmtTime(s.start)}`).join(', ')}</div>`).join('')}
        <button class="btn primary" data-action="import-apply">Add to Telos</button></div>`;
    }
    return sheetWrap('Import from URMS', `
      <div class="section-head"><h2>Import from URMS</h2><button class="icon-btn" data-action="close-modal" aria-label="Close">×</button></div>
      <p class="small">Open <b>urms-online.ulab.edu.bd</b> and go to <b>Result</b> (grades and CGPA) or <b>Schedule</b> (sections and class times). Then either:</p>
      <ol class="guide small">
        <li>Select the whole page, copy it and paste it below, <b>or</b></li>
        <li>Take a screenshot and choose it here. Telos reads the text on your device.</li>
      </ol>
      <textarea id="imp-text" class="in" rows="5" placeholder="Paste the Result or Schedule page here">${esc(st.text)}</textarea>
      <div class="btn-row">
        <button class="btn primary" data-action="import-read" ${st.busy ? 'disabled' : ''}>Read pasted text</button>
        <button class="btn" data-action="import-shot" ${st.busy ? 'disabled' : ''}>Choose screenshot</button>
      </div>
      ${st.msg ? `<p class="small ${st.err ? 'bad-text' : 'muted'}">${esc(st.msg)}</p>` : ''}
      ${preview}
      <p class="muted small">Check what Telos found before adding it. Never type your URMS password anywhere except URMS itself.</p>`);
  }

  // ================= render =================

  function render() {
    // remember focus + scroll so typing and tabbing through fields feels normal
    const ae = document.activeElement;
    const k = ae && ae.dataset ? ae.dataset.k : null;
    const y = window.scrollY;

    $('semsel').innerHTML = select('cursem', 'id', {}, S.currentSemesterId, S.semesters.map((s) => [s.id, s.name]), { cls: 'sem-select', label: 'Semester' });
    learnTitles();
    const view = { today: viewToday, courses: viewCourses, exams: viewExams, gpa: viewGPA }[ui.tab] || viewGPA;
    const banner = S.demo ? `<div class="demo-banner">You're looking at <b>demo data</b> (a sample ULAB student, sample marks). <button class="link" data-action="reset">Clear it and start mine</button></div>` : '';
    const footer = `<footer class="credit">Developed by <a href="https://github.com/aastha-droid" target="_blank" rel="noopener">Aastha</a> · <button class="link" data-action="open-guide">How it works</button></footer>`;
    $('main').innerHTML = `${banner}<div class="view ${ui.animate ? 'enter' : ''}">${view()}</div>${footer}`;
    $('modal').innerHTML = viewModal();
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));

    if (ui.animate) {
      ui.animate = false;
      window.scrollTo(0, 0);
    } else {
      window.scrollTo(0, y);
      if (k) {
        const el = document.querySelector(`[data-k="${CSS.escape(k)}"]`);
        if (el) el.focus({ preventScroll: true });
      }
    }
  }

  let queued = false;
  function scheduleRender() {
    if (queued) return;
    queued = true;
    // wait one tick so the browser can move focus to the next field first
    setTimeout(() => { queued = false; render(); }, 0);
  }

  function navigate(tab, courseId) {
    ui.tab = tab;
    ui.courseId = courseId || null;
    ui.animate = true;
    localStorage.setItem('telos.tab', tab);
    render();
  }

  // ================= actions (buttons) =================

  const commit = () => { save(); render(); };

  const ACTIONS = {
    tab: (ds) => navigate(ds.tab),
    'open-course': (ds) => navigate('courses', ds.cid),
    back: () => navigate('courses'),

    'add-course': () => {
      const c = D.makeCourse({ code: '', name: 'New course' });
      sem().courses.push(c);
      save();
      navigate('courses', c.id);
    },
    'del-course': (ds) => {
      const c = getCourse(ds.cid);
      if (!confirm(`Delete ${c.code || c.name}? This cannot be undone (unless you have a backup).`)) return;
      sem().courses = sem().courses.filter((x) => x.id !== ds.cid);
      save();
      navigate('courses');
    },
    'apply-template': (ds) => {
      const c = getCourse(ds.cid);
      if (c.components.length && !confirm('Replace all components (and their marks) with this template?')) return;
      D.applyTemplate(c, ds.tpl);
      commit();
    },
    'add-comp': (ds) => { getCourse(ds.cid).components.push(D.makeComponent('New component', 10, 1)); commit(); },
    'del-comp': (ds) => {
      const c = getCourse(ds.cid);
      const comp = getComp(ds.cid, ds.mid);
      if (!confirm(`Delete the component "${comp.name}" and its items?`)) return;
      c.components = c.components.filter((x) => x.id !== ds.mid);
      commit();
    },
    'add-item': (ds) => {
      const comp = getComp(ds.cid, ds.mid);
      const last = comp.items[comp.items.length - 1];
      comp.items.push(D.makeItem(`${comp.name} ${comp.items.length + 1}`, last ? last.outOf : 10));
      commit();
    },
    'del-item': (ds) => {
      const comp = getComp(ds.cid, ds.mid);
      comp.items = comp.items.filter((i) => i.id !== ds.iid);
      commit();
    },
    'add-sched': (ds) => { getCourse(ds.cid).schedule.push({ day: 'Sun', start: '', end: '', room: '' }); commit(); },
    'del-sched': (ds) => { getCourse(ds.cid).schedule.splice(+ds.idx, 1); commit(); },
    'reset-scale': (ds) => { getCourse(ds.cid).scale = M.cloneScale(); commit(); },

    'toggle-finals': () => { sem().finalsDone = !sem().finalsDone; commit(); },
    'sync-prev': () => {
      const h = M.cgpaHistory(S.past);
      if (!h.length) return;
      S.settings.prevCGPA = Math.round(h[h.length - 1].cgpa * 100) / 100;
      S.settings.prevCredits = h[h.length - 1].credits;
      toast(`Previous CGPA ${f2(S.settings.prevCGPA)}, ${S.settings.prevCredits} credits`);
      commit();
    },
    'add-past': () => { S.past.push({ id: D.uid(), name: 'New', credits: 0, gpa: 0, courses: [] }); commit(); },
    'del-past': (ds) => {
      if (!confirm('Delete this past semester?')) return;
      S.past = S.past.filter((p) => p.id !== ds.pid);
      commit();
    },
    'add-pastc': (ds) => { S.past.find((p) => p.id === ds.pid).courses.push({ code: '', grade: 'B', credits: 3 }); commit(); },
    'del-pastc': (ds) => { S.past.find((p) => p.id === ds.pid).courses.splice(+ds.idx, 1); commit(); },
    'use-calc': (ds) => {
      const p = S.past.find((x) => x.id === ds.pid);
      const g = M.pastSemesterGPA(p.courses);
      p.gpa = Math.round(g.gpa * 100) / 100;
      p.credits = g.credits;
      commit();
    },
    'finalize-sem': () => {
      const s = sem();
      const rows = s.courses.map((c) => ({ c, r: actualResult(c) }));
      const g = M.semesterGPA(rows.map(({ c, r }) => ({ gp: isNG(c) ? null : r.gp, credits: c.credits })));
      if (!confirm(`Add ${s.name} to history with GPA ${f2(g.gpa)} over ${trim(g.credits)} credits, and update your CGPA?`)) return;
      const m = /\((\w+)\)/.exec(s.name);
      S.past.push({
        id: D.uid(), name: m ? m[1] : s.name, credits: g.credits, gpa: Math.round(g.gpa * 100) / 100,
        courses: rows.map(({ c, r }) => ({ code: c.code, grade: isNG(c) ? c.status : r.letter, credits: num(c.credits) || 0 }))
      });
      const prev = num(S.settings.prevCGPA) || 0;
      const prevCr = num(S.settings.prevCredits) || 0;
      S.settings.prevCGPA = Math.round(M.cgpa(prev, prevCr, g.points, g.credits) * 100) / 100;
      S.settings.prevCredits = prevCr + g.credits;
      s.movedToHistory = true;
      s.finalsDone = true;
      toast('Semester added to history');
      commit();
    },

    'open-settings': () => { ui.modal = 'settings'; render(); },
    'close-modal': (ds, el, e) => {
      // clicking inside the sheet shouldn't close it — only the backdrop or the × button
      if (el.classList.contains('overlay') && e.target.closest('[data-stop]')) return;
      if (ui.modal === 'welcome') closeWelcome();
      ui.modal = null;
      render();
    },
    'add-sem': () => {
      const s = D.makeSemester('New semester');
      S.semesters.push(s);
      S.currentSemesterId = s.id;
      ui.courseId = null;
      commit();
    },
    'del-sem': (ds) => {
      if (S.semesters.length <= 1) { toast('You need at least one semester.'); return; }
      const s = S.semesters.find((x) => x.id === ds.pid);
      if (!confirm(`Delete "${s.name}" and all its courses?`)) return;
      S.semesters = S.semesters.filter((x) => x.id !== ds.pid);
      if (S.currentSemesterId === ds.pid) S.currentSemesterId = S.semesters[0].id;
      ui.courseId = null;
      commit();
    },
    export: () => {
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `telos-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('Backup downloaded');
    },
    import: () => $('importFile').click(),
    reset: () => {
      const wasDemo = S.demo;
      if (!wasDemo && !confirm('Erase ALL your data in this browser? Export a backup first if unsure.')) return;
      S = D.emptyState();
      ui.modal = null;
      ui.courseId = null;
      commit();
      toast(wasDemo ? 'Demo cleared. Add your own courses.' : 'Everything erased');
    },

    // ----- welcome guide + demo -----
    'open-guide': () => { ui.modal = 'welcome'; render(); },
    'start-exams': () => {
      closeWelcome();
      navigate('exams');
      setTimeout(() => { const el = $('exam-search'); if (el) el.focus(); }, 50);
    },
    'load-demo': () => {
      const hasData = !S.demo && (S.past.length || S.semesters.some((s) => s.courses.length));
      if (hasData && !confirm('Demo data replaces what you have in this browser. Export a backup first if you need it. Continue?')) return;
      S = D.demoState();
      closeWelcome();
      ui.courseId = null;
      save();
      navigate('exams');
      toast('Demo data loaded');
    },

    // ----- exam routine -----
    'add-exam': (ds) => {
      const code = ds.code;
      const s = sem();
      let c = s.courses.find((x) => X.normCode(x.code) === code);
      if (c) c.section = ds.sec;
      else {
        c = D.makeCourse({ code, name: COURSE_TITLES[code] || code, section: ds.sec, credits: /L$|\d{2}[02468]$/.test(code) ? 1 : 3 }, 'blank');
        s.courses.push(c);
      }
      ui.q = '';
      commit();
      toast(`${code} sec ${ds.sec} added`);
    },
    'set-section': (ds) => { getCourse(ds.cid).section = ds.sec; commit(); },
    ics: () => {
      const items = routineFor(sem()).items.filter((x) => !x.done).map((x) => Object.assign({}, x, { title: x.title, label: KIND_LABEL[x.kind] }));
      const blob = new Blob([X.toICS(items, 'exam')], { type: 'text/calendar' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'telos-exams.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('Open the file to add the exams to your calendar');
    },
    'upload-sheet': () => $('sheetFile').click(),
    'clear-sheet': () => { localStorage.removeItem(SHEET_KEY); sheet.status = 'loading'; render(); loadSheet(); },

    // ----- URMS import -----
    'open-import': () => { localStorage.setItem('telos.welcomed', '1'); ui.imp = null; ui.modal = 'import'; render(); },
    'import-read': () => {
      ui.imp.text = $('imp-text').value;
      readImport(ui.imp.text);
    },
    'import-shot': () => $('shotFile').click(),
    'import-apply': () => applyImport()
  };

  function closeWelcome() {
    localStorage.setItem('telos.welcomed', '1');
    ui.modal = null;
  }

  /** Decide whether the text is a Result page or a Schedule page, and preview it. */
  function readImport(text) {
    const st = ui.imp;
    st.err = false;
    const res = U.parseResultText(text);
    const sch = U.parseScheduleText(text);
    if (res.courses.length >= sch.courses.length && (res.courses.length || res.semesters.length)) {
      st.preview = { type: 'result', telos: U.resultToTelos(res) };
      st.msg = `Read ${res.courses.length} courses.`;
    } else if (sch.courses.length) {
      st.preview = { type: 'schedule', data: sch };
      st.msg = `Read ${sch.courses.length} courses.`;
    } else {
      st.preview = null;
      st.err = true;
      st.msg = "Couldn't find courses in that. Copy the whole Result or Schedule page, or try a sharper screenshot.";
    }
    render();
  }

  /** Find (or make) the semester for a URMS code like "263". */
  function semesterFor(code) {
    const name = U.semesterName(code);
    let s = S.semesters.find((x) => x.name.includes(`(${code})`));
    if (!s) {
      const blank = S.semesters.length === 1 && !S.semesters[0].courses.length && S.semesters[0].name === 'My semester' ? S.semesters[0] : null;
      s = blank || D.makeSemester(name);
      s.name = name;
      if (!blank) S.semesters.push(s);
    }
    return s;
  }

  function applyImport() {
    const p = ui.imp && ui.imp.preview;
    if (!p) return;
    if (S.demo) S = D.emptyState();   // never mix someone's real data into the demo
    if (p.type === 'result') {
      const t = p.telos;
      S.past = t.past.map((x) => ({ id: D.uid(), name: x.name, credits: x.credits ?? 0, gpa: x.gpa ?? 0, courses: x.courses.map((c) => ({ code: c.code, grade: c.grade, credits: c.credits })) }));
      if (t.cgpa !== null) S.settings.prevCGPA = t.cgpa;
      if (t.credits !== null) S.settings.prevCredits = t.credits;
      t.registered.forEach((r) => {
        const s = semesterFor(r.code);
        r.courses.forEach((c) => {
          if (!s.courses.some((x) => X.normCode(x.code) === c.code)) s.courses.push(D.makeCourse({ code: c.code, name: c.title, credits: c.credits }, 'blank'));
        });
      });
      // the earliest registered semester is the one you're in now
      if (t.registered.length) S.currentSemesterId = semesterFor(t.registered[0].code).id;
    } else {
      const d = p.data;
      const s = d.semester ? semesterFor(d.semester) : sem();
      d.courses.forEach((c) => {
        let x = s.courses.find((k) => X.normCode(k.code) === c.code);
        if (!x) { x = D.makeCourse({ code: c.code, name: c.title }, 'blank'); s.courses.push(x); }
        x.section = c.section;
        x.schedule = c.schedule;
      });
    }
    ui.modal = null;
    ui.imp = null;
    commit();
    toast('Imported. Check the Courses and GPA tabs.');
  }

  // ================= event listeners =================

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = ACTIONS[el.dataset.action];
    if (fn) fn(el.dataset, el, e);
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.dataset || !el.dataset.scope || el.dataset.live) return;
    applyField(el);
    save();
    scheduleRender();
  });

  // live fields (what-if, exam search): update only the results box while you type
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'exam-search') {
      ui.q = el.value;
      $('search-results').innerHTML = searchResults(ui.q);
      return;
    }
    if (!el.dataset || !el.dataset.live) return;
    applyField(el);
    save();
    const box = $('whatif-results');
    const c = getCourse(el.dataset.cid);
    if (box && c) box.innerHTML = whatIfResults(c);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ui.modal) { if (ui.modal === 'welcome') closeWelcome(); ui.modal = null; render(); }
  });

  $('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        S = D.importState(reader.result);
        ui.modal = null;
        ui.courseId = null;
        commit();
        toast('Backup imported');
      } catch (err) {
        toast(err.message);
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  // refresh countdowns once a minute (skip while typing)
  setInterval(() => {
    const a = document.activeElement;
    if (!a || !a.dataset || (!a.dataset.scope && !a.dataset.k && a.tagName !== 'TEXTAREA')) render();
  }, 60000);

  // the university's exam sheet, uploaded by you (kept in this browser)
  $('sheetFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = await parseXlsx(await file.arrayBuffer());
      localStorage.setItem(SHEET_KEY, JSON.stringify(data));
      Object.assign(sheet, { data, source: 'uploaded', status: 'ready' });
      toast(`Exam sheet loaded: ${data.exams.length} exams`);
    } catch (err) {
      toast(err.message);
    }
    render();
  });

  // a URMS screenshot -> text, read on this device with Tesseract.js
  $('shotFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !ui.imp) return;
    ui.imp.busy = true;
    ui.imp.err = false;
    ui.imp.msg = 'Reading the screenshot… (the first time takes a little longer)';
    render();
    try {
      await loadScript(TESSERACT);
      const out = await window.Tesseract.recognize(file, 'eng');
      ui.imp.text = out.data.text;
      ui.imp.busy = false;
      readImport(ui.imp.text);
    } catch (err) {
      ui.imp.busy = false;
      ui.imp.err = true;
      ui.imp.msg = err.message || 'Could not read that image.';
      render();
    }
  });

  render();
  loadSheet();
})();
