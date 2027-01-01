/** 특성 추천 계산 (대상 하나): 추천 작업자 (recommend.worker.ts) 와 유니크 옵션 추천 작업자가 같이 쓴다 */
import { masteryTraits, type MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';
import { valuesWithoutCards } from '@/cardOptimizer/loadout';
import { totalMasteryPoints } from '@/masteryOptimizer/budget';
import { comboFamilyOf } from '@/masteryOptimizer/comboFamily';
import {
  allocationFromValues,
  chanceNameOfTrait,
  makeChanceGuard,
  makeJumpLevels,
  unreachableChanceTraits,
} from '@/masteryOptimizer/evaluate';
import { CONSTS } from '@/CONSTS';
import { createFastEvaluator } from '@/masteryOptimizer/fastEvaluate';
import { cheaperAllocation, recommendAllocation, type Recommendation } from '@/masteryOptimizer/recommend';
import type { RecommendProgress } from '@/masteryOptimizer/recommend';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import type { OptimizerInputs } from '@/masteryOptimizer/snapshot';
import { buildStartAllocation } from '@/masteryOptimizer/startAllocation';
import { isUnlocked, validateAllocation } from '@/masteryOptimizer/rules';
import { traitPolicyFor, type TraitPolicy } from '@/masteryOptimizer/traitPolicy';
import type { DamageTarget } from '@/dpm/targetDamage';
import {
  equippedPetCounts,
  equippedPetIds,
  formationHeroAttributes,
  formationHeroGenders,
  formationHeroTargetUnits,
} from '@/calc/sources/masteryRuneBuff/ultimate';

/** 포인트 정리 (cheaperAllocation) 를 되풀이하는 횟수의 상한 */
const CHEAPER_ROUNDS = 3;

export interface RunCallbacks {
  /** 비교 기준 (지금 배분의 효율) 을 셌을 때 */
  onBase?: (efficiency: number) => void;
  onProgress?: (progress: RecommendProgress) => void;
}

/** 입력값의 편성 (히어로 속성, 성별, 특화, 펫) 을 반영한 고정 · 무시 규칙 */
export function formationPolicyFor(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  target: DamageTarget,
): TraitPolicy {
  return traitPolicyFor(target, traits, {
    attributes: formationHeroAttributes(values, tables),
    genders: formationHeroGenders(values, tables),
    targetUnits: formationHeroTargetUnits(values, tables),
    petCounts: equippedPetCounts(equippedPetIds(values), tables.Pet),
  });
}

/** 대상 하나의 특성 추천: 빈 배분 출발 + 지금 배분 출발 중 효율이 높은 쪽 */
export function runMasteryRecommendation(
  values: CalcValues,
  tables: StatTables,
  inputs: OptimizerInputs,
  callbacks: RunCallbacks = {},
): Recommendation {
  const traits = masteryTraits(tables.Mastery);
  // 몬스터 카드는 끼지 않은 것으로 계산하고 (카드와 특성은 따로 추천한다), 카드에 붙인 배지 수만 센다
  const noCardValues = valuesWithoutCards(values, tables);
  // 비교 값은 공격마다 한 번씩 대미지 합 (쿨타임 · 시간은 보지 않음). 같은 배분은 한 번만 계산한다
  const fast = createFastEvaluator(noCardValues, traits, tables, inputs.target, inputs.damage);
  // 확률 계산 (확률 바닥, 계단 이동) 도 같은 탭 줄 캐시 안에서 돌린다
  return fast.run(() => searchRecommendation(fast.evaluate, noCardValues, traits, tables, inputs, callbacks));
}

/** 빈 배분 출발과 지금 배분 출발을 모두 탐색한다. 고정 · 무시 규칙은 대상 종류를 따른다 */
function searchRecommendation(
  evaluate: (allocation: Record<string, number>) => number,
  noCardValues: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  inputs: OptimizerInputs,
  { onBase, onProgress }: RunCallbacks,
): Recommendation {
  const basePolicy = formationPolicyFor(noCardValues, traits, tables, inputs.target);
  // 지금 프리셋은 비교 기준이자 두 번째 출발점이다
  const current = allocationFromValues(noCardValues, traits);
  // 최대로 찍어도 100% 에 닿지 않는 확률의 특성은 먼저 찍지 않는다 (예: 매직 가드 50%). 계정 배분 위에 확률 특성만 최대로 올려 잰다
  const chanceFirst = basePolicy.chanceFirst ?? new Set<string>();
  const unreachable = unreachableChanceTraits(
    noCardValues,
    traits,
    tables,
    inputs.target,
    inputs.damage,
    chanceFirst,
    current,
  );
  const policy = { ...basePolicy, chanceFirst: new Set([...chanceFirst].filter((rNo) => !unreachable.has(rNo))) };
  const totalPoints = totalMasteryPoints(tables, inputs.userLevel, inputs.vipLevel);
  // 확률 바닥: 100% 이상이던 확률, 켜진 얼티밋이 넘고 있던 문턱 아래로 내리지 않는다
  const chanceGuard = makeChanceGuard(noCardValues, traits, tables, inputs.target, inputs.damage);
  // 확률 특성을 다음 계단 (10% 단위, 120 · 150 · 200) 까지 한 번에 올리는 레벨 수
  const jumpLevels = makeJumpLevels(noCardValues, traits, tables, inputs.target, inputs.damage);
  // 탐색 끝에 다시 켜 볼 얼티밋: 확률 관련 (80% · 120% 초과 개수, 150% · 200% 문턱)
  const { CHANCE_ULTIMATES, CHANCE_COUNT_ULTIMATES } = CONSTS.masteryRuneBuff;
  const retryUltimates = new Set(
    traits
      .filter(
        (trait) =>
          trait.ultimate && (CHANCE_ULTIMATES[trait.statName] || CHANCE_COUNT_ULTIMATES[trait.statName] !== undefined),
      )
      .map((trait) => trait.rNo),
  );
  const baseEfficiency = evaluate(current);
  onBase?.(baseEfficiency);
  const start = buildStartAllocation(traits, {
    evaluate,
    userLevel: inputs.userLevel,
    totalPoints,
    policy,
    rankFrom: current,
    onProgress: (progress) => onProgress?.({ block: 0, pass: 0, ...progress }),
  });
  const searchOnce = (from: Record<string, number>, evaluationsBefore: number) =>
    recommendAllocation(traits, from, {
      evaluate,
      userLevel: inputs.userLevel,
      totalPoints,
      baseEfficiency,
      evaluationsBefore,
      comboFamily: comboFamilyOf,
      policy,
      chanceGuard,
      retryUltimates,
      jumpLevels,
      onProgress: (progress) => onProgress?.(progress),
    });
  // 탐색 뒤 포인트 정리: 같은 확률을 올리는 특성을 1% 당 포인트가 싼 쪽으로 바꾸고, 아낀 포인트로 다시 탐색한다.
  // 마지막 정리 뒤에는 다시 탐색하지 않는다 (정리된 배분으로 끝낸다)
  const search = (from: Record<string, number>, evaluationsBefore: number): Recommendation => {
    let result = searchOnce(from, evaluationsBefore);
    for (let round = 1; round <= CHEAPER_ROUNDS && !result.stopped; round += 1) {
      const cheaper = cheaperAllocation(traits, result.allocation, {
        groupOf: chanceNameOfTrait,
        evaluate,
        userLevel: inputs.userLevel,
        totalPoints,
        policy,
        chanceGuard,
      });
      if (!cheaper) break;
      const evaluations = result.evaluations + cheaper.evaluations;
      result =
        round === CHEAPER_ROUNDS
          ? { ...result, allocation: cheaper.allocation, efficiency: cheaper.efficiency, evaluations }
          : searchOnce(cheaper.allocation, evaluations);
    }
    return result;
  };
  const fromEmpty = search(start.allocation, start.evaluations);
  // 지금 배분에서도 한 번 더 찾는다 (고정 특성은 최대로 채워서). 규칙에 맞지 않으면 건너뛴다
  let result = fromEmpty;
  const seeded = { ...current };
  for (const trait of traits) {
    if (policy.fixed.has(trait.rNo) && isUnlocked(traits, trait, seeded, inputs.userLevel))
      seeded[trait.rNo] = trait.maxLevel;
  }
  if (!fromEmpty.stopped && validateAllocation(traits, seeded, inputs.userLevel, totalPoints).length === 0) {
    const fromCurrent = search(seeded, fromEmpty.evaluations);
    result =
      fromCurrent.efficiency > fromEmpty.efficiency
        ? { ...fromCurrent, baseEfficiency }
        : { ...fromEmpty, evaluations: fromCurrent.evaluations, stopped: fromCurrent.stopped };
  }
  return result;
}
