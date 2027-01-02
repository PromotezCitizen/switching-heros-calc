/**
 * 유니크 옵션 추천 (대상 하나): 아티팩트 유니크 옵션 칸, 전승된 능력 칸, 특성 포인트를 함께 고른다.
 * 1. 빠른 선별: 배치를 재며 칸을 옮긴다 (searchUniqueLoadouts). 배치마다 지금 특성 배분과, 확률에 맞춰 얼티밋을 바꾼 배분
 *    (makeScreenAllocation) 중 효율이 높은 쪽으로 잰다
 * 2. 최종: 선별 상위 배치마다 그 배분에서 출발해 특성 추천 (runMasteryRecommendation) 을 돌려 효율이 가장 높은 배치와 특성 배분을 고른다
 * 비교 기준은 지금 계정 그대로 (지금 칸 값, 지금 특성 배분, 카드는 비움) 의 효율.
 * 아티팩트 배치를 고정하면 (fixedArtifact, 장비 기준 대상의 배치) 전승된 능력 칸과 특성만 고른다
 */
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import { createTabLineCache } from '@/calc/tabLineCache';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import {
  allocationFromValues,
  chancesOfAllocation,
  evaluateOneCastEach,
  valuesWithAllocation,
} from '@/masteryOptimizer/evaluate';
import type { RecommendProgress } from '@/masteryOptimizer/recommend';
import type { Allocation } from '@/masteryOptimizer/rules';
import { formationPolicyFor, runMasteryRecommendation } from '@/masteryOptimizer/runRecommendation';
import type { OptimizerInputs } from '@/masteryOptimizer/snapshot';
import { makeScreenAllocation } from '@/uniqueOptimizer/screenAllocation';
import {
  applyLoadout,
  baseValues,
  currentLoadout,
  uniqueResources,
  type UniqueLoadout,
} from '@/uniqueOptimizer/uniqueLoadout';
import { loadoutKey, searchUniqueLoadouts, type ScoredLoadout } from '@/uniqueOptimizer/uniqueSearch';

/** 특성 추천까지 돌려 보는 선별 상위 배치 수 */
export const FINAL_CANDIDATES = 3;

/** 특성 추천 결과에 붙이는 유니크 옵션 부분: 고른 배치와 그때의 지금 배치 */
export interface UniquePick {
  loadout: UniqueLoadout;
  current: UniqueLoadout;
}

export type UniqueProgress =
  | { phase: 'screen'; evaluations: number; efficiency: number }
  | { phase: 'traits'; candidate: number; candidates: number; progress: RecommendProgress };

export interface UniqueRecommendation {
  /** 고른 배치 */
  loadout: UniqueLoadout;
  /** 그 배치에서 추천한 특성 배분 */
  allocation: Allocation;
  efficiency: number;
  /** 지금 계정 그대로의 효율 */
  baseEfficiency: number;
  /** 지금 배치 (비교 표시용) */
  current: UniqueLoadout;
  /** 선별 상위 배치와 특성 추천 뒤 효율 */
  finalists: (ScoredLoadout & { recommended: number })[];
  screenEvaluations: number;
}

export interface UniqueRunOptions {
  onProgress?: (progress: UniqueProgress) => void;
  finalCandidates?: number;
  maxScreenEvaluations?: number;
  /** 특성 추천 단계를 건너뛴다 (시험, 측정용) */
  skipTraits?: boolean;
  /** 고정할 아티팩트 배치 (확률 → 칸 수). 지금 장비 칸 수와 맞지 않으면 GEAR_BASE_MISMATCH 를 던진다 */
  fixedArtifact?: Record<string, number>;
}

/** 세이브를 불러오지 않아 아티팩트 장비 정보가 없을 때 던지는 메시지 */
export const NO_ARTIFACT_ITEMS = 'noArtifactItems';
/** 고정할 아티팩트 배치의 칸 수 합이 지금 장비의 칸 수와 다를 때 던지는 메시지 */
export const GEAR_BASE_MISMATCH = 'gearBaseMismatch';

