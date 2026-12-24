import { describe, expect, it } from 'vitest';
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import type { Allocation } from '@/masteryOptimizer/rules';
import { loadTestTables } from '@/test/loadTestTables';
import { makeScreenAllocation } from '@/uniqueOptimizer/screenAllocation';

const traits = masteryTraits(loadTestTables().Mastery);
/** 문턱 얼티밋이 아닌 얼티밋의 가짜 대미지 (log10): 분노의 개방 91배, 강화의 의지 81배, 특화 기술 61배 */
const GAINS: Record<string, number> = { 3010: Math.log10(91), 2011: Math.log10(81), 2001: Math.log10(61) };
const evaluate = (allocation: Allocation) =>
  Object.entries(GAINS).reduce((sum, [rNo, gain]) => sum + (allocation[rNo] ? gain : 0), 0);
/** 묶음마다 18단계 하나가 최대 (얼티밋 조건), 켜진 얼티밋은 콤보 광폭 3013 (150% 초과 121배) 과 분노의 개방 3010 */
const allocation: Allocation = { 116: 5000, 216: 5000, 316: 5000, 3013: 1, 3010: 1 };
const screen = makeScreenAllocation({ traits, allocation, evaluate, userLevel: 200000, ignored: new Set() });

describe('유니크 옵션 선별에 쓰는 특성 배분', () => {
  it('확률이 문턱을 넘으면 문턱 얼티밋을 그대로 둔다', () => {
    expect(screen({ skillCombo: 162 })).toBe(allocation);
  });

  it('확률이 문턱을 못 넘으면 (같아도) 다음으로 센 얼티밋으로 바꾸고, 켜는 수는 그대로다', () => {
    const { 3013: _removed, ...rest } = allocation;
    expect(screen({ skillCombo: 150 })).toEqual({ ...rest, 2011: 1 });
  });

  it('안 찍은 문턱 얼티밋도 확률이 넘는 배치에서는 약한 얼티밋 대신 켠다', () => {
    const without: Allocation = { 116: 5000, 216: 5000, 316: 5000, 3010: 1, 2001: 1 };
    const next = makeScreenAllocation({ traits, allocation: without, evaluate, userLevel: 200000, ignored: new Set() });
    expect(next({ smite: 160 })).toEqual({ 116: 5000, 216: 5000, 316: 5000, 3010: 1, 3017: 1 });
  });
});
