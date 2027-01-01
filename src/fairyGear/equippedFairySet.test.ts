import { describe, expect, it } from 'vitest';
import '@/i18n';
import type { CalcValues } from '@/calc/types';
import { chancesFromLines } from '@/calc/sources/masteryRuneBuff/chances';
import { attackStats } from '@/dpm/attackStats';
import { criticalStatsOf } from '@/fairyGear/criticalStats';
import { equippedSetStage, equippedSetSuperChances } from '@/fairyGear/equippedFairySet';
import { damageInputsOf } from '@/masteryOptimizer/optimizerInputs';
import { loadTestTables } from '@/test/loadTestTables';

const tables = loadTestTables();
/** 바람 21번 65점, 22번 55점 */
const OWNED: CalcValues = { charName: '린', fairyGearOwned: '21:0;22:2' };
const WIND_1: CalcValues = { ...OWNED, fairyGearEquipped: '21' };
const WIND_2: CalcValues = { ...OWNED, fairyGearEquipped: '21,22' };

const superChance = (values: CalcValues) =>
  chancesFromLines(attackStats(values, tables, 'boss').lines, values, tables).superCritical;

describe('끼운 가호 세트의 슈퍼 치명타 확률', () => {
  it('바람 2단계 (80점) 부터 +5%', () => {
    expect(equippedSetStage(WIND_1, tables, 'Wind')).toBe(1);
    expect(equippedSetSuperChances(WIND_1, tables)).toEqual([]);
    expect(equippedSetSuperChances(WIND_2, tables)).toEqual([{ attribute: 'Wind', stage: 2, percent: 5 }]);
    expect(superChance(WIND_2) - superChance(OWNED)).toBeCloseTo(5, 9);
  });

  it('가호 추천의 기준 확률에는 지금 끼운 세트 몫이 안 들어간다', () => {
    const baseChance = (values: CalcValues) =>
      criticalStatsOf(values, tables, 'stageBoss', damageInputsOf(false)).superChance;
    expect(baseChance(WIND_2)).toBeCloseTo(baseChance(OWNED), 9);
  });
});
