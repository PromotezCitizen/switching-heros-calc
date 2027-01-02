/**
 * 대상 한 마리가 받는 분당 대미지 (consts PER_MINUTE): 전용 스킬 + 교체 스킬 (자동 교체를 켰을 때) 만 더한다.
 * 평타, 액티브, 버프 스킬 대미지는 합에 넣지 않는다 (평타 간격은 평타형 전용 스킬 간격과 발동 효과에만 쓴다).
 * 분당 횟수: 전용 스킬 = 60 / (평타 N번 × 풀공속 평타 간격), 교체 스킬 = 60 / 교체 간격, 자동 교체면 필드 시간 반.
 * 한 적중 = 대상 기준 최종 공격력 × 공격 종류 추가 곱 × (스킬이면 한 발 계수 × 적중 수) × 치명 · 관통 · 무자비 기대 배수.
 * 조건 효과는 최대 상태로 둔다: 대상 상태이상 수는 OPTIMIZER_RULES, 체력이 늘 100% 인 대상은 체력 70% 이상 배수,
 * 스테이지 보스는 남은 시간 50% 이하 줄, 데빌윙크는 늘 걸림. 불 가호 세트를 끼웠으면 내 체력 70% 이상 효과는 꺼짐. 큰 수라 대미지는 모두 log10
 */
import { CONSTS } from '@/CONSTS';
import { skillRuneValue } from '@/calc/sources/skill/skill';
import type { CalcValues } from '@/calc/types';
import type { StatTables, TableRow } from '@/data/statTables';
import { kindModifiers, type AttackKind } from '@/dpm/attackKind';
import { attackStats, lineValueSum, type AttackStats } from '@/dpm/attackStats';
import { charSkillHits, heroOptionMultiplier } from '@/dpm/charSkillDamage';
import { changeSkillHits } from '@/dpm/changeSkillHits';
import { changeSkillRow } from '@/dpm/charSkillCycle';
import { rosterAwakenField } from '@/calc/sources/hero/rosterFields';
import { chanceOf, expectedSmite, expectedSpear, expectedSuperCritical } from '@/dpm/hitMultipliers';
import { reachedTranscend } from '@/calc/sources/masteryRuneBuff/weaponTranscend';
import { chancesFromLines } from '@/calc/sources/masteryRuneBuff/chances';
import { activeCastIntervalSeconds, charSkillIntervalSeconds, normalAttackSeconds } from '@/dpm/castRate';
import { swapCycle } from '@/dpm/swapCycle';
import { fireSetEquipped } from '@/fairyGear/fireSetEquipped';

const {
  PERCENT_DIVISOR,
  TARGETS,
  BOSS_TIME_SHORT,
  UNCOUNTED_CONDITION_STATS,
  DAMAGE_TARGET_FIELD,
  TARGETS_PER_SKILL_FIELD,
  MY_HP_LOW_FIELD,
  SUPER_CRITICAL,
  SPEAR,
  SMITE,
  HP_CONDITION,
  CHANGE_SKILL,
  DEVIL_WINK,
  INFINITE_HP_TARGETS,
  OPTIMIZER_RULES,
  PER_MINUTE,
  CARD_SET_TRIGGERS,
  ACTIVE_COOL,
} = CONSTS.dpm;
/** 대미지는 대상 한 마리 기준: 적중 수를 셀 때 맞는 적 수 */
const ONE_TARGET = 1;

export type DamageTarget =
  | 'stage'
  | 'stageBoss'
  | 'awaken'
  | 'attributeHero'
  | 'nightmare'
  | 'pvp'
  | 'attributeNormal'
  | 'attributeBoss'
  | 'guildRaid'
  | 'globalRaidNormal'
  | 'globalRaidBoss'
  | 'globalRaidHero';
export const DAMAGE_TARGETS: DamageTarget[] = [
  'stage',
  'attributeNormal',
  'globalRaidNormal',
  'stageBoss',
  'awaken',
  'attributeBoss',
  'guildRaid',
  'globalRaidBoss',
  'attributeHero',
  'nightmare',
  'pvp',
  'globalRaidHero',
];

