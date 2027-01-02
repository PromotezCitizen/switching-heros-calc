/**
 * 배분 → 효율. 특성 레벨 칸 `mastery_<rNo>` 를 배분으로 덮어쓰고 공격 한 번씩 대미지 합 (targetDamage, log10, 클수록 좋음, 계산 불가는 −Infinity) 을 낸다.
 */
import { masteryLevel, masteryLevelKey, type MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { CONSTS } from '@/CONSTS';
import { targetDamageWithSwap } from '@/dpm/swapDamage';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';
import { validateAllocation, type Allocation } from '@/masteryOptimizer/rules';
import { chancesFromLines, type Chances } from '@/calc/sources/masteryRuneBuff/chances';
import { attackStats } from '@/dpm/attackStats';

/** 입력값의 특성 레벨 칸 → 배분 (레벨 0 은 뺀다) */
export function allocationFromValues(values: CalcValues, traits: MasteryTrait[]): Allocation {
  const allocation: Allocation = {};
  for (const trait of traits) {
    const level = masteryLevel(values, trait);
    if (level > 0) allocation[trait.rNo] = level;
  }
  return allocation;
}

/** 모든 특성 레벨 칸을 배분으로 바꾼 입력값 (배분에 없는 특성은 칸을 비운다) */
export function valuesWithAllocation(values: CalcValues, traits: MasteryTrait[], allocation: Allocation): CalcValues {
  const next = { ...values };
  for (const trait of traits) {
    const key = masteryLevelKey(trait.rNo);
    const level = allocation[trait.rNo] ?? 0;
    if (level > 0) next[key] = String(level);
    else delete next[key];
  }
  return next;
}

/**
 * 한 번씩 대미지 합 (log10): 평타 1번 + 장착 직업 스킬 1번씩 + 전용 스킬 1번 + 교체 스킬 1번 (교체가 켜져 있으면 두 히어로 모두).
 * 쿨타임 · 시전 횟수는 보지 않는다. 계산할 수 없으면 −Infinity
 */
export function oneCastEachLog(
  values: CalcValues,
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): number {
  return targetDamageWithSwap(values, tables, target, inputs).totalLog;
}

/**
 * 특성 추천의 비교 값 (oneCastEachLog). 초과분 10% 마다 붙는 특성은 확률이 OPTIMIZER_RULES.RUSH_MIN_CHANCE 를 넘어야 센다
 */
export function evaluateOneCastEach(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  allocation: Allocation,
  target: DamageTarget,
  inputs: DamageInputs,
): number {
  const { RUSH_MIN_CHANCE, RUSH_MIN_CHANCE_FIELD } = CONSTS.dpm.OPTIMIZER_RULES;
  const allocated = {
    ...valuesWithAllocation(values, traits, allocation),
    [RUSH_MIN_CHANCE_FIELD]: String(RUSH_MIN_CHANCE),
  };
  return oneCastEachLog(allocated, tables, target, inputs);
}

/** 배분을 넣은 1슬롯 히어로의 확률 (연타, 슈퍼 치명타, 관통, 스위칭 부스트, 스킬 콤보, 무자비, 매직 가드) */
export function chancesOfAllocation(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  allocation: Allocation,
  target: DamageTarget,
  inputs: DamageInputs,
): Chances {
  const { TARGETS, MAX_TARGETS, DAMAGE_TARGET_FIELD, TARGETS_PER_SKILL_FIELD } = CONSTS.dpm;
  const unit = TARGETS[target].UNIT;
  const targets =
    unit === 'normal' ? Math.min(Math.max(inputs.targetsPerSkill, 1), MAX_TARGETS[target] ?? Infinity) : 1;
  const battleValues = {
    ...valuesWithAllocation(values, traits, allocation),
    [DAMAGE_TARGET_FIELD]: target,
    [TARGETS_PER_SKILL_FIELD]: String(targets),
  };
  return chancesFromLines(attackStats(battleValues, tables, unit).lines, battleValues, tables);
}

/**
 * 확률 바닥 검사 (from → trial 이동이 받아들여지는가). 확률 특성 (OPTIMIZER_RULES.CHANCE_FIRST) 레벨이 줄어드는 이동만 본다:
 * 100% 이상이던 확률은 100% 미만으로 내리지 않는다 (100% 미만이면 옵션 발동 0).
 * 120 · 150 · 200% 문턱은 막지 않는다 (그 아래로 내리는 이동은 효율 평가로 비교한다)
 */
export function makeChanceGuard(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): (from: Allocation, trial: Allocation) => boolean {
  const { CHANCE_FIRST } = CONSTS.dpm.OPTIMIZER_RULES;
  const { CHANCE_COUNT_NAMES } = CONSTS.masteryRuneBuff;
  const { PROBABILITY_MAX } = CONSTS.dpm;
  const chanceTraits = traits.filter((trait) => CHANCE_FIRST.includes(trait.rNo));
  const cache = new Map<string, Chances>();
  const chancesOf = (allocation: Allocation): Chances => {
    const key = JSON.stringify(Object.entries(allocation).sort(([left], [right]) => left.localeCompare(right)));
    let chances = cache.get(key);
    if (!chances) {
      chances = chancesOfAllocation(values, traits, tables, allocation, target, inputs);
      cache.set(key, chances);
    }
    return chances;
  };
  return (from, trial) => {
    if (!chanceTraits.some((trait) => (trial[trait.rNo] ?? 0) < (from[trait.rNo] ?? 0))) return true;
    const before = chancesOf(from);
    const after = chancesOf(trial);
    for (const name of CHANCE_COUNT_NAMES) {
      if ((before[name] ?? 0) >= PROBABILITY_MAX && (after[name] ?? 0) < PROBABILITY_MAX) return false;
    }
    return true;
  };
}

/** 확률 특성 statName → 그 특성이 올리는 확률 이름 (값이 확률 % 에 그대로 더해지는 특성만) */
const CHANCE_OF_STAT: Record<string, string> = {
  doubleAttackAddPer: 'doubleAttack',
  superCriticalAddPer: 'superCritical',
  spearAttackAddPer: 'spearAttack',
  switchingBoostAddPer: 'switchingBoost',
  equipHeroToSwitchingBoostUp1: 'switchingBoost',
  equipHeroToSwitchingBoostUp2: 'switchingBoost',
  skillComboAddPer: 'skillCombo',
  smiteAddPer: 'smite',
  barrierAddVal: 'barrier',
};

/** 그 특성이 올리는 확률 이름 (값이 확률 % 에 그대로 더해지는 특성만, 아니면 null) */
export function chanceNameOfTrait(trait: MasteryTrait): string | null {
  return CHANCE_OF_STAT[trait.statName] ?? null;
}

/**
 * 확률 특성을 한 번에 몇 레벨 올려야 그 확률이 다음 계단을 넘는지 (1레벨씩으로는 계단을 넘기 전까지 이득이 0 이라 못 찾는 이동).
 * 계단 = 100%, 100% 넘은 뒤 10% 마다, 120 · 150 · 200 문턱 중 지금 확률보다 큰 가장 가까운 것. 확률 특성이 아니거나 최대면 null
 */
export function makeJumpLevels(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): (allocation: Allocation, trait: MasteryTrait) => number | null {
  const { PROBABILITY_MAX } = CONSTS.dpm;
  const STEP = CONSTS.masteryRuneBuff.BATTLE.RUSH_STEP;
  const THRESHOLDS = [120, 150, 200];
  const EPSILON = 1e-6;
  const cache = new Map<string, Chances>();
  return (allocation, trait) => {
    const chanceName = CHANCE_OF_STAT[trait.statName];
    const level = allocation[trait.rNo] ?? 0;
    if (!chanceName || level >= trait.maxLevel) return null;
    const key = JSON.stringify(Object.entries(allocation).sort(([left], [right]) => left.localeCompare(right)));
    let chances = cache.get(key);
    if (!chances) {
      chances = chancesOfAllocation(values, traits, tables, allocation, target, inputs);
      cache.set(key, chances);
    }
    const chance = chances[chanceName] ?? 0;
    const stepBoundary =
      chance < PROBABILITY_MAX
        ? PROBABILITY_MAX
        : PROBABILITY_MAX + (Math.floor((chance - PROBABILITY_MAX) / STEP) + 1) * STEP;
    const boundary = Math.min(stepBoundary, ...THRESHOLDS.filter((threshold) => threshold > chance));
    const valueAt = (lv: number) => (lv > 0 ? trait.statValue + trait.statUpValue * (lv - 1) : 0);
    for (let next = level + 1; next <= trait.maxLevel; next += 1) {
      if (chance + valueAt(next) - valueAt(level) >= boundary + EPSILON) return next - level;
    }
    return null;
  };
}

/** 확률 하나를 아래 기준까지 내린 배분 */
export interface ChanceStepDown {
  /** 확률과 기준을 나타내는 이름 (같은 확률을 같은 기준으로 내린 것은 같은 이름) */
  key: string;
  chance: string;
  /** 내린 뒤에도 지키는 확률 (%) */
  floor: number;
  /** true 면 floor 초과, false 면 floor 이상 */
  strict: boolean;
  allocation: Allocation;
  /**
   * 배분이 이 확률을 내린 값보다 높이지 않았는가 (그 확률을 올리는 특성 값의 합으로 본다). 가장 가까운 계단으로 내린 배분에만 있다
   * (한 계단은 다시 채울 때 곧바로 되올라가므로 막고, 문턱 아래로 깊이 내린 배분은 알맞은 높이까지 다시 올라가게 둔다)
   */
  keeps?: (trial: Allocation) => boolean;
}

/**
 * 확률을 아래 기준까지 한 번에 내린 배분들 (1레벨씩으로는 기준을 다 건너기 전까지 손해만 보여 못 찾는 이동, makeJumpLevels 의 짝).
 * 100% 를 넘는 확률마다:
 * - 지금 값보다 낮은 10% 계단 중 배분이 바뀌는 가장 가까운 것 이상으로
 * - 200 · 150 · 120% 문턱 중 지금 값보다 낮은 것마다 그 문턱 초과로
 * - 100% 이상으로
 * 내린다 (100% 아래로는 내리지 않는다). 레벨은 1% 당 포인트가 비싼 확률 특성부터 빼고,
 * 내린 확률 때문에 값이 0 이 되는 확률 얼티밋 (문턱 얼티밋, 초과 개수 얼티밋) 은 끈다. 남는 포인트는 부른 쪽이 다시 채운다
 */
export function makeStepDowns(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
  userLevel: number,
  totalPoints: number,
): (allocation: Allocation, canRemove: (trait: MasteryTrait) => boolean) => ChanceStepDown[] {
  const { PROBABILITY_MAX } = CONSTS.dpm;
  const { CHANCE_ULTIMATES, CHANCE_COUNT_ULTIMATES, CHANCE_COUNT_NAMES } = CONSTS.masteryRuneBuff;
  const STEP = CONSTS.masteryRuneBuff.BATTLE.RUSH_STEP;
  const THRESHOLDS = [200, 150, 120];
  const EPSILON = 1e-6;
  const valueAt = (trait: MasteryTrait, level: number) =>
    level > 0 ? trait.statValue + trait.statUpValue * (level - 1) : 0;
  /** 1% 를 올리는 데 드는 포인트 */
  const pointsPerPercent = (trait: MasteryTrait) => trait.needPoint / (trait.statUpValue || trait.statValue || 1);
  const withLevel = (allocation: Allocation, rNo: string, level: number): Allocation => {
    const next = { ...allocation };
    if (level > 0) next[rNo] = level;
    else delete next[rNo];
    return next;
  };
  const keyOf = (allocation: Allocation) =>
    JSON.stringify(Object.entries(allocation).sort(([left], [right]) => left.localeCompare(right)));
  const valid = (allocation: Allocation) => validateAllocation(traits, allocation, userLevel, totalPoints).length === 0;
  const ultimates = traits.filter(
    (trait) =>
      trait.ultimate && (CHANCE_ULTIMATES[trait.statName] || CHANCE_COUNT_ULTIMATES[trait.statName] !== undefined),
  );
  const cache = new Map<string, Chances>();
  const chancesOf = (allocation: Allocation): Chances => {
    const key = keyOf(allocation);
    let chances = cache.get(key);
    if (!chances) {
      chances = chancesOfAllocation(values, traits, tables, allocation, target, inputs);
      cache.set(key, chances);
    }
    return chances;
  };
  return (allocation, canRemove) => {
    const chances = chancesOf(allocation);
    const results: ChanceStepDown[] = [];
    const seen = new Set<string>([keyOf(allocation)]);
    /** 내린 확률 때문에 값이 0 이 된 확률 얼티밋을 끈 배분 */
    const withoutDeadUltimates = (lowered: Allocation, name: string): Allocation => {
      const after = chancesOf(lowered);
      let next = lowered;
      for (const ultimate of ultimates) {
        if (!((next[ultimate.rNo] ?? 0) > 0) || !canRemove(ultimate)) continue;
        const rule = CHANCE_ULTIMATES[ultimate.statName];
        const dead = rule
          ? rule.chance === name && !((after[name] ?? 0) > rule.threshold)
          : !CHANCE_COUNT_NAMES.some((counted) => (after[counted] ?? 0) > CHANCE_COUNT_ULTIMATES[ultimate.statName]);
        if (!dead) continue;
        const off = withLevel(next, ultimate.rNo, 0);
        if (valid(off)) next = off;
      }
      return next;
    };
    for (const name of CHANCE_COUNT_NAMES) {
      const chance = chances[name] ?? 0;
      if (!(chance > PROBABILITY_MAX)) continue;
      const lowerable = traits
        .filter(
          (trait) => CHANCE_OF_STAT[trait.statName] === name && (allocation[trait.rNo] ?? 0) > 0 && canRemove(trait),
        )
        .sort((left, right) => pointsPerPercent(right) - pointsPerPercent(left));
      if (lowerable.length === 0) continue;
      /** 확률을 floor 이상 (strict 면 초과) 으로 지키며 내릴 수 있는 만큼 내린 배분. 바뀌지 않거나 확률이 어긋나면 false */
      const lowerTo = (floor: number, strict: boolean, capped = false): boolean => {
        let next = allocation;
        let now = chance;
        for (const trait of lowerable) {
          const from = next[trait.rNo] ?? 0;
          let level = from;
          let lowered = now;
          while (level > 0) {
            const after = lowered - (valueAt(trait, level) - valueAt(trait, level - 1));
            if (strict ? !(after > floor + EPSILON) : after < floor - EPSILON) break;
            level -= 1;
            lowered = after;
          }
          if (level === from) continue;
          const trial = withLevel(next, trait.rNo, level);
          if (!valid(trial)) continue;
          next = trial;
          now = lowered;
        }
        if (next === allocation) return false;
        const real = chancesOf(next)[name] ?? 0;
        if (strict ? !(real > floor) : real < floor - EPSILON) return false;
        const result = withoutDeadUltimates(next, name);
        const key = keyOf(result);
        if (seen.has(key)) return true;
        seen.add(key);
        const raising = traits.filter((trait) => CHANCE_OF_STAT[trait.statName] === name);
        const raised = (at: Allocation) => raising.reduce((sum, trait) => sum + valueAt(trait, at[trait.rNo] ?? 0), 0);
        const cap = raised(result) + EPSILON;
        results.push({
          key: `${name}:${strict ? '>' : '>='}${floor}`,
          chance: name,
          floor,
          strict,
          allocation: result,
          ...(capped ? { keeps: (trial: Allocation) => raised(trial) <= cap } : {}),
        });
        return true;
      };
      const nearest = PROBABILITY_MAX + Math.floor((chance - PROBABILITY_MAX - EPSILON) / STEP) * STEP;
      for (let floor = nearest; floor >= PROBABILITY_MAX; floor -= STEP) if (lowerTo(floor, false, true)) break;
      for (const threshold of THRESHOLDS) if (chance > threshold) lowerTo(threshold, true);
      lowerTo(PROBABILITY_MAX, false);
    }
    return results;
  };
}

/** 확률의 바탕 특성 statName → 확률 이름 (최대 1 특성) */
const CHANCE_BASE_STAT: Record<string, string> = {
  doubleAttack: 'doubleAttack',
  superCritical: 'superCritical',
  spearAttack: 'spearAttack',
  switchingBoost: 'switchingBoost',
  skillCombo: 'skillCombo',
  smite: 'smite',
  barrier: 'barrier',
};

/**
 * 확률 특성 (candidates) 중 그 확률이 확률 특성을 모두 최대로 찍어도 100% 에 닿지 않는 것 (100% 미만이면 효과 0 이라 먼저 찍을 이유가 없음).
 * 예: 매직 가드 10 + 마나 전도체 20 + 마나 전도체 2 20 = 50%
 */
export function unreachableChanceTraits(
  values: CalcValues,
  traits: MasteryTrait[],
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
  candidates: ReadonlySet<string>,
  base: Allocation = {},
): Set<string> {
  // 계정 배분 (base) 위에 확률 특성만 최대로 올린다 (공격속도 특성 등 다른 특성이 확률에 주는 몫을 지우지 않게)
  const maxed: Allocation = { ...base };
  for (const trait of traits) if (candidates.has(trait.rNo)) maxed[trait.rNo] = trait.maxLevel;
  const chances = chancesOfAllocation(values, traits, tables, maxed, target, inputs);
  const unreachable = new Set<string>();
  for (const trait of traits) {
    if (!candidates.has(trait.rNo)) continue;
    const chanceName = CHANCE_OF_STAT[trait.statName] ?? CHANCE_BASE_STAT[trait.statName];
    if (chanceName && (chances[chanceName] ?? 0) < CONSTS.dpm.PROBABILITY_MAX) unreachable.add(trait.rNo);
  }
  return unreachable;
}
