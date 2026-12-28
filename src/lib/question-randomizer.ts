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