export interface DamageInputs {
  /** 스테이지에서 스킬 한 번에 맞는 적 수 (나머지 대상은 늘 1) */
  targetsPerSkill: number;
  /** 대상별 보주 파편이 맞는 수 (빈칸 = 0) */
  orbShardHits: Partial<Record<DamageTarget, number>>;
  /** 대상별 대상 상태이상 수 (빈칸 = 0, 무자비) */
  targetStatusCount: Partial<Record<DamageTarget, number>>;
  /** 자동 교체: 1슬롯 · 2슬롯 히어로가 번갈아 필드에 선다고 보고 두 히어로의 평균을 낸다 (`targetDamageWithSwap`, 비어 있으면 1슬롯만) */
  swap?: boolean;
}

export interface DamagePart {
  kind: AttackKind;
  skillId?: string;
  /** 교체 계산에서 이 몫을 내는 히어로 이름 (1슬롯만 계산하면 비어 있음) */
  hero?: string;
  /** 시전 1번 대미지 (log10, 조건 배수 포함, 대상 한 마리) */
  damagePerCastLog: number;
  /** 분당 시전 횟수 (자동 교체면 필드 시간 반을 넣은 값) */
  castsPerMinute: number;
  /** 분당 대미지 (log10) = damagePerCastLog + log10(castsPerMinute) */
  perMinuteLog: number;
}

export interface TargetDamage {
  target: DamageTarget;
  /** 분당 대미지 합 (log10, 전용 + 교체 스킬). 계산할 수 없으면 −Infinity */
  totalLog: number;
  parts: DamagePart[];
  /** 계산에 못 넣은 몫 (코드: 이유 + 대상 번호) */
  missing: string[];
}

/** log10(Σ 10^값) */
export function logSum(logs: number[]): number {
  const finite = logs.filter((log) => log > -Infinity);
  if (finite.length === 0) return -Infinity;
  const top = Math.max(...finite);
  return top + Math.log10(finite.reduce((sum, log) => sum + Math.pow(10, log - top), 0));
}

/** log10((1 − q) + q × 10^successLog): 확률 q 로 성공 배수가 붙는 기대값 */
function expectedLog(chance: number, successLog: number): number {
  if (chance <= 0) return 0;
  if (chance >= 1) return successLog;
  return logSum([Math.log10(1 - chance), Math.log10(chance) + successLog]);
}

/** 공격 종류 하나의 한 적중 log (스킬 계수 · 적중 수 제외): 최종 공격력 × 종류 추가 곱 × 치명 · 관통 · 무자비 */
function kindHitLog(stats: AttackStats, kind: AttackKind, statusCount: number): number {
  const { read } = stats;
  const modifiers = kindModifiers(stats, kind);
  const superCritical = expectedSuperCritical(
    {
      base: read.sum(SUPER_CRITICAL.STATS.BASE),
      add: read.sum(SUPER_CRITICAL.STATS.ADD),
      over: read.sum(SUPER_CRITICAL.STATS.OVER),
      damage: lineValueSum(stats.lines, SUPER_CRITICAL.STATS.DAMAGE),
      supremeChance: read.sum(SUPER_CRITICAL.SUPREME.CHANCE),
      supremeDamage: lineValueSum(stats.lines, SUPER_CRITICAL.SUPREME.DAMAGE),
      supremeOverToDamage: read.sum(SUPER_CRITICAL.SUPREME.OVER_TO_DAMAGE),
    },
    modifiers.criticalRate,
  );
  const critical = expectedLog(
    chanceOf(modifiers.criticalRate),
    modifiers.criticalMultiplierLog + Math.log10(superCritical),
  );
  const spear = expectedSpear(read.sum(SPEAR.STATS.BASE) + read.sum(SPEAR.STATS.ADD), read.sum(SPEAR.STATS.DAMAGE));
  const smite = expectedSmite(
    read.sum(SMITE.STATS.BASE) + read.sum(SMITE.STATS.ADD),
    read.sum(SMITE.STATS.DAMAGE),
    read.sum(SMITE.STATS.CC),
    statusCount,
  );
  return (
    (stats.targetFinalAttackLog ?? -Infinity) +
    modifiers.extraAttackLog +
    critical +
    Math.log10(spear) +
    Math.log10(smite)
  );
}

