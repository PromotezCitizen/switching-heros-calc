/** 지금 끼운 가호로 불 세트가 열렸는지 (대미지 계산이 내 체력 조건을 정할 때 쓴다) */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { equippedSetStage } from '@/fairyGear/equippedFairySet';

const { HP_CAP_ATTRIBUTE } = CONSTS.fairyGear;

export function fireSetEquipped(values: CalcValues, tables: StatTables): boolean {
  return equippedSetStage(values, tables, HP_CAP_ATTRIBUTE) > 0;
}
