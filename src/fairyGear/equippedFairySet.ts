/** 지금 끼운 가호로 열린 세트 단계와, 세트가 늘 주는 슈퍼 치명타 확률 */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { fairySetStage, type FairyAttribute } from '@/fairyGear/fairySetEffect';
import { setTotals } from '@/fairyGear/fairySetTotals';
import { fairyGears } from '@/fairyGear/recommendFairyGear';
import {
  EQUIPPED_FAIRY_GEAR_FIELD,
  OWNED_FAIRY_GEAR_FIELD,
  parseEquippedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

const { ATTRIBUTES, STATS, TABLES } = CONSTS.fairyGear;

/** 끼운 가호의 세트 포인트 합으로 열린 단계 (0 = 없음) */
export function equippedSetStage(values: CalcValues, tables: StatTables, attribute: FairyAttribute): number {
  const equippedIds = parseEquippedFairyGear(values[EQUIPPED_FAIRY_GEAR_FIELD]);
  if (equippedIds.length === 0 || !tables[TABLES.GEAR] || !tables[TABLES.SET]) return 0;
  const points = fairyGears(tables, parseOwnedFairyGear(values[OWNED_FAIRY_GEAR_FIELD] ?? ''))
    .filter((gear) => gear.attribute === attribute && equippedIds.includes(gear.gearId))
    .reduce((sum, gear) => sum + gear.setPoint, 0);
  return fairySetStage(tables, attribute, points);
}

export interface SetSuperChance {
  attribute: FairyAttribute;
  stage: number;
  /** 슈퍼 치명타 확률 % */
  percent: number;
}

/** 끼운 세트 중 슈퍼 치명타 확률을 주는 것 (바람 2단계부터) */
export function equippedSetSuperChances(values: CalcValues, tables: StatTables): SetSuperChance[] {
  return ATTRIBUTES.flatMap((attribute) => {
    const stage = equippedSetStage(values, tables, attribute);
    const percent = stage > 0 ? (setTotals(tables, attribute, stage).sums.get(STATS.SUPER_CHANCE) ?? 0) : 0;
    return percent > 0 ? [{ attribute, stage, percent }] : [];
  });
}
