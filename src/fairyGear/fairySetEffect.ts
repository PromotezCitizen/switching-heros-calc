/**
 * 가호 세트 하나가 스킬 대미지에 곱하는 배수 (log10).
 * 행동 간격 (timing) 이 있으면 발동 확률, 지속 시간, 중첩을 따라간 평균 (fairyBattle.ts), 없으면 모두 발동하고 최대 중첩인 값.
 * 슈퍼, 슈프림, 템페스트 치명타는 확률만큼 평균을 낸다.
 * 슈프림 확률을 주는 피규어가 없으면 슈프림은 0 으로 본다 (바람 세트가 주는 슈프림 확률도 세지 않음).
 * 지진, 유성우, 역병, 파멸처럼 따로 들어가는 피해와 장착 옵션은 넣지 않는다
 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables } from '@/data/statTables';
import { averageBattleMultiplier, buffUptime, type BattleAttribute, type FairyTiming } from '@/fairyGear/fairyBattle';
import { effectOf, gain, setTotals, type SetTotals } from '@/fairyGear/fairySetTotals';

const { TABLES, STATS, EARTH_RAIN_PERCENT, TEMPEST, HP_CAP_ATTRIBUTE } = CONSTS.fairyGear;
const { PERCENT_DIVISOR, PROBABILITY_MAX, SUPER_CRITICAL } = CONSTS.dpm;

export type FairyAttribute = (typeof CONSTS.fairyGear.ATTRIBUTES)[number];
export type MonsterUnit = 'normal' | 'boss' | 'hero';

/** 지금 캐릭터의 슈퍼, 슈프림 치명타 (바람 세트 계산에 쓴다) 와 체력 조건 효과 (불 세트 계산에 쓴다) */
export interface CriticalStats {
  /** 슈퍼 치명타 확률 % */
  superChance: number;
  /** 슈퍼 치명타 확률 10 마다 거듭제곱하는 증가 % */
  superDamage: number;
  /** 피규어가 주는 슈프림 치명타 확률 %. 0 이면 슈프림을 계산하지 않는다 */
  supremeChance: number;
  /** 슈프림 배수 (0 이면 1) */
  supremeDamage: number;
  /** 슈프림 확률 100 초과분을 배수로 바꾸는 값 */
  supremeOverToDamage: number;
  /** 불 세트가 체력을 깎아 꺼지는 효과의 손해 (log10, 비어 있으면 0) */
  hpEffectLossLog?: number;
  /** 평타, 전용 스킬, 직업 스킬 간격 (비어 있으면 모든 효과가 늘 켜진 것으로 본다) */
  timing?: FairyTiming;
}

/** 세트 포인트로 열리는 단계 (0 = 없음) */
export function fairySetStage(tables: StatTables, attribute: string, points: number): number {
  return tableRows(tables[TABLES.SET]).reduce(
    (stage, row) =>
      row.attribute === attribute && Number(row.condition) <= points ? Math.max(stage, Number(row.grade)) : stage,
    0,
  );
}

interface WindUptimes {
  vital: number;
  execute: number;
}

/** 슈프림이 터졌을 때 템페스트 치명타의 평균 배수. 확률 = 급소 포착, 처형 각인이 켜질 때마다 + 폭풍 몫 */
function averageTempest(uptimes: WindUptimes, wind?: SetTotals): number {
  if (!wind) return 1;
  const buffs = (wind.effects.has('Vital') ? uptimes.vital : 0) + (wind.effects.has('Execute') ? uptimes.execute : 0);
  const [stormDamage, stormChance] = effectOf(wind, 'Storm');
  const rate = Math.min((buffs * TEMPEST.CHANCE_PER_BUFF + stormChance) / PROBABILITY_MAX, 1);
  return 1 - rate + rate * TEMPEST.BASE * gain(stormDamage);
}

interface SuperCritical {
  /** 치명타가 터졌을 때 슈퍼, 슈프림, 템페스트의 평균 배수 */
  average: number;
  uptimes: WindUptimes;
}

function superCritical(stats: CriticalStats, wind?: SetTotals): SuperCritical {
  const effect = (name: string) => effectOf(wind, name);
  const added = (stat: string) => wind?.sums.get(stat) ?? 0;
  const superChance = stats.superChance + added(STATS.SUPER_CHANCE);
  const steps = Math.floor(Math.trunc(superChance) / SUPER_CRITICAL.STEP);
  const superHit = SUPER_CRITICAL.BASE * Math.pow(gain(stats.superDamage), steps) * gain(effect('SuperDmg')[0]);
  const superRate = Math.min(superChance / PROBABILITY_MAX, 1);

  const uptimes: WindUptimes = { vital: buffUptime(superRate, effect('Vital')[1], stats.timing), execute: 0 };

  let supremeAverage = 1;
  if (stats.supremeChance > 0) {
    // 슈퍼 치명타 확률이 기준 (val2) 을 넘은 만큼의 일부 (val1 %) 를 슈프림 확률로
    const [toSupremePercent, toSupremeFrom] = effect('SuperToSupreme');
    const converted = (Math.max(superChance - toSupremeFrom, 0) * toSupremePercent) / PERCENT_DIVISOR;
    const chance = stats.supremeChance + added(STATS.SUPREME_CHANCE) + converted;
    const over = (Math.max(chance - PROBABILITY_MAX, 0) * stats.supremeOverToDamage) / PERCENT_DIVISOR;
    const [overDamage, overFrom] = effect('SupremeDmg');
    const multiplier =
      ((stats.supremeDamage || 1) * (wind?.multipliers.get(STATS.SUPREME_DAMAGE) ?? 1) + over) *
      (chance > overFrom ? gain(overDamage) : 1);
    const rate = Math.min(chance / PROBABILITY_MAX, 1);
    uptimes.execute = buffUptime(superRate * rate, effect('Execute')[1], stats.timing);
    supremeAverage = 1 - rate + rate * SUPER_CRITICAL.SUPREME.BASE * multiplier * averageTempest(uptimes, wind);
  }
  return { average: 1 - superRate + superRate * superHit * supremeAverage, uptimes };
}

