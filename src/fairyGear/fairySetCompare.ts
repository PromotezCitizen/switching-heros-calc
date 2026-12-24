/** 가호 세트 비교: 배치 (속성마다 끼운 개수) 의 속성별 단계와 배수 (log10). 가호는 모두 최고 등급으로 본다 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables } from '@/data/statTables';
import {
  fairySetLog,
  fairySetStage,
  type CriticalStats,
  type FairyAttribute,
  type MonsterUnit,
} from '@/fairyGear/fairySetEffect';

const { ATTRIBUTES, GEARS_PER_ATTRIBUTE, TABLES } = CONSTS.fairyGear;

/** 속성 → 끼운 개수 */
export type FairyCounts = Partial<Record<FairyAttribute, number>>;

export interface FairyLayoutSet {
  attribute: FairyAttribute;
  count: number;
  points: number;
  stage: number;
  log: number;
}

/** 속성 순서대로 (끼우지 않은 속성은 0단계) */
export function fairyLayoutSets(
  tables: StatTables,
  counts: FairyCounts,
  unit: MonsterUnit,
  critical: CriticalStats,
): FairyLayoutSet[] {
  const maxPoint = Math.max(...tableRows(tables[TABLES.GEAR]).map((row) => Number(row.setPoint)));
  return ATTRIBUTES.map((attribute) => {
    const count = Math.min(counts[attribute] ?? 0, GEARS_PER_ATTRIBUTE);
    const points = count * maxPoint;
    const stage = fairySetStage(tables, attribute, points);
    return { attribute, count, points, stage, log: fairySetLog(tables, attribute, stage, unit, critical) };
  });
}
