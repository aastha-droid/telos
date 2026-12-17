/* =========================================================
   Telos — tests.js
   Example cases for the pure math functions, the exam-sheet
   reader (exams.js) and the URMS importer (urms.js).
   Open test.html in a browser to see the results.
   ========================================================= */
(function (global) {
  'use strict';
  const M = global.TelosMath;
  const D = global.TelosData;
  const results = [];

  function approx(name, got, want, tol) {
    tol = tol ?? 0.005;
    results.push({ name, pass: Math.abs(got - want) <= tol, got: Number(got).toFixed(4), want: String(want) });
  }
  function equal(name, got, want) {
    results.push({ name, pass: got === want, got: String(got), want: String(want) });
  }
  const comp = (course, name) => course.components.find((c) => c.name === name);

  // ---- 1. Template B, goal A- (85), 4 quizzes, Quiz 1 = 18/25 ----
  {
    const c = D.makeCourse({ goal: { type: 'letter', letter: 'A-' } }, 'B');
    const q = comp(c, 'Quizzes');
    q.items[0].obtained = 18;
    q.items[0].outOf = 25;
    const s = M.componentStats(q);
    approx('Quiz item worth = 15 / 4 = 3.75', s.worth, 3.75);
    approx('Earned on Quiz 1 = 0.72 x 3.75 = 2.70', s.earned, 2.7);
    approx('Lost on Quiz 1 = 3.75 - 2.70 = 1.05', s.lost, 1.05);
    const r = M.courseRequirement(c);
    approx('Remaining points = 100 - 3.75 = 96.25', r.stats.remaining, 96.25);
    approx('Needed points = 85 - 2.70 = 82.30', r.needed, 82.3);
    approx('Required average on remaining = 82.30 / 96.25 = 85.51%', r.requiredPct, 85.506, 0.01);
    equal('Status is reachable', r.status, 'reachable');
    const quizRow = M.idealVsActual(c).find((x) => x.name === 'Quizzes');
    approx('Quiz pace needed on the other 3 quizzes = 89.33%', quizRow.pace, 89.333, 0.01);
    approx('Ideal-vs-actual diff on quizzes = 2.70 - 3.19 = -0.49', quizRow.diff, -0.4875);
    const sc = M.courseScenarios(c, 75);
    approx('Likely scenario uses 72% everywhere -> 72%', sc.likely.pct, 72);
    equal('Likely letter = B-', sc.likely.letter, 'B-');
    equal('Confidence is low (3.75% finished)', sc.confidence, 'low');
  }

  // ---- 2. Semester 262 GPA from seed courses = 2.90, and every past semester matches ----
  {
    const seed = D.demoState();
    seed.past.forEach((p) => {
      approx(`Semester ${p.name} GPA from courses = ${p.gpa.toFixed(2)}`, M.pastSemesterGPA(p.courses).gpa, p.gpa);
      approx(`Semester ${p.name} credits = ${p.credits}`, M.pastSemesterGPA(p.courses).credits, p.credits, 0);
    });
    const hist = M.cgpaHistory(seed.past);
    approx('CGPA from all past semesters ~ 3.14', hist[hist.length - 1].cgpa, 3.14);
    approx('Credits completed = 67', hist[hist.length - 1].credits, 67, 0);
  }

  // ---- 3. Letters and grade points ----
  equal('95 -> A+', M.letterFromPercent(95).letter, 'A+');
  equal('94.99 -> A', M.letterFromPercent(94.99).letter, 'A');
  equal('85 -> A-', M.letterFromPercent(85).letter, 'A-');
  equal('84.9 -> B+', M.letterFromPercent(84.9).letter, 'B+');
  equal('49.9 -> F', M.letterFromPercent(49.9).letter, 'F');
  equal('B+ = 3.3', M.gradePoint('B+'), 3.3);
  equal('W is not counted (null)', M.gradePoint('W'), null);
  approx('W excluded from GPA: A(3) + W(3) = 4.00', M.pastSemesterGPA([{ grade: 'A', credits: 3 }, { grade: 'W', credits: 3 }]).gpa, 4);

  // ---- 4. Required average edge cases ----
  equal('Needed <= 0 -> goal secured', M.requiredAverage(85, 86, 10).status, 'secured');
  equal('Needed > remaining -> impossible', M.requiredAverage(85, 40, 30).status, 'impossible');
  equal('Nothing left, goal missed -> missed', M.requiredAverage(85, 80, 0).status, 'missed');

  // ---- 5. Best N ----
  {
    const q = { weight: 15, expected: 4, bestN: 3, items: [
      { obtained: 10, outOf: 10 }, { obtained: 5, outOf: 10 }, { obtained: 8, outOf: 10 }, { obtained: null, outOf: 10 }] };
    const s = M.componentStats(q);
    approx('Best 3 of 4: worth = 15 / 3 = 5', s.worth, 5);
    approx('Best 3 of 4: earned = (1 + .8 + .5) x 5 = 11.5', s.earned, 11.5);
    approx('Best 3 of 4: max possible = (1 + 1 + .8) x 5 = 14', s.maxPossible, 14);
  }

  // ---- 6. What-if: template C, midterm 16 vs 18 out of 25 (quizzes + project assumed 100%) ----
  {
    const c = D.makeCourse({ goal: { type: 'letter', letter: 'A-' } }, 'C');
    const a = M.whatIfFinal(c, { midFraction: 16 / 25, likelyPct: 75 });
    const b = M.whatIfFinal(c, { midFraction: 18 / 25, likelyPct: 75 });
    approx('Mid 16/25 -> need 34/40 on final', a.marks, 34);
    approx('Mid 16/25 -> need 85% on final', a.neededPct, 85);
    approx('Mid 18/25 -> need 32/40 on final', b.marks, 32);
    approx('Mid 18/25 -> need 80% on final', b.neededPct, 80);
  }

  // ---- 7. Fresh course scenarios ----
  {
    const c = D.makeCourse({}, 'A');
    const sc = M.courseScenarios(c, 75);
    equal('Nothing finished: likely = 75% -> B', sc.likely.letter, 'B');
    equal('Best = A+', sc.best.letter, 'A+');
    equal('Worst = F', sc.worst.letter, 'F');
  }

  // ---- 8. CGPA, goal CGPA and retake ----
  approx('CGPA projection: 3.14 x 67 + 3.50 x 14 -> 3.2022', M.cgpa(3.14, 67, 3.5 * 14, 14), 3.2022, 0.0005);
  {
    const plan = M.goalCgpaPlan(3.3, 3.14, 67, 140);
    approx('Goal 3.30: needed average over 73 remaining credits = 3.4468', plan.neededAvg, 3.4468, 0.0005);
    approx('Max possible CGPA with all 4.00 = 3.5884', plan.maxCgpa, 3.5884, 0.0005);
    equal('Goal 3.30 is possible', plan.possible, true);
    equal('Goal 3.80 is impossible', M.goalCgpaPlan(3.8, 3.14, 67, 140).possible, false);
  }
  approx('Retake CSE2103 D -> A replaces grade: 3.2519', M.retakeEffect(3.14, 67, 3, 1.5, 4.0), 3.2519, 0.0005);

  // ---- 9. Exam sheet cells (real examples from ULAB's Fall 2026 sheet) ----
  const X = global.TelosExams;
  {
    const a = X.parseCell('STA 2101 / 0542-014-2101 - 2 - PB 205 - ASR');
    equal('Cell: code', a.codes[0], 'STA2101');
    equal('Cell: section', a.section, '2');
    equal('Cell: room', a.room, 'PB 205');
    equal('Cell: faculty initials', a.faculty, 'ASR');
    equal('Cell with only the new code -> CSE1203', X.parseCell('CSE / 0613-014-1203- 4 - PD 210 - AATL').codes[0], 'CSE1203');
    equal('Lab code with L -> ESS1105L', X.parseCell('ESS / 0511-018-1105L -1 - PA 110 - SSaha ').codes[0], 'ESS1105L');
    equal('Section "01" -> "1"', X.parseCell('GED 2159 - 01 - PC 206 - ABMSR (for Engin.)').section, '1');
    equal('Note kept', X.parseCell('GED 2159 - 01 - PC 206 - ABMSR (for Engin.)').note, 'for Engin.');
    equal('Room note does not hide faculty', X.parseCell('CSE 1101 - 1 - PA 407 ( PB 106) - AFMM').faculty, 'AFMM');
    equal('Empty cell -> null', X.parseCell(''), null);
    equal('Time slot with ":" separator', JSON.stringify(X.parseSlot('3:15 pm : 5:15 pm')), '{"start":"15:15","end":"17:15"}');
    equal('Date is day/month/year', X.parseDate('Tuesday\n15/12/2026'), '2026-12-15');
  }

  // ---- 10. A small sheet -> exams, matching, gaps ----
  {
    const rows = [
      ['Final Exam Schedule for Fall 2026'],
      ['Day /\nTime', '8:00 am - 10:00 am', '10:15 am - 12:15 pm', '1:00 pm - 3:00 pm', '3:15 pm : 5:15 pm'],
      ['Sunday\n20/12/2026', '', '', '', 'STA 2101 / 0542-014-2101 - 2 - PB 205 - ASR'],
      ['', 'STA 2101 - 1 - PD 207 - ASR', '', '', ''],
      ['Day /\nTime', '8:00 am - 10:00 am', '10:15 am - 12:15 pm', '1:00 pm - 3:00 pm', '3:15 pm : 5:15 pm'],
      ['Monday\n21/12/2026', '', 'CSE 2203 / 0613-014-2203 - 3 - PD 208 - RWAIK', 'GED 2159 - 1 - PC 206 - ABMSR', ''],
      ['Faculty Members'],
      ['ASR - Atanu Shuvam Roy'],
      ['', '', '', '', 'Updated on 7 December 2026']
    ];
    const sh = X.parseExamSheet(rows);
    equal('Sheet: 4 exams found', sh.exams.length, 4);
    equal('Sheet: kind = final', sh.kind, 'final');
    equal('Sheet: semester', sh.semester, 'Fall 2026');
    equal('Sheet: updated date', sh.updated, 'Updated 7 December 2026');
    equal('Second row of a day keeps the date', X.findExams(sh.exams, 'STA2101', '1')[0].date, '2026-12-20');
    equal('Faculty initials -> full name', X.findExams(sh.exams, 'sta 2101', '2')[0].facultyName, 'Atanu Shuvam Roy');
    equal('Without a section, both sections match', X.findExams(sh.exams, 'STA2101').length, 2);

    const mine = ['STA2101|2', 'CSE2203|3', 'GED2159|1'].map((k) => X.findExams(sh.exams, k.split('|')[0], k.split('|')[1])[0]);
    const r = X.buildRoutine(mine, new Date('2026-12-17T12:00'));
    equal('Routine sorted by time', r.items.map((x) => x.code).join(' '), 'STA2101 CSE2203 GED2159');
    equal('STA -> CSE: 17 h, one night', r.items[1].gapBefore.text, '17 h gap · one night to prepare');
    equal('CSE -> GED: 45 min, back-to-back', r.items[2].gapBefore.level, 'tight');
    equal('Tightest gap = 45 min', r.tightest.text, '45 min');
    const clash = X.buildRoutine([mine[1], Object.assign({}, mine[1], { code: 'X' })], new Date('2026-12-17'));
    equal('Same slot twice = clash', clash.clashes, 1);
  }

  // ---- 11. URMS pages ----
  const U = global.TelosURMS;
  {
    const res = U.parseResultText('CGPA: 3.14\nTotal Credit Hours completed :67.0\n262\t14.0\t2.90\t3.14\n262\tCSE2103\tObject Oriented Programming\t\t3.0\tD\n243\tPHY1101\tPhysics I\tCORE\t3.0\tW\n263\tSTA2101\tStatistics and Probability\t\t3.0\t\t');
    equal('Result: CGPA', res.cgpa, 3.14);
    equal('Result: credits', res.credits, 67);
    equal('Result: 3 courses', res.courses.length, 3);
    equal('Result: W kept as W', res.courses[1].grade, 'W');
    const t = U.resultToTelos(res);
    equal('Result: graded semesters -> history', t.past.map((p) => p.name).join(','), '243,262');
    equal('Result: ungraded 263 -> registered', t.registered[0].name, 'Fall 2026 (263)');
    const sch = U.parseScheduleText('Semester: 271 (Spring 2027)\nCSE2305 Operating Systems 2 MON 10:50 AM - 12:10 PM PC206 Not Available Select\nWED 10:50 AM - 12:10 PM PC206');
    equal('Schedule: semester', sch.semester, '271');
    equal('Schedule: section', sch.courses[0].section, '2');
    equal('Schedule: second day joins the course', sch.courses[0].schedule.map((x) => x.day).join(','), 'Mon,Wed');
    equal('Schedule: 12-hour -> 24-hour', sch.courses[0].schedule[0].end, '12:10');
  }

  // ---- output ----
  global.TelosTestResults = results;
  if (typeof document !== 'undefined') {
    const passed = results.filter((r) => r.pass).length;
    document.getElementById('summary').innerHTML =
      `<b class="${passed === results.length ? 'pass' : 'fail'}">${passed} / ${results.length} passed</b>`;
    document.getElementById('rows').innerHTML = results.map((r) => `
      <tr class="${r.pass ? 'pass' : 'fail'}">
        <td>${r.pass ? 'PASS' : 'FAIL'}</td><td>${r.name}</td><td>${r.got}</td><td>${r.want}</td>
      </tr>`).join('');
  } else {
    results.forEach((r) => console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}  (got ${r.got}, want ${r.want})`));
    console.log(`${results.filter((r) => r.pass).length} / ${results.length} passed`);
  }
})(typeof window !== 'undefined' ? window : globalThis);
