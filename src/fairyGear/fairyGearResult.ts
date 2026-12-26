/** 가호 추천의 계산 한 번과 저장 칸 (가호 추천 화면과 일괄 계산이 같이 쓴다) */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';
import { criticalStatsOf } from '@/fairyGear/criticalStats';
import { fairyGears, fairyLoadout, recommendFairyGear } from '@/fairyGear/recommendFairyGear';
import {
  EQUIPPED_FAIRY_GEAR_FIELD,
  OWNED_FAIRY_GEAR_FIELD,
  parseEquippedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

/** 마지막 추천 결과를 저장하는 칸의 앞부분. 대상마다 따로: `<앞부분>.<대상>` */
const RESULT_KEY = 'optimizer.fairyGearResult';

/** 저장하는 결과: 끼울 가호 번호 (속성 순서), 지금 장착과 추천의 세트 효율 (log10) */
export interface StoredFairyGearResult {
  gearIds: string[];
  before: number;
  after: number;
}

export function fairyGearResultKey(target: DamageTarget): string {
  return `${RESULT_KEY}.${target}`;
}

/** 저장된 글을 결과로 읽는다 (없거나 모양이 다르면 null) */
export function parseFairyGearResult(text: string | undefined): StoredFairyGearResult | null {
  if (!text) return null;
  try {
    const { gearIds, before, after } = JSON.parse(text) as Partial<StoredFairyGearResult>;
    if (!Array.isArray(gearIds) || typeof before !== 'number' || typeof after !== 'number') return null;
    return { gearIds, before, after };
  } catch {
    return null;
  }
}

/** 대상 하나의 가호 추천. 보유 가호가 없으면 null */
export function runFairyGearRecommendation(
  calcValues: CalcValues,
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): StoredFairyGearResult | null {
  const gears = fairyGears(tables, parseOwnedFairyGear(calcValues[OWNED_FAIRY_GEAR_FIELD] ?? ''));
  if (gears.length === 0) return null;
  const unit = CONSTS.dpm.TARGETS[target].UNIT;
  const critical = criticalStatsOf(calcValues, tables, target, inputs);
  const equippedIds = parseEquippedFairyGear(calcValues[EQUIPPED_FAIRY_GEAR_FIELD]);
  const equipped = gears.filter((gear) => equippedIds.includes(gear.gearId));
  const best = recommendFairyGear(tables, gears, equippedIds, unit, critical);
  return {
    gearIds: best.attributes.flatMap((pick) => pick.gears.map((gear) => gear.gearId)),
    before: fairyLoadout(tables, equipped, unit, critical).log,
    after: best.log,
  };
}
