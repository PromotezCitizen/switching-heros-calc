/**
 * 가호 세트 하나가 스킬 대미지에 곱하는 배수 (log10).
 * 가호 효과는 모두 발동하고 최대 중첩이라고 본다. 슈퍼, 슈프림, 템페스트 치명타는 확률만큼 평균을 낸다.
 * 슈프림 확률을 주는 피규어가 없으면 슈프림은 0 으로 본다 (바람 세트가 주는 슈프림 확률도 세지 않음).
 * 지진, 유성우, 역병, 파멸처럼 따로 들어가는 피해와 장착 옵션은 넣지 않는다
 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables } from '@/data/statTables';

const { TABLES, EFFECT_PREFIX, STATS, EARTH_RAIN_PERCENT, TEMPEST, HP_CAP_ATTRIBUTE } = CONSTS.fairyGear;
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
}

type EffectValues = [number, number, number];
const NO_EFFECT: EffectValues = [0, 0, 0];

interface SetTotals {
  /** 세트 효과 이름 (앞부분과 속성을 뺀 것) → 켜진 단계의 val1, val2, val3 을 칸별로 더한 값 */
  effects: Map<string, EffectValues>;
  /** 스탯 이름으로 적힌 효과: 단계 값의 합 (확률용) 과 단계마다 곱한 배수 (_per_ 용) */
  sums: Map<string, number>;
  multipliers: Map<string, number>;
}

/** % 증가 → 배수 */
function gain(percent: number): number {
  return 1 + percent / PERCENT_DIVISOR;
}

/** 세트 포인트로 열리는 단계 (0 = 없음) */
export function fairySetStage(tables: StatTables, attribute: string, points: number): number {
  return tableRows(tables[TABLES.SET]).reduce(
    (stage, row) =>
      row.attribute === attribute && Number(row.condition) <= points ? Math.max(stage, Number(row.grade)) : stage,
    0,
  );
}

function setTotals(tables: StatTables, attribute: string, stage: number): SetTotals {
  const totals: SetTotals = { effects: new Map(), sums: new Map(), multipliers: new Map() };
  const prefix = EFFECT_PREFIX + attribute;
  for (const row of tableRows(tables[TABLES.SET])) {
    if (row.attribute !== attribute || Number(row.grade) > stage) continue;
    const values: EffectValues = [Number(row.val1) || 0, Number(row.val2) || 0, Number(row.val3) || 0];
    if (row.statType.startsWith(prefix)) {
      const name = row.statType.slice(prefix.length);
      const before = totals.effects.get(name) ?? NO_EFFECT;
      totals.effects.set(name, [before[0] + values[0], before[1] + values[1], before[2] + values[2]]);
    } else {
      totals.sums.set(row.statType, (totals.sums.get(row.statType) ?? 0) + values[0]);
      totals.multipliers.set(row.statType, (totals.multipliers.get(row.statType) ?? 1) * gain(values[0]));
    }
  }
  return totals;
}

/** 슈프림이 터졌을 때 템페스트 치명타의 평균 배수. 확률 = 급소 포착, 처형 각인이 켜질 때마다 + 폭풍 몫 */
function averageTempest(wind?: SetTotals): number {
  if (!wind) return 1;
  const buffs = ['Vital', 'Execute'].filter((name) => wind.effects.has(name)).length;
  const [stormDamage, stormChance] = wind.effects.get('Storm') ?? NO_EFFECT;
  const rate = Math.min((buffs * TEMPEST.CHANCE_PER_BUFF + stormChance) / PROBABILITY_MAX, 1);
  return 1 - rate + rate * TEMPEST.BASE * gain(stormDamage);
}

