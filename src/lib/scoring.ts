import type { Package, Question, SectionScoreDetail } from '@/types';

export interface ExamScoreSummary {
  scoreTwk: number;
  scoreTiu: number;
  scoreTkp: number;
  scoreTotal: number;
  maxTotal: number;
  isPassed: boolean;
  sectionScores: Record<string, SectionScoreDetail>;
}

/**
 * Calculates exam scores supporting both standard SKD BKN and dynamic SKB/PPPK scoring modes.
 */
export function calculateExamScores(params: {
  questions: Question[];
  answers: Record<string, string>;
  examPackage?: Partial<Package> | null;
}): ExamScoreSummary {
  const { questions, answers, examPackage } = params;
  const scoringMode = examPackage?.scoring_mode || 'SKD_BKN';
  const config = examPackage?.scoring_config || {};

  if (scoringMode === 'SKD_BKN') {
    let scoreTwk = 0;
    let scoreTiu = 0;
    let scoreTkp = 0;
    let twkCount = 0;
    let tiuCount = 0;
    let tkpCount = 0;
    let twkCorrect = 0;
    let tiuCorrect = 0;
    let tkpTop = 0;

    for (const q of questions) {
      const ans = answers[q.id];
      if (q.category === 'TWK') {
        twkCount += 1;
        if (ans && ans === q.correct_option) {
          scoreTwk += 5;
          twkCorrect += 1;
        }
      } else if (q.category === 'TIU') {
        tiuCount += 1;
        if (ans && ans === q.correct_option) {
          scoreTiu += 5;
          tiuCorrect += 1;
        }
      } else if (q.category === 'TKP') {
        tkpCount += 1;
        if (ans && q.scale_points) {
          const pts = q.scale_points[ans] || 0;
          scoreTkp += pts;
          if (pts === 5) tkpTop += 1;
        }
      }
    }

    const passingTwk = examPackage?.passing_twk ?? 65;
    const passingTiu = examPackage?.passing_tiu ?? 80;
    const passingTkp = examPackage?.passing_tkp ?? 166;
    const scoreTotal = scoreTwk + scoreTiu + scoreTkp;
    const isPassed = scoreTwk >= passingTwk && scoreTiu >= passingTiu && scoreTkp >= passingTkp;

    const sectionScores: Record<string, SectionScoreDetail> = {
      TWK: {
        category: 'TWK',
        label: 'TWK (Wawasan Kebangsaan)',
        score: scoreTwk,
        max_score: twkCount * 5 || 150,
        correct: twkCorrect,
        total: twkCount,
        passing_score: passingTwk,
        passed: scoreTwk >= passingTwk,
      },
      TIU: {
        category: 'TIU',
        label: 'TIU (Inteligensia Umum)',
        score: scoreTiu,
        max_score: tiuCount * 5 || 175,
        correct: tiuCorrect,
        total: tiuCount,
        passing_score: passingTiu,
        passed: scoreTiu >= passingTiu,
      },
      TKP: {
        category: 'TKP',
        label: 'TKP (Karakteristik Pribadi)',
        score: scoreTkp,
        max_score: tkpCount * 5 || 225,
        correct: tkpTop,
        total: tkpCount,
        passing_score: passingTkp,
        passed: scoreTkp >= passingTkp,
      },
    };

    return {
      scoreTwk,
      scoreTiu,
      scoreTkp,
      scoreTotal,
      maxTotal: (twkCount + tiuCount + tkpCount) * 5 || 550,
      isPassed,
      sectionScores,
    };
  }

  // Dynamic scoring for TOTAL_SCORE / CUSTOM_SECTIONS (SKB, PPPK, etc.)
  const sectionConfigMap = new Map((config.sections || []).map((s) => [s.category, s]));
  const defaultPointsPerCorrect = config.points_per_correct ?? 5;
  const sectionAcc: Record<string, SectionScoreDetail> = {};

  let scoreTotal = 0;
  let computedMaxTotal = 0;

  for (const q of questions) {
    const cat = q.category || 'UMUM';
    const secCfg = sectionConfigMap.get(cat);
    const ptsPerCorrect = secCfg?.points_per_correct ?? defaultPointsPerCorrect;

    if (!sectionAcc[cat]) {
      sectionAcc[cat] = {
        category: cat,
        label: secCfg?.label || cat,
        score: 0,
        max_score: 0,
        correct: 0,
        total: 0,
        passing_score: secCfg?.passing_score ?? 0,
        passed: true,
      };
    }

    const qMax = q.scale_points
      ? Math.max(0, ...Object.values(q.scale_points))
      : ptsPerCorrect;

    sectionAcc[cat].total += 1;
    sectionAcc[cat].max_score += qMax;
    computedMaxTotal += qMax;

    const ans = answers[q.id];
    if (ans) {
      if (q.scale_points) {
        const earned = q.scale_points[ans] || 0;
        sectionAcc[cat].score += earned;
        scoreTotal += earned;
        if (earned === qMax && qMax > 0) sectionAcc[cat].correct += 1;
      } else if (ans === q.correct_option) {
        sectionAcc[cat].score += ptsPerCorrect;
        scoreTotal += ptsPerCorrect;
        sectionAcc[cat].correct += 1;
      }
    }
  }

  let allSectionsPassed = true;
  Object.values(sectionAcc).forEach((sec) => {
    sec.passed = sec.passing_score > 0 ? sec.score >= sec.passing_score : true;
    if (!sec.passed) allSectionsPassed = false;
  });

  const passingTotal = config.passing_total ?? 0;
  const isPassed =
    scoringMode === 'CUSTOM_SECTIONS'
      ? allSectionsPassed && (passingTotal > 0 ? scoreTotal >= passingTotal : true)
      : passingTotal > 0
        ? scoreTotal >= passingTotal
        : true;

  return {
    scoreTwk: 0,
    scoreTiu: 0,
    scoreTkp: 0,
    scoreTotal,
    maxTotal: config.max_total || computedMaxTotal || questions.length * defaultPointsPerCorrect,
    isPassed,
    sectionScores: sectionAcc,
  };
}