type SetFormula = (set: SetTotals, critical: CriticalStats) => number;

/** 속성마다 모두 발동하고 최대 중첩일 때의 식 (바람은 켜진 비율까지). 이름이 다른 효과끼리는 곱하고, 한 효과 안의 중첩은 값 × 중첩 수 */
const FORMULAS: Record<FairyAttribute, SetFormula> = {
  Fire: (set) => {
    const effect = (name: string) => effectOf(set, name);
    const [limit, limitDown] = effect('BerserkHpLimit');
    const hpLimit = limit - limitDown;
    const [bloodPercent, , bloodDamage] = effect('Blood');
    const [bloodMore, bloodDamageUp] = effect('BloodUp');
    // 체력 상한에서 피의 대가로 소모한 체력 (최대 체력 대비 %p)
    const consumed = ((hpLimit * bloodPercent) / PERCENT_DIVISOR) * gain(bloodMore);
    const hp = hpLimit - consumed;
    const [lowHpDamage, lowHpBelow] = effect('LowHp');
    const berserk = effect('Berserk')[2] * (PERCENT_DIVISOR - hp) * (hp <= lowHpBelow ? gain(lowHpDamage) : 1);
    return gain(berserk) * gain(bloodDamage * consumed * gain(bloodDamageUp));
  },
  Water: (set) => {
    const [, blessAttack, blessStacks] = effectOf(set, 'Bless');
    const [godAttack, , godFinalDamage] = effectOf(set, 'God');
    const [godUp] = effectOf(set, 'GodUp');
    return gain(blessAttack * blessStacks) * gain(godAttack * gain(godUp)) * gain(godFinalDamage);
  },
  Earth: (set) => {
    const [rainUp, , rainFinalDamage] = effectOf(set, 'Rain');
    const [resonance, , resonanceStacks] = effectOf(set, 'Resonance');
    const [, catastrophe] = effectOf(set, 'Catastrophe');
    return (
      gain(EARTH_RAIN_PERCENT * gain(rainUp)) *
      gain(rainFinalDamage) *
      gain(resonance * resonanceStacks) *
      gain(catastrophe)
    );
  },
  Grass: (set) => {
    const [resonance, , stacks] = effectOf(set, 'Resonance');
    const [manaFull] = effectOf(set, 'ManaFull');
    return gain(resonance * stacks) * gain(manaFull);
  },
  Wind: (set, critical) => {
    const { average, uptimes } = superCritical(critical, set);
    // 급소 포착은 슈퍼, 처형 각인은 슈프림이 터져야 켜진다. 둘 다 공격력과 스킬 데미지에 각각 붙는다
    const buff = (name: string, uptime: number) => 1 - uptime + uptime * Math.pow(gain(effectOf(set, name)[0]), 2);
    return (
      (average / superCritical(critical).average) * buff('Vital', uptimes.vital) * buff('Execute', uptimes.execute)
    );
  },
  Dark: (set) => {
    const [curse, , stacks] = effectOf(set, 'Curse');
    const [, , curseUp] = effectOf(set, 'CurseUp');
    return gain(stacks * curse * gain(curseUp));
  },
};

/** 발동과 관계없이 늘 붙는 배수: 모든 스킬 데미지, 일반 몬스터 데미지 (일반 몬스터에게만) */
function alwaysOn({ multipliers }: SetTotals, unit: MonsterUnit): number {
  return (
    (multipliers.get(STATS.ALL_SKILL) ?? 1) * (unit === 'normal' ? (multipliers.get(STATS.NORMAL_MONSTER) ?? 1) : 1)
  );
}

/** 행동 간격 → 속성과 단계마다 구해 둔 평균 배수 */
const averages = new WeakMap<FairyTiming, Map<string, number>>();

function averageOf(attribute: BattleAttribute, stage: number, set: SetTotals, timing: FairyTiming): number {
  const known = averages.get(timing) ?? new Map<string, number>();
  averages.set(timing, known);
  const key = attribute + stage;
  const average = known.get(key) ?? averageBattleMultiplier(attribute, set, timing);
  known.set(key, average);
  return average;
}

/** 세트 단계 하나의 배수 (log10). 0단계면 0 */
export function fairySetLog(
  tables: StatTables,
  attribute: FairyAttribute,
  stage: number,
  unit: MonsterUnit,
  critical: CriticalStats,
): number {
  if (stage <= 0) return 0;
  const lossLog = attribute === HP_CAP_ATTRIBUTE ? (critical.hpEffectLossLog ?? 0) : 0;
  const set = setTotals(tables, attribute, stage);
  const multiplier =
    critical.timing && attribute !== 'Wind'
      ? averageOf(attribute, stage, set, critical.timing)
      : FORMULAS[attribute](set, critical);
  return Math.log10(multiplier * alwaysOn(set, unit)) + lossLog;
}
