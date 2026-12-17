/* =========================================================
   Telos — math.js
   ---------------------------------------------------------
   ALL the grade math lives here as small PURE functions.
   "Pure" means: they only read their inputs and return a
   result. No DOM, no localStorage, no side effects.
   That is what makes them easy to test (see test.html).

   Units used everywhere:
   - A course is worth 100 points in total.
   - A component (e.g. "Midterm") has a weight in points (e.g. 25).
   - A "fraction" is a score between 0 and 1 (18/25 = 0.72).
   - A "pct" is a percentage between 0 and 100.
   ========================================================= */
(function (global) {
  'use strict';

  // Letters that are NOT counted in credits or GPA.
  const NON_GRADED = ['W', 'I', 'S', 'AW'];

  // Default grade scale. `min` is the lowest % for that letter.
  const DEFAULT_SCALE = [
    { letter: 'A+', min: 95, gp: 4.0 },
    { letter: 'A',  min: 90, gp: 4.0 },
    { letter: 'A-', min: 85, gp: 3.8 },
    { letter: 'B+', min: 80, gp: 3.3 },
    { letter: 'B',  min: 75, gp: 3.0 },
    { letter: 'B-', min: 70, gp: 2.8 },
    { letter: 'C+', min: 65, gp: 2.5 },
    { letter: 'C',  min: 60, gp: 2.2 },
    { letter: 'D',  min: 50, gp: 1.5 },
    { letter: 'F',  min: 0,  gp: 0.0 }
  ];

  const MAX_GP = 4.0;
  const EPS = 1e-9;

  // ---------- tiny helpers ----------

  /** Turn "", null, undefined or junk into null; numbers/strings into a Number. */
  function toNum(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  const sum = (arr) => arr.reduce((a, b) => a + b, 0);

  /** Copy a scale so each course can edit its own. */
  function cloneScale(scale) {
    return (scale || DEFAULT_SCALE).map((r) => ({ letter: r.letter, min: r.min, gp: r.gp }));
  }

  // ---------- items ----------

  /** An item is "finished" when it has marks obtained AND a positive "out of". */
  function isFinished(item) {
    if (!item) return false;
    const o = toNum(item.obtained);
    const t = toNum(item.outOf);
    return o !== null && t !== null && t > 0;
  }

  /** 18/25 -> 0.72. Returns null for unfinished items. */
  function itemFraction(item) {
    return isFinished(item) ? Math.max(0, toNum(item.obtained) / toNum(item.outOf)) : null;
  }

  // ---------- components ----------

  /**
   * Basic shape of a component.
   * slots   = how many items it will have in the end (expected, or more if you added more)
   * counted = how many of them count (best N), otherwise all slots
   * worth   = points per counted item = weight / counted
   *           (with no "best N" this is exactly weight / expected items)
   */
  function componentShape(comp) {
    const items = comp.items || [];
    const expected = Math.max(0, Math.round(toNum(comp.expected) || 0));
    const slots = Math.max(expected, items.length, 1);
    const bestN = Math.round(toNum(comp.bestN) || 0);
    const counted = bestN > 0 && bestN < slots ? bestN : slots;
    const weight = toNum(comp.weight) || 0;
    return { items, slots, counted, weight, worth: weight / counted };
  }

  /**
   * Score of one component in points, given what to assume for unfinished slots.
   * `assume` is either a fraction (0..1) or a function (item, comp) => fraction.
   * Finished items always use their real marks. Then only the best `counted` slots are kept.
   */
  function componentScore(comp, assume) {
    const s = componentShape(comp);
    const fractions = [];
    for (let i = 0; i < s.slots; i++) {
      const item = s.items[i] || null; // null = an expected item you haven't added yet
      if (isFinished(item)) {
        fractions.push(itemFraction(item));
      } else {
        const a = typeof assume === 'function' ? assume(item, comp) : assume;
        fractions.push(Math.max(0, toNum(a) || 0));
      }
    }
    fractions.sort((a, b) => b - a);
    return sum(fractions.slice(0, s.counted)) * s.worth;
  }

  /**
   * Everything about one component:
   * earned    = points already banked (unfinished items count as 0)
   * remaining = points still available from unfinished items
   * lost      = points gone for good (weight - best possible)
   * average   = your average fraction on finished items (null if none)
   */
  function componentStats(comp) {
    const s = componentShape(comp);
    const earned = componentScore(comp, 0);
    const maxPossible = componentScore(comp, 1);
    const finished = s.items.filter(isFinished);
    const fr = finished.map(itemFraction);
    return {
      weight: s.weight,
      slots: s.slots,
      counted: s.counted,
      worth: s.worth,
      finishedCount: finished.length,
      unfinishedCount: s.slots - finished.length,
      earned,
      maxPossible,
      remaining: Math.max(0, maxPossible - earned),
      lost: Math.max(0, s.weight - maxPossible),
      average: fr.length ? sum(fr) / fr.length : null
    };
  }

  // ---------- courses ----------

  /**
   * Totals for a whole course.
   * If the weights add up to less than 100, the missing part ("unassigned")
   * is treated as work that is still to come, so the math stays out of 100.
   */
  function courseStats(course) {
    const per = (course.components || []).map(componentStats);
    const totalWeight = sum(per.map((p) => p.weight));
    const unassigned = Math.max(0, 100 - totalWeight);
    const earned = sum(per.map((p) => p.earned));
    const lost = sum(per.map((p) => p.lost));
    const remaining = sum(per.map((p) => p.remaining)) + unassigned;
    const finishedWeight = sum(per.map((p) => p.weight - p.remaining));
    return {
      per,
      totalWeight,
      weightOK: Math.abs(totalWeight - 100) < 0.01,
      unassigned,
      earned,
      lost,
      remaining,
      finishedWeight,
      maxReachable: earned + remaining,
      currentAverage: finishedWeight > EPS ? earned / finishedWeight : null
    };
  }

  /** Goal % = lower bound of the goal letter, or the custom %. */
  function goalPercent(course) {
    const g = course.goal || {};
    if (g.type === 'percent') return toNum(g.value) ?? 0;
    const row = (course.scale || DEFAULT_SCALE).find((r) => r.letter === g.letter);
    return row ? toNum(row.min) : 0;
  }

  /** 86.2 -> { letter: 'A-', gp: 3.8, min: 85 } */
  function letterFromPercent(pct, scale) {
    const rows = (scale || DEFAULT_SCALE)
      .filter((r) => !NON_GRADED.includes(r.letter))
      .slice()
      .sort((a, b) => toNum(b.min) - toNum(a.min));
    const p = Math.round((toNum(pct) || 0) * 1e6) / 1e6; // remove tiny float noise
    for (const r of rows) {
      if (p >= toNum(r.min)) return { letter: r.letter, gp: toNum(r.gp), min: toNum(r.min) };
    }
    const last = rows[rows.length - 1];
    return { letter: last.letter, gp: toNum(last.gp), min: toNum(last.min) };
  }

  /** 'B+' -> 3.3. W / I / S / AW -> null (not counted). */
  function gradePoint(letter, scale) {
    if (NON_GRADED.includes(letter)) return null;
    const r = (scale || DEFAULT_SCALE).find((row) => row.letter === letter);
    return r ? toNum(r.gp) : null;
  }

  /**
   * Required average on everything that's left.
   * needed      = goal - earned
   * requiredPct = needed / remaining * 100
   * status: 'secured' (needed <= 0), 'reachable', 'impossible' (> 100%),
   *         'missed' (nothing left and goal not reached)
   */
  function requiredAverage(goalPct, earned, remaining) {
    const needed = goalPct - earned;
    if (needed <= EPS) return { status: 'secured', needed, requiredPct: 0 };
    if (remaining <= EPS) return { status: 'missed', needed, requiredPct: Infinity };
    const requiredPct = (needed / remaining) * 100;
    return { status: requiredPct > 100 + EPS ? 'impossible' : 'reachable', needed, requiredPct };
  }

  /** Convenience: everything the course screen needs in one call. */
  function courseRequirement(course) {
    const stats = courseStats(course);
    const goal = goalPercent(course);
    const req = requiredAverage(goal, stats.earned, stats.remaining);
    const highest = letterFromPercent(stats.maxReachable, course.scale);
    return Object.assign({ stats, goal, highest }, req);
  }

  /**
   * Ideal-vs-actual per component.
   * idealSoFar = goal% of the points that are already decided
   * pace       = average you need on THIS component's remaining items
   *              to hit goal% on this component
   */
  function idealVsActual(course) {
    const goal = goalPercent(course) / 100;
    return (course.components || []).map((c) => {
      const s = componentStats(c);
      const doneWeight = Math.max(0, s.weight - s.remaining);
      const idealSoFar = goal * doneWeight;
      return {
        id: c.id,
        name: c.name,
        weight: s.weight,
        doneWeight,
        idealFull: goal * s.weight,
        idealSoFar,
        actual: s.earned,
        diff: s.earned - idealSoFar,
        pace: s.remaining > EPS ? ((goal * s.weight - s.earned) / s.remaining) * 100 : null
      };
    });
  }

  // ---------- projections ----------

  /**
   * Projected course % for a scenario:
   * best   = 100% on everything left
   * worst  = 0% on everything left
   * likely = your average on each component so far; if a component has nothing
   *          finished, your overall average; if nothing at all is finished, defaultLikelyPct.
   */
  function projectCourse(course, mode, defaultLikelyPct) {
    const stats = courseStats(course);
    const comps = course.components || [];
    if (mode === 'best') return sum(comps.map((c) => componentScore(c, 1))) + stats.unassigned;
    if (mode === 'worst') return sum(comps.map((c) => componentScore(c, 0)));
    const fallback = toNum(defaultLikelyPct) ?? 75;
    const overall = stats.currentAverage ?? fallback / 100;
    let total = stats.unassigned * overall;
    comps.forEach((c, i) => {
      const avg = stats.per[i].average;
      total += componentScore(c, avg ?? overall);
    });
    return total;
  }

  /** Best / likely / worst with letter + grade point, plus a confidence label. */
  function courseScenarios(course, defaultLikelyPct) {
    const stats = courseStats(course);
    const make = (mode) => {
      const pct = projectCourse(course, mode, defaultLikelyPct);
      const l = letterFromPercent(pct, course.scale);
      return { pct, letter: l.letter, gp: l.gp };
    };
    const share = stats.finishedWeight / Math.max(100, stats.totalWeight);
    return {
      best: make('best'),
      likely: make('likely'),
      worst: make('worst'),
      finishedShare: share,
      confidence: share < 0.3 ? 'low' : share <= 0.7 ? 'medium' : 'high'
    };
  }

  // ---------- GPA / CGPA ----------

  /** rows: [{ gp, credits }]. Rows with gp === null (W, I, S, AW) are skipped. */
  function semesterGPA(rows) {
    const counted = rows.filter((r) => r.gp !== null && r.gp !== undefined && (toNum(r.credits) || 0) > 0);
    const credits = sum(counted.map((r) => toNum(r.credits)));
    const points = sum(counted.map((r) => r.gp * toNum(r.credits)));
    return { gpa: credits > 0 ? points / credits : 0, credits, points };
  }

  /** GPA from a list of past courses [{ grade: 'B+', credits: 3 }]. */
  function pastSemesterGPA(courses, scale) {
    return semesterGPA((courses || []).map((c) => ({ gp: gradePoint(c.grade, scale), credits: c.credits })));
  }

  /** CGPA = (prev CGPA x prev credits + semester points) / (prev credits + semester credits) */
  function cgpa(prevCgpa, prevCredits, semPoints, semCredits) {
    const total = prevCredits + semCredits;
    return total > 0 ? (prevCgpa * prevCredits + semPoints) / total : 0;
  }

  /**
   * To finish the degree with `goal` CGPA:
   * neededAvg = GPA you must average over every remaining credit
   * maxCgpa   = best CGPA possible if you get 4.00 on every remaining credit
   */
  function goalCgpaPlan(goal, prevCgpa, prevCredits, degreeCredits) {
    const remaining = degreeCredits - prevCredits;
    const neededAvg = remaining > 0 ? (goal * degreeCredits - prevCgpa * prevCredits) / remaining : null;
    const maxCgpa = degreeCredits > 0
      ? (prevCgpa * prevCredits + MAX_GP * Math.max(0, remaining)) / degreeCredits
      : prevCgpa;
    return {
      remaining,
      neededAvg,
      maxCgpa,
      possible: neededAvg !== null && neededAvg <= MAX_GP + EPS,
      alreadyThere: neededAvg !== null && neededAvg <= 0
    };
  }

  /**
   * Retake: the new grade REPLACES the old one, so credits stay the same.
   * If the old grade was not counted (e.g. W), the course's credits are added.
   */
  function retakeEffect(prevCgpa, prevCredits, credits, oldGP, newGP) {
    if (oldGP === null || oldGP === undefined) {
      const total = prevCredits + credits;
      return total > 0 ? (prevCgpa * prevCredits + newGP * credits) / total : 0;
    }
    return prevCredits > 0 ? (prevCgpa * prevCredits - oldGP * credits + newGP * credits) / prevCredits : 0;
  }

  /** Running CGPA after each past semester: [{ name, cgpa, credits }]. */
  function cgpaHistory(pastSemesters) {
    let pts = 0;
    let cr = 0;
    return (pastSemesters || []).map((p) => {
      const c = toNum(p.credits) || 0;
      pts += (toNum(p.gpa) || 0) * c;
      cr += c;
      return { name: p.name, cgpa: cr > 0 ? pts / cr : 0, credits: cr };
    });
  }

  // ---------- what-if planner ----------

  // Components with these words default to "assume 100%" in the what-if planner.
  const FULL_MARKS_WORDS = /quiz|project|assign|particip|viva|lab|report|attend|present/i;
  const isFinalComp = (c) => /final/i.test(c.name || '');
  const isMidComp = (c) => /mid/i.test(c.name || '');

  /** Default "assume I score" % for an unfinished item in this component. */
  function defaultAssumePct(comp, likelyPct) {
    return FULL_MARKS_WORDS.test(comp.name || '') ? 100 : likelyPct;
  }

  /**
   * Mark you need on the Final, given your assumptions for everything else.
   * opts.midFraction: override for an unfinished midterm (e.g. 16/25), or null
   * opts.likelyPct:   what to assume when an item has no "assume" value and isn't a quiz/project
   * Returns null if the course has no component named like "Final".
   */
  function whatIfFinal(course, opts) {
    opts = opts || {};
    const likelyPct = toNum(opts.likelyPct) ?? 75;
    const midFraction = toNum(opts.midFraction);
    const comps = course.components || [];
    const fin = comps.find(isFinalComp);
    if (!fin) return null;

    const assume = (item, comp) => {
      if (midFraction !== null && isMidComp(comp)) return midFraction;
      const a = item ? toNum(item.assume) : null;
      return (a !== null ? a : defaultAssumePct(comp, likelyPct)) / 100;
    };

    const stats = courseStats(course);
    let others = (stats.unassigned * likelyPct) / 100;
    comps.forEach((c) => {
      if (c !== fin) others += componentScore(c, assume);
    });

    const finalEarned = componentScore(fin, 0);
    const finalRemaining = componentScore(fin, 1) - finalEarned;
    const goal = goalPercent(course);
    const firstOpen = (fin.items || []).find((i) => !isFinished(i));
    const outOf = toNum(firstOpen && firstOpen.outOf) || toNum(fin.weight) || 100;

    if (finalRemaining <= EPS) {
      return { done: true, others, finalEarned, total: others + finalEarned, goal, outOf };
    }
    const frac = (goal - others - finalEarned) / finalRemaining;
    return {
      done: false,
      others,
      finalEarned,
      finalRemaining,
      goal,
      outOf,
      neededPct: frac * 100,
      marks: frac * outOf,
      status: frac <= EPS ? 'secured' : frac > 1 + EPS ? 'impossible' : 'reachable'
    };
  }

  // Make everything available as window.TelosMath (or globalThis in Node).
  global.TelosMath = {
    NON_GRADED, DEFAULT_SCALE, MAX_GP,
    toNum, cloneScale,
    isFinished, itemFraction,
    componentShape, componentScore, componentStats,
    courseStats, goalPercent, letterFromPercent, gradePoint,
    requiredAverage, courseRequirement, idealVsActual,
    projectCourse, courseScenarios,
    semesterGPA, pastSemesterGPA, cgpa, goalCgpaPlan, retakeEffect, cgpaHistory,
    defaultAssumePct, isFinalComp, isMidComp, whatIfFinal
  };
})(typeof window !== 'undefined' ? window : globalThis);
