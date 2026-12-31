'use client';

import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import {
  hasProgramAccess,
  resolveAccountPlanState,
  type MembershipWithPlanPrograms,
} from '@/lib/membership';
import type { Program, ProgramCategory, ProgramSubCategory } from '@/types';

const DEFAULT_SKD_PROGRAM: Program = {
  id: 'd11d2c25-c1b1-44c5-aeb9-72bff9499701',
  code: 'SKD',
  name: 'SKD CPNS',
  group_type: 'SKD',
  description: 'Seleksi Kompetensi Dasar CPNS meliputi TWK, TIU, dan TKP.',
  is_active: true,
  sort_order: 1,
  created_at: '',
};

const DEFAULT_SKD_CATEGORIES: ProgramCategory[] = [
  { id: 'cat-twk', program_id: DEFAULT_SKD_PROGRAM.id, code: 'TWK', name: 'Tes Wawasan Kebangsaan', scoring_type: 'CORRECT_WRONG', default_passing_score: 65, sort_order: 1 },
  { id: 'cat-tiu', program_id: DEFAULT_SKD_PROGRAM.id, code: 'TIU', name: 'Tes Intelegensia Umum', scoring_type: 'CORRECT_WRONG', default_passing_score: 80, sort_order: 2 },
  { id: 'cat-tkp', program_id: DEFAULT_SKD_PROGRAM.id, code: 'TKP', name: 'Tes Karakteristik Pribadi', scoring_type: 'SCALE_POINTS', default_passing_score: 166, sort_order: 3 },
];

const DEFAULT_SUB_CATEGORIES_BY_CODE: Record<string, string[]> = {
  TWK: ['Pilar Negara', 'Nasionalisme', 'Integritas', 'Bela Negara', 'Bahasa Indonesia'],
  TIU: ['Analogi', 'Silogisme', 'Analitis', 'Berhitung', 'Deret', 'Perbandingan', 'Soal Cerita', 'Analogi Figural', 'Ketidaksamaan Figural', 'Serial Figural'],
  TKP: ['Pelayanan Publik', 'Jejaring Kerja', 'Sosial Budaya', 'TIK', 'Profesionalisme', 'Anti Radikalisme'],
};

export function useProgramAccess() {
  const { profile } = useAuthStore();

  const { data: programs = [DEFAULT_SKD_PROGRAM], isLoading: isLoadingPrograms } = useQuery<Program[]>({
    queryKey: ['programs-active'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('programs')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error || !data || data.length === 0) return [DEFAULT_SKD_PROGRAM];
      return data as Program[];
    },
    staleTime: 60 * 1000,
  });

  const { data: categories = DEFAULT_SKD_CATEGORIES, isLoading: isLoadingCategories } = useQuery<ProgramCategory[]>({
    queryKey: ['program-categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('program_categories')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error || !data || data.length === 0) return DEFAULT_SKD_CATEGORIES;
      return data as ProgramCategory[];
    },
    staleTime: 60 * 1000,
  });

  const { data: subCategories = [], isLoading: isLoadingSubCategories } = useQuery<ProgramSubCategory[]>({
    queryKey: ['program-sub-categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('program_sub_categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });
      if (error || !data) return [];
      return data as ProgramSubCategory[];
    },
    staleTime: 60 * 1000,
  });

  const { data: userMemberships = [], isLoading: isLoadingMemberships } = useQuery<MembershipWithPlanPrograms[]>({
    queryKey: ['user-access-memberships', profile?.id],
    queryFn: async () => {
      if (!profile?.id) return [];
      const { data, error } = await supabase
        .from('user_memberships')
        .select('id, status, expires_at, plan_id, membership_plans(id, name, scope_type, membership_plan_programs(program_id))')
        .eq('user_id', profile.id);
      if (error || !data) return [];
      return data as unknown as MembershipWithPlanPrograms[];
    },
    enabled: !!profile?.id,
    staleTime: 30 * 1000,
  });

  const planState = useMemo(
    () =>
      resolveAccountPlanState({
        allMemberships: userMemberships,
        trialEndsAt: profile?.trial_ends_at || null,
        legacySubscriptionStatus: profile?.subscription_status || null,
      }),
    [userMemberships, profile?.trial_ends_at, profile?.subscription_status]
  );

  const {
    tier,
    isTrialActive,
    trialEndsAt,
    trialDaysRemaining,
    hasMembershipHistory,
    hasProMembership,
    hasAnyAccess,
    activeMemberships,
    expiredMemberships,
  } = planState;

  const programsById = useMemo(() => {
    const map = new Map<string, Program>();
    programs.forEach((p) => map.set(p.id, p));
    return map;
  }, [programs]);

  const categoriesByProgram = useMemo(() => {
    const map = new Map<string, ProgramCategory[]>();
    categories.forEach((c) => {
      const arr = map.get(c.program_id) || [];
      arr.push(c);
      map.set(c.program_id, arr);
    });
    return map;
  }, [categories]);

  const subCategoriesByCategoryId = useMemo(() => {
    const map = new Map<string, ProgramSubCategory[]>();
    subCategories.forEach((sc) => {
      const arr = map.get(sc.category_id) || [];
      arr.push(sc);
      map.set(sc.category_id, arr);
    });
    return map;
  }, [subCategories]);

  /**
   * Returns ordered sub-category names for a category code (scoped to programId if provided),
   * falling back to default SKD sub-categories if the DB table has no rows yet.
   */
  const getSubCategoryNames = useCallback(
    (categoryCode: string, programId?: string | null): string[] => {
      const upperCode = (categoryCode || '').trim().toUpperCase();
      const matchedCategories = categories.filter(
        (c) =>
          c.code.toUpperCase() === upperCode &&
          (!programId || c.program_id === programId)
      );

      const dbNames: string[] = [];
      const seen = new Set<string>();
      for (const cat of matchedCategories) {
        const list = subCategoriesByCategoryId.get(cat.id) || [];
        for (const item of list) {
          if (!seen.has(item.name)) {
            seen.add(item.name);
            dbNames.push(item.name);
          }
        }
      }

      if (dbNames.length > 0) return dbNames;
      return DEFAULT_SUB_CATEGORIES_BY_CODE[upperCode] || [];
    },
    [categories, subCategoriesByCategoryId]
  );

  const canAccessProgram = useCallback(
    (programId?: string | null) => {
      const program = programId ? programsById.get(programId) : undefined;
      return hasProgramAccess({
        programId: programId || null,
        programCode: program?.code || null,
        programGroupType: program?.group_type || null,
        activeMemberships,
        trialEndsAt,
        legacySubscriptionStatus: profile?.subscription_status || null,
        hasMembershipHistory,
      });
    },
    [programsById, activeMemberships, trialEndsAt, profile?.subscription_status, hasMembershipHistory]
  );

  return {
    programs,
    programsById,
    categories,
    categoriesByProgram,
    subCategories,
    subCategoriesByCategoryId,
    getSubCategoryNames,
    activeMemberships,
    expiredMemberships,
    tier,
    isTrialActive,
    trialEndsAt,
    trialDaysRemaining,
    hasMembershipHistory,
    hasProMembership,
    hasAnyAccess,
    canAccessProgram,
    isLoading: isLoadingPrograms || isLoadingCategories || isLoadingSubCategories || isLoadingMemberships,
  };
}
