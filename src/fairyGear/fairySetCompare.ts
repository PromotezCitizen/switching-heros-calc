/** 가호 세트 비교: 배치 (속성마다 끼운 개수) 의 속성별 단계와 배수 (log10), 가진 가호로 만들 수 있는 배치의 순위 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables } from '@/data/statTables';
import {
  fairySetLog,
  fairySetStage,
  type CriticalStats,
  type FairyAttribute,
  type MonsterUnit,
} from '@/fairyGear/fairySetEffect';
import { fairyLoadout, type FairyGear } from '@/fairyGear/recommendFairyGear';

const { ATTRIBUTES, GEARS_PER_ATTRIBUTE, SLOT_COUNT, TABLES } = CONSTS.fairyGear;
/** 이 차이 안이면 배율이 같다고 본다 (log10) */
const SAME_LOG = 1e-9;

/** 속성 → 끼운 개수 */
export type FairyCounts = Partial<Record<FairyAttribute, number>>;

export interface FairyLayoutSet {
  attribute: FairyAttribute;
  count: number;
  points: number;
  stage: number;
  log: number;
}

/** 속성마다 가진 가호의 세트 포인트 (높은 순서) */
export type OwnedPoints = Record<FairyAttribute, number[]>;

export function ownedSetPoints(gears: readonly FairyGear[]): OwnedPoints {
  return Object.fromEntries(
    ATTRIBUTES.map((attribute) => [
      attribute,
      gears
        .filter((gear) => gear.attribute === attribute)
        .map((gear) => gear.setPoint)
        .sort((left, right) => right - left),
    ]),
  ) as OwnedPoints;
}

/**
 * 속성 순서대로 (끼우지 않은 속성은 0단계). owned 를 주면 가진 가호 중 세트 포인트가 높은 것부터 끼우고, 없으면 모두 최고 등급으로 본다
 */
export function fairyLayoutSets(
  tables: StatTables,
  counts: FairyCounts,
  unit: MonsterUnit,
  critical: CriticalStats,
  owned?: OwnedPoints,
): FairyLayoutSet[] {
  const maxPoint = Math.max(...tableRows(tables[TABLES.GEAR]).map((row) => Number(row.setPoint)));
  return ATTRIBUTES.map((attribute) => {
    const gearPoints = owned?.[attribute] ?? Array<number>(GEARS_PER_ATTRIBUTE).fill(maxPoint);
    const count = Math.min(counts[attribute] ?? 0, gearPoints.length);
    const points = gearPoints.slice(0, count).reduce((sum, point) => sum + point, 0);
    const stage = fairySetStage(tables, attribute, points);
    return { attribute, count, points, stage, log: fairySetLog(tables, attribute, stage, unit, critical) };
  });
}

/** 순위의 한 줄 */
export interface RankedLayout {
  /** 끼운 속성만, 속성 순서 */
  sets: { attribute: FairyAttribute; count: number; stage: number }[];
  log: number;
  equipped: boolean;
}

interface RankCandidate extends RankedLayout {
  /** 지금 장착과 속성별 개수가 겹치는 수 */
  kept: number;
  points: number;
}

/**
 * 가진 가호로 칸을 모두 채운 배치를 센 순서로 놓는다. 속성마다 열린 단계가 모두 같은 배치는 한 줄로 합친다 (지금 장착, 그다음 덜 바꾸는 쪽을 남긴다).
 * 지금 장착도 한 줄로 들어간다 (아무것도 안 끼웠으면 sets 가 비어 있다)
 */
export function rankFairyLayouts(
  tables: StatTables,
  gears: FairyGear[],
  equippedIds: readonly string[],
  unit: MonsterUnit,
  critical: CriticalStats,
): RankedLayout[] {
  const owned = ownedSetPoints(gears);
  const equippedGears = gears.filter((gear) => equippedIds.includes(gear.gearId));
  const equippedCount = (attribute: FairyAttribute) =>
    equippedGears.filter((gear) => gear.attribute === attribute).length;
  /** 속성 → 개수 (0 부터) 마다의 세트 상태 */
  const setsByCount = ATTRIBUTES.map((attribute) =>
    [0, ...owned[attribute]].map((_, count) => {
      const [set] = fairyLayoutSets(tables, { [attribute]: count }, unit, critical, owned).filter(
        (candidate) => candidate.attribute === attribute,
      );
      return set;
    }),
  );
  const slots = Math.min(SLOT_COUNT, gears.length);
  const best = new Map<string, RankCandidate>();
  const add = (sets: FairyLayoutSet[], equipped: boolean) => {
    const key = sets.map((set) => set.stage).join();
    const candidate: RankCandidate = {
      sets: sets.filter((set) => set.count > 0).map(({ attribute, count, stage }) => ({ attribute, count, stage })),
      log: sets.reduce((sum, set) => sum + set.log, 0),
      equipped,
      kept: sets.reduce((sum, set) => sum + Math.min(set.count, equippedCount(set.attribute)), 0),
      points: sets.reduce((sum, set) => sum + set.points, 0),
    };
    const current = best.get(key);
    const better =
      !current ||
      (!current.equipped &&
        (candidate.kept !== current.kept ? candidate.kept > current.kept : candidate.points > current.points));
    if (better) best.set(key, candidate);
  };
  add(
    fairyLoadout(tables, equippedGears, unit, critical).attributes.map((pick) => ({
      ...pick,
      count: pick.gears.length,
    })),
    true,
  );
  const fill = (at: number, left: number, chosen: FairyLayoutSet[]) => {
    if (at === ATTRIBUTES.length) {
      if (left === 0) add(chosen, false);
      return;
    }
    for (const set of setsByCount[at]) if (set.count <= left) fill(at + 1, left - set.count, [...chosen, set]);
  };
  fill(0, slots, []);
  return [...best.values()]
    .sort((left, right) =>
      Math.abs(left.log - right.log) > SAME_LOG
        ? right.log - left.log
        : right.kept - left.kept || right.points - left.points,
    )
    .map(({ sets, log, equipped }) => ({ sets, log, equipped }));
}

/** 이 배율이 순위에서 몇 위인지 (1부터, 같은 배율이면 같은 순위) */
export function layoutRank(ranking: readonly RankedLayout[], log: number): number {
  return 1 + ranking.filter((layout) => layout.log > log + SAME_LOG).length;
}
