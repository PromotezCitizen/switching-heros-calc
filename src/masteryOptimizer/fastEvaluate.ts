/**
 * 특성 추천용 빠른 평가. 값은 evaluateOneCastEach 와 같다.
 * - 탭 줄 캐시 (calc/tabLineCache.ts) 안에서 계산해 특성과 무관한 탭의 줄을 다시 만들지 않는다
 * - 같은 배분의 평가 값은 기억해 둔다
 */
import type { MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';
import { createTabLineCache, type TabLineCacheScope } from '@/calc/tabLineCache';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';
import { evaluateOneCastEach } from '@/masteryOptimizer/evaluate';
import type { Allocation } from '@/masteryOptimizer/rules';

const LEVEL_SEPARATOR = ':';
const TRAIT_SEPARATOR = ',';

/** 배분 → 기억용 글 (특성 번호 순, 레벨 0 은 뺀다) */
function allocationKey(allocation: Allocation): string {
  return Object.keys(allocation)
    .filter((rNo) => allocation[rNo] > 0)
    .sort()
    .map((rNo) => rNo + LEVEL_SEPARATOR + allocation[rNo])
    .join(TRAIT_SEPARATOR);
}

export interface FastEvaluator {
  /** evaluateOneCastEach 와 같은 값 */
  evaluate: (allocation: Allocation) => number;
  /** 같은 탭 줄 캐시로 다른 계산 (확률 바닥 검사 등) 을 돌린다 */
  run: TabLineCacheScope['run'];
  /** 기억해 둔 값으로 답한 횟수 */
  memoHits: () => number;
}

export function createFastEvaluator(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): FastEvaluator {
  const scope = createTabLineCache(tables);
  const memo = new Map<string, number>();
  let hits = 0;
  return {
    evaluate: (allocation) => {
      const key = allocationKey(allocation);
      const known = memo.get(key);
      if (known !== undefined) {
        hits += 1;
        return known;
      }
      const efficiency = scope.run(() => evaluateOneCastEach(values, traits, tables, allocation, target, inputs));
      memo.set(key, efficiency);
      return efficiency;
    },
    run: scope.run,
    memoHits: () => hits,
  };
}
