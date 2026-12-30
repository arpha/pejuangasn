import type { SupabaseClient } from '@supabase/supabase-js';

export async function fetchQuestionsInBatches<T>(
  supabase: SupabaseClient,
  options?: { programId?: string | null; onlyFree?: boolean }
): Promise<T[]> {
  const allData: T[] = [];
  let from = 0;
  const step = 1000;
  let hasMore = true;

  while (hasMore) {
    let query = supabase
      .from('questions')
      .select('*')
      .order('id', { ascending: true })
      .range(from, from + step - 1);

    if (options?.programId) {
      query = query.or(`program_id.eq.${options.programId},program_id.is.null`);
    }
    if (options?.onlyFree) {
      query = query.or('type.eq.FREE,type.is.null');
    }

    const { data, error } = await query;
    if (error) throw error;

    if (data && data.length > 0) {
      allData.push(...(data as T[]));
      if (data.length < step) {
        hasMore = false;
      } else {
        from += step;
      }
    } else {
      hasMore = false;
    }
  }

  return allData;
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Picks up to `count` questions from `pool` evenly distributed across all
 * available `sub_category` buckets using shuffled round-robin selection.
 */
export function pickBalancedQuestionsBySubCategory<
  T extends { sub_category?: string | null }
>(pool: readonly T[], count: number): T[] {
  if (count <= 0 || pool.length === 0) return [];
  if (pool.length <= count) return shuffleArray(pool);

  const buckets = new Map<string, T[]>();
  for (const item of pool) {
    const key = (item.sub_category || 'UMUM').trim().toUpperCase() || 'UMUM';
    const existing = buckets.get(key);
    if (existing) {
      existing.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const shuffledBuckets = shuffleArray(Array.from(buckets.values())).map((bucket) =>
    shuffleArray(bucket)
  );

  const picked: T[] = [];
  let round = 0;

  while (picked.length < count) {
    let addedInRound = false;
    for (const bucket of shuffledBuckets) {
      if (round < bucket.length) {
        picked.push(bucket[round]);
        addedInRound = true;
        if (picked.length >= count) break;
      }
    }
    if (!addedInRound) break;
    round += 1;
  }

  return shuffleArray(picked);
}
