/** 입력값 → 바람 세트 계산에 쓰는 슈퍼, 슈프림 치명타 (1슬롯 히어로, 지금 특성 기준) */
import { CONSTS } from '@/CONSTS';
import { chancesFromLines } from '@/calc/sources/masteryRuneBuff/chances';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { attackStats, lineValueSum } from '@/dpm/attackStats';
import type { CriticalStats, MonsterUnit } from '@/fairyGear/fairySetEffect';

const { STATS, SUPREME } = CONSTS.dpm.SUPER_CRITICAL;

export function criticalStatsOf(values: CalcValues, tables: StatTables, unit: MonsterUnit): CriticalStats {
  const { lines, read } = attackStats(values, tables, unit);
  return {
    superChance: chancesFromLines(lines, values, tables).superCritical ?? 0,
    superDamage: lineValueSum(lines, STATS.DAMAGE),
    supremeChance: read.sum(SUPREME.CHANCE),
    supremeDamage: lineValueSum(lines, SUPREME.DAMAGE),
    supremeOverToDamage: read.sum(SUPREME.OVER_TO_DAMAGE),
  };
}
