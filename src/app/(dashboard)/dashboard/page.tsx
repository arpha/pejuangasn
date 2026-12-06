'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { 
  Award, 
  CheckCircle2, 
  Clock, 
  Crown, 
  ExternalLink, 
  TrendingUp, 
  BookOpen, 
  BarChart2, 
  Sparkles, 
  ChevronRight,
  Flag,
  Brain,
  HeartHandshake,
  Lock,
  HelpCircle,
  Layers
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { resolveAccountPlanState } from '@/lib/membership';
import { useAuthStore } from '@/store/useAuthStore';
import { useProgramAccess } from '@/hooks/useProgramAccess';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ExamAttempt, Material, UserMaterialProgress, StudyLog, UserMembership } from '@/types';

export default function DashboardPage() {
  const { profile } = useAuthStore();
  const { programs, programsById, categoriesByProgram, canAccessProgram } = useProgramAccess();
  const [selectedWorkspaceScope, setSelectedWorkspaceScope] = useState<string>('');

  // Fetch all user memberships (active & expired) to resolve Trial/Pro/Expired state accurately
  const { data: allMemberships = [] } = useQuery<UserMembership[]>({
    queryKey: ['dashboard-memberships', profile?.id],
    queryFn: async () => {
      if (!profile?.id) return [];
      const { data, error } = await supabase
        .from('user_memberships')
        .select('*, membership_plans(*)')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data as UserMembership[];
    },
    enabled: !!profile?.id,
  });

  const planState = resolveAccountPlanState({
    allMemberships,
    trialEndsAt: profile?.trial_ends_at || null,
    legacySubscriptionStatus: profile?.subscription_status || null,
  });

  const myMemberships = planState.activeMemberships;
  const expiredMemberships = planState.expiredMemberships;
  const isPremium = planState.hasAnyAccess;

  // Fetch attempt history (include program & scoring config for multi-package analytics)
  const { data: attempts = [], isLoading } = useQuery<ExamAttempt[]>({
    queryKey: ['attempts', profile?.id],
    queryFn: async () => {
      if (!profile?.id) return [];
      const { data, error } = await supabase
        .from('exam_attempts')
        .select('*, packages(id, title, type, program_id, scoring_mode, scoring_config)')
        .eq('user_id', profile.id)
        .order('started_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!profile?.id,
  });

  // Fetch learning materials
  const { data: materials = [] } = useQuery<Material[]>({
    queryKey: ['materials'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('materials')
        .select('*')
        .order('category', { ascending: true });
      if (error) throw error;
      return (data || []) as Material[];
    },
  });

  // Fetch user material progress
  const { data: materialProgress = [] } = useQuery<UserMaterialProgress[]>({
    queryKey: ['user-material-progress', profile?.id],
    queryFn: async () => {
      if (!profile?.id) return [];
      try {
        const { data, error } = await supabase
          .from('user_material_progress')
          .select('*')
          .eq('user_id', profile.id);
        if (error) throw error;
        return (data || []) as UserMaterialProgress[];
      } catch (err) {
        console.error('Error fetching progress:', err);
        return [];
      }
    },
    enabled: !!profile?.id,
  });

  // Fetch user study logs to aggregate total study hours
  const { data: studyLogs = [] } = useQuery<StudyLog[]>({
    queryKey: ['study-logs', profile?.id],
    queryFn: async () => {
      if (!profile?.id) return [];
      try {
        const { data, error } = await supabase
          .from('study_logs')
          .select('*')
          .eq('user_id', profile.id);
        if (error) throw error;
        return (data || []) as StudyLog[];
      } catch (err) {
        console.warn('Gagal memuat study_logs:', err);
        return [];
      }
    },
    enabled: !!profile?.id,
  });

  const defaultProgramId = programs[0]?.id || '';

  const accessiblePrograms = useMemo(
    () => programs.filter((p) => canAccessProgram(p.id)),
    [programs, canAccessProgram]
  );

  const lockedPrograms = useMemo(
    () => programs.filter((p) => !canAccessProgram(p.id)),
    [programs, canAccessProgram]
  );

  const effectiveWorkspaceScope = useMemo(() => {
    if (accessiblePrograms.length === 0) return 'LOCKED';
    if (accessiblePrograms.length === 1) return accessiblePrograms[0].id;
    if (
      selectedWorkspaceScope &&
      (selectedWorkspaceScope === 'ALL' || accessiblePrograms.some((p) => p.id === selectedWorkspaceScope))
    ) {
      return selectedWorkspaceScope;
    }
    return 'ALL';
  }, [accessiblePrograms, selectedWorkspaceScope]);

  const activeWorkspaceProgram =
    effectiveWorkspaceScope !== 'ALL' && effectiveWorkspaceScope !== 'LOCKED'
      ? accessiblePrograms.find((p) => p.id === effectiveWorkspaceScope) || null
      : null;

  const scopedAttempts = useMemo(() => {
    if (!isPremium || effectiveWorkspaceScope === 'LOCKED') return attempts;
    if (effectiveWorkspaceScope === 'ALL') {
      const accessibleIds = new Set(accessiblePrograms.map((p) => p.id));
      return attempts.filter((a) => accessibleIds.has(a.packages?.program_id || defaultProgramId));
    }
    return attempts.filter((a) => (a.packages?.program_id || defaultProgramId) === effectiveWorkspaceScope);
  }, [isPremium, effectiveWorkspaceScope, attempts, accessiblePrograms, defaultProgramId]);

  const completedAttempts = useMemo(
    () => scopedAttempts.filter((a) => a.status === 'COMPLETED'),
    [scopedAttempts]
  );

  const allCompletedAttempts = useMemo(
    () => attempts.filter((a) => a.status === 'COMPLETED'),
    [attempts]
  );

  // Hitung total jam belajar (dari study_logs + fallback riwayat exam_attempts jika belum ada log tryout)
  const totalStudySeconds = useMemo(() => {
    let totalSec = studyLogs.reduce((acc, log) => acc + (log.duration_seconds || 0), 0);

    const hasTryoutLogInLogs = studyLogs.some((l) => l.activity_type === 'TRYOUT');
    if (!hasTryoutLogInLogs && allCompletedAttempts.length > 0) {
      allCompletedAttempts.forEach((att) => {
        if (att.started_at && att.completed_at) {
          const dur = Math.floor(
            (new Date(att.completed_at).getTime() - new Date(att.started_at).getTime()) / 1000
          );
          if (dur > 0 && dur < 10800) {
            totalSec += dur;
          }
        }
      });
    }
    return totalSec;
  }, [studyLogs, allCompletedAttempts]);

  const formattedStudyTime = useMemo(() => {
    const hours = Math.floor(totalStudySeconds / 3600);
    const minutes = Math.floor((totalStudySeconds % 3600) / 60);

    if (hours > 0) {
      return `${hours} Jam ${minutes} Mnt`;
    }
    return `${minutes} Menit`;
  }, [totalStudySeconds]);

  // Fetch user answers of the last 5 scoped completed attempts
  const { data: answersHistory = [] } = useQuery<Array<{ points_earned: number; questions: { category?: string; sub_category?: string | null } | Array<{ category?: string; sub_category?: string | null }> | null }>>({
    queryKey: ['answers-history', profile?.id, completedAttempts.slice(0, 5).map(a => a.id).join(',')],
    queryFn: async () => {
      const attemptIds = completedAttempts.slice(0, 5).map(a => a.id);
      if (attemptIds.length === 0) return [];
      const { data, error } = await supabase
        .from('user_answers')
        .select('points_earned, questions(category, sub_category)')
        .in('attempt_id', attemptIds);
      if (error) throw error;
      return data || [];
    },
    enabled: !!profile?.id && completedAttempts.length > 0,
  });

  // Group answers by sub-category to find weak topics within current workspace scope
  const subCategoryStats = useMemo(() => {
    const stats: Record<string, { totalPoints: number; maxPoints: number; category: string }> = {};

    answersHistory.forEach((item) => {
      const q = Array.isArray(item.questions) ? item.questions[0] : item.questions;
      if (!q || !q.sub_category || !q.category) return;
      const sub = q.sub_category;
      if (!stats[sub]) {
        stats[sub] = { totalPoints: 0, maxPoints: 0, category: q.category };
      }
      stats[sub].totalPoints += item.points_earned || 0;
      stats[sub].maxPoints += 5;
    });

    return Object.entries(stats).map(([name, data]) => {
      const accuracy = data.maxPoints > 0 ? Math.round((data.totalPoints / data.maxPoints) * 100) : 0;
      return { name, accuracy, category: data.category };
    }).sort((a, b) => a.accuracy - b.accuracy);
  }, [answersHistory]);

  const weakSubCategories = subCategoryStats.filter(s => s.accuracy < 80).slice(0, 3);

  const maxScore = completedAttempts.length > 0 ? Math.max(...completedAttempts.map((a) => a.score_total)) : 0;
  const passedAttempts = completedAttempts.filter((a) => a.is_passed).length;

  // Resolve max total scale per attempt (dynamic across SKD, SKB, PPPK, custom scoring)
  const getAttemptMaxScore = (attempt: ExamAttempt): number => {
    const configMax = attempt.packages?.scoring_config?.max_total;
    if (typeof configMax === 'number' && configMax > 0) return configMax;
    if (attempt.section_scores && Object.keys(attempt.section_scores).length > 0) {
      const summed = Object.values(attempt.section_scores).reduce((sum, sec) => sum + (sec.max_score || 0), 0);
      if (summed > 0) return summed;
    }
    return 550;
  };

  const scopedMaxScaleInfo = useMemo(() => {
    if (completedAttempts.length === 0) {
      const isSkd = !activeWorkspaceProgram || activeWorkspaceProgram.group_type === 'SKD';
      return { uniformMax: isSkd ? 550 : null, chartMaxScale: isSkd ? 550 : 500 };
    }
    const scales = completedAttempts.map((a) => getAttemptMaxScore(a));
    const uniqueScales = Array.from(new Set(scales));
    const highestScale = Math.max(...scales, maxScore, 100);
    const roundedMax = highestScale <= 100 ? 100 : Math.ceil(highestScale / 50) * 50;
    return {
      uniformMax: uniqueScales.length === 1 ? uniqueScales[0] : null,
      chartMaxScale: roundedMax,
    };
  }, [completedAttempts, activeWorkspaceProgram, maxScore]);

  // ── Bar Chart: Aktivitas Belajar 7 Hari Terakhir ──────────────────────────
  const weeklyChartData = useMemo(() => {
    const DAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const today = new Date();
    // Build array of last 7 days (oldest → newest)
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - i));
      return {
        label: DAY_LABELS[d.getDay()],
        date: d.toISOString().slice(0, 10), // YYYY-MM-DD
        materi: 0,   // seconds
        latihan: 0,
        tryout: 0,
      };
    });

    studyLogs.forEach((log) => {
      const logDate = new Date(log.created_at).toISOString().slice(0, 10);
      const day = days.find((d) => d.date === logDate);
      if (!day) return;
      const dur = log.duration_seconds || 0;
      if (log.activity_type === 'MATERI') day.materi += dur;
      else if (log.activity_type === 'LATIHAN') day.latihan += dur;
      else if (log.activity_type === 'TRYOUT') day.tryout += dur;
    });

    // Also account for completed exam attempts that might not be in study_logs
    allCompletedAttempts.forEach((att) => {
      if (!att.started_at || !att.completed_at) return;
      const attDate = new Date(att.started_at).toISOString().slice(0, 10);
      const day = days.find((d) => d.date === attDate);
      if (!day) return;
      const hasTryoutLog = studyLogs.some(
        (l) => l.activity_type === 'TRYOUT' && new Date(l.created_at).toISOString().slice(0, 10) === attDate
      );
      if (!hasTryoutLog) {
        const dur = Math.floor(
          (new Date(att.completed_at).getTime() - new Date(att.started_at).getTime()) / 1000
        );
        if (dur > 0 && dur < 10800) day.tryout += dur;
      }
    });

    return days.map((d) => ({
      ...d,
      totalMinutes: Math.round((d.materi + d.latihan + d.tryout) / 60),
      materiMin: Math.round(d.materi / 60),
      latihanMin: Math.round(d.latihan / 60),
      tryoutMin: Math.round(d.tryout / 60),
    }));
  }, [studyLogs, allCompletedAttempts]);

  const totalCompleted = completedAttempts.length;

  // Dynamic category performance aggregation (uses section_scores JSONB for SKB/PPPK/custom & falls back to TWK/TIU/TKP for legacy)
  const categoryPerformanceList = useMemo(() => {
    if (completedAttempts.length === 0) return [];

    const map = new Map<
      string,
      { category: string; label: string; scoreSum: number; maxSum: number; passingSum: number; passingCount: number; count: number }
    >();

    for (const att of completedAttempts) {
      if (att.section_scores && Object.keys(att.section_scores).length > 0) {
        for (const [key, sec] of Object.entries(att.section_scores)) {
          const catKey = sec.category || key;
          const prev = map.get(catKey) || {
            category: catKey,
            label: sec.label || catKey,
            scoreSum: 0,
            maxSum: 0,
            passingSum: 0,
            passingCount: 0,
            count: 0,
          };
          prev.scoreSum += sec.score || 0;
          prev.maxSum += sec.max_score || 0;
          if (typeof sec.passing_score === 'number' && sec.passing_score > 0) {
            prev.passingSum += sec.passing_score;
            prev.passingCount += 1;
          }
          prev.count += 1;
          map.set(catKey, prev);
        }
      } else {
        const legacySections = [
          { category: 'TWK', label: 'TWK', score: att.score_twk || 0, maxScore: 150, passingScore: 65 },
          { category: 'TIU', label: 'TIU', score: att.score_tiu || 0, maxScore: 175, passingScore: 80 },
          { category: 'TKP', label: 'TKP', score: att.score_tkp || 0, maxScore: 225, passingScore: 166 },
        ];
        for (const sec of legacySections) {
          const prev = map.get(sec.category) || {
            category: sec.category,
            label: sec.label,
            scoreSum: 0,
            maxSum: 0,
            passingSum: 0,
            passingCount: 0,
            count: 0,
          };
          prev.scoreSum += sec.score;
          prev.maxSum += sec.maxScore;
          prev.passingSum += sec.passingScore;
          prev.passingCount += 1;
          prev.count += 1;
          map.set(sec.category, prev);
        }
      }
    }

    return Array.from(map.values()).map((item) => {
      const avgScore = Math.round(item.scoreSum / item.count);
      const avgMaxScore = Math.max(1, Math.round(item.maxSum / item.count));
      const passingScore = item.passingCount > 0 ? Math.round(item.passingSum / item.passingCount) : 0;
      const percentOfMax = Math.min(100, Math.round((avgScore / avgMaxScore) * 100));
      const isPassed = passingScore > 0 ? avgScore >= passingScore : percentOfMax >= 65;
      const ratioForWeakest = passingScore > 0 ? avgScore / passingScore : avgScore / avgMaxScore;
      return {
        category: item.category,
        label: item.label,
        avgScore,
        avgMaxScore,
        passingScore,
        percentOfMax,
        isPassed,
        ratioForWeakest,
      };
    });
  }, [completedAttempts]);

  // Dynamic materials progress scoped to workspace filter
  const scopedMaterials = useMemo(() => {
    if (!isPremium || effectiveWorkspaceScope === 'LOCKED') return materials;
    if (effectiveWorkspaceScope === 'ALL') {
      const accessibleIds = new Set(accessiblePrograms.map((p) => p.id));
      return materials.filter((m) => accessibleIds.has(m.program_id || defaultProgramId));
    }
    return materials.filter((m) => (m.program_id || defaultProgramId) === effectiveWorkspaceScope);
  }, [isPremium, effectiveWorkspaceScope, materials, accessiblePrograms, defaultProgramId]);

  const totalMaterials = scopedMaterials.length;
  const completedMaterialIds = useMemo(() => {
    return new Set(materialProgress.filter((p) => p.is_completed).map((p) => p.material_id));
  }, [materialProgress]);

  const completedMaterialsCount = scopedMaterials.filter((m) => completedMaterialIds.has(m.id)).length;
  const overallMaterialPercent = totalMaterials > 0 ? Math.round((completedMaterialsCount / totalMaterials) * 100) : 0;

  // Category breakdown (dynamic per active program/tab)
  const progressCategoryCards = useMemo(() => {
    const palette = [
      { border: 'border-rose-500/20 bg-rose-500/[0.03]', text: 'text-rose-600 dark:text-rose-400', bar: 'bg-rose-500', icon: Flag },
      { border: 'border-indigo-500/20 bg-indigo-500/[0.03]', text: 'text-indigo-600 dark:text-indigo-400', bar: 'bg-indigo-500', icon: Brain },
      { border: 'border-emerald-500/20 bg-emerald-500/[0.03]', text: 'text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500', icon: HeartHandshake },
    ];

    const configuredCats = activeWorkspaceProgram ? categoriesByProgram.get(activeWorkspaceProgram.id) || [] : [];
    const distinctFromMaterials = Array.from(new Set(scopedMaterials.map((m) => m.category).filter(Boolean)));
    const categoryCodes =
      configuredCats.length > 0
        ? configuredCats.map((c) => c.code)
        : distinctFromMaterials.length > 0
          ? distinctFromMaterials
          : ['TWK', 'TIU', 'TKP'];

    return categoryCodes.map((code, idx) => {
      const matchedCfg = configuredCats.find((c) => c.code === code);
      const subtitle =
        code === 'TWK'
          ? 'Wawasan Kebangsaan'
          : code === 'TIU'
            ? 'Inteligensia Umum'
            : code === 'TKP'
              ? 'Karakteristik Pribadi'
              : matchedCfg?.name || code;

      const catMaterials = scopedMaterials.filter((m) => m.category === code);
      const completed = catMaterials.filter((m) => completedMaterialIds.has(m.id)).length;
      const percent = catMaterials.length > 0 ? Math.round((completed / catMaterials.length) * 100) : 0;
      const style =
        code === 'TWK'
          ? palette[0]
          : code === 'TIU'
            ? palette[1]
            : code === 'TKP'
              ? palette[2]
              : palette[idx % palette.length];

      return {
        code,
        subtitle,
        completed,
        total: catMaterials.length,
        percent,
        style,
      };
    });
  }, [activeWorkspaceProgram, categoriesByProgram, scopedMaterials, completedMaterialIds]);

  // Find weakest category across current workspace tryout performance
  const weakestCategoryItem = useMemo(() => {
    if (categoryPerformanceList.length === 0) return null;
    return [...categoryPerformanceList].sort((a, b) => a.ratioForWeakest - b.ratioForWeakest)[0];
  }, [categoryPerformanceList]);

  const smartRecommendation = useMemo(() => {
    const presetSkd: Record<string, { title: string; desc: string; topics: string[] }> = {
      TWK: {
        title: 'Pilar Negara & Nasionalisme (TWK)',
        desc: 'Skor rata-rata TWK Anda masih memerlukan penguatan. Fokuslah mempelajari modul Pancasila, UUD 1945, Bhinneka Tunggal Ika, NKRI, serta Bela Negara untuk mendongkrak nilai ambang batas Anda.',
        topics: ['Pilar Negara', 'Integritas', 'Bela Negara'],
      },
      TIU: {
        title: 'Kemampuan Numerik & Logika (TIU)',
        desc: 'Skor rata-rata TIU Anda berada di bawah batas optimal. Cobalah berlatih metode berhitung cepat, silogisme deduktif, perbandingan kuantitatif, dan analisis pola deret angka.',
        topics: ['Silogisme', 'Analogi', 'Berhitung', 'Deret'],
      },
      TKP: {
        title: 'Profesionalisme & Pelayanan Publik (TKP)',
        desc: 'Skor rata-rata TKP Anda masih bisa dioptimalkan. Pelajari cara menyikapi kasus pelayanan publik, jejaring kerja sama tim, penerapan TIK di tempat kerja, serta profesionalisme kerja.',
        topics: ['Pelayanan Publik', 'Jejaring Kerja', 'TIK'],
      },
    };

    const catKey = weakestCategoryItem?.category || 'TWK';
    if (presetSkd[catKey]) {
      return { ...presetSkd[catKey], categoryCode: catKey };
    }

    const label = weakestCategoryItem?.label || catKey;
    const scoreInfo = weakestCategoryItem
      ? `Rata-rata skor Anda saat ini ${weakestCategoryItem.avgScore}/${weakestCategoryItem.avgMaxScore}${weakestCategoryItem.passingScore > 0 ? ` (ambang batas ${weakestCategoryItem.passingScore})` : ''}.`
      : '';
    return {
      categoryCode: catKey,
      title: `${label} (${activeWorkspaceProgram?.name || 'Program Aktif'})`,
      desc: `${scoreInfo} Perdalam kembali modul materi ${label} dan perbanyak latihan soal kategori ini untuk mendongkrak hasil tryout berikutnya.`,
      topics: weakSubCategories.length > 0 ? weakSubCategories.map((w) => w.name) : [label],
    };
  }, [weakestCategoryItem, activeWorkspaceProgram, weakSubCategories]);

  // Reverse to get chronological order (oldest to newest)
  const chartAttempts = [...completedAttempts].slice(0, 5).reverse();

  // Mock attempts untuk visual grafik di balik blur jika pengguna terkunci belum ada data
  const effectiveChartAttempts = (!isPremium && chartAttempts.length < 2)
    ? [
        { score_total: 310, started_at: new Date(Date.now() - 4 * 86400000).toISOString() },
        { score_total: 355, started_at: new Date(Date.now() - 3 * 86400000).toISOString() },
        { score_total: 390, started_at: new Date(Date.now() - 2 * 86400000).toISOString() },
        { score_total: 420, started_at: new Date(Date.now() - 1 * 86400000).toISOString() },
        { score_total: 460, started_at: new Date().toISOString() },
      ]
    : chartAttempts;

  // Draw SVG lines/dots with dynamic score scale
  const svgWidth = 500;
  const svgHeight = 200;
  const paddingX = 45;
  const paddingY = 30;
  const chartWidth = svgWidth - paddingX * 2;
  const chartHeight = svgHeight - paddingY * 2;
  const maxScoreScale = !isPremium && chartAttempts.length < 2 ? 550 : scopedMaxScaleInfo.chartMaxScale;
  const chartGridValues = [0.2, 0.4, 0.6, 0.8, 1].map((ratio) => Math.round(maxScoreScale * ratio));

  let pointsPath = '';
  let areaPath = '';
  const coords: { x: number; y: number; score: number; date: string }[] = [];

  if (effectiveChartAttempts.length >= 2) {
    effectiveChartAttempts.forEach((attempt, index) => {
      const clampedScore = Math.min(maxScoreScale, Math.max(0, attempt.score_total));
      const x = paddingX + (index * (chartWidth / (effectiveChartAttempts.length - 1)));
      const y = paddingY + chartHeight - (clampedScore / maxScoreScale) * chartHeight;
      const dateStr = new Date(attempt.started_at).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short'
      });
      coords.push({ x, y, score: attempt.score_total, date: dateStr });
    });

    pointsPath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
    areaPath = `${pointsPath} L ${coords[coords.length - 1].x} ${paddingY + chartHeight} L ${coords[0].x} ${paddingY + chartHeight} Z`;
  }

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Selamat Datang, {profile?.full_name}!</h1>
          <p className="text-muted-foreground">Berikut adalah rangkuman performa dan aktivitas belajar Kelas Kuy Anda.</p>
        </div>
      </div>

      {/* Active Memberships / Trial Status + Global Program Switcher */}
      <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                {planState.tier === 'TRIAL' ? (
                  <>
                    <Clock className="h-3.5 w-3.5 text-indigo-500" /> Masa Trial 3 Hari Aktif ({planState.trialDaysRemaining} hari tersisa)
                  </>
                ) : (
                  <>
                    <Crown className="h-3.5 w-3.5 text-amber-500" /> Status Paket Pro Anda
                  </>
                )}
              </p>
              {myMemberships.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {myMemberships.map((um) => (
                    <span
                      key={um.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                    >
                      {um.membership_plans?.name || 'Paket Pro'}
                      <span className="text-[10px] opacity-80">
                        ({um.expires_at
                          ? `s.d. ${new Date(um.expires_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`
                          : 'Selamanya'})
                      </span>
                    </span>
                  ))}
                </div>
              ) : planState.tier === 'TRIAL' ? (
                <p className="text-sm font-semibold text-foreground">
                  Semua materi, latihan soal, Drill Mode, dan tryout terbuka hingga{' '}
                  <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                    {planState.trialEndsAt
                      ? new Date(planState.trialEndsAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '3 hari'}
                  </span>
                  . Upgrade ke Pro sebelum masa Trial berakhir agar akses program pilihan Anda tetap terbuka.
                </p>
              ) : planState.tier === 'PRO' ? (
                <p className="text-sm font-semibold text-foreground">Akses Pro Aktif (SKD)</p>
              ) : (
                <p className="text-sm font-semibold text-foreground">
                  {expiredMemberships.length > 0
                    ? 'Masa aktif paket Pro Anda telah berakhir. Perpanjang atau pilih paket Pro untuk membuka kembali akses belajar.'
                    : 'Masa Trial 3 hari telah berakhir dan semua konten terkunci. Upgrade ke paket Pro sesuai kebutuhan Anda.'}
                </p>
              )}
            </div>
            <Link href="/profil?tab=paket" className="shrink-0">
              <Button variant="outline" size="sm" className="font-bold rounded-xl border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10">
                {myMemberships.length > 0 ? 'Kelola / Tambah Paket' : 'Upgrade ke Pro'} <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </Link>
          </div>

          {isPremium && accessiblePrograms.length > 0 && (
            <div className="pt-3 border-t border-border/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1 mr-1">
                  <Layers className="h-3.5 w-3.5 text-indigo-500" /> Fokus Program:
                </span>
                {accessiblePrograms.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant={effectiveWorkspaceScope === 'ALL' ? 'default' : 'outline'}
                    onClick={() => setSelectedWorkspaceScope('ALL')}
                    className="h-8 px-3 rounded-lg text-xs font-bold"
                  >
                    Semua Aktif
                  </Button>
                )}
                {accessiblePrograms.map((prog) => (
                  <Button
                    key={prog.id}
                    type="button"
                    size="sm"
                    variant={effectiveWorkspaceScope === prog.id ? 'default' : 'outline'}
                    onClick={() => setSelectedWorkspaceScope(prog.id)}
                    className="h-8 px-3 rounded-lg text-xs font-bold"
                  >
                    {prog.name}
                  </Button>
                ))}
                {lockedPrograms.length > 0 && (
                  <Link
                    href="/profil?tab=paket"
                    className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline px-2"
                  >
                    + {lockedPrograms.length} Program Terkunci (Upgrade)
                  </Link>
                )}
              </div>

              {/* Quick action shortcuts scoped to active program */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link href={activeWorkspaceProgram ? `/materi?programId=${activeWorkspaceProgram.id}` : '/materi'}>
                  <Button type="button" size="sm" variant="outline" className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-indigo-500" /> Materi
                  </Button>
                </Link>
                <Link href={activeWorkspaceProgram ? `/latihan?programId=${activeWorkspaceProgram.id}` : '/latihan'}>
                  <Button type="button" size="sm" variant="outline" className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5">
                    <HelpCircle className="h-3.5 w-3.5 text-emerald-500" /> Latihan
                  </Button>
                </Link>
                <Link href={activeWorkspaceProgram ? `/tryout?programId=${activeWorkspaceProgram.id}` : '/tryout'}>
                  <Button type="button" size="sm" variant="outline" className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5">
                    <Award className="h-3.5 w-3.5 text-amber-500" /> Tryout
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Grid Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border shadow-sm">
          <CardContent className="pt-6 flex items-center gap-4">
            <div className="bg-indigo-500/10 dark:bg-indigo-500/20 p-3 rounded-xl text-indigo-600 dark:text-indigo-400">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">Jumlah Tryout</p>
              <h3 className="text-2xl font-black text-foreground mt-1">{completedAttempts.length} Ujian</h3>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="pt-6 flex items-center gap-4">
            <div className="bg-emerald-500/10 dark:bg-emerald-500/20 p-3 rounded-xl text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">Lolos Ujian</p>
              <h3 className="text-2xl font-black text-foreground mt-1">{passedAttempts} Paket</h3>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="pt-6 flex items-center gap-4">
            <div className="bg-sky-500/10 dark:bg-sky-500/20 p-3 rounded-xl text-sky-600 dark:text-sky-400">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">Skor Tertinggi</p>
              <h3 className="text-2xl font-black text-foreground mt-1">
                {maxScore
                  ? scopedMaxScaleInfo.uniformMax
                    ? `${maxScore} / ${scopedMaxScaleInfo.uniformMax}`
                    : `${maxScore} Poin`
                  : scopedMaxScaleInfo.uniformMax
                    ? `- / ${scopedMaxScaleInfo.uniformMax}`
                    : '-'}
              </h3>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="pt-6 flex items-center gap-4">
            <div className="bg-amber-500/10 dark:bg-amber-500/20 p-3 rounded-xl text-amber-600 dark:text-amber-400">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">Total Jam Belajar</p>
              <h3 className="text-2xl font-black text-foreground mt-1">
                {formattedStudyTime}
              </h3>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Side: Tryout & Materi Quick Links */}
        <div className="lg:col-span-2 space-y-6">

          {/* Progress Materi Belajar Card */}
          <Card className="bg-card border-border shadow-sm overflow-hidden relative">
            <CardHeader className="pb-3 border-b border-border/60 bg-muted/5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <CardTitle className="text-base font-bold text-foreground">
                      {activeWorkspaceProgram
                        ? `Progress Materi — ${activeWorkspaceProgram.name}`
                        : isPremium
                          ? 'Progress Materi — Paket Aktif Anda'
                          : 'Progress Materi Belajar'}
                    </CardTitle>
                  </div>
                  <CardDescription>
                    {activeWorkspaceProgram
                      ? `Pantau ketuntasan modul pembelajaran dan kuis evaluasi pada paket ${activeWorkspaceProgram.name}.`
                      : 'Pantau ketuntasan modul pembelajaran sesuai paket keanggotaan yang aktif.'}
                  </CardDescription>
                </div>
                <Link href={activeWorkspaceProgram ? `/materi?programId=${activeWorkspaceProgram.id}` : '/materi'}>
                  <Button variant="outline" size="sm" className="font-bold text-xs border-border gap-1.5 h-9">
                    Buka Modul Belajar <ChevronRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </CardHeader>

            <div className="relative">
              {/* Card Content - Blurred if Locked Account */}
              <CardContent className={`p-6 space-y-6 transition-all duration-300 ${
                !isPremium ? 'filter blur-[7px] select-none pointer-events-none opacity-40 grayscale-[20%]' : ''
              }`}>
                {/* Overall Progress Bar */}
                <div className="p-4 rounded-2xl bg-muted/30 border border-border/80 space-y-3">
                  <div className="flex justify-between items-center text-xs sm:text-sm font-bold">
                    <span className="text-foreground">
                      {activeWorkspaceProgram ? `Total Ketuntasan ${activeWorkspaceProgram.name}` : 'Total Ketuntasan Paket Aktif'}
                    </span>
                    <span className="text-indigo-600 dark:text-indigo-400 font-extrabold text-sm sm:text-base">
                      {isPremium ? `${completedMaterialsCount} / ${totalMaterials} Modul (${overallMaterialPercent}%)` : '18 / 30 Modul (60%)'}
                    </span>
                  </div>
                  <div className="h-3 bg-muted rounded-full overflow-hidden p-0.5 border border-border/40">
                    <div 
                      className="h-full bg-gradient-to-r from-indigo-600 via-indigo-500 to-emerald-500 rounded-full transition-all duration-700 shadow-sm"
                      style={{ width: isPremium ? `${overallMaterialPercent}%` : '60%' }}
                    />
                  </div>
                </div>

                {/* Dynamic Category Breakdown */}
                <div className={`grid grid-cols-1 gap-4 ${
                  progressCategoryCards.length >= 3
                    ? 'sm:grid-cols-3'
                    : progressCategoryCards.length === 2
                      ? 'sm:grid-cols-2'
                      : 'sm:grid-cols-1'
                }`}>
                  {progressCategoryCards.map((cat) => {
                    const IconComp = cat.style.icon;
                    return (
                      <div key={cat.code} className={`p-4 rounded-xl border space-y-2 ${cat.style.border}`}>
                        <div className="flex justify-between items-center text-xs">
                          <span className={`font-extrabold uppercase tracking-wider flex items-center gap-1 ${cat.style.text}`}>
                            <IconComp className="h-3.5 w-3.5" /> {cat.code}
                          </span>
                          <span className="font-bold text-foreground">
                            {isPremium ? `${cat.completed}/${cat.total} (${cat.percent}%)` : '6/10 (60%)'}
                          </span>
                        </div>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${cat.style.bar}`}
                            style={{ width: isPremium ? `${cat.percent}%` : '60%' }}
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground">{cat.subtitle}</p>
                      </div>
                    );
                  })}
                </div>
              </CardContent>

              {!isPremium && (
                <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
                  <Link 
                    href="/profil?tab=paket"
                    className="group inline-flex items-center gap-3 px-6 py-3 rounded-full bg-amber-500/15 hover:bg-amber-500/25 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border-2 border-amber-500/40 hover:border-amber-500/70 backdrop-blur-md shadow-xl shadow-amber-500/10 hover:shadow-amber-500/20 transition-all duration-300 transform hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <div className="p-1.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                      <Lock className="h-4 w-4 sm:h-5 sm:w-5" />
                    </div>
                    <span className="text-sm sm:text-base font-extrabold uppercase tracking-wider">
                      Terkunci — Upgrade ke Pro
                    </span>
                    <ChevronRight className="h-4 w-4 text-amber-600 dark:text-amber-400 group-hover:translate-x-1 transition-transform duration-300" />
                  </Link>
                </div>
              )}
            </div>
          </Card>



          {/* Rekomendasi Belajar Pintar */}
          {totalCompleted > 0 && (
            <Card className="bg-card border-border shadow-sm overflow-hidden relative bg-gradient-to-br from-indigo-500/[0.02] via-transparent to-amber-500/[0.02]">
              <div className="absolute top-0 right-0 h-24 w-24 bg-gradient-to-bl from-indigo-500/10 via-transparent to-transparent rounded-bl-full pointer-events-none" />
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-amber-500 animate-pulse" /> Rekomendasi Belajar Pintar
                </CardTitle>
                <CardDescription>Berdasarkan analisis hasil tryout terendah Anda.</CardDescription>
              </CardHeader>
              <div className="relative">
                <CardContent className={`p-6 space-y-4 transition-all duration-300 ${
                  !isPremium ? 'filter blur-[7px] select-none pointer-events-none opacity-40 grayscale-[20%]' : ''
                }`}>
                  <div className="p-4 border border-indigo-500/15 dark:border-indigo-500/30 bg-indigo-500/5 rounded-xl space-y-2">
                    <h4 className="font-bold text-foreground text-sm flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                      Rekomendasi Utama: Pelajari {smartRecommendation.title}
                    </h4>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {smartRecommendation.desc}
                    </p>
                    <div className="pt-2 flex flex-wrap gap-2">
                      {smartRecommendation.topics.map((topic, index) => (
                        <span key={index} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted border border-border text-muted-foreground">
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>

                  {weakSubCategories.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <p className="text-xs font-bold text-foreground flex items-center gap-1">
                        ⚠️ Sub-topik Lemah Anda (Akurasi &lt; 80%):
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {weakSubCategories.map((sub, index) => (
                          <div key={index} className="p-3 bg-muted/40 border border-border rounded-lg space-y-1">
                            <div className="flex justify-between items-center text-xs">
                              <span className="font-semibold text-foreground truncate">{sub.name} ({sub.category})</span>
                              <span className="font-bold text-rose-500">{sub.accuracy}% Akurasi</span>
                            </div>
                            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                              <div 
                                className="h-full bg-rose-500 rounded-full transition-all"
                                style={{ width: `${sub.accuracy}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2 pt-2">
                    <Link
                      href={
                        activeWorkspaceProgram
                          ? `/latihan?tab=drill&programId=${activeWorkspaceProgram.id}&categories=${encodeURIComponent(smartRecommendation.categoryCode)}`
                          : `/latihan?tab=drill&categories=${encodeURIComponent(smartRecommendation.categoryCode)}`
                      }
                    >
                      <Button variant="outline" className="font-bold h-10 px-4 text-xs rounded-xl">
                        Latihan {smartRecommendation.categoryCode}
                      </Button>
                    </Link>
                    <Link
                      href={
                        activeWorkspaceProgram
                          ? `/materi?programId=${activeWorkspaceProgram.id}&category=${encodeURIComponent(smartRecommendation.categoryCode)}`
                          : `/materi?category=${encodeURIComponent(smartRecommendation.categoryCode)}`
                      }
                    >
                      <Button className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-10 px-5 text-sm flex items-center gap-2 shadow-sm rounded-xl transition-all duration-200">
                        Buka Modul Belajar <ChevronRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>

                {!isPremium && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
                    <Link 
                      href="/profil?tab=paket"
                      className="group inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border-2 border-amber-500/40 hover:border-amber-500/70 backdrop-blur-md shadow-xl shadow-amber-500/10 hover:shadow-amber-500/20 transition-all duration-300 transform hover:scale-105 active:scale-95 cursor-pointer"
                    >
                      <div className="p-1.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                        <Lock className="h-4 w-4" />
                      </div>
                      <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                        Terkunci — Upgrade ke Pro
                      </span>
                      <ChevronRight className="h-4 w-4 text-amber-600 dark:text-amber-400 group-hover:translate-x-1 transition-transform duration-300" />
                    </Link>
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* ── Bar Chart: Aktivitas Belajar 7 Hari Terakhir ────────────────── */}
          {(() => {
            const maxMin = Math.max(...weeklyChartData.map(d => d.totalMinutes), 30);
            const todayStr = new Date().toISOString().slice(0, 10);
            const totalThisWeek = weeklyChartData.reduce((s, d) => s + d.totalMinutes, 0);
            const BAR_H = 120; // px max bar height
            return (
              <Card className="bg-card border-border shadow-sm overflow-hidden">
                <CardHeader className="pb-3 border-b border-border/60 bg-muted/5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="space-y-1">
                    <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                      <BarChart2 className="h-5 w-5 text-indigo-500" />
                      Aktivitas Belajar 7 Hari Terakhir
                    </CardTitle>
                    <CardDescription>
                      Total minggu ini: <strong className="text-foreground">{totalThisWeek} menit</strong> &nbsp;·&nbsp; Materi, Latihan &amp; Tryout
                    </CardDescription>
                  </div>
                  {/* Legend */}
                  <div className="flex items-center gap-3 text-[10px] font-semibold text-muted-foreground shrink-0">
                    <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-indigo-500 inline-block" />Materi</span>
                    <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" />Latihan</span>
                    <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500 inline-block" />Tryout</span>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-6 pt-4">
                  <div className="flex items-end justify-between gap-1.5 sm:gap-3" style={{ height: `${BAR_H + 36}px` }}>
                    {weeklyChartData.map((day, i) => {
                      const isToday = day.date === todayStr;
                      const barTotalH = maxMin > 0 ? Math.max((day.totalMinutes / maxMin) * BAR_H, day.totalMinutes > 0 ? 4 : 0) : 0;
                      const materiH = day.totalMinutes > 0 ? (day.materiMin / day.totalMinutes) * barTotalH : 0;
                      const latihanH = day.totalMinutes > 0 ? (day.latihanMin / day.totalMinutes) * barTotalH : 0;
                      const tryoutH = barTotalH - materiH - latihanH;

                      return (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
                          {/* Tooltip */}
                          {day.totalMinutes > 0 && (
                            <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-20 opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-200 w-28">
                              <div className="bg-card border border-border rounded-xl shadow-lg px-2.5 py-2 text-[10px] space-y-1">
                                <p className="font-bold text-foreground text-center border-b border-border pb-1 mb-1">{day.label} · {day.totalMinutes} mnt</p>
                                {day.materiMin > 0 && <p className="flex justify-between"><span className="text-indigo-500">Materi</span><span>{day.materiMin} mnt</span></p>}
                                {day.latihanMin > 0 && <p className="flex justify-between"><span className="text-emerald-500">Latihan</span><span>{day.latihanMin} mnt</span></p>}
                                {day.tryoutMin > 0 && <p className="flex justify-between"><span className="text-amber-500">Tryout</span><span>{day.tryoutMin} mnt</span></p>}
                              </div>
                              {/* Arrow */}
                              <div className="w-2 h-2 bg-card border-r border-b border-border rotate-45 mx-auto -mt-1" />
                            </div>
                          )}

                          {/* Minute label */}
                          <span className={`text-[9px] font-bold mb-0.5 transition-colors ${day.totalMinutes > 0 ? 'text-foreground' : 'text-transparent'}`}>
                            {day.totalMinutes}
                          </span>

                          {/* Stacked Bar */}
                          <div
                            className="w-full rounded-t-lg overflow-hidden flex flex-col-reverse cursor-pointer transition-all duration-300 group-hover:brightness-110"
                            style={{ height: `${BAR_H}px`, justifyContent: 'flex-start' }}
                          >
                            {/* Empty state */}
                            {day.totalMinutes === 0 && (
                              <div className="w-full bg-muted/30 rounded-lg" style={{ height: '4px' }} />
                            )}
                            {/* Stacked segments (bottom → top: tryout, latihan, materi) */}
                            {day.tryoutMin > 0 && (
                              <div
                                className="w-full bg-amber-500/80 dark:bg-amber-500"
                                style={{ height: `${tryoutH}px`, minHeight: tryoutH > 0 ? '3px' : '0' }}
                              />
                            )}
                            {day.latihanMin > 0 && (
                              <div
                                className="w-full bg-emerald-500/80 dark:bg-emerald-500"
                                style={{ height: `${latihanH}px`, minHeight: latihanH > 0 ? '3px' : '0' }}
                              />
                            )}
                            {day.materiMin > 0 && (
                              <div
                                className="w-full bg-indigo-500/80 dark:bg-indigo-500 rounded-t-md"
                                style={{ height: `${materiH}px`, minHeight: materiH > 0 ? '3px' : '0' }}
                              />
                            )}
                          </div>

                          {/* Day label */}
                          <span className={`text-[11px] font-bold transition-colors ${
                            isToday
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-muted-foreground'
                          }`}>
                            {day.label}
                            {isToday && <span className="block h-1 w-1 rounded-full bg-indigo-500 mx-auto mt-0.5" />}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Bottom summary row */}
                  {totalThisWeek === 0 && (
                    <p className="text-center text-xs text-muted-foreground mt-3">
                      Belum ada aktivitas belajar minggu ini. Yuk mulai belajar! 🎯
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })()}

        </div>

        {/* Right Side: Profile Summary & Tips */}
        <div className="space-y-6">

          {/* Performa per Kategori (Dinamis dari section_scores / SKD) */}
          <Card className="bg-card border-border shadow-sm overflow-hidden relative">
            <CardHeader className="pb-3 border-b border-border/60 bg-muted/5">
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <BarChart2 className="h-5 w-5 text-indigo-600 dark:text-indigo-400" /> Analisis Performa Kategori
              </CardTitle>
              <CardDescription>
                {activeWorkspaceProgram
                  ? `Rata-rata skor kategori pada paket ${activeWorkspaceProgram.name}.`
                  : 'Rata-rata skor Anda dibandingkan target kelulusan.'}
              </CardDescription>
            </CardHeader>
            <div className="relative">
              <CardContent className={`p-6 space-y-4 transition-all duration-300 ${
                !isPremium ? 'filter blur-[7px] select-none pointer-events-none opacity-40 grayscale-[20%]' : ''
              }`}>
                {categoryPerformanceList.length > 0 ? (
                  categoryPerformanceList.map((sec) => (
                    <div key={sec.category} className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs gap-2">
                        <span className="font-semibold text-foreground truncate">
                          {sec.label}
                          {sec.passingScore > 0 ? ` (Ambang: ${sec.passingScore})` : ''}
                        </span>
                        <span className={`font-bold shrink-0 ${sec.isPassed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                          {sec.avgScore} / {sec.avgMaxScore}
                          {sec.passingScore > 0
                            ? ` (${sec.isPassed ? 'Lolos' : 'Belum Lolos'})`
                            : ` (${sec.percentOfMax}%)`}
                        </span>
                      </div>
                      <div className="h-2 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${sec.isPassed ? 'bg-emerald-500' : 'bg-rose-500'}`}
                          style={{ width: `${sec.percentOfMax}%` }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-6 space-y-3">
                    <BarChart2 className="h-8 w-8 mx-auto text-muted-foreground/30" />
                    <p className="text-xs text-muted-foreground">
                      Belum ada tryout selesai{activeWorkspaceProgram ? ` untuk ${activeWorkspaceProgram.name}` : ''}.
                    </p>
                    <Link href={activeWorkspaceProgram ? `/tryout?programId=${activeWorkspaceProgram.id}` : '/tryout'}>
                      <Button size="sm" variant="outline" className="text-xs font-bold rounded-xl">
                        Mulai Tryout Sekarang
                      </Button>
                    </Link>
                  </div>
                )}
              </CardContent>

              {!isPremium && (
                <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
                  <Link 
                    href="/profil?tab=paket"
                    className="group inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border-2 border-amber-500/40 hover:border-amber-500/70 backdrop-blur-md shadow-xl shadow-amber-500/10 hover:shadow-amber-500/20 transition-all duration-300 transform hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <div className="p-1.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                      <Lock className="h-4 w-4" />
                    </div>
                    <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                      Terkunci — Upgrade ke Pro
                    </span>
                    <ChevronRight className="h-4 w-4 text-amber-600 dark:text-amber-400 group-hover:translate-x-1 transition-transform duration-300" />
                  </Link>
                </div>
              )}
            </div>
          </Card>

          {/* Tren Skor SVG */}
          <Card className="bg-card border-border shadow-sm overflow-hidden relative">
            <CardHeader className="pb-3 border-b border-border/60 bg-muted/5">
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-indigo-600 dark:text-indigo-400" /> Tren Perkembangan Skor
              </CardTitle>
              <CardDescription>Grafik nilai dari 5 tryout terakhir.</CardDescription>
            </CardHeader>
            <div className="relative">
              <CardContent className={`flex items-center justify-center p-4 min-h-[220px] transition-all duration-300 ${
                !isPremium ? 'filter blur-[7px] select-none pointer-events-none opacity-40 grayscale-[20%]' : ''
              }`}>
                {chartAttempts.length < 2 && isPremium ? (
                  <div className="text-center py-8 text-muted-foreground text-xs">
                    <TrendingUp className="h-8 w-8 mx-auto mb-2 text-muted-foreground/30" />
                    Selesaikan minimal 2 tryout untuk melihat grafik tren skor Anda.
                  </div>
                ) : (
                  <div className="w-full relative">
                    <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto overflow-visible">
                      {/* Dynamic Grid Lines */}
                      {chartGridValues.map((gridScore) => {
                        const y = paddingY + chartHeight - (gridScore / maxScoreScale) * chartHeight;
                        return (
                          <g key={gridScore}>
                            <line 
                              x1={paddingX} 
                              y1={y} 
                              x2={svgWidth - paddingX} 
                              y2={y} 
                              stroke="currentColor" 
                              className="text-border/50"
                              strokeDasharray="4 4"
                            />
                            <text 
                              x={paddingX - 10} 
                              y={y + 4} 
                              textAnchor="end" 
                              className="fill-muted-foreground text-[10px] font-mono"
                            >
                              {gridScore}
                            </text>
                          </g>
                        );
                      })}

                      {/* Area Path */}
                      <path 
                        d={areaPath} 
                        fill="url(#grad)" 
                        className="opacity-15 dark:opacity-20 text-indigo-600 dark:text-indigo-400"
                        stroke="none"
                      />

                      {/* Line Path */}
                      <path 
                        d={pointsPath} 
                        fill="none" 
                        stroke="rgb(79, 70, 229)" 
                        strokeWidth="3.5" 
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />

                      {/* Gradients */}
                      <defs>
                        <linearGradient id="grad" x1="0%" y1="0%" x2="0%" y2="100%">
                          <stop offset="0%" stopColor="rgb(99, 102, 241)" />
                          <stop offset="100%" stopColor="rgb(99, 102, 241)" stopOpacity="0" />
                        </linearGradient>
                      </defs>

                      {/* Dots and Labels */}
                      {coords.map((c, i) => (
                        <g key={i}>
                          <circle 
                            cx={c.x} 
                            cy={c.y} 
                            r="5" 
                            className="fill-indigo-600 dark:fill-indigo-400 stroke-background stroke-2" 
                          />
                          <text 
                            x={c.x} 
                            y={c.y - 10} 
                            textAnchor="middle" 
                            className="fill-foreground text-[10px] font-bold"
                          >
                            {c.score}
                          </text>
                          <text 
                            x={c.x} 
                            y={paddingY + chartHeight + 18} 
                            textAnchor="middle" 
                            className="fill-muted-foreground text-[9px] font-semibold"
                          >
                            {c.date}
                          </text>
                        </g>
                      ))}
                    </svg>
                  </div>
                )}
              </CardContent>

              {!isPremium && (
                <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
                  <Link 
                    href="/profil?tab=paket"
                    className="group inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border-2 border-amber-500/40 hover:border-amber-500/70 backdrop-blur-md shadow-xl shadow-amber-500/10 hover:shadow-amber-500/20 transition-all duration-300 transform hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <div className="p-1.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                      <Lock className="h-4 w-4" />
                    </div>
                    <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                      Terkunci — Upgrade ke Pro
                    </span>
                    <ChevronRight className="h-4 w-4 text-amber-600 dark:text-amber-400 group-hover:translate-x-1 transition-transform duration-300" />
                  </Link>
                </div>
              )}
            </div>
          </Card>

          {/* History attempts */}
          <Card className="bg-card border-border shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg font-bold text-foreground">Riwayat Ujian Tryout</CardTitle>
              <CardDescription>Daftar simulasi tryout yang telah Anda kerjakan sebelumnya.</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <p className="text-muted-foreground text-sm">Memuat riwayat...</p>
              ) : scopedAttempts.length === 0 ? (
                <div className="text-center py-8">
                  <Award className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-muted-foreground text-sm">
                    Belum ada riwayat pengerjaan tryout{activeWorkspaceProgram ? ` untuk ${activeWorkspaceProgram.name}` : ''}.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {scopedAttempts.slice(0, 5).map((attempt) => {
                    const attemptProg = attempt.packages?.program_id
                      ? programsById.get(attempt.packages.program_id)
                      : programs[0];
                    return (
                    <div 
                      key={attempt.id} 
                      className="p-3.5 border border-border bg-muted/20 hover:bg-muted/40 rounded-xl flex justify-between items-center transition-all duration-200"
                    >
                      <div className="min-w-0 pr-2">
                        <h4 className="text-xs font-bold text-foreground truncate">{attempt.packages?.title || 'Paket Ujian'}</h4>
                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                          {attemptProg && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                              {attemptProg.code}
                            </span>
                          )}
                          {attempt.status === 'KELUAR' ? (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20 shrink-0">
                              KELUAR
                            </span>
                          ) : (
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                              attempt.is_passed 
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' 
                                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            }`}>
                              {attempt.is_passed ? 'LOLOS' : 'TDK LOLOS'}
                            </span>
                          )}
                          <span className="text-[10px] text-muted-foreground font-medium shrink-0">
                            {new Date(attempt.started_at).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short'
                            })}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-extrabold text-foreground">{attempt.score_total} Poin</p>
                        {attempt.status === 'COMPLETED' || attempt.status === 'KELUAR' ? (
                          <Link 
                            href={`/tryout/${attempt.exam_id}/result?attemptId=${attempt.id}`} 
                            className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center justify-end gap-0.5 font-bold mt-1"
                          >
                            Review <ExternalLink className="h-2.5 w-2.5" />
                          </Link>
                        ) : (
                          <Link 
                            href={`/tryout/${attempt.exam_id}/exam`} 
                            className="text-[10px] text-amber-600 dark:text-amber-400 hover:underline font-bold mt-1"
                          >
                            Lanjutkan
                          </Link>
                        )}
                      </div>
                    </div>
                  )})}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
