import { describe, expect, it } from 'vitest';
import { fairySetLog, fairySetStage, type CriticalStats, type FairyAttribute } from '@/fairyGear/fairySetEffect';
import { fairyGears, fairyLoadout, recommendFairyGear, type FairyGear } from '@/fairyGear/recommendFairyGear';
import { loadTestTables } from '@/test/loadTestTables';
import {
  equippedFairyGearText,
  ownedFairyGearText,
  parseEquippedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

const tables = loadTestTables();
/** 슈퍼 치명타는 늘 터지고 확률 10 마다 늘어나는 몫은 없음 */
const NO_FIGURE: CriticalStats = {
  superChance: 100,
  superDamage: 0,
  supremeChance: 0,
  supremeDamage: 0,
  supremeOverToDamage: 0,
};
const WITH_FIGURE: CriticalStats = { ...NO_FIGURE, supremeChance: 100 };
/** 속성 5개 모두 최고 단계 (SSS 2성) */
const ALL_MAX = Array.from({ length: 30 }, (_, index) => ({ gearId: String(index + 1), level: 99 }));
/** 2026-12-24 저장의 보유 가호와 장착 */
const OWNED =
  '2:0;3:1;4:3;5:7;7:0;8:0;9:3;10:7;12:0;13:1;14:3;15:7;17:0;18:1;19:2;20:7;23:1;24:3;25:7;27:0;28:1;29:3;30:8';
const EQUIPPED = '2,7,27,3,8,28,4,30,10';

const multiplier = (log: number) => Math.pow(10, log);

describe('세트 배수', () => {
  it('포인트로 단계를 정한다', () => {
    const stages = [29, 30, 79, 80, 480, 500].map((points) => fairySetStage(tables, 'Wind', points));
    expect(stages).toEqual([0, 1, 1, 2, 7, 7]);
  });

  it.each<[FairyAttribute, number, number]>([
    ['Fire', 2, 7.25e8],
    ['Fire', 7, 1.896e59],
    ['Water', 2, 2.621e7],
    ['Water', 7, 6.679e52],
    ['Earth', 7, 5.443e52],
    ['Grass', 2, 2.92e7],
    ['Grass', 7, 3.948e52],
    ['Dark', 2, 1.371e7],
    ['Dark', 7, 6.793e52],
  ])('%s %i단계', (attribute, stage, expected) => {
    expect(multiplier(fairySetLog(tables, attribute, stage, 'boss', NO_FIGURE)) / expected).toBeCloseTo(1, 2);
  });

  it('땅의 일반 몬스터 데미지는 일반 몬스터에게만 붙는다', () => {
    const [normal, boss] = (['normal', 'boss'] as const).map((unit) =>
      fairySetLog(tables, 'Earth', 5, unit, NO_FIGURE),
    );
    expect(multiplier(normal - boss) / 29522).toBeCloseTo(1, 3);
  });

  it('피규어가 없으면 바람의 슈프림 몫은 0 이다', () => {
    const [stage2, stage4] = [2, 4].map((stage) => fairySetLog(tables, 'Wind', stage, 'boss', NO_FIGURE));
    expect(multiplier(stage2) / 5.415e7).toBeCloseTo(1, 2);
    expect(stage4).toBeCloseTo(stage2, 9);
  });

  it('피규어가 있으면 슈프림과 템페스트를 확률만큼 평균으로 넣는다', () => {
    expect(multiplier(fairySetLog(tables, 'Wind', 7, 'boss', WITH_FIGURE)) / 4.674e52).toBeCloseTo(1, 1);
    // 슈프림 50 + 5 %, 템페스트 50 %: 평균 0.45 + 0.55 × 10 × 283001 × 5.5, 세트가 없을 때 평균 5.5
    const half = fairySetLog(tables, 'Wind', 4, 'boss', { ...NO_FIGURE, supremeChance: 50 });
    const buffs = (47.8 * 11201) ** 2 * 23701;
    expect(multiplier(half) / ((buffs * (0.45 + 0.55 * 10 * 283001 * 5.5)) / 5.5)).toBeCloseTo(1, 6);
  });
});

describe('가호 고르기', () => {
  const countsAtMax = (critical: CriticalStats) =>
    recommendFairyGear(tables, fairyGears(tables, ALL_MAX), [], 'boss', critical).attributes.map(
      (pick) => pick.gears.length,
    );

  it('모두 최고 등급이면 2개씩 다섯 세트 (불, 물, 땅, 풀, 바람, 어둠 순서)', () => {
    expect(countsAtMax(WITH_FIGURE)).toEqual([2, 2, 2, 0, 2, 2]);
    expect(countsAtMax(NO_FIGURE)).toEqual([2, 2, 2, 2, 0, 2]);
  });

  it('조합을 하나씩 다 세어 본 최댓값과 같다', () => {
    // 속성마다 시작 등급이 높은 3개까지 (모두 세면 너무 많다)
    const gears = fairyGears(tables, parseOwnedFairyGear(OWNED)).filter((gear) => (Number(gear.gearId) - 1) % 5 < 3);
    const bestOf = (index: number, chosen: FairyGear[], unit: 'normal' | 'boss'): number => {
      if (index === gears.length || chosen.length === 10) return fairyLoadout(tables, chosen, unit, NO_FIGURE).log;
      return Math.max(bestOf(index + 1, [...chosen, gears[index]], unit), bestOf(index + 1, chosen, unit));
    };
    for (const unit of ['normal', 'boss'] as const) {
      expect(recommendFairyGear(tables, gears, [], unit, NO_FIGURE).log).toBeCloseTo(bestOf(0, [], unit), 9);
    }
  });

  it('저장의 보유 가호: 지금 장착보다 높고 10칸을 넘지 않는다', () => {
    const gears = fairyGears(tables, parseOwnedFairyGear(OWNED));
    const equippedIds = parseEquippedFairyGear(EQUIPPED);
    const equipped = gears.filter((gear) => equippedIds.includes(gear.gearId));
    const current = fairyLoadout(tables, equipped, 'boss', NO_FIGURE);
    expect(current.attributes.map((pick) => pick.points)).toEqual([91, 91, 0, 0, 0, 101]);
    const best = recommendFairyGear(tables, gears, equippedIds, 'boss', NO_FIGURE);
    expect(best.attributes.map((pick) => pick.stage)).toEqual([2, 2, 0, 2, 0, 1]);
    expect(best.attributes.flatMap((pick) => pick.gears)).toHaveLength(10);
    expect(best.log).toBeGreaterThan(current.log);
    // 단계가 같으면 지금 끼운 불 2, 3, 4번을 그대로 둔다 (5번이 포인트는 더 높다)
    expect(best.attributes[0].gears.map((gear) => gear.gearId)).toEqual(['2', '3', '4']);
  });
});

describe('저장 읽기', () => {
  const save = {
    fairyBlessingDataDic: {
      k: [7, 2],
      v: [
        { fairyBlessingId: 7, lv: 0 },
        { fairyBlessingId: 2, lv: 3 },
      ],
    },
    equipFairyBlessingDataDic: {
      k: [0, 1],
      v: [{ slotList: [{ fairyBlessingId: 2 }, { fairyBlessingId: 7 }] }, { slotList: [{ fairyBlessingId: 7 }] }],
    },
    fairyPresetDic: { k: [3], v: [1] },
  };

  it('보유와, 프리셋이 고른 장착 목록', () => {
    expect(ownedFairyGearText(save)).toBe('2:3;7:0');
    expect(equippedFairyGearText(save, 2)).toBe('2,7');
    expect(equippedFairyGearText(save, 3)).toBe('7');
  });

  it('가호가 없는 저장은 빈칸', () => {
    expect(ownedFairyGearText({})).toBe('');
    expect(equippedFairyGearText({}, 0)).toBe('');
    expect(parseOwnedFairyGear('')).toEqual([]);
  });
});

describe('켜져 있는 시간', () => {
  const timing = { castSeconds: 1.55, normalSeconds: 0.25, charSeconds: 5, jobCooldowns: [8, 10, 12, 14] };
  const logOf = (attribute: FairyAttribute, stage: number, change: Partial<typeof timing> = {}) =>
    fairySetLog(tables, attribute, stage, 'boss', { ...NO_FIGURE, timing: { ...timing, ...change } });
  const fullLog = (attribute: FairyAttribute, stage: number) =>
    fairySetLog(tables, attribute, stage, 'boss', NO_FIGURE);

  it.each<FairyAttribute>(['Fire', 'Water', 'Earth', 'Grass', 'Dark'])(
    '%s: 평균은 모두 켜진 값보다 작고, 같은 입력이면 같은 값이다',
    (attribute) => {
      const log = logOf(attribute, 7);
      expect(log).toBeLessThan(fullLog(attribute, 7));
      expect(log).toBeGreaterThan(0);
      expect(logOf(attribute, 7)).toBe(log);
    },
  );

  it('물 2단계: 성화는 확률과 지속 시간만큼만 쌓인다', () => {
    expect(logOf('Water', 2)).toBeLessThan(fullLog('Water', 2));
    expect(logOf('Water', 2, { normalSeconds: 0.02 })).toBeGreaterThan(logOf('Water', 2));
  });

  it('풀: 직업 스킬이 없으면 모든 스킬 데미지만 남는다', () => {
    expect(multiplier(logOf('Grass', 7, { jobCooldowns: [] })) / 9121).toBeCloseTo(1, 2);
    expect(logOf('Grass', 7)).toBeGreaterThan(logOf('Grass', 7, { jobCooldowns: [] }));
  });

  it('교체 스킬 시전이 길면 강림으로 켜진 신의 축복이 그만큼 지나간다', () => {
    expect(logOf('Water', 7, { castSeconds: 0 })).toBeGreaterThan(logOf('Water', 7, { castSeconds: 14 }));
  });
});