/** 체력 70% 이상 배수 (log10): 묶음 A _per_hp70UpDamage × 그 스킬의 옵션 종류 10 */
function hpHighLog(stats: AttackStats, options: TableRow[]): number {
  const optionLog = options
    .filter((option) => option.type === HP_CONDITION.HIGH_OPTION_TYPE)
    .reduce((sum, option) => sum + Math.log10(1 + skillRuneValue(option) / PERCENT_DIVISOR), 0);
  return stats.read.log(HP_CONDITION.HIGH_STAT) + optionLog;
}

/** 대상 상태이상 수: 입력이 있으면 그 값, 없으면 OPTIMIZER_RULES (대상별 값이 있으면 그 값) */
function statusCountOf(target: DamageTarget, inputs: DamageInputs): number {
  return (
    inputs.targetStatusCount[target] ?? OPTIMIZER_RULES.STATUS_COUNT_BY_TARGET[target] ?? OPTIMIZER_RULES.STATUS_COUNT
  );
}

export function targetDamage(
  values: CalcValues,
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): TargetDamage {
  const unit = TARGETS[target].UNIT;
  // 한 번에 맞는 적 수: 일반 묶음 대상 (스테이지 · 속성 일반 층 · 글로벌 일반 주) 은 받은 값 (글로벌은 5기라 최대 5), 보스 · 히어로는 1.
  // 대미지는 대상 한 마리 기준이라 적중 수에는 쓰지 않고, 카드 전투 조건 (주위 적 수 · 스테이지 보스전 …) 판정에만 쓴다
  const maxTargets = CONSTS.dpm.MAX_TARGETS[target] ?? Infinity;
  const targets = unit === 'normal' ? Math.min(Math.max(inputs.targetsPerSkill, 1), maxTargets) : 1;
  const battleValues = {
    ...values,
    [DAMAGE_TARGET_FIELD]: target,
    [TARGETS_PER_SKILL_FIELD]: String(targets),
    [MY_HP_LOW_FIELD]: values[MY_HP_LOW_FIELD] ?? String(fireSetEquipped(values, tables)),
  };
  const stats = attackStats(battleValues, tables, unit);
  const missing: string[] = [];
  if (stats.targetFinalAttackLog === null) return { target, totalLog: -Infinity, parts: [], missing: ['noHero'] };

  const statusCount = statusCountOf(target, inputs);
  const fullHp = INFINITE_HP_TARGETS.includes(target) || OPTIMIZER_RULES.FULL_HP_EXTRA_TARGETS.includes(target);
  const charHits = charSkillHits(values, tables, ONE_TARGET, inputs.orbShardHits[target] ?? 0);
  // 피규어 데빌윙크 (전용 스킬 적중으로 거는 받는 피해 증가): 최대 상태라 늘 걸려 있다고 둔다
  const devilWinkLog = charHits.supported ? Math.log10(1 + stats.read.sum(DEVIL_WINK.STAT) / PERCENT_DIVISOR) : 0;
  // 스테이지 보스 남은 시간 50% 이하 줄: 최대 상태라 늘 붙는다
  const bossTimeLog =
    target === 'stageBoss'
      ? stats.read.log(BOSS_TIME_SHORT.ATTACK_STAT) + stats.read.log(BOSS_TIME_SHORT.SKILL_STAT)
      : 0;
  const conditionLog = devilWinkLog + bossTimeLog + (fullHp ? hpHighLog(stats, []) : 0);

  // 시간: 풀공속 평타 간격 → 평타형 전용 스킬 간격, 교체 간격. 자동 교체면 이 히어로는 필드 시간의 반
  const fieldShare = inputs.swap === true ? PER_MINUTE.SWAP_FIELD_SHARE : 1;
  const doubleAttackChance = chancesFromLines(stats.lines, battleValues, tables).doubleAttack ?? 0;
  const normalSeconds = normalAttackSeconds(stats.hero?.charId, doubleAttackChance);
  const charSeconds = charSkillIntervalSeconds(charHits.row, normalSeconds);
  const swapSeconds = inputs.swap === true ? (swapCycle(tables)?.fullSeconds ?? null) : null;
  const perMinute = (seconds: number | null) =>
    seconds && seconds > 0 ? (fieldShare * PER_MINUTE.SECONDS_PER_MINUTE) / seconds : null;

  // 마크 세트 발동 시 공격력 버프 (consts CARD_SET_TRIGGERS): 공격 종류마다 평균 배수 log
  const triggerLog = cardSetTriggerLogs(stats, values, tables, charSeconds, swapSeconds, missing);

  const parts: DamagePart[] = [];
  // 전용 스킬
  if (charHits.supported) {
    missing.push(...(charHits.estimates ?? []).map((estimate) => `${estimate}:${charHits.skillId}`));
    const castsPerMinute = perMinute(charSeconds);
    if (castsPerMinute === null) {
      missing.push(`${PER_MINUTE.CHAR_RATE_UNKNOWN_CODE}:${charHits.skillId ?? ''}`);
    } else {
      const damagePerCastLog =
        kindHitLog(stats, 'char', statusCount) +
        charHits.coefficientLog +
        Math.log10(charHits.hits) +
        conditionLog +
        triggerLog.char;
      parts.push({
        kind: 'char',
        skillId: charHits.skillId ?? undefined,
        damagePerCastLog,
        castsPerMinute,
        perMinuteLog: damagePerCastLog + Math.log10(castsPerMinute),
      });
    }
  } else if (charHits.skillId) {
    missing.push(`unsupportedCharSkill:${charHits.skillId}`);
  }

  // 교체 스킬 (공격 종류 3): 자동 교체를 켰을 때만. 교체마다 들어오는 히어로가 한 번 쓴다
  if (inputs.swap === true && stats.hero) {
    const awakenLevel = Number(values[rosterAwakenField(stats.hero.charId)]) || 0;
    const swapRow = changeSkillRow(
      tables.CharacterAwaken,
      tables.ChangeSkill,
      stats.hero.charId,
      awakenLevel,
      stats.hero.changeSkillId,
    );
    const swapHits = changeSkillHits(swapRow, ONE_TARGET, reachedTranscend(values, tables).rows);
    const castsPerMinute = perMinute(swapSeconds);
    if (swapRow && swapHits.supported && swapHits.hits > 0 && castsPerMinute !== null) {
      missing.push(...(swapHits.estimates ?? []).map((estimate) => `${estimate}:${swapRow.skillId}`));
      // 대미지 한 번 = 공격력 × damage / 100 × 영웅 옵션 곱 (전용 스킬과 같은 정보 만들기, damage-pipeline.md 3-4)
      const damagePerCastLog =
        kindHitLog(stats, 'swap', statusCount) +
        Math.log10((Number(swapRow.damage) || 0) / PERCENT_DIVISOR) +
        Math.log10(heroOptionMultiplier(values, tables)) +
        Math.log10(swapHits.hits) +
        conditionLog +
        triggerLog.swap;
      parts.push({
        kind: 'swap',
        skillId: swapRow.skillId,
        damagePerCastLog,
        castsPerMinute,
        perMinuteLog: damagePerCastLog + Math.log10(castsPerMinute),
      });
    } else {
      missing.push(`${CHANGE_SKILL.UNSUPPORTED_CODE}:${swapRow?.skillId ?? stats.hero.changeSkillId ?? ''}`);
    }
  }

  const uncountedConditions = UNCOUNTED_CONDITION_STATS.filter((stat) =>
    stats.lines.some((line) => line.stat.toLowerCase() === stat.toLowerCase() && line.value),
  );
  if (uncountedConditions.length) missing.push(`conditionStatsNotCounted:${uncountedConditions.join(',')}`);
  return { target, totalLog: logSum(parts.map((part) => part.perMinuteLog)), parts, missing };
}

