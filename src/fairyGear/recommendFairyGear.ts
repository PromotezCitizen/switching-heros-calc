/** 가진 가호 중 장착할 것을 고른다: 속성마다 몇 개씩 끼울지 정해, 세트 배수의 곱이 가장 큰 조합을 찾는다 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables, type TableRow } from '@/data/statTables';
import {
  fairySetLog,
  fairySetStage,
  type CriticalStats,
  type FairyAttribute,
  type MonsterUnit,
} from '@/fairyGear/fairySetEffect';
import type { OwnedFairyGear } from '@/usb/saveImport/fairyGearValues';

const { ATTRIBUTES, SLOT_COUNT, TABLES } = CONSTS.fairyGear;
/** 이 차이 안이면 효율이 같다고 본다 (log10) */
const SAME_LOG = 1e-9;

export interface FairyGear {
  gearId: string;
  attribute: string;
  grade: string;
  star: string;
  setPoint: number;
}

export interface FairyAttributePick {
  attribute: FairyAttribute;
  gears: FairyGear[];
  points: number;
  stage: number;
  /** 세트 배수 (log10) */
  log: number;
}

export interface FairyLoadout {
  /** 속성 순서대로 (끼운 것이 없는 속성도 들어 있다) */
  attributes: FairyAttributePick[];
  /** 세트 배수를 모두 곱한 값 (log10) */
  log: number;
}

/** 보유 가호 → 지금 등급, 성, 세트 포인트. 표에 없는 가호는 뺀다 */
export function fairyGears(tables: StatTables, owned: OwnedFairyGear[]): FairyGear[] {
  const rowsById = new Map<string, TableRow[]>();
  for (const row of tableRows(tables[TABLES.GEAR])) {
    rowsById.set(row.fairyBlessingId, [...(rowsById.get(row.fairyBlessingId) ?? []), row]);
  }
  return owned.flatMap(({ gearId, level }) => {
    const rows = rowsById.get(gearId);
    if (!rows) return [];
    const row = rows[Math.min(level, rows.length - 1)];
    return [{ gearId, attribute: row.attribute, grade: row.grade, star: row.star, setPoint: Number(row.setPoint) }];
  });
}

function pickOf(
  tables: StatTables,
  attribute: FairyAttribute,
  gears: FairyGear[],
  unit: MonsterUnit,
  critical: CriticalStats,
): FairyAttributePick {
  const points = gears.reduce((sum, gear) => sum + gear.setPoint, 0);
  const stage = fairySetStage(tables, attribute, points);
  return { attribute, gears, points, stage, log: fairySetLog(tables, attribute, stage, unit, critical) };
}

/** 정해진 가호를 끼웠을 때의 세트 상태 */
export function fairyLoadout(
  tables: StatTables,
  gears: FairyGear[],
  unit: MonsterUnit,
  critical: CriticalStats,
): FairyLoadout {
  const attributes = ATTRIBUTES.map((attribute) => {
    const own = gears.filter((gear) => gear.attribute === attribute);
    return pickOf(tables, attribute, own, unit, critical);
  });
  return { attributes, log: attributes.reduce((sum, pick) => sum + pick.log, 0) };
}

interface Score {
  log: number;
  /** 지금 장착한 것 중 그대로 두는 개수 */
  kept: number;
  points: number;
}

interface Candidate extends Score {
  picks: FairyAttributePick[];
}

/** 효율이 높은 쪽, 같으면 지금 장착을 덜 바꾸는 쪽, 그것도 같으면 세트 포인트가 많은 쪽 */
function isBetter(next: Score, current: Score | undefined): boolean {
  if (!current) return true;
  if (Math.abs(next.log - current.log) > SAME_LOG) return next.log > current.log;
  if (next.kept !== current.kept) return next.kept > current.kept;
  return next.points > current.points;
}

/** 가진 가호로 만들 수 있는 묶음 전부 (속성 하나는 5개뿐이라 많아야 32가지) */
function subsets(gears: FairyGear[]): FairyGear[][] {
  return gears.reduce<FairyGear[][]>((all, gear) => [...all, ...all.map((chosen) => [...chosen, gear])], [[]]);
}

export function recommendFairyGear(
  tables: StatTables,
  gears: FairyGear[],
  equippedIds: readonly string[],
  unit: MonsterUnit,
  critical: CriticalStats,
): FairyLoadout {
  const equipped = new Set(equippedIds);
  /** 쓴 칸 수 → 그 칸 수로 가장 좋은 조합 */
  let bySlots = new Map<number, Candidate>([[0, { picks: [], log: 0, kept: 0, points: 0 }]]);
  for (const attribute of ATTRIBUTES) {
    /** 이 속성에 끼운 개수 → 그 개수로 가장 좋은 묶음 */
    const byCount = new Map<number, Score & { pick: FairyAttributePick }>();
    for (const chosen of subsets(gears.filter((gear) => gear.attribute === attribute))) {
      const pick = pickOf(tables, attribute, chosen, unit, critical);
      const kept = chosen.filter((gear) => equipped.has(gear.gearId)).length;
      const scored = { pick, log: pick.log, kept, points: pick.points };
      if (isBetter(scored, byCount.get(chosen.length))) byCount.set(chosen.length, scored);
    }
    const next = new Map<number, Candidate>();
    for (const [used, candidate] of bySlots) {
      for (const [count, scored] of byCount) {
        const slots = used + count;
        if (slots > SLOT_COUNT) continue;
        const combined: Candidate = {
          picks: [...candidate.picks, scored.pick],
          log: candidate.log + scored.log,
          kept: candidate.kept + scored.kept,
          points: candidate.points + scored.points,
        };
        if (isBetter(combined, next.get(slots))) next.set(slots, combined);
      }
    }
    bySlots = next;
  }
  const best = [...bySlots.values()].reduce((current, next) => (isBetter(next, current) ? next : current));
  return { attributes: best.picks, log: best.log };
}
