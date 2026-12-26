/** 지금 끼운 가호로 불 세트가 열렸는지 (대미지 계산이 내 체력 조건을 정할 때 쓴다) */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { fairySetStage } from '@/fairyGear/fairySetEffect';
import { fairyGears } from '@/fairyGear/recommendFairyGear';
import {
  EQUIPPED_FAIRY_GEAR_FIELD,
  OWNED_FAIRY_GEAR_FIELD,
  parseEquippedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

const { TABLES, HP_CAP_ATTRIBUTE } = CONSTS.fairyGear;

export function fireSetEquipped(values: CalcValues, tables: StatTables): boolean {
  const equippedIds = parseEquippedFairyGear(values[EQUIPPED_FAIRY_GEAR_FIELD]);
  if (equippedIds.length === 0 || !tables[TABLES.GEAR] || !tables[TABLES.SET]) return false;
  const points = fairyGears(tables, parseOwnedFairyGear(values[OWNED_FAIRY_GEAR_FIELD] ?? ''))
    .filter((gear) => gear.attribute === HP_CAP_ATTRIBUTE && equippedIds.includes(gear.gearId))
    .reduce((sum, gear) => sum + gear.setPoint, 0);
  return fairySetStage(tables, HP_CAP_ATTRIBUTE, points) > 0;
}
