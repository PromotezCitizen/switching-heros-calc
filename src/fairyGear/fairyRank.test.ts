import { describe, expect, it } from 'vitest';
import { fairyLayoutSets, layoutRank, ownedSetPoints, rankFairyLayouts } from '@/fairyGear/fairySetCompare';
import type { CriticalStats } from '@/fairyGear/fairySetEffect';
import { fairyGears, fairyLoadout, recommendFairyGear } from '@/fairyGear/recommendFairyGear';
import { loadTestTables } from '@/test/loadTestTables';

const tables = loadTestTables();
const CRITICAL: CriticalStats = {
  superChance: 185,
  superDamage: 30,
  supremeChance: 0,
  supremeDamage: 0,
  supremeOverToDamage: 0,
};
const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index);
/** 불 5, 물 5, 어둠 5, 바람 2 (등급은 섞음) */
const GEARS = fairyGears(
  tables,
  [...range(1, 10), ...range(21, 2), ...range(26, 5)].map((id, index) => ({ gearId: String(id), level: index % 6 })),
);
const EQUIPPED = [...range(1, 5), ...range(26, 5)].map(String);
const rank = (equipped: string[], gears = GEARS) => rankFairyLayouts(tables, gears, equipped, 'boss', CRITICAL);

describe('내 가호 순위', () => {
  it('1위는 추천 가호와 배율이 같고, 센 순서로 놓인다', () => {
    const ranking = rank(EQUIPPED);
    expect(ranking[0].log).toBeCloseTo(recommendFairyGear(tables, GEARS, EQUIPPED, 'boss', CRITICAL).log, 9);
    ranking.slice(1).forEach((layout, index) => expect(layout.log).toBeLessThanOrEqual(ranking[index].log + 1e-9));
  });

  it('지금 장착은 한 줄이고, 배율은 실제로 낀 가호 그대로다', () => {
    const equipped = rank(EQUIPPED).filter((layout) => layout.equipped);
    expect(equipped).toHaveLength(1);
    expect(equipped[0].sets.map(({ attribute, count }) => attribute + count)).toEqual(['Fire5', 'Dark5']);
    const gears = GEARS.filter((gear) => EQUIPPED.includes(gear.gearId));
    expect(equipped[0].log).toBeCloseTo(fairyLoadout(tables, gears, 'boss', CRITICAL).log, 9);
  });

  it('열린 단계가 모두 같은 배치는 한 줄이다', () => {
    const keys = rank(EQUIPPED).map(({ sets }) =>
      sets
        .filter(({ stage }) => stage > 0)
        .map(({ attribute, stage }) => attribute + stage)
        .join(),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('아무것도 안 끼웠으면 장착 없음 줄이 맨 아래다', () => {
    const ranking = rank([]);
    expect(ranking.at(-1)).toMatchObject({ equipped: true, sets: [], log: 0 });
    expect(layoutRank(ranking, ranking[0].log)).toBe(1);
    expect(layoutRank(ranking, 0)).toBe(ranking.length);
  });

  it('가호가 10개보다 적으면 있는 것만으로 순위를 낸다', () => {
    const few = GEARS.slice(0, 3);
    expect(rank([], few)[0].sets).toMatchObject([{ attribute: 'Fire', count: 3 }]);
  });
});

describe('직접 넣은 배치 (내 가호)', () => {
  it('세트 포인트가 높은 것부터 끼우고, 가진 개수를 넘지 않는다', () => {
    const owned = ownedSetPoints(GEARS);
    const sets = fairyLayoutSets(tables, { Fire: 2, Wind: 5 }, 'boss', CRITICAL, owned);
    const of = (attribute: string) => sets.find((set) => set.attribute === attribute);
    expect(of('Fire')?.points).toBe(owned.Fire[0] + owned.Fire[1]);
    expect(of('Wind')).toMatchObject({ count: 2, points: owned.Wind[0] + owned.Wind[1] });
  });
});
