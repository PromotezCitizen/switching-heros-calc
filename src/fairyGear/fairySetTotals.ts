/** 가호 세트의 켜진 단계를 합친 값 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables } from '@/data/statTables';

const { TABLES, EFFECT_PREFIX } = CONSTS.fairyGear;

export type EffectValues = [number, number, number];
const NO_EFFECT: EffectValues = [0, 0, 0];

export interface SetTotals {
  /** 세트 효과 이름 (앞부분과 속성을 뺀 것) → 켜진 단계의 val1, val2, val3 을 칸별로 더한 값 */
  effects: Map<string, EffectValues>;
  /** 스탯 이름으로 적힌 효과: 단계 값의 합 (확률용) 과 단계마다 곱한 배수 (_per_ 용) */
  sums: Map<string, number>;
  multipliers: Map<string, number>;
}

/** % 증가 → 배수 */
export function gain(percent: number): number {
  return 1 + percent / CONSTS.dpm.PERCENT_DIVISOR;
}

export function effectOf(set: SetTotals | undefined, name: string): EffectValues {
  return set?.effects.get(name) ?? NO_EFFECT;
}

export function setTotals(tables: StatTables, attribute: string, stage: number): SetTotals {
  const totals: SetTotals = { effects: new Map(), sums: new Map(), multipliers: new Map() };
  const prefix = EFFECT_PREFIX + attribute;
  for (const row of tableRows(tables[TABLES.SET])) {
    if (row.attribute !== attribute || Number(row.grade) > stage) continue;
    const values: EffectValues = [Number(row.val1) || 0, Number(row.val2) || 0, Number(row.val3) || 0];
    if (row.statType.startsWith(prefix)) {
      const name = row.statType.slice(prefix.length);
      const before = effectOf(totals, name);
      totals.effects.set(name, [before[0] + values[0], before[1] + values[1], before[2] + values[2]]);
    } else {
      totals.sums.set(row.statType, (totals.sums.get(row.statType) ?? 0) + values[0]);
      totals.multipliers.set(row.statType, (totals.multipliers.get(row.statType) ?? 1) * gain(values[0]));
    }
  }
  return totals;
}