export function runUniqueRecommendation(
  values: CalcValues,
  tables: StatTables,
  inputs: OptimizerInputs,
  options: UniqueRunOptions = {},
): UniqueRecommendation {
  // 배치 선별의 평가도 탭 줄 캐시 안에서 돌린다 (평가 한 번 안에서 같은 탭 줄을 다시 만들지 않는다)
  return createTabLineCache(tables).run(() => searchUniqueRecommendation(values, tables, inputs, options));
}

function searchUniqueRecommendation(
  values: CalcValues,
  tables: StatTables,
  inputs: OptimizerInputs,
  {
    onProgress,
    finalCandidates = FINAL_CANDIDATES,
    maxScreenEvaluations,
    skipTraits = false,
    fixedArtifact,
  }: UniqueRunOptions,
): UniqueRecommendation {
  const resources = uniqueResources(values, tables);
  if (!resources) throw new Error(NO_ARTIFACT_ITEMS);
  if (fixedArtifact) {
    const fixedSlots = Object.values(fixedArtifact).reduce((sum, count) => sum + count, 0);
    const slots = resources.itemSlotCounts.reduce((sum, count) => sum + count, 0);
    if (fixedSlots !== slots) throw new Error(GEAR_BASE_MISMATCH);
  }
  const traits = masteryTraits(tables.Mastery);
  const allocation = allocationFromValues(values, traits);
  const evaluateValues = (next: CalcValues, at: Allocation) =>
    evaluateOneCastEach(next, traits, tables, at, inputs.target, inputs.damage);
  const baseEfficiency = evaluateValues(values, allocation);
  const screenBase = baseValues(values, resources);
  const current = currentLoadout(values, resources);
  const screenAllocation = makeScreenAllocation({
    traits,
    allocation,
    evaluate: (at) => evaluateValues(values, at),
    userLevel: inputs.userLevel,
    ignored: formationPolicyFor(values, traits, tables, inputs.target, inputs.jobTraitSlot).ignored,
  });
  // 배치 → 그 배치를 잰 배분 (특성 추천의 출발점)
  const screened = new Map<string, Allocation>();
  const evaluateLoadout = (loadout: UniqueLoadout): number => {
    const loadoutValues = applyLoadout(screenBase, resources, loadout);
    const efficiency = evaluateValues(loadoutValues, allocation);
    const swapped = screenAllocation(
      chancesOfAllocation(loadoutValues, traits, tables, allocation, inputs.target, inputs.damage),
    );
    const swappedEfficiency = swapped === allocation ? -Infinity : evaluateValues(loadoutValues, swapped);
    screened.set(loadoutKey(loadout), swappedEfficiency > efficiency ? swapped : allocation);
    return Math.max(efficiency, swappedEfficiency);
  };
  const screen = searchUniqueLoadouts({
    resources,
    current,
    keep: finalCandidates,
    fixedArtifact,
    maxEvaluations: maxScreenEvaluations,
    evaluate: evaluateLoadout,
    onProgress: ({ evaluations, best }) => onProgress?.({ phase: 'screen', evaluations, efficiency: best.efficiency }),
  });
  if (screen.top.length === 0) throw new Error('noLoadout');
  const fullBase = baseValues(values, resources);
  const finalists = screen.top.map((scored, index) => {
    const from = screened.get(loadoutKey(scored.loadout)) ?? allocation;
    if (skipTraits) return { ...scored, recommended: scored.efficiency, allocation: from };
    const loadoutValues = valuesWithAllocation(applyLoadout(fullBase, resources, scored.loadout), traits, from);
    const result = runMasteryRecommendation(loadoutValues, tables, inputs, {
      onProgress: (progress) =>
        onProgress?.({ phase: 'traits', candidate: index + 1, candidates: screen.top.length, progress }),
    });
    return { ...scored, recommended: result.efficiency, allocation: result.allocation };
  });
  const best = finalists.reduce((left, right) => (right.recommended > left.recommended ? right : left));
  return {
    loadout: best.loadout,
    allocation: best.allocation,
    efficiency: best.recommended,
    baseEfficiency,
    current,
    finalists: finalists.map(({ loadout, efficiency, recommended }) => ({ loadout, efficiency, recommended })),
    screenEvaluations: screen.evaluations,
  };
}
