'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize,
  Minimize,
  Monitor,
  RotateCcw,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import MathText from '@/components/MathText';
import Scratchpad from '@/components/Scratchpad';
import { cn } from '@/lib/utils';
import type { Program, Question } from '@/types';

type FrameRatio = '9:16' | '16:9' | 'full';
type ImageFilter = 'ALL' | 'WITH_IMAGE';

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;

export default function AdminSocialStudioPage() {
  const router = useRouter();
  const { profile, loading } = useAuthStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedProgramId, setSelectedProgramId] = useState<string>('ALL');
  const [imageFilter, setImageFilter] = useState<ImageFilter>('ALL');

  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [showAnswer, setShowAnswer] = useState<boolean>(false);
  const [frameRatio, setFrameRatio] = useState<FrameRatio>('9:16');
  const [showBranding, setShowBranding] = useState<boolean>(true);
  const [isCleanMode, setIsCleanMode] = useState<boolean>(false);
  const [scratchNonce, setScratchNonce] = useState<number>(0);

  useEffect(() => {
    if (!loading) {
      if (!profile) {
        toast.error('Harap login terlebih dahulu');
        router.push('/login');
      } else if (profile.role !== 'admin') {
        toast.error('Akses ditolak. Halaman ini hanya untuk Administrator.');
        router.push('/dashboard');
      }
    }
  }, [profile, loading, router]);

  useEffect(() => {
    if (!isCleanMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsCleanMode(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCleanMode]);

  const { data: questions = [], isLoading: isQuestionsLoading } = useQuery<Question[]>({
    queryKey: ['admin-studio-questions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('questions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data || []) as Question[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const { data: programs = [] } = useQuery<Program[]>({
    queryKey: ['admin-studio-programs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('programs')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return (data || []) as Program[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const categories = useMemo(() => {
    const unique = new Set<string>();
    questions.forEach((q) => {
      if (q.category) unique.add(q.category);
    });
    return ['ALL', ...Array.from(unique)];
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (selectedCategory !== 'ALL' && q.category !== selectedCategory) return false;
      if (selectedProgramId !== 'ALL' && q.program_id !== selectedProgramId) return false;
      if (imageFilter === 'WITH_IMAGE' && !q.image_url) return false;
      if (!keyword) return true;
      return (
        q.question_text.toLowerCase().includes(keyword) ||
        (q.sub_category || '').toLowerCase().includes(keyword) ||
        (q.explanation || '').toLowerCase().includes(keyword)
      );
    });
  }, [questions, searchQuery, selectedCategory, selectedProgramId, imageFilter]);

  const activeQuestion = useMemo(() => {
    if (activeQuestionId) {
      return questions.find((q) => q.id === activeQuestionId) || null;
    }
    return filteredQuestions[0] || null;
  }, [activeQuestionId, questions, filteredQuestions]);

  const queueQuestions = useMemo(
    () =>
      queueIds
        .map((id) => questions.find((q) => q.id === id))
        .filter((q): q is Question => Boolean(q)),
    [queueIds, questions]
  );

  const activeQueueIndex = activeQuestion
    ? queueIds.indexOf(activeQuestion.id)
    : -1;

  const selectQuestion = (questionId: string) => {
    setActiveQuestionId(questionId);
    setSelectedOption(null);
    setShowAnswer(false);
  };

  const toggleQueue = (questionId: string) => {
    setQueueIds((prev) => {
      if (prev.includes(questionId)) {
        return prev.filter((id) => id !== questionId);
      }
      return [...prev, questionId];
    });
    if (!activeQuestionId) {
      selectQuestion(questionId);
    }
  };

  const handleNavigateQueue = (direction: 'prev' | 'next') => {
    if (queueQuestions.length === 0) return;
    if (activeQueueIndex === -1) {
      selectQuestion(queueQuestions[0].id);
      return;
    }
    const nextIdx =
      direction === 'next'
        ? (activeQueueIndex + 1) % queueQuestions.length
        : (activeQueueIndex - 1 + queueQuestions.length) % queueQuestions.length;
    selectQuestion(queueQuestions[nextIdx].id);
  };

  const handleResetTake = () => {
    setSelectedOption(null);
    setShowAnswer(false);
    setScratchNonce((prev) => prev + 1);
    toast.success('Papan coretan & pilihan direset untuk take baru');
  };

  const getOptionContent = (q: Question, key: (typeof OPTION_KEYS)[number]) => {
    switch (key) {
      case 'A':
        return { text: q.option_a, img: q.option_a_image_url };
      case 'B':
        return { text: q.option_b, img: q.option_b_image_url };
      case 'C':
        return { text: q.option_c, img: q.option_c_image_url };
      case 'D':
        return { text: q.option_d, img: q.option_d_image_url };
      case 'E':
        return { text: q.option_e, img: q.option_e_image_url };
    }
  };

  if (loading || !profile || profile.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] py-12">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600 dark:text-indigo-400" />
        <p className="text-muted-foreground mt-4 text-sm font-medium">Memverifikasi hak akses...</p>
      </div>
    );
  }

  const renderStudioStage = () => {
    if (!activeQuestion) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[460px] rounded-2xl border border-dashed border-border bg-card/50 p-8 text-center">
          <Film className="h-10 w-10 text-muted-foreground mb-3" />
          <p className="font-bold text-foreground">Belum ada soal dipilih</p>
          <p className="text-sm text-muted-foreground mt-1">
            Pilih salah satu soal dari panel kiri untuk mulai mengerjakan dan merekam konten.
          </p>
        </div>
      );
    }

    const isPortrait = frameRatio === '9:16';
    const isLandscape = frameRatio === '16:9';

    return (
      <div
        className={cn(
          'mx-auto bg-card border border-border rounded-3xl shadow-xl overflow-hidden flex flex-col transition-all duration-300',
          isPortrait && 'w-full max-w-[460px]',
          isLandscape && 'w-full max-w-[1120px]',
          frameRatio === 'full' && 'w-full'
        )}
      >
        {/* Optional Branding Header */}
        {showBranding && (
          <div className="px-5 py-3 border-b border-border bg-muted/20 flex items-center justify-between gap-3">
            <Logo size={24} />
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-amber-400/15 text-amber-600 dark:text-amber-400 border border-amber-400/30">
                {activeQuestion.category}
                {activeQuestion.sub_category ? ` • ${activeQuestion.sub_category}` : ''}
              </span>
            </div>
          </div>
        )}

        {/* Stage Content */}
        <div
          className={cn(
            'p-4 sm:p-5 grid gap-5 flex-1',
            isLandscape ? 'grid-cols-1 lg:grid-cols-12 items-start' : 'grid-cols-1'
          )}
        >
          {/* Question + Options + Explanation */}
          <div className={cn('space-y-4', isLandscape && 'lg:col-span-6')}>
            <div className="space-y-3">
              <div className="text-sm sm:text-base font-medium leading-relaxed text-foreground">
                <MathText text={activeQuestion.question_text} />
              </div>

              {activeQuestion.image_url && (
                <div className="rounded-xl overflow-hidden border border-border bg-white p-2 max-w-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeQuestion.image_url}
                    alt="Gambar Soal"
                    className="w-full max-h-56 object-contain mx-auto"
                  />
                </div>
              )}
            </div>

            {/* Interactive Options */}
            <div className="space-y-2">
              {OPTION_KEYS.map((key) => {
                const opt = getOptionContent(activeQuestion, key);
                if (!opt.text && !opt.img) return null;

                const isSelected = selectedOption === key;
                const isCorrect =
                  showAnswer &&
                  activeQuestion.correct_option?.toUpperCase() === key;
                const tkpScore = activeQuestion.scale_points?.[key];
                const isHighestTkp =
                  showAnswer && !activeQuestion.correct_option && tkpScore === 5;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedOption(isSelected ? null : key)}
                    className={cn(
                      'w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-start gap-3 text-sm',
                      isCorrect || isHighestTkp
                        ? 'bg-emerald-500/15 border-emerald-500 text-foreground ring-1 ring-emerald-500/40'
                        : isSelected
                          ? 'bg-amber-400/15 border-amber-500 text-foreground ring-1 ring-amber-500/40'
                          : 'bg-background/60 border-border hover:border-indigo-500/50 text-foreground'
                    )}
                  >
                    <span
                      className={cn(
                        'h-6 w-6 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5',
                        isCorrect || isHighestTkp
                          ? 'bg-emerald-500 text-white'
                          : isSelected
                            ? 'bg-amber-500 text-white'
                            : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {key}
                    </span>
                    <div className="flex-1 space-y-1.5 min-w-0">
                      {opt.text && (
                        <div className="leading-snug">
                          <MathText text={opt.text} />
                        </div>
                      )}
                      {opt.img && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={opt.img}
                          alt={`Opsi ${key}`}
                          className="max-h-24 rounded-md object-contain bg-white p-1"
                        />
                      )}
                    </div>
                    {(isCorrect || isHighestTkp) && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-1" />
                    )}
                    {showAnswer && tkpScore !== undefined && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                        +{tkpScore}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Answer & Explanation Box */}
            {showAnswer && (activeQuestion.explanation || activeQuestion.explanation_image_url) && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Pembahasan
                </p>
                {activeQuestion.explanation && (
                  <div className="text-xs sm:text-sm text-foreground leading-relaxed">
                    <MathText text={activeQuestion.explanation} />
                  </div>
                )}
                {activeQuestion.explanation_image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeQuestion.explanation_image_url}
                    alt="Gambar Pembahasan"
                    className="max-h-40 rounded-lg object-contain bg-white p-1"
                  />
                )}
              </div>
            )}
          </div>

          {/* Scratchpad */}
          <div className={cn(isLandscape && 'lg:col-span-6')}>
            <Scratchpad
              key={`${activeQuestion.id}-${scratchNonce}`}
              sessionKey={`admin-studio-${scratchNonce}`}
              questionKey={activeQuestion.id}
              defaultExpanded={true}
              canvasHeight={isPortrait ? 320 : isLandscape ? 420 : 360}
              hideHint={isCleanMode}
            />
          </div>
        </div>

        {/* Optional Branding Footer */}
        {showBranding && (
          <div className="px-5 py-2.5 border-t border-border bg-muted/20 flex items-center justify-between text-[11px] font-bold text-muted-foreground">
            <span>Simulasi &amp; Tryout CAT • kelaskuy.com</span>
            <span>IG @kelas_kuy</span>
          </div>
        )}
      </div>
    );
  };

  if (isCleanMode) {
    return (
      <div className="fixed inset-0 z-50 bg-background overflow-y-auto p-4 sm:p-6 flex flex-col items-center justify-start">
        <div className="w-full flex-1 flex items-center justify-center py-2">
          {renderStudioStage()}
        </div>

        {/* Minimal Floating Controls for Recording */}
        <div className="fixed bottom-4 right-4 z-50 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-2 shadow-2xl">
          {queueQuestions.length > 1 && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleNavigateQueue('prev')}
                className="h-8 px-2"
                title="Soal Sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleNavigateQueue('next')}
                className="h-8 px-2"
                title="Soal Berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </>
          )}
          <Button
            type="button"
            size="sm"
            variant={showAnswer ? 'default' : 'outline'}
            onClick={() => setShowAnswer((prev) => !prev)}
            className="h-8 text-xs font-bold"
          >
            {showAnswer ? <EyeOff className="h-3.5 w-3.5 mr-1.5" /> : <Eye className="h-3.5 w-3.5 mr-1.5" />}
            {showAnswer ? 'Sembunyikan Kunci' : 'Tampilkan Kunci'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleResetTake}
            className="h-8 text-xs font-bold"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setIsCleanMode(false)}
            className="h-8 text-xs font-bold"
          >
            <Minimize className="h-3.5 w-3.5 mr-1.5" /> Keluar (Esc)
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Panel Admin
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <Film className="h-7 w-7 text-amber-500" /> Studio Konten Social Media
          </h1>
          <p className="text-sm text-muted-foreground">
            Pilih soal dari bank soal, kerjakan dengan papan coretan, dan rekam dalam mode bersih.
          </p>
        </div>

        {/* Studio Quick Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-card p-1">
            <Button
              type="button"
              size="sm"
              variant={frameRatio === '9:16' ? 'default' : 'ghost'}
              onClick={() => setFrameRatio('9:16')}
              className="h-8 text-xs font-bold"
            >
              <Smartphone className="h-3.5 w-3.5 mr-1" /> 9:16
            </Button>
            <Button
              type="button"
              size="sm"
              variant={frameRatio === '16:9' ? 'default' : 'ghost'}
              onClick={() => setFrameRatio('16:9')}
              className="h-8 text-xs font-bold"
            >
              <Monitor className="h-3.5 w-3.5 mr-1" /> 16:9
            </Button>
            <Button
              type="button"
              size="sm"
              variant={frameRatio === 'full' ? 'default' : 'ghost'}
              onClick={() => setFrameRatio('full')}
              className="h-8 text-xs font-bold"
            >
              Auto
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            variant={showBranding ? 'default' : 'outline'}
            onClick={() => setShowBranding((prev) => !prev)}
            className="h-9 text-xs font-bold"
          >
            Branding
          </Button>

          <Button
            type="button"
            size="sm"
            variant={showAnswer ? 'default' : 'outline'}
            onClick={() => setShowAnswer((prev) => !prev)}
            className="h-9 text-xs font-bold"
          >
            {showAnswer ? <EyeOff className="h-3.5 w-3.5 mr-1.5" /> : <Eye className="h-3.5 w-3.5 mr-1.5" />}
            {showAnswer ? 'Sembunyikan Kunci' : 'Tampilkan Kunci'}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleResetTake}
            className="h-9 text-xs font-bold"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset Take
          </Button>

          <ThemeToggle />

          <Button
            type="button"
            size="sm"
            onClick={() => setIsCleanMode(true)}
            disabled={!activeQuestion}
            className="h-9 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs shadow-sm"
          >
            <Maximize className="h-3.5 w-3.5 mr-1.5" /> Mode Rekam Bersih
          </Button>
        </div>
      </div>

      {/* Main Split: Question Picker + Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Bank Soal Picker */}
        <Card className="xl:col-span-4 bg-card border-border">
          <CardHeader className="pb-3 space-y-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Layers className="h-4 w-4 text-amber-500" /> Bank Soal ({filteredQuestions.length})
              </CardTitle>
              {queueQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQueueIds([])}
                  className="text-[11px] font-bold text-rose-500 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="h-3 w-3" /> Kosongkan Antrean ({queueQuestions.length})
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari teks soal / sub materi..."
                className="pl-9 h-9 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'ALL' ? 'Semua Kategori' : cat}
                  </option>
                ))}
              </select>

              <select
                value={selectedProgramId}
                onChange={(e) => setSelectedProgramId(e.target.value)}
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground"
              >
                <option value="ALL">Semua Program</option>
                {programs.map((prog) => (
                  <option key={prog.id} value={prog.id}>
                    {prog.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={imageFilter === 'ALL' ? 'default' : 'outline'}
                onClick={() => setImageFilter('ALL')}
                className="h-7 text-[11px] font-bold flex-1"
              >
                Semua Soal
              </Button>
              <Button
                type="button"
                size="sm"
                variant={imageFilter === 'WITH_IMAGE' ? 'default' : 'outline'}
                onClick={() => setImageFilter('WITH_IMAGE')}
                className="h-7 text-[11px] font-bold flex-1"
              >
                <ImageIcon className="h-3 w-3 mr-1" /> Bergambar
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-3 pt-0">
            {isQuestionsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin mb-2" />
                <span className="text-xs">Memuat bank soal...</span>
              </div>
            ) : filteredQuestions.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Tidak ada soal yang cocok dengan filter.
              </div>
            ) : (
              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {filteredQuestions.map((q) => {
                  const isActive = activeQuestion?.id === q.id;
                  const inQueue = queueIds.includes(q.id);
                  const plainPreview = q.question_text.replace(/\s+/g, ' ').trim();

                  return (
                    <div
                      key={q.id}
                      className={cn(
                        'rounded-xl border p-3 transition-all',
                        isActive
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-border bg-background/60 hover:border-indigo-500/40'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-muted text-foreground">
                            {q.category}
                          </span>
                          {q.sub_category && (
                            <span className="text-[10px] font-semibold text-muted-foreground truncate max-w-[120px]">
                              {q.sub_category}
                            </span>
                          )}
                          {q.image_url && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-400">
                              <ImageIcon className="h-3 w-3" /> Gambar
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleQueue(q.id)}
                          className={cn(
                            'px-2 py-0.5 rounded text-[10px] font-bold border transition-colors',
                            inQueue
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                              : 'border-border text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {inQueue ? 'Di Antrean' : '+ Antrean'}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => selectQuestion(q.id)}
                        className="w-full text-left text-xs text-foreground line-clamp-2 leading-relaxed hover:underline"
                      >
                        {plainPreview}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Recording Stage */}
        <div className="xl:col-span-8 space-y-4">
          {queueQuestions.length > 0 && (
            <div className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-2.5">
              <div className="text-xs font-bold text-muted-foreground">
                Antrean Rekaman: {activeQueueIndex >= 0 ? activeQueueIndex + 1 : 0} / {queueQuestions.length} soal
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleNavigateQueue('prev')}
                  className="h-8 text-xs font-bold"
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Sebelumnya
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleNavigateQueue('next')}
                  className="h-8 text-xs font-bold"
                >
                  Berikutnya <ChevronRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </div>
            </div>
          )}

          {renderStudioStage()}
        </div>
      </div>
    </div>
  );
}
