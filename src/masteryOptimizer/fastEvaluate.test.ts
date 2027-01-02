import { describe, expect, it } from 'vitest';
import '@/i18n';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import { createTabLineCache } from '@/calc/tabLineCache';
import { DAMAGE_TARGETS, type DamageInputs, type DamageTarget } from '@/dpm/targetDamage';
import { allocationFromValues, chancesOfAllocation, evaluateOneCastEach } from '@/masteryOptimizer/evaluate';
import { createFastEvaluator } from '@/masteryOptimizer/fastEvaluate';
import type { Allocation } from '@/masteryOptimizer/rules';
import { loadTestTables } from '@/test/loadTestTables';
import { importSave, pickDefault, type SaveFiles } from '@/usb/saveImport/importSave';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';

const tables = loadTestTables();
const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & { Default: Parameters<typeof pickDefault>[0] };
const imported = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);
const VALUES = { ...imported.values, [ACCOUNT_KEYS.vipLevel]: imported.accountValues[ACCOUNT_KEYS.vipLevel] };
const TRAITS = masteryTraits(tables.Mastery);
const ACCOUNT = allocationFromValues(VALUES, TRAITS);
const TARGETS: DamageTarget[] = ['stage', 'stageBoss', 'attributeHero'];
const RANDOM_ALLOCATIONS = 12;
const CHANGED_TRAITS = 40;
const DIGITS = 10;
/** 기존 평가를 배분마다 돌리는 시험의 제한 시간 (ms) */
const SLOW_TEST_MS = 60000;

/** 씨앗이 같으면 같은 수열을 내는 난수 (0 이상 1 미만) */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** 계정 배분에서 특성 CHANGED_TRAITS 개의 레벨을 0 ~ 최대 사이로 바꾼 배분들 */
function randomAllocations(): Allocation[] {
  const random = seededRandom(20270101);
  return Array.from({ length: RANDOM_ALLOCATIONS }, () => {
    const allocation: Allocation = { ...ACCOUNT };
    for (let count = 0; count < CHANGED_TRAITS; count += 1) {
      const trait = TRAITS[Math.floor(random() * TRAITS.length)];
      const level = Math.floor(random() * (trait.maxLevel + 1));
      if (level > 0) allocation[trait.rNo] = level;
      else delete allocation[trait.rNo];
    }
    return allocation;
  });
}

const ALLOCATIONS: Allocation[] = [{}, ACCOUNT, ...randomAllocations()];

describe.each([true, false])('빠른 평가 (자동 교체 %s)', (swap) => {
  const inputs: DamageInputs = { targetsPerSkill: 10, orbShardHits: {}, targetStatusCount: {}, swap };

  it.each(TARGETS)(
    '%s: 기존 평가와 값이 같고 더 빠르다',
    (target) => {
      const slowStart = performance.now();
      const expected = ALLOCATIONS.map((allocation) =>
        evaluateOneCastEach(VALUES, TRAITS, tables, allocation, target, inputs),
      );
      const slowMs = performance.now() - slowStart;

      const fast = createFastEvaluator(VALUES, TRAITS, tables, target, inputs);
      const fastStart = performance.now();
      const actual = ALLOCATIONS.map((allocation) => fast.evaluate(allocation));
      const fastMs = performance.now() - fastStart;

      expect(expected.some((value) => isFinite(value))).toBe(true);
      actual.forEach((value, index) => {
        if (isFinite(expected[index])) expect(value, `배분 ${index}`).toBeCloseTo(expected[index], DIGITS);
        else expect(value, `배분 ${index}`).toBe(expected[index]);
      });
      expect(fastMs).toBeLessThan(slowMs);

      // 같은 배분을 다시 물으면 기억해 둔 값을 준다
      expect(fast.evaluate(ALLOCATIONS[1])).toBe(actual[1]);
      expect(fast.memoHits()).toBe(1);
    },
    SLOW_TEST_MS,
  );

  it(
    '캐시 안에서 구한 확률도 같다',
    () => {
      const fast = createFastEvaluator(VALUES, TRAITS, tables, 'stageBoss', inputs);
      for (const allocation of ALLOCATIONS.slice(0, 6)) {
        const expected = chancesOfAllocation(VALUES, TRAITS, tables, allocation, 'stageBoss', inputs);
        const actual = fast.run(() => chancesOfAllocation(VALUES, TRAITS, tables, allocation, 'stageBoss', inputs));
        expect(actual).toEqual(expected);
      }
    },
    SLOW_TEST_MS,
  );
});

it(
  '캐시를 쓴 뒤에도 기존 평가 값은 그대로다',
  () => {
    const inputs: DamageInputs = { targetsPerSkill: 10, orbShardHits: {}, targetStatusCount: {}, swap: true };
    const before = evaluateOneCastEach(VALUES, TRAITS, tables, ACCOUNT, 'stage', inputs);
    const fast = createFastEvaluator(VALUES, TRAITS, tables, 'stage', inputs);
    ALLOCATIONS.slice(0, 4).forEach((allocation) => fast.evaluate(allocation));
    expect(evaluateOneCastEach(VALUES, TRAITS, tables, ACCOUNT, 'stage', inputs)).toBe(before);
  },
  SLOW_TEST_MS,
);

it(
  '입력 가짓수가 캐시 한도를 넘어도 값이 같다 (대상을 바꿔 가며 두 번씩)',
  () => {
    const inputs: DamageInputs = { targetsPerSkill: 10, orbShardHits: {}, targetStatusCount: {}, swap: true };
    const expected = DAMAGE_TARGETS.map((target) =>
      evaluateOneCastEach(VALUES, TRAITS, tables, ACCOUNT, target, inputs),
    );
    const scope = createTabLineCache(tables);
    const actual = scope.run(() =>
      [...DAMAGE_TARGETS, ...DAMAGE_TARGETS].map((target) =>
        evaluateOneCastEach(VALUES, TRAITS, tables, ACCOUNT, target, inputs),
      ),
    );
    expect(actual).toEqual([...expected, ...expected]);
  },
  SLOW_TEST_MS,
);

it('표가 다른 계산은 캐시를 거치지 않는다', () => {
  const inputs: DamageInputs = { targetsPerSkill: 10, orbShardHits: {}, targetStatusCount: {}, swap: false };
  const otherTables = { ...tables };
  const scope = createTabLineCache(tables);
  const expected = evaluateOneCastEach(VALUES, TRAITS, otherTables, ACCOUNT, 'stage', inputs);
  expect(scope.run(() => evaluateOneCastEach(VALUES, TRAITS, otherTables, ACCOUNT, 'stage', inputs))).toBe(expected);
});
