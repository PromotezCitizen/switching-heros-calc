/**
 * 공통 장비 배치: 아티팩트 장비는 모든 콘텐츠에서 같은 것을 쓰므로, "유니크까지" 추천은 아티팩트 유니크 배치를 하나만 정해
 * 모든 대상에 고정하고 대상별로는 전승된 능력과 특성만 고른다.
 * 배치는 값이 가장 낮은 대상에서 정한다: 대상 (일반, 보스, 히어로 묶음의 앞 대상) 마다 그 대상을 때릴 때의 공격속도, 치명타 확률,
 * 확률 7종을 계산하고 (아티팩트 유니크 칸과 고를 수 있는 전승된 능력 칸은 비운 값), 가장 낮은 값을 가장 많이 가진 대상을 고른다.
 * 그 대상의 "유니크까지" 추천이 고른 아티팩트 배치가 공통 배치다
 */
import { combineLines } from '@/calc/combine';
import { heroFirstRow, slotHeroName } from '@/calc/sources/hero/character';
import { attackSpeedPercent } from '@/calc/sources/masteryRuneBuff/buff';
import { chancesFromLines, criticalRatePercent } from '@/calc/sources/masteryRuneBuff/chances';
import { hasEquippedActiveSkill } from '@/calc/sources/skill/skill';
import type { CalcValues } from '@/calc/types';
import { CONSTS } from '@/CONSTS';
import type { StatTables } from '@/data/statTables';
import { attackStats } from '@/dpm/attackStats';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';
import { jobTraitSlotSuffix } from '@/masteryOptimizer/storedResult';
import { masteryBundleTarget, OPTIMIZER_TARGETS } from '@/masteryOptimizer/targetBundles';
import { baseValues, uniqueResources } from '@/uniqueOptimizer/uniqueLoadout';

/** 값을 견주는 대상 (특성 추천 묶음마다 앞 대상 하나: 일반, 보스, 히어로) */
export const GEAR_TARGETS: readonly DamageTarget[] = [...new Set(OPTIMIZER_TARGETS.map(masteryBundleTarget))];

/** 공통 배치가 없어 계산하지 못한 대상에 남기는 코드 */
export const GEAR_BASE_MISSING = 'gearBaseMissing';

/** 공통 배치를 저장하는 칸의 앞부분 (자동 교체 상태, 직업 특성 기준 슬롯별) */
const GEAR_ARTIFACT_KEY_PREFIX = 'optimizer.gearArtifact.';
/** 이보다 작은 차이는 같은 값으로 본다 (%) */
const SAME_VALUE_EPSILON = 1e-6;

/** 저장하는 공통 배치 */
export interface StoredGearArtifact {
  /** 확률 → 아티팩트 칸 수 */
  artifact: Record<string, number>;
  /** 배치를 정한 대상 (값이 가장 낮은 대상) */
  base: DamageTarget;
  /** 배치를 정한 때의 입력 표시 (gearSignature). 지금 것과 다르면 낡은 배치다 */
  signature: string;
}

export function gearArtifactKey(
  autoSwap: boolean,
  jobTraitSlot: number = CONSTS.dpm.OPTIMIZER_RULES.JOB_TRAIT_SLOT_DEFAULT,
): string {
  return `${GEAR_ARTIFACT_KEY_PREFIX}${autoSwap ? 'swap' : 'single'}${jobTraitSlotSuffix(jobTraitSlot)}`;
}

/** 입력 표시: 유저 레벨, 장비마다의 유니크 칸 수, 칸 하나의 값. 장비 정보가 없으면 null */
export function gearSignature(values: CalcValues, tables: StatTables, userLevel: number): string | null {
  const resources = uniqueResources(values, tables);
  if (!resources) return null;
  return `${userLevel}|${resources.itemSlotCounts.join(',')}|${resources.slotValue}`;
}

/** 저장된 공통 배치. 없거나, 모양이 다르거나, 입력 표시가 지금 것과 다르면 (낡음) null */
export function storedGearArtifact(text: string | undefined, signature: string | null): StoredGearArtifact | null {
  if (!text || !signature) return null;
  try {
    const { artifact, base, signature: saved } = JSON.parse(text) as Partial<StoredGearArtifact>;
    if (typeof artifact !== 'object' || artifact === null || saved !== signature) return null;
    const target = GEAR_TARGETS.find((candidate) => candidate === base);
    return target ? { artifact, base: target, signature } : null;
  } catch {
    return null;
  }
}

