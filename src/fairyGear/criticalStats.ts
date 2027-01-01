/** 입력값 → 가호 발동에 쓰는 행동 간격, 바람 세트 계산에 쓰는 슈퍼, 슈프림 치명타 (1슬롯 히어로, 지금 특성 기준) 와 불 세트로 꺼지는 체력 조건 효과의 손해 */
import { CONSTS } from '@/CONSTS';
import { chancesFromLines } from '@/calc/sources/masteryRuneBuff/chances';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { attackStats, lineValueSum } from '@/dpm/attackStats';
import { charSkillIntervalSeconds, jobSkillCooldowns, normalAttackSeconds } from '@/dpm/castRate';
import { charSkillHits } from '@/dpm/charSkillDamage';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';
import { equippedSetSuperChances } from '@/fairyGear/equippedFairySet';
import type { CriticalStats } from '@/fairyGear/fairySetEffect';
import { hpEffectLossLog } from '@/fairyGear/fireHpCap';

const { STATS, SUPREME } = CONSTS.dpm.SUPER_CRITICAL;
const { COOL_REDUCTION_STAT } = CONSTS.dpm.ACTIVE_COOL;
const { SWAP_CAST_SECONDS } = CONSTS.fairyGear.BATTLE;
const ONE_TARGET = 1;

export function criticalStatsOf(
  values: CalcValues,
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): CriticalStats {
  const { lines, read, hero } = attackStats(values, tables, CONSTS.dpm.TARGETS[target].UNIT);
  const chances = chancesFromLines(lines, values, tables);
  const normalSeconds = normalAttackSeconds(hero?.charId, chances.doubleAttack ?? 0);
  // 바람 세트 계산이 세트 몫을 따로 더하므로 지금 끼운 세트 몫은 뺀다
  const equippedSuperChance = equippedSetSuperChances(values, tables).reduce((sum, { percent }) => sum + percent, 0);
  return {
    superChance: (chances.superCritical ?? 0) - equippedSuperChance,
    superDamage: lineValueSum(lines, STATS.DAMAGE),
    supremeChance: read.sum(SUPREME.CHANCE),
    supremeDamage: lineValueSum(lines, SUPREME.DAMAGE),
    supremeOverToDamage: read.sum(SUPREME.OVER_TO_DAMAGE),
    hpEffectLossLog: hpEffectLossLog(values, tables, target, inputs),
    // 히어로가 없으면 행동 간격을 알 수 없어 모두 발동한 값으로 비교한다
    timing: hero && {
      castSeconds: SWAP_CAST_SECONDS[hero.charId] ?? SWAP_CAST_SECONDS.default,
      normalSeconds,
      charSeconds: charSkillIntervalSeconds(charSkillHits(values, tables, ONE_TARGET, 0).row, normalSeconds),
      jobCooldowns: jobSkillCooldowns(values, tables, read.sum(COOL_REDUCTION_STAT)),
    },
  };
}