/** 치명타가 터졌을 때 슈퍼, 슈프림, 템페스트의 평균 배수 */
function averageSuperCritical(stats: CriticalStats, wind?: SetTotals): number {
  const effect = (name: string) => wind?.effects.get(name) ?? NO_EFFECT;
  const added = (stat: string) => wind?.sums.get(stat) ?? 0;
  const superChance = stats.superChance + added(STATS.SUPER_CHANCE);
  const steps = Math.floor(Math.trunc(superChance) / SUPER_CRITICAL.STEP);
  const superHit = SUPER_CRITICAL.BASE * Math.pow(gain(stats.superDamage), steps) * gain(effect('SuperDmg')[0]);
  const superRate = Math.min(superChance / PROBABILITY_MAX, 1);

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
    supremeAverage = 1 - rate + rate * SUPER_CRITICAL.SUPREME.BASE * multiplier * averageTempest(wind);
  }
  return 1 - superRate + superRate * superHit * supremeAverage;
}

type SetFormula = (set: SetTotals, unit: MonsterUnit, critical: CriticalStats) => number;

/** 속성마다의 식. 이름이 다른 효과끼리는 곱하고, 한 효과 안의 중첩은 값 × 중첩 수 */
const FORMULAS: Record<FairyAttribute, SetFormula> = {
  Fire: ({ effects }) => {
    const effect = (name: string) => effects.get(name) ?? NO_EFFECT;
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
  Water: ({ effects }) => {
    const [, blessAttack, blessStacks] = effects.get('Bless') ?? NO_EFFECT;
    const [godAttack, , godFinalDamage] = effects.get('God') ?? NO_EFFECT;
    const [godUp] = effects.get('GodUp') ?? NO_EFFECT;
    return gain(blessAttack * blessStacks) * gain(godAttack * gain(godUp)) * gain(godFinalDamage);
  },
  Earth: ({ effects, multipliers }, unit) => {
    const [rainUp, , rainFinalDamage] = effects.get('Rain') ?? NO_EFFECT;
    const [resonance, , resonanceStacks] = effects.get('Resonance') ?? NO_EFFECT;
    const [, catastrophe] = effects.get('Catastrophe') ?? NO_EFFECT;
    const normalMonster = unit === 'normal' ? (multipliers.get(STATS.NORMAL_MONSTER) ?? 1) : 1;
    return (
      gain(EARTH_RAIN_PERCENT * gain(rainUp)) *
      gain(rainFinalDamage) *
      gain(resonance * resonanceStacks) *
      gain(catastrophe) *
      normalMonster
    );
  },
  Grass: ({ effects, multipliers }) => {
    const [resonance, , stacks] = effects.get('Resonance') ?? NO_EFFECT;
    const [manaFull] = effects.get('ManaFull') ?? NO_EFFECT;
    return gain(resonance * stacks) * gain(manaFull) * (multipliers.get(STATS.ALL_SKILL) ?? 1);
  },
  Wind: (set, _unit, critical) => {
    const criticalRatio = averageSuperCritical(critical, set) / averageSuperCritical(critical);
    // 급소 포착은 슈퍼, 처형 각인은 슈프림이 터져야 켜진다. 둘 다 공격력과 스킬 데미지에 각각 붙는다
    const superOn = critical.superChance + (set.sums.get(STATS.SUPER_CHANCE) ?? 0) > 0;
    const vital = superOn ? gain((set.effects.get('Vital') ?? NO_EFFECT)[0]) : 1;
    const execute = superOn && critical.supremeChance > 0 ? gain((set.effects.get('Execute') ?? NO_EFFECT)[0]) : 1;
    return criticalRatio * Math.pow(vital * execute, 2);
  },
  Dark: ({ effects }) => {
    const [curse, , stacks] = effects.get('Curse') ?? NO_EFFECT;
    const [, , curseUp] = effects.get('CurseUp') ?? NO_EFFECT;
    return gain(stacks * curse * gain(curseUp));
  },
};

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
  return Math.log10(FORMULAS[attribute](setTotals(tables, attribute, stage), unit, critical)) + lossLog;
}
