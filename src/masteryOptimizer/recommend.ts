/**
 * 특성 추천 배분: 지금 배분에서 시작해, 포인트를 효율이 낮은 특성에서 높은 특성으로 옮기며 올린다.
 * 한 판 (pass) 마다 특성별로 "묶음만큼 올렸을 때 · 내렸을 때" 효율 변화를 재서 포인트당 증가가 큰 쪽 (넣을 곳) 과
 * 포인트당 감소가 작은 쪽 (뺄 곳, 안 쓴 포인트 포함) 을 짝지어 옮겨 보고, 실제로 효율이 오르고 규칙을 지키면 받아들인다.
 * 묶음 크기는 1000 → 100 → 10 → 1 로 줄인다 (claude-docs/mastery-optimizer-design.md 5절).
 * 평가 함수는 밖에서 넘긴다 (실제 대미지 계산이 느려서, 이 탐색 자체는 작은 가짜 함수로 시험한다).
 * 확률 문턱: 확률은 100% 미만이면 효과 0 이라 확률을 올리는 특성과 그 문턱 효과 특성은 하나씩 올려서는 효율이 안 오른다.
 * 그래서 한 판에서 일반 이동이 하나도 오르지 않으면, 같은 확률 묶음 (comboFamily) 의 특성 둘을 동시에 최대까지 올리고
 * (효율 손실이 작은 특성부터 빼서 포인트를 댄다), 오르면 받아들인다. 남는 포인트는 이어지는 일반 이동이 정리한다.
 * 한계: 아직 안 열린 특성은 후보가 아니다 (앞 단계를 최대 레벨까지 채워야 열리는 경우는 따라가지 못함). 쌍만 시도한다 (셋 이상 필요한 문턱은 못 찾음).
 */
