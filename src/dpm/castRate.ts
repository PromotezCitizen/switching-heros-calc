/**
 * 분당 대미지에 쓰는 시간 (게임초): 풀공속 평타 간격, 전용 스킬 발동 간격, 액티브 직업 스킬 시전 간격.
 * 평타 간격 = 공격 애니메이션 길이 / (0.02 × 배속) 을 틱으로 올린 값 (attack-cycle.md 4절, 확정). 배속은 공격속도 상한 (350% = 3.5배),
 * 연타 확률이 100 이상이면 모든 공격이 연타 사이클 (배속 2배) 이다. 연타 공격도 "일반 공격 N번" 에 센다 (에이카 12217 실측 1.404초 일치).
 * 연타 확률이 100 미만이면 연타 사이클은 넣지 않는다 (확률 100 미만은 0 규칙)
 */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import { SKILL_EQUIP_SLOT_NUMBERS, skillEquipField, skillLevel, skillRows } from '@/calc/sources/skill/skill';
import type { StatTables, TableRow } from '@/data/statTables';

const {
  TICK_SECONDS,
  ATTACK_SPEED_LIMIT,
  DOUBLE_ATTACK_SPEED_FACTOR,
  ATTACK_ANIMATION_SECONDS,
  CHAR_SKILL_TRIGGER_NORMAL_ATTACK,
  PERCENT_DIVISOR,
  PROBABILITY_MAX,
  CARD_SET_TRIGGERS,
} = CONSTS.dpm;
/** 틱 올림 전에 부동소수 오차를 버리는 값 */
const TICK_EPSILON = 1e-9;

/** 풀공속 평타 한 번 (게임초). 연타 확률 doubleAttackChance (%) 가 100 이상이면 연타 사이클 */
export function normalAttackSeconds(charId: string | undefined, doubleAttackChance: number): number {
  const animation = ATTACK_ANIMATION_SECONDS[charId ?? ''] ?? ATTACK_ANIMATION_SECONDS.default;
  const speed =
    (ATTACK_SPEED_LIMIT / PERCENT_DIVISOR) * (doubleAttackChance >= PROBABILITY_MAX ? DOUBLE_ATTACK_SPEED_FACTOR : 1);
  const ticks = Math.ceil(animation / (TICK_SECONDS * speed) - TICK_EPSILON);
  return ticks * TICK_SECONDS;
}

/** 전용 스킬 발동 간격 (게임초): 평타 N번마다인 행만. 그 밖의 발동 조건이면 null */
export function charSkillIntervalSeconds(row: TableRow | undefined, normalSeconds: number): number | null {
  if (!row || row.buffDuration !== CHAR_SKILL_TRIGGER_NORMAL_ATTACK) return null;
  const count = Number(row.buffPer) || 0;
  return count > 0 ? count * normalSeconds : null;
}

/** 장착한 직업 스킬 (액티브, 버프) 마다의 쿨타임 (게임초): 표의 쿨타임 × (1 − skillCoolReduction / 100) */
export function jobSkillCooldowns(values: CalcValues, tables: StatTables, coolReductionPercent: number): number[] {
  const rows = skillRows(tables);
  const equipped = new Set(SKILL_EQUIP_SLOT_NUMBERS.map((slot) => values[skillEquipField(slot)]).filter(Boolean));
  const reduction = Math.min(Math.max(coolReductionPercent, 0), PERCENT_DIVISOR) / PERCENT_DIVISOR;
  return [...equipped].flatMap((skillId) => {
    const row = rows.find((candidate) => candidate.skillId === skillId);
    const seconds = (Number(row?.coolTime) || 0) * (1 - reduction);
    return row && skillLevel(values, skillId!) > 0 && seconds > 0 ? [seconds] : [];
  });
}

/**
 * 장착한 액티브 직업 스킬을 모두 쓸 때의 평균 시전 간격 (게임초, 어림): 스킬마다 쿨타임 × (1 − skillCoolReduction / 100),
 * 시전 빈도는 스킬마다 더한다. 쿨타임의 옵션, 문양 초와 게이지 속도 (0x42, 0x43) 는 넣지 않는다. 장착한 액티브가 없으면 null
 */
export function activeCastIntervalSeconds(
  values: CalcValues,
  tables: StatTables,
  coolReductionPercent: number,
): number | null {
  const rows = skillRows(tables);
  const equipped = new Set(SKILL_EQUIP_SLOT_NUMBERS.map((slot) => values[skillEquipField(slot)]).filter(Boolean));
  const reduction = Math.min(Math.max(coolReductionPercent, 0), PERCENT_DIVISOR) / PERCENT_DIVISOR;
  let castsPerSecond = 0;
  for (const skillId of equipped) {
    const row = rows.find((candidate) => candidate.skillId === skillId);
    if (!row || row.skillType !== CARD_SET_TRIGGERS.ACTIVE_SKILL_TYPE || skillLevel(values, skillId) <= 0) continue;
    const seconds = (Number(row.coolTime) || 0) * (1 - reduction);
    if (seconds > 0) castsPerSecond += 1 / seconds;
  }
  return castsPerSecond > 0 ? 1 / castsPerSecond : null;
}