/** `_per_` 줄 곱 → (곱 − 1) × 100 (대소문자 무시) */
function productPercent(stats: AttackStats, stat: string): number {
  const lower = stat.toLowerCase();
  const product = stats.lines
    .filter((line) => line.stat.toLowerCase() === lower && Number(line.value))
    .reduce((total, line) => total * (1 + Number(line.value) / PERCENT_DIVISOR), 1);
  return (product - 1) * PERCENT_DIVISOR;
}

/** 평균 배수 1 + 값 × 켜짐 (또는 평균 중첩) / 100 의 log10 */
function uptimeLog(percent: number, share: number): number {
  return percent > 0 && share > 0 ? Math.log10(1 + (percent * share) / PERCENT_DIVISOR) : 0;
}

/**
 * 마크 세트 발동 시 공격력 버프 (consts CARD_SET_TRIGGERS) 의 공격 종류별 평균 배수 log10.
 * 분쇄 (전용 스킬 시전): 전용 스킬은 늘, 교체 스킬은 min(1, 초 / 전용 간격). 매복 (교체 등장): 교체 스킬은 늘, 전용 스킬은 min(1, 초 / 교체 간격).
 * 질풍 (액티브 시전): 평균 중첩만큼 두 종류 모두. 만개 (확률 발동), 창공 (쿨타임 속도) 은 넣지 않고 표시만
 */