import { CONSTS } from '@/CONSTS';
import type { MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';
import {
  isUnlocked,
  lastStepOf,
  levelOf,
  usedPoints,
  validateAllocation,
  type Allocation,
} from '@/masteryOptimizer/rules';
import type { TraitPolicy } from '@/masteryOptimizer/traitPolicy';

/** 한 번에 옮겨 보는 포인트 묶음 (큰 것부터) */
export const DEFAULT_BLOCK_SIZES = [1000, 100, 10, 1];
/** 한 묶음 크기에서 더 오르지 않을 때까지 돌리는 판 수의 상한 */
const MAX_PASSES_PER_BLOCK = 2000;
/** 넣을 곳 · 뺄 곳 후보를 각각 앞에서 이만큼 짝지어 실제로 옮겨 본다 */
const TOP_CANDIDATES = 5;
/** 한 묶음 크기에서 쌍 이동을 시도하는 횟수의 상한 (쌍마다 효율을 한 번씩 계산하므로 느리다) */
const MAX_COMBO_ATTEMPTS_PER_BLOCK = 4;
/** 한 번의 탐색에서 확률 내리기 (stepDowns) 를 시도하는 횟수의 상한 (내린 배분마다 다시 채우는 탐색을 돌리므로 느리다) */
const MAX_STEP_DOWN_ROUNDS = 6;
/** 확률을 내린 배분을 다시 채우는 탐색이 쓰는 가장 큰 묶음 크기 */
const STEP_DOWN_REFILL_MAX_BLOCK = 100;
/** 이보다 작은 효율 증가는 오른 것으로 치지 않는다 (log10 기준, 무한 반복 방지) */
const IMPROVEMENT_EPSILON = 1e-9;

export interface RecommendOptions {
  /** 배분 → 효율 log (클수록 좋음) */
  evaluate: (allocation: Allocation) => number;
  userLevel: number;
  /** 총 포인트 (사용 + 안 쓴 포인트) */
  totalPoints: number;
  blockSizes?: number[];
  /** true 를 돌려주면 그때까지의 최선으로 멈춘다 */
  shouldStop?: () => boolean;
  onProgress?: (progress: RecommendProgress) => void;
  /** 결과의 "처음 효율" 로 보일 값 (비교 기준, 예: 지금 프리셋의 효율). 없으면 출발 배분의 효율 */
  baseEfficiency?: number;
  /** 이 탐색 앞에서 이미 센 계산 횟수 (진행 표시에 더한다) */
  evaluationsBefore?: number;
  /** 특성 → 확률 묶음 이름 (없으면 null). 있으면 같은 묶음의 특성 둘을 동시에 올리는 이동도 시도한다 */
  comboFamily?: (trait: MasteryTrait) => string | null;
  /** 고정 특성은 빼지 않고, 무시 특성은 넣지 않는다 */
  policy?: TraitPolicy;
  /** 확률 바닥 검사 (makeChanceGuard): 거짓이면 그 이동을 받지 않는다 */
  chanceGuard?: (from: Allocation, trial: Allocation) => boolean;
  /** 탐색 끝에 다시 켜 볼 얼티밋 (확률 관련). 없으면 모든 얼티밋 */
  retryUltimates?: ReadonlySet<string>;
  /** 확률 특성을 다음 계단까지 올리는 데 필요한 레벨 수 (makeJumpLevels). 일반 이동이 안 오를 때 한 번에 올려 본다 */
  jumpLevels?: (allocation: Allocation, trait: MasteryTrait) => number | null;
  /**
   * 확률 하나를 아래 기준까지 내린 배분들 (makeStepDowns, key = 확률과 기준). 일반 이동이 안 오를 때 내린 배분에서
   * 다시 탐색해 (이 옵션 없이) 지금 최선보다 높으면 받는다. keeps 가 있으면 그것이 거짓인 이동 (내린 확률을 다시 올리는 이동) 은 빼고 탐색한다
   */
  stepDowns?: (
    allocation: Allocation,
    canRemove: (trait: MasteryTrait) => boolean,
  ) => Array<{ key: string; allocation: Allocation; keeps?: (trial: Allocation) => boolean }>;
}

export interface RecommendProgress {
  block: number;
  pass: number;
  efficiency: number;
  evaluations: number;
  /** 지금까지의 최선 배분 (멈출 때 이걸 쓴다) */
  allocation: Allocation;
  /** 출발 배분을 만드는 중이면 그 단계 (뼈대 · 얼티밋). 없으면 포인트 옮기기 탐색 */
  phase?: 'skeleton' | 'ultimates' | 'unique';
}

export interface Recommendation {
  allocation: Allocation;
  baseEfficiency: number;
  efficiency: number;
  evaluations: number;
  stopped: boolean;
}

/** 옮길 때 넣을 곳 후보 */
interface AddCandidate {
  trait: MasteryTrait;
  /** 포인트당 효율 증가 */
  rate: number;
}

/** 옮길 때 뺄 곳 후보. trait 이 null 이면 안 쓴 포인트 (빼도 효율이 안 줄어든다) */
interface RemoveCandidate {
  trait: MasteryTrait | null;
  /** 포인트당 효율 감소 */
  rate: number;
  /** 빼면 확보되는 포인트 (효율 감소가 같으면 많이 확보되는 쪽을 먼저) */
  points: number;
}

function withLevel(allocation: Allocation, rNo: string, level: number): Allocation {
  const next = { ...allocation };
  if (level > 0) next[rNo] = level;
  else delete next[rNo];
  return next;
}

/** 묶음 포인트로 살 수 있는 레벨 수 (한 레벨은 최소 1) */
function levelsFor(trait: MasteryTrait, block: number): number {
  // 최대가 큰 특성 (5000) 은 한 번에 최대로
  if (trait.maxLevel >= CONSTS.dpm.OPTIMIZER_RULES.BULK_MAX_LEVEL) return trait.maxLevel;
  return Math.max(1, Math.floor(block / trait.needPoint));
}

/** 넣어도 되는 특성 (무시 · 고정 특성은 넣지 않는다) */
function addable(trait: MasteryTrait, policy: TraitPolicy | undefined): boolean {
  return !policy?.ignored.has(trait.rNo) && !policy?.fixed.has(trait.rNo);
}

/** 묶음 마지막 단계의 5000 특성 줄에서 같은 줄의 다른 특성이 이미 찍혀 있는가 (그 줄은 하나만 찍는다) */
function lastStepRowTaken(traits: MasteryTrait[], allocation: Allocation, trait: MasteryTrait): boolean {
  if (trait.ultimate || trait.maxLevel < CONSTS.dpm.OPTIMIZER_RULES.BULK_MAX_LEVEL) return false;
  if (trait.step !== lastStepOf(traits, trait.group)) return false;
  return traits.some(
    (other) =>
      other.rNo !== trait.rNo &&
      !other.ultimate &&
      other.group === trait.group &&
      other.step === trait.step &&
      levelOf(allocation, other) > 0,
  );
}

/** 빼도 되는 특성: 고정 특성, 최대가 큰 특성 (5000), 최대가 1 인 일반 특성 (얼티밋 빼고) 은 찍은 뒤 빼지 않는다 */
function removable(trait: MasteryTrait, policy: TraitPolicy | undefined): boolean {
  return (
    !policy?.fixed.has(trait.rNo) &&
    trait.maxLevel < CONSTS.dpm.OPTIMIZER_RULES.BULK_MAX_LEVEL &&
    (trait.ultimate || trait.maxLevel > 1)
  );
}

/** 그 레벨의 특성 값 (1레벨 statValue, 그 뒤 레벨마다 statUpValue) */
function valueAt(trait: MasteryTrait, level: number): number {
  return level > 0 ? trait.statValue + trait.statUpValue * (level - 1) : 0;
}

export interface CheaperOptions {
  /** 특성 → 같은 값을 올리는 묶음 이름 (확률 이름 등, 없으면 null). 같은 묶음의 특성끼리만 바꾼다 */
  groupOf: (trait: MasteryTrait) => string | null;
  evaluate: (allocation: Allocation) => number;
  userLevel: number;
  totalPoints: number;
  policy?: TraitPolicy;
  chanceGuard?: (from: Allocation, trial: Allocation) => boolean;
}

/**
 * 포인트 정리: 같은 값을 올리는 특성끼리 (예: 스위칭 부스트 확률의 완벽한 호흡 1% 10포인트, 극복된 속성 0.5% 30포인트)
 * 1레벨이 싼 특성을 한 레벨 올리고 비싼 특성을 그 값만큼 내려, 값은 줄지 않고 포인트만 줄어드는 교환을 되풀이한다.
 * 효율이 줄지 않고 규칙을 지킬 때만 받는다. 탐색은 효율이 오르는 이동만 받아서 이런 교환을 못 찾는다.
 * 바뀐 것이 없으면 null (아낀 포인트는 부른 쪽이 탐색을 다시 돌려 쓴다)
 */
export function cheaperAllocation(
  traits: MasteryTrait[],
  current: Allocation,
  options: CheaperOptions,
): { allocation: Allocation; efficiency: number; evaluations: number } | null {
  const { groupOf, evaluate, userLevel, totalPoints, policy, chanceGuard } = options;
  const VALUE_EPSILON = 1e-9;
  let allocation = current;
  let evaluations = 1;
  let best = evaluate(allocation);
  let changed = false;
  for (let moved = true; moved;) {
    moved = false;
    swap: for (const cheap of traits) {
      const group = groupOf(cheap);
      const level = levelOf(allocation, cheap);
      if (!group || level >= cheap.maxLevel || !addable(cheap, policy)) continue;
      if (!isUnlocked(traits, cheap, allocation, userLevel)) continue;
      const gained = valueAt(cheap, level + 1) - valueAt(cheap, level);
      for (const pricey of traits) {
        const priceyLevel = levelOf(allocation, pricey);
        if (pricey.rNo === cheap.rNo || groupOf(pricey) !== group || priceyLevel <= 0 || !removable(pricey, policy))
          continue;
        // 비싼 특성을 내릴 수 있는 레벨 수: 내린 값이 싼 특성 한 레벨의 값을 넘지 않는 만큼
        let lowered = 0;
        while (
          lowered < priceyLevel &&
          valueAt(pricey, priceyLevel) - valueAt(pricey, priceyLevel - lowered - 1) <= gained + VALUE_EPSILON
        )
          lowered += 1;
        if (lowered * pricey.needPoint <= cheap.needPoint) continue;
        const trial = withLevel(withLevel(allocation, cheap.rNo, level + 1), pricey.rNo, priceyLevel - lowered);
        if (validateAllocation(traits, trial, userLevel, totalPoints).length > 0) continue;
        if (chanceGuard && !chanceGuard(allocation, trial)) continue;
        evaluations += 1;
        const value = evaluate(trial);
        if (value < best - IMPROVEMENT_EPSILON) continue;
        allocation = trial;
        best = Math.max(best, value);
        changed = true;
        moved = true;
        break swap;
      }
    }
  }
  return changed ? { allocation, efficiency: best, evaluations } : null;
}

export function recommendAllocation(
  traits: MasteryTrait[],
  current: Allocation,
  options: RecommendOptions,
): Recommendation {
  const {
    evaluate,
    userLevel,
    totalPoints,
    blockSizes = DEFAULT_BLOCK_SIZES,
    shouldStop,
    onProgress,
    comboFamily,
    policy,
    chanceGuard,
    retryUltimates,
    jumpLevels,
    stepDowns,
  } = options;
  const allowed = (from: Allocation, trial: Allocation) => !chanceGuard || chanceGuard(from, trial);
  const canAdd = (trait: MasteryTrait) => addable(trait, policy);
  const canRemove = (trait: MasteryTrait) => removable(trait, policy);
  let evaluations = options.evaluationsBefore ?? 0;
  const measure = (allocation: Allocation): number => {
    evaluations += 1;
    return evaluate(allocation);
  };
  let allocation = { ...current };
  const rowTaken = (trait: MasteryTrait) => lastStepRowTaken(traits, allocation, trait);
  let best = measure(allocation);
  const baseEfficiency = options.baseEfficiency ?? best;
  let stopped = false;

  let stepDownRounds = 0;
  const failedStepDowns = new Set<string>();
  // 확률을 내린 배분을 다시 채우는 탐색의 묶음 크기: 내려서 남는 포인트는 적으므로 큰 묶음은 건너뛴다
  const smallBlocks = blockSizes.filter((size) => size <= STEP_DOWN_REFILL_MAX_BLOCK);
  const refillBlockSizes = smallBlocks.length > 0 ? smallBlocks : blockSizes.slice(-1);
  for (const block of blockSizes) {
    let comboAttempts = 0;
    for (let pass = 0; pass < MAX_PASSES_PER_BLOCK; pass += 1) {
      if (shouldStop?.()) {
        stopped = true;
        break;
      }
      onProgress?.({ block, pass, efficiency: best, evaluations, allocation });
      const free = totalPoints - usedPoints(traits, allocation);

      // 넣을 곳: 열려 있고 아직 최대가 아닌 특성에 묶음만큼 더했을 때 포인트당 증가
      const adds: AddCandidate[] = [];
      for (const trait of traits) {
        const level = levelOf(allocation, trait);
        if (
          !canAdd(trait) ||
          rowTaken(trait) ||
          level >= trait.maxLevel ||
          !isUnlocked(traits, trait, allocation, userLevel)
        )
          continue;
        const added = Math.min(levelsFor(trait, block), trait.maxLevel - level);
        const gain = measure(withLevel(allocation, trait.rNo, level + added)) - best;
        if (gain > IMPROVEMENT_EPSILON) adds.push({ trait, rate: gain / (added * trait.needPoint) });
      }
      adds.sort((left, right) => right.rate - left.rate);

      // 뺄 곳: 안 쓴 포인트 (공짜) 와, 찍은 특성에서 묶음만큼 뺐을 때 포인트당 감소
      const removes: RemoveCandidate[] = free > 0 ? [{ trait: null, rate: 0, points: free }] : [];
      for (const trait of traits) {
        const level = levelOf(allocation, trait);
        if (level <= 0 || !canRemove(trait)) continue;
        const removed = Math.min(levelsFor(trait, block), level);
        const reduced = withLevel(allocation, trait.rNo, level - removed);
        // 빼면 규칙이 깨지는 특성 (뒤 단계의 앞 단계 조건 등) 은 후보가 아니다 — 후보 수를 헛되이 차지하지 않게 미리 거른다
        if (validateAllocation(traits, reduced, userLevel, totalPoints).length > 0 || !allowed(allocation, reduced))
          continue;
        const loss = best - measure(reduced);
        removes.push({
          trait,
          rate: Math.max(loss, 0) / (removed * trait.needPoint),
          points: removed * trait.needPoint,
        });
      }
      removes.sort((left, right) => left.rate - right.rate || right.points - left.points);

      let improved = false;
      search: for (const add of adds.slice(0, TOP_CANDIDATES)) {
        // 넣을 특성을 한 레벨이라도 사려면 빼서 확보하는 포인트 (+ 안 쓴 포인트) 가 그 비용 이상이어야 한다.
        // 비용을 못 대는 후보가 상위 자리를 차지해 대는 후보가 시도조차 안 되는 일이 없도록 먼저 거른다
        const affordable = removes.filter(
          (remove) => (remove.trait ? remove.points + free : remove.points) >= add.trait.needPoint,
        );
        for (const remove of affordable.slice(0, TOP_CANDIDATES)) {
          if (remove.trait?.rNo === add.trait.rNo || add.rate <= remove.rate) continue;
          const trial = transfer(traits, allocation, add.trait, remove.trait, block, free);
          if (
            !trial ||
            validateAllocation(traits, trial, userLevel, totalPoints).length > 0 ||
            !allowed(allocation, trial)
          )
            continue;
          const value = measure(trial);
          if (value > best + IMPROVEMENT_EPSILON) {
            allocation = trial;
            best = value;
            improved = true;
            break search;
          }
        }
      }
      // 마지막 (1레벨) 단계에서 일반 이동이 안 오르면: 확률 특성 하나를 다음 계단 (10% 단위, 120 · 150 · 200) 까지 한 번에 올려 본다
      if (!improved && jumpLevels && block === blockSizes[blockSizes.length - 1]) {
        let found: { allocation: Allocation; value: number } | null = null;
        for (const trait of traits) {
          if (!canAdd(trait) || !isUnlocked(traits, trait, allocation, userLevel)) continue;
          const levels = jumpLevels(allocation, trait);
          if (!levels || levels <= 1) continue;
          const trial = fundedSet(traits, allocation, trait, levelOf(allocation, trait) + levels, removes, block, free);
          if (
            !trial ||
            validateAllocation(traits, trial, userLevel, totalPoints).length > 0 ||
            !allowed(allocation, trial)
          )
            continue;
          const value = measure(trial);
          if (value > (found?.value ?? best) + IMPROVEMENT_EPSILON) found = { allocation: trial, value };
        }
        if (found) {
          allocation = found.allocation;
          best = found.value;
          improved = true;
        }
      }
      // 일반 이동이 하나도 안 오르면: 확률 문턱 (100% 미만은 효과 0) 때문에 하나씩 올려서는 안 보이는 쌍을 동시에 올려 본다
      if (!improved && comboFamily && comboAttempts < MAX_COMBO_ATTEMPTS_PER_BLOCK) {
        comboAttempts += 1;
        const pairFamily = (trait: MasteryTrait) => (canAdd(trait) && !rowTaken(trait) ? comboFamily(trait) : null);
        const combo = bestPairMove(
          traits,
          allocation,
          pairFamily,
          removes,
          block,
          free,
          userLevel,
          totalPoints,
          measure,
          best,
          allowed,
        );
        if (combo) {
          allocation = combo.allocation;
          best = combo.value;
          improved = true;
        }
      }
      // 마지막 (1레벨) 단계에서 아무 이동도 안 오르면: 확률 하나를 아래 기준까지 내리고 남은 포인트를 다시 채워 본다
      if (
        !improved &&
        stepDowns &&
        block === blockSizes[blockSizes.length - 1] &&
        stepDownRounds < MAX_STEP_DOWN_ROUNDS
      ) {
        stepDownRounds += 1;
        let found: { allocation: Allocation; value: number } | null = null;
        for (const lowered of stepDowns(allocation, canRemove)) {
          // 이 탐색에서 이미 내려 봐서 안 오른 확률 기준은 다시 보지 않는다
          if (
            failedStepDowns.has(lowered.key) ||
            validateAllocation(traits, lowered.allocation, userLevel, totalPoints).length > 0 ||
            !allowed(allocation, lowered.allocation)
          )
            continue;
          const keeps = lowered.keeps;
          const refilled = recommendAllocation(traits, lowered.allocation, {
            ...options,
            chanceGuard: keeps ? (from, trial) => allowed(from, trial) && keeps(trial) : chanceGuard,
            blockSizes: refillBlockSizes,
            stepDowns: undefined,
            onProgress: undefined,
            baseEfficiency: undefined,
            evaluationsBefore: 0,
          });
          evaluations += refilled.evaluations;
          if (refilled.stopped) {
            stopped = true;
            break;
          }
          if (refilled.efficiency > (found?.value ?? best) + IMPROVEMENT_EPSILON)
            found = { allocation: refilled.allocation, value: refilled.efficiency };
          else failedStepDowns.add(lowered.key);
        }
        if (found) {
          allocation = found.allocation;
          best = found.value;
          improved = true;
        }
      }
      if (!improved) break;
    }
    if (stopped) break;
  }
  // 빠진 얼티밋 다시 켜 보기: 출발 배분에서 확률이 덜 올라 낮게 평가돼 빠진 얼티밋을 되살린다
  if (!stopped) {
    const ultimates = traits.filter((trait) => trait.ultimate);
    const retryable = ultimates.filter((trait) => !retryUltimates || retryUltimates.has(trait.rNo));
    for (let round = 0; round < ultimates.length; round += 1) {
      if (shouldStop?.()) {
        stopped = true;
        break;
      }
      let found: { allocation: Allocation; value: number } | null = null;
      for (const add of retryable) {
        if (levelOf(allocation, add) > 0 || !canAdd(add) || !isUnlocked(traits, add, allocation, userLevel)) continue;
        const added = withLevel(allocation, add.rNo, add.maxLevel);
        // 남은 포인트로 켜거나, 켜진 얼티밋 하나를 끄고 켠다
        const trials = [
          added,
          ...ultimates
            .filter((off) => levelOf(allocation, off) > 0 && canRemove(off))
            .map((off) => withLevel(added, off.rNo, 0)),
        ];
        for (const trial of trials) {
          if (validateAllocation(traits, trial, userLevel, totalPoints).length > 0 || !allowed(allocation, trial))
            continue;
          const value = measure(trial);
          if (value > (found?.value ?? best) + IMPROVEMENT_EPSILON) found = { allocation: trial, value };
        }
      }
      if (!found) break;
      allocation = found.allocation;
      best = found.value;
    }
  }
  return { allocation, baseEfficiency, efficiency: best, evaluations, stopped };
}

/**
 * 같은 확률 묶음의 특성 둘을 동시에 최대 레벨까지 올린 배분 중 가장 효율이 높은 것 (best 보다 오르는 것만, 없으면 null).
 * 포인트는 안 쓴 포인트 + removes (효율 손실이 작은 순) 에서 댄다
 */
function bestPairMove(
  traits: MasteryTrait[],
  allocation: Allocation,
  comboFamily: (trait: MasteryTrait) => string | null,
  removes: RemoveCandidate[],
  block: number,
  free: number,
  userLevel: number,
  totalPoints: number,
  measure: (allocation: Allocation) => number,
  best: number,
  allowed: (from: Allocation, trial: Allocation) => boolean,
): { allocation: Allocation; value: number } | null {
  const open = traits.filter((trait) => levelOf(allocation, trait) < trait.maxLevel && comboFamily(trait) !== null);
  let found: { allocation: Allocation; value: number } | null = null;
  let foundValue = best + IMPROVEMENT_EPSILON;
  for (let first = 0; first < open.length; first += 1) {
    for (let second = first + 1; second < open.length; second += 1) {
      if (comboFamily(open[first]) !== comboFamily(open[second])) continue;
      const trial = fundedAdd(traits, allocation, [open[first], open[second]], removes, block, free);
      if (!trial || validateAllocation(traits, trial, userLevel, totalPoints).length > 0 || !allowed(allocation, trial))
        continue;
      const value = measure(trial);
      if (value > foundValue) {
        found = { allocation: trial, value };
        foundValue = value;
      }
    }
  }
  return found;
}

/**
 * add 의 특성들을 최대 레벨까지 올린 배분. 필요한 포인트는 안 쓴 포인트로 대고, 모자라면 removes 를 앞에서부터
 * 묶음만큼씩 (한 특성에서 다 빼질 때까지 되풀이해서) 빼서 댄다. 대지 못하거나 예산을 넘으면 null
 */
function fundedAdd(
  traits: MasteryTrait[],
  allocation: Allocation,
  add: MasteryTrait[],
  removes: RemoveCandidate[],
  block: number,
  free: number,
): Allocation | null {
  const cost = add.reduce((sum, trait) => sum + (trait.maxLevel - levelOf(allocation, trait)) * trait.needPoint, 0);
  const adding = new Set(add.map((trait) => trait.rNo));
  let next = allocation;
  let budget = free;
  for (const remove of removes) {
    const trait = remove.trait;
    if (!trait || adding.has(trait.rNo)) continue;
    while (budget < cost) {
      const removed = Math.min(levelsFor(trait, block), levelOf(next, trait));
      if (removed <= 0) break;
      next = withLevel(next, trait.rNo, levelOf(next, trait) - removed);
      budget += removed * trait.needPoint;
    }
    if (budget >= cost) break;
  }
  if (budget < cost) return null;
  for (const trait of add) next = withLevel(next, trait.rNo, trait.maxLevel);
  return usedPoints(traits, next) <= usedPoints(traits, allocation) + free ? next : null;
}

/** add 특성을 level 로 올린 배분. 포인트는 안 쓴 포인트로 대고, 모자라면 removes 를 앞에서부터 묶음만큼씩 빼서 댄다. 대지 못하면 null */
function fundedSet(
  traits: MasteryTrait[],
  allocation: Allocation,
  add: MasteryTrait,
  level: number,
  removes: RemoveCandidate[],
  block: number,
  free: number,
): Allocation | null {
  const cost = (level - levelOf(allocation, add)) * add.needPoint;
  let next = allocation;
  let budget = free;
  for (const remove of removes) {
    const trait = remove.trait;
    if (!trait || trait.rNo === add.rNo) continue;
    while (budget < cost) {
      const removed = Math.min(levelsFor(trait, block), levelOf(next, trait));
      if (removed <= 0) break;
      next = withLevel(next, trait.rNo, levelOf(next, trait) - removed);
      budget += removed * trait.needPoint;
    }
    if (budget >= cost) break;
  }
  if (budget < cost) return null;
  next = withLevel(next, add.rNo, level);
  return usedPoints(traits, next) <= usedPoints(traits, allocation) + free ? next : null;
}

/** remove 에서 묶음만큼 (remove 가 안 쓴 포인트면 그 전부) 빼서 add 에 넣은 배분. 넣을 레벨이 0 이면 null */
function transfer(
  traits: MasteryTrait[],
  allocation: Allocation,
  add: MasteryTrait,
  remove: MasteryTrait | null,
  block: number,
  free: number,
): Allocation | null {
  let next = allocation;
  let budget = free;
  if (remove) {
    const removed = Math.min(levelsFor(remove, block), levelOf(allocation, remove));
    next = withLevel(next, remove.rNo, levelOf(allocation, remove) - removed);
    budget += removed * remove.needPoint;
  }
  const level = levelOf(next, add);
  const added = Math.min(Math.floor(budget / add.needPoint), add.maxLevel - level);
  if (added <= 0) return null;
  // 5000 특성은 최대까지 찍을 포인트가 될 때만 넣는다
  if (add.maxLevel >= CONSTS.dpm.OPTIMIZER_RULES.BULK_MAX_LEVEL && added < add.maxLevel - level) return null;
  next = withLevel(next, add.rNo, level + added);
  // 넣은 뒤에도 예산을 넘지 않는다 (예산 = 안 쓴 포인트 + 뺀 포인트)
  return usedPoints(traits, next) <= usedPoints(traits, allocation) + free ? next : null;
}
