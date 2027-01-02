import { describe, expect, it } from 'vitest';
import '@/i18n';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import type { DamageInputs } from '@/dpm/targetDamage';
import { CONSTS } from '@/CONSTS';
import {
  allocationFromValues,
  evaluateOneCastEach,
  chancesOfAllocation,
  makeChanceGuard,
  makeJumpLevels,
  makeStepDowns,
  unreachableChanceTraits,
} from '@/masteryOptimizer/evaluate';
import { loadTestTables } from '@/test/loadTestTables';
import { importSave, pickDefault, type SaveFiles } from '@/usb/saveImport/importSave';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';

const tables = loadTestTables();
const traits = masteryTraits(tables.Mastery);
const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & { Default: Parameters<typeof pickDefault>[0] };
const imported = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);
const VALUES = { ...imported.values, [ACCOUNT_KEYS.vipLevel]: imported.accountValues[ACCOUNT_KEYS.vipLevel] };
const INPUTS: DamageInputs = {
  targetsPerSkill: 3,
  orbShardHits: { stage: 2, stageBoss: 5, awaken: 5, attributeHero: 5 },
  targetStatusCount: {},
};

describe('특성 추천 비교 값 (공격마다 한 번씩 대미지 합)', () => {
  const current = allocationFromValues(VALUES, traits);

  it('지금 배분이 빈 배분보다 크고, 계산이 된다', () => {
    for (const target of ['stage', 'awaken'] as const) {
      const now = evaluateOneCastEach(VALUES, traits, tables, current, target, INPUTS);
      expect(Number.isFinite(now), target).toBe(true);
      expect(evaluateOneCastEach(VALUES, traits, tables, {}, target, INPUTS), target).toBeLessThan(now);
    }
  });
});

describe('확률 바닥 검사 (makeChanceGuard)', () => {
  const current = allocationFromValues(VALUES, traits);
  const guard = makeChanceGuard(VALUES, traits, tables, 'stageBoss', INPUTS);

  it('확률 특성을 줄이지 않는 이동은 그대로 받는다', () => {
    expect(guard(current, current)).toBe(true);
  });

  it('확률 특성을 모두 0 으로 내려 100% 이상이던 확률이 떨어지면 받지 않는다', () => {
    const dropped = { ...current };
    for (const rNo of CONSTS.dpm.OPTIMIZER_RULES.CHANCE_FIRST) delete dropped[rNo];
    expect(guard(current, dropped)).toBe(false);
  });
});

describe('확률을 아래 기준까지 내린 배분 (makeStepDowns)', () => {
  const PROBABILITY_MAX = CONSTS.dpm.PROBABILITY_MAX;
  const { CHANCE_ULTIMATES } = CONSTS.masteryRuneBuff;
  const current = allocationFromValues(VALUES, traits);
  const chanceOf = (allocation: Record<string, number>, name: string) =>
    (chancesOfAllocation(VALUES, traits, tables, allocation, 'stageBoss', INPUTS) as Record<string, number>)[name] ?? 0;
  const stepDowns = makeStepDowns(VALUES, traits, tables, 'stageBoss', INPUTS, Infinity, Infinity);
  const lowered = stepDowns(current, () => true);
  const guard = makeChanceGuard(VALUES, traits, tables, 'stageBoss', INPUTS);

  it('100% 를 넘는 확률이 있으면 후보가 나오고, 내린 확률은 줄되 기준 (100% 이상) 은 지킨다', () => {
    expect(lowered.length).toBeGreaterThan(0);
    for (const candidate of lowered) {
      const before = chanceOf(current, candidate.chance);
      const after = chanceOf(candidate.allocation, candidate.chance);
      const label = `${candidate.chance} ${candidate.floor}`;
      expect(after, label).toBeLessThan(before);
      expect(after, label).toBeGreaterThanOrEqual(PROBABILITY_MAX);
      if (candidate.strict) expect(after, label).toBeGreaterThan(candidate.floor);
      else expect(after, label).toBeGreaterThanOrEqual(candidate.floor - 1e-6);
      expect(guard(current, candidate.allocation), label).toBe(true);
    }
  });

  it('내린 확률의 문턱 얼티밋은 꺼지고, 그 얼티밋이 켜져 있어도 100% 이상이면 확률 바닥 검사가 막지 않는다', () => {
    const candidate = lowered.find((entry) => entry.floor === PROBABILITY_MAX && chanceOf(current, entry.chance) > 150);
    expect(candidate).toBeDefined();
    if (!candidate) return;
    const ultimate = traits.find((trait) => {
      const rule = trait.ultimate ? CHANCE_ULTIMATES[trait.statName] : undefined;
      return rule?.chance === candidate.chance && rule.threshold === 150;
    });
    expect(ultimate).toBeDefined();
    if (!ultimate) return;
    expect(candidate.allocation[ultimate.rNo] ?? 0).toBe(0);
    const on = { [ultimate.rNo]: ultimate.maxLevel };
    expect(guard({ ...current, ...on }, { ...candidate.allocation, ...on })).toBe(true);
  });

  it('가장 가까운 계단으로 내린 후보만 다시 올리기를 막는다 (내린 배분은 통과, 지금 배분은 막힘)', () => {
    const capped = lowered.filter((candidate) => candidate.keeps);
    expect(capped.length).toBeGreaterThan(0);
    expect(new Set(capped.map((candidate) => candidate.chance)).size).toBe(capped.length);
    for (const candidate of capped) {
      expect(candidate.strict, candidate.key).toBe(false);
      expect(candidate.keeps?.(candidate.allocation), candidate.key).toBe(true);
      expect(candidate.keeps?.(current), candidate.key).toBe(false);
    }
  });

  it('뺄 수 있는 확률 특성이 없으면 후보가 없다', () => {
    expect(stepDowns(current, () => false)).toEqual([]);
  });
});

describe('확률 계단까지 올리는 레벨 수 (makeJumpLevels)', () => {
  const jump = makeJumpLevels(VALUES, traits, tables, 'stageBoss', INPUTS);
  it('확률 특성이 아니면 null', () => {
    const attack = traits.find((trait) => trait.rNo === '1')!;
    expect(jump({}, attack)).toBeNull();
  });
});

describe('100% 에 닿지 않는 확률 특성 (unreachableChanceTraits)', () => {
  it('매직 가드 쪽 (60 61 311) 은 최대로 찍어도 100% 에 못 닿아 빠지고, 연타 쪽은 남는다', () => {
    const candidates = new Set(CONSTS.dpm.OPTIMIZER_RULES.CHANCE_FIRST);
    const unreachable = unreachableChanceTraits(
      VALUES,
      traits,
      tables,
      'stageBoss',
      INPUTS,
      candidates,
      allocationFromValues(VALUES, traits),
    );
    for (const rNo of ['60', '61', '311']) expect(unreachable.has(rNo), rNo).toBe(true);
    for (const rNo of ['11', '12', '101']) expect(unreachable.has(rNo), rNo).toBe(false);
  });
});