/**
 * 대상을 때릴 때의 값: 공격속도, 치명타 확률, 확률 7종 (1슬롯 히어로, 지금 특성 배분).
 * 아티팩트 유니크 칸과 고를 수 있는 전승된 능력 칸은 비우고 센다 (추천이 다시 고르는 칸이라 대상 비교에서 뺀다)
 */
export function targetBattleStats(
  values: CalcValues,
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): Record<string, number> {
  const { TARGETS, MAX_TARGETS, DAMAGE_TARGET_FIELD, TARGETS_PER_SKILL_FIELD } = CONSTS.dpm;
  const unit = TARGETS[target].UNIT;
  const resources = uniqueResources(values, tables);
  const targets =
    unit === 'normal' ? Math.min(Math.max(inputs.targetsPerSkill, 1), MAX_TARGETS[target] ?? Infinity) : 1;
  const battleValues = {
    ...(resources ? baseValues(values, resources) : values),
    [DAMAGE_TARGET_FIELD]: target,
    [TARGETS_PER_SKILL_FIELD]: String(targets),
  };
  const { lines } = attackStats(battleValues, tables, unit);
  const combined = combineLines(lines);
  const hero = heroFirstRow(tables, slotHeroName(battleValues, tables));
  return {
    attackSpeed: attackSpeedPercent(combined, hero, !hasEquippedActiveSkill(battleValues, tables)),
    criticalRate: criticalRatePercent(combined, hero),
    ...chancesFromLines(lines, battleValues, tables),
  };
}

export interface LowestStats {
  /** 가장 낮은 값을 가장 많이 가진 대상 */
  target: DamageTarget;
  /** 값 이름 → 그 값이 가장 낮은 대상들 */
  lowestBy: Record<string, DamageTarget[]>;
}

/**
 * 값마다 가장 낮은 대상을 찾고, 가장 낮은 값을 가장 많이 가진 대상을 고른다.
 * 같으면 값의 합이 작은 대상, 그것도 같으면 목록에서 앞에 있는 대상
 */
export function lowestStatsTarget(statsByTarget: ReadonlyMap<DamageTarget, Record<string, number>>): LowestStats {
  const targets = [...statsByTarget.keys()];
  const names = [...new Set(targets.flatMap((target) => Object.keys(statsByTarget.get(target) ?? {})))];
  const valueOf = (target: DamageTarget, name: string) => statsByTarget.get(target)?.[name] ?? 0;
  const lowestBy: Record<string, DamageTarget[]> = {};
  for (const name of names) {
    const lowest = Math.min(...targets.map((target) => valueOf(target, name)));
    lowestBy[name] = targets.filter((target) => valueOf(target, name) <= lowest + SAME_VALUE_EPSILON);
  }
  const score = (target: DamageTarget) => names.filter((name) => lowestBy[name].includes(target)).length;
  const sum = (target: DamageTarget) => names.reduce((total, name) => total + valueOf(target, name), 0);
  const target = targets.reduce((best, candidate) => {
    const difference = score(candidate) - score(best);
    if (difference !== 0) return difference > 0 ? candidate : best;
    return sum(candidate) < sum(best) - SAME_VALUE_EPSILON ? candidate : best;
  });
  return { target, lowestBy };
}

/** 대상마다의 입력값으로 값을 계산해 가장 낮은 대상을 고른다 */
export function gearBaseTarget(
  valuesFor: (target: DamageTarget) => CalcValues,
  tables: StatTables,
  inputs: DamageInputs,
): LowestStats {
  return lowestStatsTarget(
    new Map(GEAR_TARGETS.map((target) => [target, targetBattleStats(valuesFor(target), tables, target, inputs)])),
  );
}

/** 아티팩트 배치 글 키 (칸 수 0 은 뺀다) */
export function artifactKey(artifact: Record<string, number>): string {
  return Object.entries(artifact)
    .filter(([, count]) => count > 0)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([chance, count]) => `${chance}:${count}`)
    .join(',');
}

/** 두 아티팩트 배치가 같은가 */
export function sameArtifact(left: Record<string, number>, right: Record<string, number>): boolean {
  return artifactKey(left) === artifactKey(right);
}
