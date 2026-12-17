import { describe, expect, it } from 'vitest';
import masteryTable from '@public/data/tables/Mastery.json';
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import { monsterKindTraitIds } from '@/masteryOptimizer/monsterKindTraits';

describe('몬스터 종류에 따라 바꿔 찍는 특성', () => {
  const ids = monsterKindTraitIds(masteryTraits(masteryTable));

  it('일반, 보스, 히어로 몬스터 셋이 나란히 있는 특성만', () => {
    expect([...ids].sort((left, right) => Number(left) - Number(right))).toEqual([
      '48',
      '49',
      '50',
      '302',
      '303',
      '304',
      '3003',
      '3004',
      '3005',
      '3009',
      '3010',
      '3011',
      '3028',
      '3029',
      '3030',
      '3034',
      '3035',
      '3036',
      '3037',
      '3038',
      '3039',
    ]);
  });

  it('전투 특화 히어로 특성과 몬스터 회피, 학살자는 넣지 않는다', () => {
    for (const rNo of ['1012', '1015', '1033', '3031', '47', '51']) expect(ids.has(rNo)).toBe(false);
  });
});
