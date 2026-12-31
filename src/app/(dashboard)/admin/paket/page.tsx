'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Crown,
  Edit,
  Layers,
  Loader2,
  Percent,
  Plus,
  Shield,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type {
  CommissionType,
  MembershipPlan,
  PlanScopeType,
  PlanUpgradeDiscount,
  Program,
  ProgramCategory,
  ProgramGroupType,
  ProgramSubCategory,
} from '@/types';

interface PlanWithRelations extends MembershipPlan {
  membership_plan_programs?: Array<{ program_id: string }>;
}

export default function AdminPaketKeanggotaanPage() {
  const router = useRouter();
  const { profile, loading } = useAuthStore();
  const [activeTab, setActiveTab] = useState('plans');

  // Protect admin route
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

  // Queries
  const { data: programs = [], isLoading: isLoadingPrograms, refetch: refetchPrograms } = useQuery<Program[]>({
    queryKey: ['admin-programs'],
    queryFn: async () => {
      const { data, error } = await supabase.from('programs').select('*').order('sort_order', { ascending: true });
      if (error) throw error;
      return (data || []) as Program[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const { data: categories = [], refetch: refetchCategories } = useQuery<ProgramCategory[]>({
    queryKey: ['admin-program-categories'],
    queryFn: async () => {
      const { data, error } = await supabase.from('program_categories').select('*').order('sort_order', { ascending: true });
      if (error) throw error;
      return (data || []) as ProgramCategory[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const { data: subCategories = [], refetch: refetchSubCategories } = useQuery<ProgramSubCategory[]>({
    queryKey: ['admin-program-sub-categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('program_sub_categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });
      if (error) return [];
      return (data || []) as ProgramSubCategory[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const { data: plans = [], isLoading: isLoadingPlans, refetch: refetchPlans } = useQuery<PlanWithRelations[]>({
    queryKey: ['admin-membership-plans'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('membership_plans')
        .select('*, membership_plan_programs(program_id)')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return (data || []) as PlanWithRelations[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const { data: upgradeDiscounts = [], refetch: refetchDiscounts } = useQuery<PlanUpgradeDiscount[]>({
    queryKey: ['admin-upgrade-discounts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('plan_upgrade_discounts').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as PlanUpgradeDiscount[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  // =========================================================================
  // 1. MEMBERSHIP PLAN FORM STATE & HANDLERS
  // =========================================================================
  const [isPlanFormOpen, setIsPlanFormOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanWithRelations | null>(null);
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const [planForm, setPlanForm] = useState({
    name: '',
    slug: '',
    badge_text: '',
    description: '',
    price: 149000,
    original_price: '',
    member_price: '',
    duration_days: '180',
    scope_type: 'SELECTED_PROGRAMS' as PlanScopeType,
    program_ids: [] as string[],
    features_text: '',
    commission_type: 'FIXED' as CommissionType,
    commission_value: 10000,
    sort_order: 1,
    is_active: true,
  });

  const openNewPlanForm = () => {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      slug: '',
      badge_text: '',
      description: '',
      price: 149000,
      original_price: '',
      member_price: '',
      duration_days: '180',
      scope_type: 'SELECTED_PROGRAMS',
      program_ids: programs[0]?.id ? [programs[0].id] : [],
      features_text: 'Akses materi lengkap\nLatihan soal & drill mode\nPembahasan detail',
      commission_type: 'FIXED',
      commission_value: 10000,
      sort_order: (plans.length || 0) + 1,
      is_active: true,
    });
    setIsPlanFormOpen(true);
  };

  const openEditPlanForm = (plan: PlanWithRelations) => {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      slug: plan.slug,
      badge_text: plan.badge_text || '',
      description: plan.description || '',
      price: plan.price,
      original_price: plan.original_price ? String(plan.original_price) : '',
      member_price: typeof plan.member_price === 'number' ? String(plan.member_price) : '',
      duration_days: plan.duration_days ? String(plan.duration_days) : '',
      scope_type: plan.scope_type,
      program_ids: (plan.membership_plan_programs || []).map((pp) => pp.program_id),
      features_text: Array.isArray(plan.features) ? plan.features.join('\n') : '',
      commission_type: plan.commission_type,
      commission_value: plan.commission_value,
      sort_order: plan.sort_order || 1,
      is_active: plan.is_active,
    });
    setIsPlanFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planForm.name.trim() || !planForm.slug.trim()) {
      toast.error('Nama dan slug paket wajib diisi.');
      return;
    }

    setIsSavingPlan(true);
    try {
      const featuresArray = planForm.features_text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const payload = {
        name: planForm.name.trim(),
        slug: planForm.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'),
        badge_text: planForm.badge_text.trim() || null,
        description: planForm.description.trim() || null,
        price: Number(planForm.price) || 0,
        original_price: planForm.original_price ? Number(planForm.original_price) : null,
        member_price: planForm.member_price !== '' ? Number(planForm.member_price) : null,
        duration_days: planForm.duration_days !== '' && Number(planForm.duration_days) > 0 ? Number(planForm.duration_days) : null,
        scope_type: planForm.scope_type,
        features: featuresArray,
        commission_type: planForm.commission_type,
        commission_value: Number(planForm.commission_value) || 0,
        sort_order: Number(planForm.sort_order) || 1,
        is_active: planForm.is_active,
      };

      let savedPlanId = editingPlan?.id;

      if (editingPlan) {
        const { error } = await supabase.from('membership_plans').update(payload).eq('id', editingPlan.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('membership_plans').insert(payload).select('id').single();
        if (error) throw error;
        savedPlanId = data.id;
      }

      if (savedPlanId) {
        // Sync membership_plan_programs
        await supabase.from('membership_plan_programs').delete().eq('plan_id', savedPlanId);
        if (planForm.scope_type === 'SELECTED_PROGRAMS' && planForm.program_ids.length > 0) {
          const links = planForm.program_ids.map((program_id) => ({ plan_id: savedPlanId!, program_id }));
          const { error: linkErr } = await supabase.from('membership_plan_programs').insert(links);
          if (linkErr) throw linkErr;
        }
      }

      toast.success(editingPlan ? 'Paket keanggotaan diperbarui!' : 'Paket keanggotaan baru ditambahkan!');
      setIsPlanFormOpen(false);
      setEditingPlan(null);
      refetchPlans();
    } catch (err: unknown) {
      toast.error('Gagal menyimpan paket: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsSavingPlan(false);
    }
  };

  const handleTogglePlanActive = async (plan: PlanWithRelations) => {
    try {
      const { error } = await supabase
        .from('membership_plans')
        .update({ is_active: !plan.is_active })
        .eq('id', plan.id);
      if (error) throw error;
      toast.success(`Paket ${plan.name} ${!plan.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`);
      refetchPlans();
    } catch (err: unknown) {
      toast.error('Gagal mengubah status paket: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // =========================================================================
  // 2. PROGRAM & CATEGORY FORM STATE & HANDLERS
  // =========================================================================
  const [isProgramFormOpen, setIsProgramFormOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [isSavingProgram, setIsSavingProgram] = useState(false);
  const [programForm, setProgramForm] = useState({
    code: '',
    name: '',
    group_type: 'SKB' as ProgramGroupType,
    description: '',
    sort_order: 1,
    is_active: true,
  });

  const [categoryFormProgramId, setCategoryFormProgramId] = useState<string | null>(null);
  const [editingCategory, setEditingCategory] = useState<ProgramCategory | null>(null);
  const [newCategoryForm, setNewCategoryForm] = useState({
    code: '',
    name: '',
    scoring_type: 'CORRECT_WRONG' as 'CORRECT_WRONG' | 'SCALE_POINTS',
    default_passing_score: 0,
  });

  const openNewProgramForm = () => {
    setEditingProgram(null);
    setProgramForm({
      code: '',
      name: '',
      group_type: 'SKB',
      description: '',
      sort_order: (programs.length || 0) + 1,
      is_active: true,
    });
    setIsProgramFormOpen(true);
  };

  const openEditProgramForm = (prog: Program) => {
    setEditingProgram(prog);
    setProgramForm({
      code: prog.code,
      name: prog.name,
      group_type: prog.group_type,
      description: prog.description || '',
      sort_order: prog.sort_order,
      is_active: prog.is_active,
    });
    setIsProgramFormOpen(true);
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!programForm.code.trim() || !programForm.name.trim()) {
      toast.error('Kode dan nama program wajib diisi.');
      return;
    }

    setIsSavingProgram(true);
    try {
      const payload = {
        code: programForm.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
        name: programForm.name.trim(),
        group_type: programForm.group_type,
        description: programForm.description.trim() || null,
        sort_order: Number(programForm.sort_order) || 1,
        is_active: programForm.is_active,
      };

      if (editingProgram) {
        const { error } = await supabase.from('programs').update(payload).eq('id', editingProgram.id);
        if (error) throw error;
        toast.success('Program diperbarui!');
      } else {
        const { error } = await supabase.from('programs').insert(payload);
        if (error) throw error;
        toast.success('Program baru ditambahkan!');
      }
      setIsProgramFormOpen(false);
      setEditingProgram(null);
      refetchPrograms();
    } catch (err: unknown) {
      toast.error('Gagal menyimpan program: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsSavingProgram(false);
    }
  };

  const openNewCategoryForm = (programId: string) => {
    setEditingCategory(null);
    setNewCategoryForm({ code: '', name: '', scoring_type: 'CORRECT_WRONG', default_passing_score: 0 });
    setCategoryFormProgramId((prev) => (prev === programId && !editingCategory ? null : programId));
  };

  const openEditCategoryForm = (cat: ProgramCategory) => {
    setEditingCategory(cat);
    setNewCategoryForm({
      code: cat.code,
      name: cat.name,
      scoring_type: cat.scoring_type || 'CORRECT_WRONG',
      default_passing_score: Number(cat.default_passing_score || 0),
    });
    setCategoryFormProgramId(cat.program_id);
  };

  const handleSaveCategory = async (programId: string) => {
    if (!newCategoryForm.code.trim() || !newCategoryForm.name.trim()) {
      toast.error('Kode dan nama kategori wajib diisi.');
      return;
    }
    try {
      const normalizedCode = newCategoryForm.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      if (editingCategory && editingCategory.program_id === programId) {
        const { error } = await supabase
          .from('program_categories')
          .update({
            code: normalizedCode,
            name: newCategoryForm.name.trim(),
            scoring_type: newCategoryForm.scoring_type,
            default_passing_score: Number(newCategoryForm.default_passing_score) || 0,
          })
          .eq('id', editingCategory.id);
        if (error) throw error;
        toast.success('Kategori program diperbarui!');
      } else {
        const existingCount = categories.filter((c) => c.program_id === programId).length;
        const { error } = await supabase.from('program_categories').insert({
          program_id: programId,
          code: normalizedCode,
          name: newCategoryForm.name.trim(),
          scoring_type: newCategoryForm.scoring_type,
          default_passing_score: Number(newCategoryForm.default_passing_score) || 0,
          sort_order: existingCount + 1,
        });
        if (error) throw error;
        toast.success('Kategori program ditambahkan!');
      }
      setNewCategoryForm({ code: '', name: '', scoring_type: 'CORRECT_WRONG', default_passing_score: 0 });
      setEditingCategory(null);
      setCategoryFormProgramId(null);
      refetchCategories();
    } catch (err: unknown) {
      toast.error('Gagal menyimpan kategori: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (!confirm('Hapus kategori dari daftar program ini? (Soal/materi existing tidak akan terhapus)')) return;
    try {
      const { error } = await supabase.from('program_categories').delete().eq('id', catId);
      if (error) throw error;
      toast.success('Kategori dihapus dari daftar.');
      refetchCategories();
      refetchSubCategories();
    } catch (err: unknown) {
      toast.error('Gagal menghapus kategori: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // Sub-category inline state & handlers
  const [subCatTargetCategoryId, setSubCatTargetCategoryId] = useState<string | null>(null);
  const [editingSubCategory, setEditingSubCategory] = useState<ProgramSubCategory | null>(null);
  const [subCatNameInput, setSubCatNameInput] = useState('');
  const [isSavingSubCat, setIsSavingSubCat] = useState(false);

  const openNewSubCategoryForm = (catId: string) => {
    setEditingSubCategory(null);
    setSubCatNameInput('');
    setSubCatTargetCategoryId((prev) => (prev === catId && !editingSubCategory ? null : catId));
  };

  const openEditSubCategoryForm = (sub: ProgramSubCategory) => {
    setEditingSubCategory(sub);
    setSubCatNameInput(sub.name);
    setSubCatTargetCategoryId(sub.category_id);
  };

  const handleSaveSubCategory = async (cat: ProgramCategory) => {
    const trimmedName = subCatNameInput.trim();
    if (!trimmedName) {
      toast.error('Nama sub kategori wajib diisi.');
      return;
    }

    setIsSavingSubCat(true);
    try {
      if (editingSubCategory && editingSubCategory.category_id === cat.id) {
        const oldName = editingSubCategory.name;
        const { error } = await supabase
          .from('program_sub_categories')
          .update({ name: trimmedName })
          .eq('id', editingSubCategory.id);
        if (error) throw error;

        // Safely sync existing questions & materials if the name changed so no data is orphaned
        if (oldName !== trimmedName) {
          await Promise.all([
            supabase
              .from('questions')
              .update({ sub_category: trimmedName })
              .eq('category', cat.code)
              .eq('sub_category', oldName),
            supabase
              .from('materials')
              .update({ sub_category: trimmedName })
              .eq('category', cat.code)
              .eq('sub_category', oldName),
          ]);
        }

        toast.success(`Sub kategori "${oldName}" diperbarui menjadi "${trimmedName}"!`);
      } else {
        const existingCount = subCategories.filter((s) => s.category_id === cat.id).length;
        const { error } = await supabase.from('program_sub_categories').insert({
          category_id: cat.id,
          name: trimmedName,
          sort_order: existingCount + 1,
        });
        if (error) throw error;
        toast.success(`Sub kategori "${trimmedName}" ditambahkan!`);
      }

      setSubCatNameInput('');
      setEditingSubCategory(null);
      setSubCatTargetCategoryId(null);
      refetchSubCategories();
    } catch (err: unknown) {
      toast.error('Gagal menyimpan sub kategori: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsSavingSubCat(false);
    }
  };

  const handleDeleteSubCategory = async (sub: ProgramSubCategory) => {
    if (!confirm(`Hapus sub kategori "${sub.name}" dari daftar pilihan? (Soal/materi yang sudah ada di database TIDAK akan terhapus)`)) return;
    try {
      const { error } = await supabase.from('program_sub_categories').delete().eq('id', sub.id);
      if (error) throw error;
      toast.success('Sub kategori dihapus dari daftar.');
      refetchSubCategories();
    } catch (err: unknown) {
      toast.error('Gagal menghapus sub kategori: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // =========================================================================
  // 3. UPGRADE DISCOUNT RULES HANDLERS
  // =========================================================================
  const [discountForm, setDiscountForm] = useState({
    required_group_type: 'SKD' as 'ANY' | 'SKD' | 'SKB' | 'PPPK',
    target_plan_id: '',
    discount_type: 'nominal' as 'nominal' | 'percent',
    discount_value: 30000,
  });

  const handleAddUpgradeDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountForm.target_plan_id) {
      toast.error('Pilih paket target terlebih dahulu.');
      return;
    }
    try {
      const { error } = await supabase.from('plan_upgrade_discounts').insert({
        required_group_type: discountForm.required_group_type,
        required_plan_id: null,
        target_plan_id: discountForm.target_plan_id,
        discount_percent: discountForm.discount_type === 'percent' ? Number(discountForm.discount_value) : 0,
        discount_nominal: discountForm.discount_type === 'nominal' ? Number(discountForm.discount_value) : 0,
        is_active: true,
      });
      if (error) throw error;
      toast.success('Aturan diskon member ditambahkan!');
      refetchDiscounts();
    } catch (err: unknown) {
      toast.error('Gagal menambah aturan diskon: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleDeleteUpgradeDiscount = async (id: string) => {
    try {
      const { error } = await supabase.from('plan_upgrade_discounts').delete().eq('id', id);
      if (error) throw error;
      toast.success('Aturan diskon dihapus.');
      refetchDiscounts();
    } catch (err: unknown) {
      toast.error('Gagal menghapus aturan diskon: ' + (err instanceof Error ? err.message : String(err)));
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

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1">
          <button
            onClick={() => router.push('/admin')}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-2 font-medium"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Panel Admin
          </button>
          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-semibold text-sm">
            <Shield className="h-4 w-4" /> Manajemen Multi-Program & Paket
          </div>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Kelola Program & Paket Keanggotaan</h1>
          <p className="text-muted-foreground text-sm">
            Atur program belajar (SKD, SKB per formasi, PPPK), katalog paket langganan, serta diskon khusus member aktif.
          </p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-muted border border-border p-1 rounded-xl flex-wrap h-auto">
          <TabsTrigger value="plans" className="rounded-lg font-bold px-4 py-2 text-xs sm:text-sm gap-1.5">
            <Crown className="h-4 w-4" /> Paket Keanggotaan ({plans.length})
          </TabsTrigger>
          <TabsTrigger value="programs" className="rounded-lg font-bold px-4 py-2 text-xs sm:text-sm gap-1.5">
            <Layers className="h-4 w-4" /> Program & Kategori ({programs.length})
          </TabsTrigger>
          <TabsTrigger value="discounts" className="rounded-lg font-bold px-4 py-2 text-xs sm:text-sm gap-1.5">
            <Percent className="h-4 w-4" /> Diskon Member ({upgradeDiscounts.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: MEMBERSHIP PLANS */}
        <TabsContent value="plans" className="space-y-6 outline-none">
          <div className="flex justify-end">
            {!isPlanFormOpen && (
              <Button onClick={openNewPlanForm} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl gap-2">
                <Plus className="h-4 w-4" /> Tambah Paket Keanggotaan
              </Button>
            )}
          </div>

          {isPlanFormOpen && (
            <Card className="bg-card border-border shadow-md">
              <CardHeader className="flex flex-row items-start justify-between">
                <div>
                  <CardTitle className="text-lg font-bold">
                    {editingPlan ? `Edit Paket: ${editingPlan.name}` : 'Tambah Paket Keanggotaan Baru'}
                  </CardTitle>
                  <CardDescription>Konfigurasikan harga, masa aktif, cakupan program, dan komisi afiliasi.</CardDescription>
                </div>
                <button onClick={() => setIsPlanFormOpen(false)} className="p-1 rounded-lg text-muted-foreground hover:bg-muted">
                  <X className="h-5 w-5" />
                </button>
              </CardHeader>
              <form onSubmit={handleSavePlan}>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label>Nama Paket *</Label>
                      <Input
                        value={planForm.name}
                        onChange={(e) => {
                          const name = e.target.value;
                          setPlanForm((prev) => ({
                            ...prev,
                            name,
                            slug: editingPlan ? prev.slug : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                          }));
                        }}
                        placeholder="Contoh: SKB Kesehatan 6 Bulan"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Slug Unik *</Label>
                      <Input
                        value={planForm.slug}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, slug: e.target.value }))}
                        placeholder="skb-kesehatan-6m"
                        className="font-mono"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Badge Opsional</Label>
                      <Input
                        value={planForm.badge_text}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, badge_text: e.target.value }))}
                        placeholder="Terlaris / Hemat 30%"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <Label>Harga Jual (Rp) *</Label>
                      <Input
                        type="number"
                        min={0}
                        value={planForm.price}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, price: Number(e.target.value) }))}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Harga Coret (Opsional)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={planForm.original_price}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, original_price: e.target.value }))}
                        placeholder="298000"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Harga Khusus Member (Opsional)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={planForm.member_price}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, member_price: e.target.value }))}
                        placeholder="Kosongkan jika tidak ada"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Durasi Aktif (Hari)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={planForm.duration_days}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, duration_days: e.target.value }))}
                        placeholder="180 (kosong = selamanya)"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label>Cakupan Akses Program</Label>
                      <select
                        value={planForm.scope_type}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, scope_type: e.target.value as PlanScopeType }))}
                        className="w-full h-10 rounded-lg border border-input bg-card px-3 text-sm"
                      >
                        <option value="SELECTED_PROGRAMS">Program Terpilih (Manual)</option>
                        <option value="GROUP_ALL_SKB">Semua Program SKB (All-SKB)</option>
                        <option value="ALL_PROGRAMS">Semua Program (All-Access SKD + SKB + PPPK)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Tipe Komisi Afiliasi</Label>
                      <select
                        value={planForm.commission_type}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, commission_type: e.target.value as CommissionType }))}
                        className="w-full h-10 rounded-lg border border-input bg-card px-3 text-sm"
                      >
                        <option value="FIXED">Nominal Tetap (Rp)</option>
                        <option value="PERCENT">Persentase (%)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Nilai Komisi ({planForm.commission_type === 'FIXED' ? 'Rp' : '%'})</Label>
                      <Input
                        type="number"
                        min={0}
                        value={planForm.commission_value}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, commission_value: Number(e.target.value) }))}
                      />
                    </div>
                  </div>

                  {planForm.scope_type === 'SELECTED_PROGRAMS' && (
                    <div className="space-y-2">
                      <Label>Pilih Program yang Dibuka Paket Ini</Label>
                      <div className="flex flex-wrap gap-2">
                        {programs.map((prog) => {
                          const checked = planForm.program_ids.includes(prog.id);
                          return (
                            <button
                              key={prog.id}
                              type="button"
                              onClick={() =>
                                setPlanForm((prev) => ({
                                  ...prev,
                                  program_ids: checked
                                    ? prev.program_ids.filter((id) => id !== prog.id)
                                    : [...prev.program_ids, prog.id],
                                }))
                              }
                              className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                checked
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-muted/30 text-foreground border-border hover:bg-muted'
                              }`}
                            >
                              {prog.name} ({prog.code})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Deskripsi Singkat</Label>
                      <Input
                        value={planForm.description}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, description: e.target.value }))}
                        placeholder="Penjelasan ringkas manfaat paket"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Urutan Tampil</Label>
                      <Input
                        type="number"
                        value={planForm.sort_order}
                        onChange={(e) => setPlanForm((prev) => ({ ...prev, sort_order: Number(e.target.value) }))}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Daftar Fitur / Benefit (1 fitur per baris)</Label>
                    <textarea
                      rows={4}
                      value={planForm.features_text}
                      onChange={(e) => setPlanForm((prev) => ({ ...prev, features_text: e.target.value }))}
                      className="w-full rounded-xl border border-input bg-muted/20 p-3 text-sm"
                    />
                  </div>
                </CardContent>
                <CardFooter className="flex justify-end gap-3 border-t border-border pt-4">
                  <Button type="button" variant="outline" onClick={() => setIsPlanFormOpen(false)}>
                    Batal
                  </Button>
                  <Button type="submit" disabled={isSavingPlan} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
                    {isSavingPlan ? 'Menyimpan...' : 'Simpan Paket'}
                  </Button>
                </CardFooter>
              </form>
            </Card>
          )}

          {isLoadingPlans ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {plans.map((plan) => (
                <Card key={plan.id} className={`bg-card border-border ${!plan.is_active ? 'opacity-65' : ''}`}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-lg font-extrabold flex items-center gap-2">
                          {plan.name}
                          {plan.badge_text && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 border border-amber-500/20">
                              {plan.badge_text}
                            </span>
                          )}
                        </CardTitle>
                        <CardDescription className="font-mono text-xs mt-0.5">{plan.slug}</CardDescription>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                          plan.is_active
                            ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                            : 'bg-muted text-muted-foreground border-border'
                        }`}
                      >
                        {plan.is_active ? 'AKTIF' : 'NONAKTIF'}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className="text-xl font-black text-foreground">
                        Rp {new Intl.NumberFormat('id-ID').format(plan.price)}
                      </span>
                      {typeof plan.member_price === 'number' && (
                        <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                          Harga Member: Rp {new Intl.NumberFormat('id-ID').format(plan.member_price)}
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        • Durasi: {plan.duration_days ? `${plan.duration_days} hari` : 'Selamanya'}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      Cakupan: <strong>{plan.scope_type}</strong> | Komisi:{' '}
                      <strong>
                        {plan.commission_type === 'FIXED'
                          ? `Rp ${new Intl.NumberFormat('id-ID').format(plan.commission_value)}`
                          : `${plan.commission_value}%`}
                      </strong>
                    </p>
                  </CardContent>
                  <CardFooter className="border-t border-border pt-3 flex justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => handleTogglePlanActive(plan)}>
                      {plan.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                    <Button size="sm" onClick={() => openEditPlanForm(plan)} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1">
                      <Edit className="h-3.5 w-3.5" /> Edit
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: PROGRAMS & CATEGORIES */}
        <TabsContent value="programs" className="space-y-6 outline-none">
          <div className="flex justify-end">
            {!isProgramFormOpen && (
              <Button onClick={openNewProgramForm} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl gap-2">
                <Plus className="h-4 w-4" /> Tambah Program Belajar
              </Button>
            )}
          </div>

          {isProgramFormOpen && (
            <Card className="bg-card border-border shadow-md">
              <CardHeader className="flex flex-row items-start justify-between">
                <div>
                  <CardTitle className="text-lg font-bold">
                    {editingProgram ? `Edit Program: ${editingProgram.name}` : 'Tambah Program Baru'}
                  </CardTitle>
                  <CardDescription>Contoh: SKB_KESEHATAN, SKB_IT, PPPK_TEKNIS.</CardDescription>
                </div>
                <button onClick={() => setIsProgramFormOpen(false)} className="p-1 rounded-lg text-muted-foreground hover:bg-muted">
                  <X className="h-5 w-5" />
                </button>
              </CardHeader>
              <form onSubmit={handleSaveProgram}>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>Kode Unik Program *</Label>
                    <Input
                      value={programForm.code}
                      onChange={(e) => setProgramForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                      placeholder="SKB_KESEHATAN"
                      className="font-mono"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Nama Program *</Label>
                    <Input
                      value={programForm.name}
                      onChange={(e) => setProgramForm((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder="SKB Tenaga Kesehatan"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Kelompok</Label>
                    <select
                      value={programForm.group_type}
                      onChange={(e) => setProgramForm((prev) => ({ ...prev, group_type: e.target.value as ProgramGroupType }))}
                      className="w-full h-10 rounded-lg border border-input bg-card px-3 text-sm"
                    >
                      <option value="SKD">SKD</option>
                      <option value="SKB">SKB</option>
                      <option value="PPPK">PPPK</option>
                      <option value="LAINNYA">LAINNYA</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Urutan</Label>
                    <Input
                      type="number"
                      value={programForm.sort_order}
                      onChange={(e) => setProgramForm((prev) => ({ ...prev, sort_order: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-2">
                    <Label>Deskripsi</Label>
                    <Input
                      value={programForm.description}
                      onChange={(e) => setProgramForm((prev) => ({ ...prev, description: e.target.value }))}
                      placeholder="Deskripsi singkat program belajar"
                    />
                  </div>
                </CardContent>
                <CardFooter className="flex justify-end gap-3 border-t border-border pt-4">
                  <Button type="button" variant="outline" onClick={() => setIsProgramFormOpen(false)}>
                    Batal
                  </Button>
                  <Button type="submit" disabled={isSavingProgram} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
                    {isSavingProgram ? 'Menyimpan...' : 'Simpan Program'}
                  </Button>
                </CardFooter>
              </form>
            </Card>
          )}

          {isLoadingPrograms ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="space-y-4">
              {programs.map((prog) => {
                const progCats = categories.filter((c) => c.program_id === prog.id);
                return (
                  <Card key={prog.id} className="bg-card border-border">
                    <CardHeader className="flex flex-row items-start justify-between gap-4 pb-3">
                      <div>
                        <CardTitle className="text-lg font-extrabold flex items-center gap-2">
                          {prog.name}
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 border border-indigo-500/20">
                            {prog.code}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                            {prog.group_type}
                          </span>
                        </CardTitle>
                        <CardDescription className="text-xs mt-1">{prog.description || 'Tidak ada deskripsi.'}</CardDescription>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => openEditProgramForm(prog)} className="gap-1">
                          <Edit className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => openNewCategoryForm(prog.id)}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1"
                        >
                          <Tag className="h-3.5 w-3.5" /> + Kategori
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {categoryFormProgramId === prog.id && (
                        <div className="p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/[0.03] space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                              {editingCategory ? `Edit Kategori: ${editingCategory.code}` : 'Tambah Kategori Baru'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setCategoryFormProgramId(null);
                                setEditingCategory(null);
                              }}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
                            <div className="space-y-1">
                              <Label className="text-xs">Kode *</Label>
                              <Input
                                value={newCategoryForm.code}
                                onChange={(e) => setNewCategoryForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                                placeholder="KEBIDANAN"
                                className="h-9 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1 sm:col-span-2">
                              <Label className="text-xs">Nama Kategori *</Label>
                              <Input
                                value={newCategoryForm.name}
                                onChange={(e) => setNewCategoryForm((prev) => ({ ...prev, name: e.target.value }))}
                                placeholder="Kompetensi Kebidanan"
                                className="h-9 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Penilaian</Label>
                              <select
                                value={newCategoryForm.scoring_type}
                                onChange={(e) =>
                                  setNewCategoryForm((prev) => ({
                                    ...prev,
                                    scoring_type: e.target.value as 'CORRECT_WRONG' | 'SCALE_POINTS',
                                  }))
                                }
                                className="w-full h-9 rounded-lg border border-input bg-card px-2 text-xs"
                              >
                                <option value="CORRECT_WRONG">Benar / Salah</option>
                                <option value="SCALE_POINTS">Skala Poin (1-5)</option>
                              </select>
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Passing Grade</Label>
                              <Input
                                type="number"
                                min={0}
                                value={newCategoryForm.default_passing_score}
                                onChange={(e) =>
                                  setNewCategoryForm((prev) => ({
                                    ...prev,
                                    default_passing_score: Number(e.target.value),
                                  }))
                                }
                                className="h-9 text-xs"
                              />
                            </div>
                            <Button type="button" size="sm" onClick={() => handleSaveCategory(prog.id)} className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                              {editingCategory ? 'Perbarui' : 'Simpan'}
                            </Button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        {progCats.length === 0 ? (
                          <span className="text-xs text-muted-foreground italic">Belum ada kategori terdaftar pada program ini.</span>
                        ) : (
                          progCats.map((cat) => {
                            const catSubs = subCategories.filter((s) => s.category_id === cat.id);
                            return (
                              <div
                                key={cat.id}
                                className="rounded-xl border border-border bg-muted/15 p-3.5 space-y-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 text-xs">
                                    <span className="font-black text-foreground px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                                      {cat.code}
                                    </span>
                                    <span className="font-bold text-foreground">{cat.name}</span>
                                    <span className="text-[11px] text-muted-foreground">
                                      (PG: {cat.default_passing_score})
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => openNewSubCategoryForm(cat.id)}
                                      className="h-7 px-2.5 text-[11px] font-bold border-border"
                                    >
                                      + Sub Kategori
                                    </Button>
                                    <button
                                      type="button"
                                      onClick={() => openEditCategoryForm(cat)}
                                      className="p-1 text-indigo-500 hover:text-indigo-600 rounded hover:bg-muted"
                                      title="Edit nama/kode kategori"
                                    >
                                      <Edit className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCategory(cat.id)}
                                      className="p-1 text-rose-500 hover:text-rose-600 rounded hover:bg-muted"
                                      title="Hapus kategori"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {subCatTargetCategoryId === cat.id && (
                                  <div className="flex flex-col sm:flex-row gap-2 p-2.5 rounded-lg border border-indigo-500/30 bg-indigo-500/[0.04]">
                                    <Input
                                      value={subCatNameInput}
                                      onChange={(e) => setSubCatNameInput(e.target.value)}
                                      placeholder="Nama sub kategori (contoh: Pilar Negara)"
                                      className="h-8 text-xs bg-card flex-1"
                                    />
                                    <div className="flex gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        disabled={isSavingSubCat}
                                        onClick={() => handleSaveSubCategory(cat)}
                                        className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                      >
                                        {isSavingSubCat ? 'Menyimpan...' : editingSubCategory ? 'Perbarui' : 'Simpan'}
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                          setSubCatTargetCategoryId(null);
                                          setEditingSubCategory(null);
                                        }}
                                        className="h-8 px-2.5 text-xs"
                                      >
                                        Batal
                                      </Button>
                                    </div>
                                  </div>
                                )}

                                <div className="flex flex-wrap gap-1.5">
                                  {catSubs.length === 0 ? (
                                    <span className="text-[11px] text-muted-foreground italic">
                                      Belum ada sub kategori (jalankan migrasi add_program_sub_categories.sql atau klik + Sub Kategori).
                                    </span>
                                  ) : (
                                    catSubs.map((sub) => (
                                      <div
                                        key={sub.id}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-card text-[11px]"
                                      >
                                        <span className="font-semibold text-foreground">{sub.name}</span>
                                        <button
                                          type="button"
                                          onClick={() => openEditSubCategoryForm(sub)}
                                          className="text-indigo-500 hover:text-indigo-600 ml-0.5"
                                          title="Ubah nama sub kategori"
                                        >
                                          <Edit className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteSubCategory(sub)}
                                          className="text-rose-500 hover:text-rose-600"
                                          title="Hapus sub kategori dari daftar"
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      </div>
                                    ))
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: MEMBER UPGRADE DISCOUNTS */}
        <TabsContent value="discounts" className="space-y-6 outline-none">
          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-lg font-bold">Tambah Aturan Harga Khusus Member</CardTitle>
              <CardDescription>
                Berikan potongan otomatis kepada user yang sudah memiliki paket aktif saat membeli paket lain (misal alumni SKD beli SKB).
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleAddUpgradeDiscount}>
              <CardContent className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
                <div className="space-y-1.5">
                  <Label>Syarat Kepemilikan Aktif</Label>
                  <select
                    value={discountForm.required_group_type}
                    onChange={(e) =>
                      setDiscountForm((prev) => ({
                        ...prev,
                        required_group_type: e.target.value as 'ANY' | 'SKD' | 'SKB' | 'PPPK',
                      }))
                    }
                    className="w-full h-10 rounded-lg border border-input bg-card px-3 text-sm"
                  >
                    <option value="SKD">Punya Paket SKD Aktif</option>
                    <option value="SKB">Punya Paket SKB Aktif</option>
                    <option value="PPPK">Punya Paket PPPK Aktif</option>
                    <option value="ANY">Punya Paket Apapun yang Aktif</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Paket Target</Label>
                  <select
                    value={discountForm.target_plan_id}
                    onChange={(e) => setDiscountForm((prev) => ({ ...prev, target_plan_id: e.target.value }))}
                    className="w-full h-10 rounded-lg border border-input bg-card px-3 text-sm"
                    required
                  >
                    <option value="">-- Pilih Paket --</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Jenis & Nilai Potongan</Label>
                  <div className="flex gap-2">
                    <select
                      value={discountForm.discount_type}
                      onChange={(e) => setDiscountForm((prev) => ({ ...prev, discount_type: e.target.value as 'nominal' | 'percent' }))}
                      className="h-10 rounded-lg border border-input bg-card px-2 text-xs"
                    >
                      <option value="nominal">Rp</option>
                      <option value="percent">%</option>
                    </select>
                    <Input
                      type="number"
                      min={1}
                      value={discountForm.discount_value}
                      onChange={(e) => setDiscountForm((prev) => ({ ...prev, discount_value: Number(e.target.value) }))}
                    />
                  </div>
                </div>
                <Button type="submit" className="h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
                  Tambah Aturan
                </Button>
              </CardContent>
            </form>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-base font-bold">Daftar Aturan Aktif</CardTitle>
            </CardHeader>
            <CardContent>
              {upgradeDiscounts.length === 0 ? (
                <p className="text-xs text-muted-foreground">Belum ada aturan diskon member khusus.</p>
              ) : (
                <div className="divide-y divide-border">
                  {upgradeDiscounts.map((rule) => {
                    const targetPlan = plans.find((p) => p.id === rule.target_plan_id);
                    return (
                      <div key={rule.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                        <div>
                          <p className="font-bold text-foreground">
                            Member {rule.required_group_type || 'ANY'} → {targetPlan?.name || rule.target_plan_id}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Potongan:{' '}
                            {rule.discount_percent > 0
                              ? `${rule.discount_percent}%`
                              : `Rp ${new Intl.NumberFormat('id-ID').format(rule.discount_nominal)}`}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteUpgradeDiscount(rule.id)}
                          className="text-rose-500 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