function cardSetTriggerLogs(
  stats: AttackStats,
  values: CalcValues,
  tables: StatTables,
  charSeconds: number | null,
  swapSeconds: number | null,
  missing: string[],
): Record<'char' | 'swap', number> {
  const logs = { char: 0, swap: 0 };
  const crush = productPercent(stats, CARD_SET_TRIGGERS.CHAR.STAT);
  if (crush > 0 && charSeconds) {
    logs.char += uptimeLog(crush, 1);
    logs.swap += uptimeLog(crush, Math.min(1, CARD_SET_TRIGGERS.CHAR.SECONDS / charSeconds));
  }
  const ambush = productPercent(stats, CARD_SET_TRIGGERS.SWAP.STAT);
  if (ambush > 0 && swapSeconds) {
    logs.swap += uptimeLog(ambush, 1);
    logs.char += uptimeLog(ambush, Math.min(1, CARD_SET_TRIGGERS.SWAP.SECONDS / swapSeconds));
  }
  const gale = productPercent(stats, CARD_SET_TRIGGERS.ACTIVE.STAT);
  if (gale > 0) {
    const interval = activeCastIntervalSeconds(values, tables, stats.read.sum(ACTIVE_COOL.COOL_REDUCTION_STAT));
    if (interval) {
      const { SECONDS, STACKS } = CARD_SET_TRIGGERS.ACTIVE;
      const stacks = interval <= SECONDS ? STACKS : SECONDS / interval;
      logs.char += uptimeLog(gale, stacks);
      logs.swap += uptimeLog(gale, stacks);
      missing.push(CARD_SET_TRIGGERS.ACTIVE_COOL_ESTIMATE_CODE);
    }
  }
  if (productPercent(stats, CARD_SET_TRIGGERS.BUFF_STAT) > 0) missing.push(CARD_SET_TRIGGERS.BUFF_NOT_COUNTED_CODE);
  if (stats.read.sum(CARD_SET_TRIGGERS.COOL_SPEED_STAT) > 0)
    missing.push(CARD_SET_TRIGGERS.COOL_SPEED_NOT_COUNTED_CODE);
  return logs;
}
