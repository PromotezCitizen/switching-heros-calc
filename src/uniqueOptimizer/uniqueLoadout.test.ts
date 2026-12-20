import { describe, expect, it } from 'vitest';
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import { loadTestTables } from '@/test/loadTestTables';
import {
  applyLoadout,
  artifactAssignment,
  artifactFeasible,
  baseValues,
  currentLoadout,
  inheritChoices,
  uniqueResources,
} from '@/uniqueOptimizer/uniqueLoadout';

const tables = loadTestTables();
const TEN_TWO_SLOT_ITEMS = Array.from({ length: 10 }, () => 2);

/** 장비 10개 (장비 레벨 1968, 2칸: 관통 + 무자비), 보관소 레벨 6 (칸 3개 열림) */
function accountValues(): CalcValues {
  return {
    [CONSTS.usb.ALCHEMY_UNIQUE_SLOTS_FIELD]: JSON.stringify(
      Array.from({ length: 10 }, () => ({
        level: 1968,
        slots: [
          { stat: 'spearAttack', value: 10.38 },
          { stat: 'smite', value: 10.38 },
        ],
      })),
    ),
    artifactTotalSpearAttack: '103.80',
    artifactTotalSmite: '103.80',
    libraryArchiveLevel: '6',
    inheritStat1: 'spearAttack',
    inheritValue1: '30',
    inheritGrade1: 'SSS',
    // 등급을 불러오지 않은 칸: 14.7 은 A (12 ~ 15) 와 S (14.4 ~ 18) 에 다 들어가 높은 S 로 짐작
    inheritStat2: 'switchingBoost',
    inheritValue2: '14.7',
    inheritStat3: '_per_attackDamage',
    inheritValue3: '150',
    inheritGrade3: 'SSS',
    // 닫힌 칸 (보관소 레벨 6 → 3칸) 은 고르지 않는다
    inheritStat4: 'smite',
    inheritValue4: '30',
    inheritGrade4: 'SSS',
  };
}

describe('유니크 옵션 자원', () => {
  const resources = uniqueResources(accountValues(), tables)!;

  it('아티팩트 칸 수와 칸 값 (평균 레벨 1968 가운데 10.3875), 열린 전승된 능력 칸과 등급', () => {
    expect(resources.itemSlotCounts).toEqual(TEN_TWO_SLOT_ITEMS);
    expect(resources.slotValue).toBeCloseTo(10.3875, 6);
    expect(resources.inheritSlots).toEqual([
      { index: 1, grade: 'SSS' },
      { index: 2, grade: 'S' },
      { index: 3, grade: 'SSS' },
    ]);
    expect(resources.inheritValues.SSS.spearAttack).toBe(30);
    expect(resources.inheritValues.S.switchingBoost).toBe(18);
    expect(inheritChoices(resources, 'SSS')).toEqual([
      'spearAttack',
      'switchingBoost',
      'smite',
      'skillCombo',
      'barrier',
    ]);
  });

  it('세이브를 불러오지 않았으면 (아티팩트 장비 정보 없음) null', () => {
    expect(uniqueResources({}, tables)).toBeNull();
  });

  it('지금 배치: 관통 10, 무자비 10 과 전승된 능력 3칸', () => {
    expect(currentLoadout(accountValues(), resources)).toEqual({
      artifact: { spearAttack: 10, smite: 10 },
      inherit: ['spearAttack', 'switchingBoost', '_per_attackDamage'],
    });
  });
});

describe('아티팩트 배치 가능 여부와 장비별 배정', () => {
  it('합이 전체 칸이고 확률 하나가 장비 수 (10) 이하, 후보 5종만', () => {
    expect(artifactFeasible({ spearAttack: 10, switchingBoost: 10 }, TEN_TWO_SLOT_ITEMS)).toBe(true);
    expect(artifactFeasible({ spearAttack: 11, switchingBoost: 9 }, TEN_TWO_SLOT_ITEMS)).toBe(false);
    expect(artifactFeasible({ spearAttack: 10, switchingBoost: 9 }, TEN_TWO_SLOT_ITEMS)).toBe(false);
    expect(artifactFeasible({ spearAttack: 10, _per_attackDamage: 10 }, TEN_TWO_SLOT_ITEMS)).toBe(false);
    // 연타, 슈퍼 치명타는 후보가 아니다
    expect(artifactFeasible({ spearAttack: 10, doubleAttack: 10 }, TEN_TWO_SLOT_ITEMS)).toBe(false);
    expect(artifactFeasible({ spearAttack: 10, superCritical: 10 }, TEN_TWO_SLOT_ITEMS)).toBe(false);
    expect(artifactFeasible({ spearAttack: 7, switchingBoost: 7, smite: 6 }, TEN_TWO_SLOT_ITEMS)).toBe(true);
  });

  it('장비마다 칸 수만큼, 장비 안에서는 서로 다른 확률', () => {
    const counts = [2, 2, 1, 2, 0];
    const assigned = artifactAssignment({ spearAttack: 4, switchingBoost: 2, smite: 1 }, counts)!;
    expect(assigned.map((stats) => stats.length)).toEqual(counts);
    for (const stats of assigned) expect(new Set(stats).size).toBe(stats.length);
    expect(assigned.flat().filter((stat) => stat === 'spearAttack')).toHaveLength(4);
    expect(artifactAssignment({ spearAttack: 5, switchingBoost: 2 }, counts)).toBeNull();
  });
});

describe('기본 입력값과 배치 넣기', () => {
  const values = accountValues();
  const resources = uniqueResources(values, tables)!;
  const base = baseValues(values, resources);

  it('기본: 아티팩트 확률 합계 0, 고를 수 있는 전승된 능력 칸은 빈칸, 닫힌 칸과 등급은 그대로', () => {
    expect(base.artifactTotalSpearAttack).toBe('0.00');
    expect(base.artifactTotalSmite).toBe('0.00');
    expect([base.inheritStat1, base.inheritValue1, base.inheritStat3]).toEqual(['', '', '']);
    expect(base.inheritGrade1).toBe('SSS');
    expect(base.inheritStat4).toBe('smite');
  });

  it('배치: 아티팩트는 칸 수 × 칸 값, 전승된 능력은 칸 등급의 최댓값', () => {
    const next = applyLoadout(base, resources, {
      artifact: { spearAttack: 10, switchingBoost: 10 },
      inherit: ['spearAttack', 'spearAttack', 'barrier'],
    });
    expect(next.artifactTotalSpearAttack).toBe('103.88');
    expect(next.artifactTotalSwitchingBoost).toBe('103.88');
    expect(next.artifactTotalSmite).toBe('0.00');
    expect([next.inheritStat1, next.inheritValue1]).toEqual(['spearAttack', '30']);
    expect([next.inheritStat2, next.inheritValue2]).toEqual(['spearAttack', '18']);
    expect([next.inheritStat3, next.inheritValue3]).toEqual(['barrier', '30']);
  });
});
