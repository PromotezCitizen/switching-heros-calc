import { describe, expect, it } from 'vitest';
import type { MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';
import { cheaperAllocation, recommendAllocation } from '@/masteryOptimizer/recommend';
import { usedPoints, validateAllocation, type Allocation } from '@/masteryOptimizer/rules';

const USER_LEVEL = 1000;

function trait(
  rNo: string,
  step: number,
  maxLevel: number,
  needPoint = 1,
  extra: Partial<MasteryTrait> = {},
): MasteryTrait {
  return {
    rNo,
    group: 'Stat',
    ultimate: false,
    step,
    unlockLevel: 1,
    maxLevel,
    needPoint,
    statName: `stat${rNo}`,
    statValue: 1,
    statUpValue: 1,
    desc: '',
    ...extra,
  };
}

/** 효과가 줄어드는 (오목) 가짜 효율: Σ 가중치 × log(1 + 레벨) */
function concave(weights: Record<string, number>) {
  return (allocation: Allocation): number =>
    Object.entries(weights).reduce((sum, [rNo, weight]) => sum + weight * Math.log(1 + (allocation[rNo] ?? 0)), 0);
}

/** 규칙 안의 모든 배분을 훑어 가장 높은 효율 (작은 표 전수 계산) */
function bruteForce(traits: MasteryTrait[], evaluate: (allocation: Allocation) => number, total: number): number {
  let best = -Infinity;
  const walk = (index: number, allocation: Allocation): void => {
    if (index === traits.length) {
      if (validateAllocation(traits, allocation, USER_LEVEL, total).length === 0)
        best = Math.max(best, evaluate(allocation));
      return;
    }
    for (let level = 0; level <= traits[index].maxLevel; level += 1)
      walk(index + 1, level > 0 ? { ...allocation, [traits[index].rNo]: level } : allocation);
  };
  walk(0, {});
  return best;
}

describe('추천 배분 탐색', () => {
  const traits = [trait('1', 1, 6), trait('2', 1, 6), trait('3', 1, 6), trait('4', 1, 6)];
  const evaluate = concave({ '1': 5, '2': 3, '3': 2, '4': 0.5 });

  it('작은 표 전수 계산과 같은 답 (필요 포인트 모두 1)', () => {
    const total = 10;
    const result = recommendAllocation(
      traits,
      { '4': 6, '3': 4 },
      { evaluate, userLevel: USER_LEVEL, totalPoints: total, blockSizes: [4, 2, 1] },
    );
    expect(result.efficiency).toBeCloseTo(bruteForce(traits, evaluate, total), 10);
    expect(result.efficiency).toBeGreaterThan(result.baseEfficiency);
  });

  it('예산과 규칙을 지킨다', () => {
    const result = recommendAllocation(
      traits,
      { '4': 6, '3': 4 },
      { evaluate, userLevel: USER_LEVEL, totalPoints: 10, blockSizes: [4, 2, 1] },
    );
    expect(usedPoints(traits, result.allocation)).toBeLessThanOrEqual(10);
    expect(validateAllocation(traits, result.allocation, USER_LEVEL, 10)).toEqual([]);
  });

  it('안 쓴 포인트도 쓴다', () => {
    const result = recommendAllocation(
      traits,
      { '1': 1 },
      { evaluate, userLevel: USER_LEVEL, totalPoints: 6, blockSizes: [2, 1] },
    );
    expect(usedPoints(traits, result.allocation)).toBe(6);
  });

  it('이미 최선이면 그대로 둔다', () => {
    const best = recommendAllocation(
      traits,
      {},
      { evaluate, userLevel: USER_LEVEL, totalPoints: 10, blockSizes: [4, 2, 1] },
    ).allocation;
    const again = recommendAllocation(traits, best, {
      evaluate,
      userLevel: USER_LEVEL,
      totalPoints: 10,
      blockSizes: [4, 2, 1],
    });
    expect(again.allocation).toEqual(best);
    expect(again.efficiency).toBeCloseTo(again.baseEfficiency, 12);
  });

  it('필요 포인트가 다른 특성이 섞여도 지금보다 나빠지지 않고 규칙을 지킨다', () => {
    const mixed = [trait('1', 1, 6, 2), trait('2', 1, 6, 1), trait('3', 1, 6, 3)];
    const mixedEvaluate = concave({ '1': 4, '2': 1, '3': 6 });
    const start = { '2': 6 };
    const result = recommendAllocation(mixed, start, {
      evaluate: mixedEvaluate,
      userLevel: USER_LEVEL,
      totalPoints: 12,
      blockSizes: [3, 1],
    });
    expect(result.efficiency).toBeGreaterThanOrEqual(result.baseEfficiency);
    expect(validateAllocation(mixed, result.allocation, USER_LEVEL, 12)).toEqual([]);
  });

  it('앞 단계를 채워야 열리는 특성은 열려 있을 때만 후보가 된다', () => {
    const chain = [trait('1', 1, 2), trait('2', 2, 6)];
    const chainEvaluate = concave({ '1': 0.1, '2': 10 });
    const locked = recommendAllocation(
      chain,
      {},
      { evaluate: chainEvaluate, userLevel: USER_LEVEL, totalPoints: 8, blockSizes: [2, 1] },
    );
    expect(validateAllocation(chain, locked.allocation, USER_LEVEL, 8)).toEqual([]);
    // 1번이 최대 (2) 면 2번이 열려 있으니 남은 포인트를 2번에 넣는다
    const opened = recommendAllocation(
      chain,
      { '1': 2 },
      { evaluate: chainEvaluate, userLevel: USER_LEVEL, totalPoints: 8, blockSizes: [2, 1] },
    );
    expect(opened.allocation['2']).toBe(6);
  });

  it('포인트당 손실이 작은 후보가 많아도, 비용을 댈 수 있는 후보 (한 번에 5 확보) 로 교환한다', () => {
    // 작은 특성 6개 (필요 포인트 1, 묶음 4 로는 4 밖에 못 빼서 5 짜리를 살 수 없음) 가 손실이 가장 작아 후보 상위를 채운다
    const cheap = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'].map((rNo) => trait(rNo, 1, 100, 1));
    // 최대 1 인 일반 특성은 찍은 뒤 빼지 않으므로 최대 2 로 둔다
    const swapTraits = [...cheap, trait('c', 1, 2, 5), trait('a', 1, 2, 5)];
    const swapEvaluate = (allocation: Allocation): number =>
      cheap.reduce((sum, item) => sum + 0.001 * Math.log(1 + (allocation[item.rNo] ?? 0)), 0) +
      2 * (allocation.c ?? 0) +
      3 * (allocation.a ?? 0);
    const start: Allocation = { b1: 4, b2: 4, b3: 4, b4: 4, b5: 4, b6: 4, c: 1 };
    const result = recommendAllocation(swapTraits, start, {
      evaluate: swapEvaluate,
      userLevel: USER_LEVEL,
      totalPoints: 29,
      blockSizes: [4, 2, 1],
    });
    expect(result.allocation.a).toBe(1);
    expect(result.allocation.c).toBeUndefined();
    expect(usedPoints(swapTraits, result.allocation)).toBeLessThanOrEqual(29);
    expect(validateAllocation(swapTraits, result.allocation, USER_LEVEL, 29)).toEqual([]);
  });

  it('확률 문턱: 하나씩 올려서는 효율이 안 오르는 같은 묶음의 특성 쌍 (확률을 올리는 특성 + 문턱 효과 특성) 은 동시에 올려 찾는다', () => {
    // a 가 3 레벨 이상이고 b 가 1 레벨 이상일 때만 +5 (확률 100% 미만은 효과 0). 나머지 포인트는 c 가 작게 번다
    const pair = [
      trait('a', 1, 6, 1, { statName: 'smiteAddPer' }),
      trait('b', 1, 6, 1, { statName: 'smiteToDmgUp1' }),
      trait('c', 1, 12, 1),
    ];
    const pairEvaluate = (allocation: Allocation): number =>
      0.01 * Math.log(1 + (allocation.c ?? 0)) + ((allocation.a ?? 0) >= 3 && (allocation.b ?? 0) >= 1 ? 5 : 0);
    const family = (item: MasteryTrait): string | null => (item.statName.startsWith('smite') ? 'smite' : null);
    const options = { evaluate: pairEvaluate, userLevel: USER_LEVEL, totalPoints: 12, blockSizes: [4, 2, 1] };

    // 쌍 이동이 없으면 하나씩 올려서는 안 오르니 못 찾는다
    const without = recommendAllocation(pair, { c: 12 }, options);
    expect(without.efficiency).toBeLessThan(1);

    const result = recommendAllocation(pair, { c: 12 }, { ...options, comboFamily: family });
    expect(result.efficiency).toBeGreaterThan(5);
    // 이어지는 일반 이동이 문턱 위로 남은 포인트를 정리한다 (a 3 레벨 · b 1 레벨 = 4 포인트, 나머지는 c)
    expect(result.allocation.a).toBe(3);
    expect(result.allocation.b).toBe(1);
    expect(usedPoints(pair, result.allocation)).toBeLessThanOrEqual(12);
    expect(validateAllocation(pair, result.allocation, USER_LEVEL, 12)).toEqual([]);
  });

  it('멈추라고 하면 그때까지의 최선을 돌려준다', () => {
    let calls = 0;
    const result = recommendAllocation(
      traits,
      { '4': 6 },
      { evaluate, userLevel: USER_LEVEL, totalPoints: 10, blockSizes: [4, 2, 1], shouldStop: () => (calls += 1) > 2 },
    );
    expect(result.stopped).toBe(true);
    expect(validateAllocation(traits, result.allocation, USER_LEVEL, 10)).toEqual([]);
  });
});

describe('고정 · 무시 규칙 (policy)', () => {
  const traits = [trait('1', 1, 6), trait('2', 1, 6), trait('3', 1, 6)];
  const evaluate = concave({ '1': 5, '2': 9, '3': 0.1 });

  it('무시 특성에는 넣지 않고, 고정 특성에서는 빼지 않는다', () => {
    const policy = { fixed: new Set(['3']), ignored: new Set(['2']) };
    const result = recommendAllocation(
      traits,
      { '3': 6 },
      { evaluate, userLevel: USER_LEVEL, totalPoints: 12, blockSizes: [4, 2, 1], policy },
    );
    expect(result.allocation).toEqual({ '1': 6, '3': 6 });
  });
});

describe('빠진 얼티밋 다시 켜 보기', () => {
  it('켜진 얼티밋보다 나은 얼티밋이 있으면 바꾼다', () => {
    const traits = [
      trait('g', 1, 1, 1),
      trait('u1', 1, 1, 5, { ultimate: true }),
      trait('u2', 1, 1, 5, { ultimate: true }),
    ];
    const evaluate = (allocation: Allocation) => (allocation.u1 ?? 0) * 1 + (allocation.u2 ?? 0) * 9;
    const result = recommendAllocation(
      traits,
      { g: 1, u1: 1 },
      { evaluate, userLevel: USER_LEVEL, totalPoints: 6, blockSizes: [1] },
    );
    expect(result.allocation).toEqual({ g: 1, u2: 1 });
  });
});

describe('확률 내리기 (stepDowns)', () => {
  // 확률 특성 c 가 최대 (10) 일 때만 얼티밋 u 가 3 을 주고, g 는 레벨마다 0.25 를 준다
  const traits = [trait('c', 1, 10, 1), trait('u', 1, 1, 5, { ultimate: true }), trait('g', 1, 20, 1)];
  const evaluate = (allocation: Allocation): number =>
    ((allocation.u ?? 0) > 0 && (allocation.c ?? 0) >= 10 ? 3 : 0) + (allocation.g ?? 0) * 0.25;
  const options = { evaluate, userLevel: USER_LEVEL, totalPoints: 15, blockSizes: [1] };
  const start = { c: 10, u: 1 };

  it('없으면 1레벨씩으로는 손해만 보여 그대로 둔다', () => {
    expect(recommendAllocation(traits, start, options).allocation).toEqual(start);
  });

  it('있으면 확률을 내리고 얼티밋을 끈 배분에서 다시 채워, 더 높으면 받는다', () => {
    const stepDowns = (allocation: Allocation) => ((allocation.c ?? 0) > 0 ? [{ key: 'c', allocation: {} }] : []);
    const result = recommendAllocation(traits, start, { ...options, stepDowns });
    expect(result.allocation).toEqual({ g: 15 });
    expect(result.efficiency).toBe(3.75);
  });

  it('다시 채운 배분이 더 낮으면 받지 않는다', () => {
    const stepDowns = () => [{ key: 'c', allocation: {} }];
    const weak = (allocation: Allocation): number =>
      ((allocation.u ?? 0) > 0 && (allocation.c ?? 0) >= 10 ? 9 : 0) + (allocation.g ?? 0) * 0.25;
    expect(recommendAllocation(traits, start, { ...options, evaluate: weak, stepDowns }).allocation).toEqual(start);
  });
});

describe('포인트 정리 (같은 값을 올리는 특성을 싼 쪽으로)', () => {
  // 싼 특성: 레벨당 1%, 10포인트. 비싼 특성: 레벨당 0.5%, 30포인트
  const cheap = trait('34', 1, 20, 10, { statName: 'chanceUp' });
  const pricey = trait('209', 1, 20, 30, { statName: 'chanceUpOther', statValue: 0.5, statUpValue: 0.5 });
  const other = trait('1', 1, 20, 10);
  const traits = [cheap, pricey, other];
  const groupOf = (target: MasteryTrait) => (target.statName.startsWith('chanceUp') ? 'chance' : null);
  /** 확률 10% 계단마다만 오르는 가짜 효율 */
  const evaluate = (allocation: Allocation): number =>
    Math.floor(((allocation['34'] ?? 0) + (allocation['209'] ?? 0) * 0.5) / 10) + (allocation['1'] ?? 0) * 0.01;
  const options = { groupOf, evaluate, userLevel: USER_LEVEL, totalPoints: 1000 };

  it('싼 특성이 남아 있으면 비싼 특성을 내리고 싼 특성을 채운다 (효율은 그대로, 포인트는 줄어든다)', () => {
    const start = { '34': 18, '209': 8, '1': 3 };
    const result = cheaperAllocation(traits, start, options);
    expect(result?.allocation).toEqual({ '34': 20, '209': 4, '1': 3 });
    expect(result?.efficiency).toBe(evaluate(start));
    expect(usedPoints(traits, start) - usedPoints(traits, result?.allocation ?? {})).toBe(100);
  });

  it('싼 특성이 이미 최대면 바꾸지 않는다', () => {
    expect(cheaperAllocation(traits, { '34': 20, '209': 8 }, options)).toBeNull();
  });

  it('묶음이 다른 특성과는 바꾸지 않는다', () => {
    expect(cheaperAllocation(traits, { '1': 5, '209': 8, '34': 20 }, options)).toBeNull();
  });

  it('확률 바닥 검사가 막으면 바꾸지 않는다', () => {
    expect(cheaperAllocation(traits, { '34': 18, '209': 8 }, { ...options, chanceGuard: () => false })).toBeNull();
  });
});

describe('마지막 단계의 5000 특성 줄', () => {
  const opener = trait('1', 1, 6);
  const first = trait('116', 2, 5000);
  const second = trait('118', 2, 5000);
  const traits = [opener, first, second];
  /** 둘째 특성의 값이 더 큰 가짜 효율 */
  const evaluate = (allocation: Allocation): number =>
    (allocation['1'] ?? 0) * 0.001 + (allocation['116'] ?? 0) * 0.01 + (allocation['118'] ?? 0) * 0.02;
  const search = (start: Allocation, totalPoints: number) =>
    recommendAllocation(traits, start, { evaluate, userLevel: USER_LEVEL, totalPoints }).allocation;

  it('하나가 찍혀 있으면 포인트가 남아도 같은 줄의 다른 특성에 넣지 않는다', () => {
    expect(search({ '1': 6, '116': 5000 }, 9000)).toEqual({ '1': 6, '116': 5000 });
  });

  it('최대까지 찍을 포인트가 안 되면 넣지 않는다 (중간 레벨을 만들지 않는다)', () => {
    expect(search({ '1': 6 }, 4000)).toEqual({ '1': 6 });
  });

  it('포인트가 되면 값이 큰 쪽 하나만 최대로 찍는다', () => {
    expect(search({ '1': 6 }, 9000)).toEqual({ '1': 6, '118': 5000 });
  });
});
