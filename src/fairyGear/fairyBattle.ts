/**
 * 가호 세트가 필드에 나와 있는 동안 (BATTLE.FIELD_SECONDS) 곱하는 배수의 평균.
 * 교체 스킬을 시전하는 동안은 재지 않고 행동도 하지 않지만, 나올 때 켜진 버프의 시간은 흐른다.
 * 평타 간격마다 행동 하나 (평타, 직업 스킬, 전용 스킬) 를 하고, 발동 확률, 지속 시간, 중첩을 게임 규칙대로 따라간다.
 * 나올 때 체력은 가득, 버프는 없음, 직업 스킬은 모두 쓸 수 있는 상태. 저주는 적에게 남으므로 다음에 나올 때 이어진다.
 * 난수는 늘 같은 순서라 같은 입력이면 같은 값이 나온다
 */
import { CONSTS } from '@/CONSTS';
import { effectOf, gain, type SetTotals } from '@/fairyGear/fairySetTotals';

const { STATS, EARTH_RAIN_PERCENT, BATTLE } = CONSTS.fairyGear;
const { PERCENT_DIVISOR } = CONSTS.dpm;

/** 행동 간격 (게임초) */
export interface FairyTiming {
  /** 나와서 교체 스킬을 시전하는 시간 */
  castSeconds: number;
  /** 평타 한 번 */
  normalSeconds: number;
  /** 전용 스킬이 나가는 간격. 평타 횟수로 나가지 않으면 null */
  charSeconds: number | null;
  /** 장착한 직업 스킬마다의 쿨타임 (쿨타임 감소를 넣은 값) */
  jobCooldowns: readonly number[];
}

type Action = 'normal' | 'job' | 'char';

interface Battle {
  /** 새로 필드에 나온다 */
  enter: () => void;
  /** 지금 걸려 있는 배수 */
  multiplier: (now: number) => number;
  /** 행동 하나의 발동 판정. 직업 스킬이면 쿨타임을 바꿀 수 있다 */
  act: (now: number, action: Action, cooldowns: JobCooldowns) => void;
}

interface JobCooldowns {
  /** 스킬마다 다시 쓸 수 있는 시각 */
  readyAt: number[];
  /** 방금 쓴 스킬 자리와, 그것이 쿨타임 초기화로 쓴 것인지 */
  used: number;
  usedByReset: boolean;
  /** 쿨타임이 초기화된 스킬 */
  reset: boolean[];
}

type Random = () => number;

/** 씨앗이 같으면 늘 같은 0 이상 1 미만 수열 (mulberry32) */
function seededRandom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** 불: 광폭이 켜질 때마다 체력 상한 → 피의 대가 → 최후의 광란 → 광폭 순서로 건다 */
function fireBattle(set: SetTotals, roll: (percent: number) => boolean): Battle {
  const [limit, limitDown] = effectOf(set, 'BerserkHpLimit');
  const [chance, seconds, attack] = effectOf(set, 'Berserk');
  const [bloodPercent, bloodSeconds, bloodDamage] = effectOf(set, 'Blood');
  const [bloodMore, bloodDamageUp] = effectOf(set, 'BloodUp');
  const [lowHpDamage, lowHpBelow] = effectOf(set, 'LowHp');
  const [frenzyChance, frenzySeconds] = effectOf(set, 'Frenzy');
  const { FULL_HP, MIN_HP, FRENZY_HEAL } = BATTLE.FIRE;
  let hp: number = FULL_HP;
  let berserk = { until: 0, value: 0 };
  let blood = { until: 0, value: 0 };
  let frenzyUntil: number | null = null;
  const endFrenzy = (now: number) => {
    if (frenzyUntil === null || now < frenzyUntil) return;
    frenzyUntil = null;
    hp = Math.min(hp + FRENZY_HEAL, now < berserk.until ? limit - limitDown : FULL_HP);
  };
  return {
    enter: () => {
      hp = FULL_HP;
      berserk = { until: 0, value: 0 };
      blood = { until: 0, value: 0 };
      frenzyUntil = null;
    },
    multiplier: (now) => gain(now < berserk.until ? berserk.value : 0) * gain(now < blood.until ? blood.value : 0),
    act: (now) => {
      endFrenzy(now);
      if (!roll(chance)) return;
      hp = Math.min(hp, limit - limitDown);
      const consumed = Math.min(((hp * bloodPercent) / PERCENT_DIVISOR) * gain(bloodMore), hp - MIN_HP);
      if (consumed > 0) {
        hp -= consumed;
        blood = { until: now + bloodSeconds, value: bloodDamage * consumed * gain(bloodDamageUp) };
      }
      if (roll(frenzyChance)) {
        hp = MIN_HP;
        frenzyUntil = now + frenzySeconds;
      }
      const value = attack * (PERCENT_DIVISOR - hp) * (hp <= lowHpBelow ? gain(lowHpDamage) : 1);
      berserk = { until: now + seconds, value };
    },
  };
}

/** 물: 성화가 최대 중첩이고 신의 축복이 꺼져 있으면 성화를 모두 써서 신의 축복을 건다 */
function waterBattle(set: SetTotals, roll: (percent: number) => boolean): Battle {
  const [chance, attack, maxStacks] = effectOf(set, 'Bless');
  const [blessMore, dropOne, fullOnEnter] = effectOf(set, 'BlessUp');
  const [godAttack, godSeconds, godDamage] = effectOf(set, 'God');
  const [godUp, godMore] = effectOf(set, 'GodUp');
  const blessSeconds = BATTLE.WATER_BLESS_SECONDS + blessMore;
  const god = gain(godAttack * gain(godUp)) * gain(godDamage);
  let stacks = 0;
  let blessUntil = 0;
  let godUntil = 0;
  const add = (now: number, count: number) => {
    stacks = Math.min(stacks + count, maxStacks);
    blessUntil = now + blessSeconds;
    if (stacks >= maxStacks && godSeconds > 0 && now >= godUntil) {
      stacks = 0;
      godUntil = now + godSeconds + godMore;
    }
  };
  const expire = (now: number) => {
    while (stacks > 0 && now >= blessUntil) {
      stacks = dropOne > 0 ? stacks - 1 : 0;
      blessUntil += blessSeconds;
    }
  };
  return {
    enter: () => {
      stacks = 0;
      godUntil = 0;
      if (fullOnEnter > 0) add(0, maxStacks);
    },
    multiplier: (now) => {
      expire(now);
      return gain(attack * stacks) * (now < godUntil ? god : 1);
    },
    act: (now) => {
      if (roll(chance)) add(now, 1);
    },
  };
}

/** 땅: 자연 재해는 지진, 유성우, 잔비 중 하나. 대재앙이면 셋 모두. 재해마다 대지의 공명 1중첩 */
function earthBattle(set: SetTotals, roll: (percent: number) => boolean, random: Random): Battle {
  const [chance] = effectOf(set, 'Disaster');
  const [rainUp, rainMore, rainDamage] = effectOf(set, 'Rain');
  const [resonance, resonanceSeconds, maxStacks] = effectOf(set, 'Resonance');
  const [catastropheChance, catastropheAttack, catastropheSeconds] = effectOf(set, 'Catastrophe');
  const { DISASTERS, RAIN_SECONDS } = BATTLE.EARTH;
  const rain = gain(EARTH_RAIN_PERCENT * gain(rainUp)) * gain(rainDamage);
  let rainUntil = 0;
  let stacks = 0;
  let resonanceUntil = 0;
  let catastropheUntil = 0;
  return {
    enter: () => {
      rainUntil = 0;
      stacks = 0;
      resonanceUntil = 0;
      catastropheUntil = 0;
    },
    multiplier: (now) =>
      (now < rainUntil ? rain : 1) *
      gain(now < resonanceUntil ? resonance * stacks : 0) *
      gain(now < catastropheUntil ? catastropheAttack : 0),
    act: (now) => {
      if (!roll(chance)) return;
      const catastrophe = roll(catastropheChance);
      if (catastrophe) catastropheUntil = now + catastropheSeconds;
      if (catastrophe || Math.floor(random() * DISASTERS) === 0) rainUntil = now + RAIN_SECONDS + rainMore;
      stacks = Math.min((now < resonanceUntil ? stacks : 0) + (catastrophe ? DISASTERS : 1), maxStacks);
      resonanceUntil = now + resonanceSeconds;
    },
  };
}

/** 풀: 직업 스킬을 쓸 때만. 시간 왜곡은 다른 스킬의 쿨타임을 줄이고 대마법은 없앤다 */
function grassBattle(set: SetTotals, roll: (percent: number) => boolean): Battle {
  const [resonance, seconds, maxStacks] = effectOf(set, 'Resonance');
  const [manaFull] = effectOf(set, 'ManaFull');
  const [warpSeconds, warpChance, warpWait] = effectOf(set, 'TimeWarp');
  const [archmageChance, archmageWait] = effectOf(set, 'Archmage');
  let stacks = 0;
  let until = 0;
  let warpReadyAt = 0;
  let archmageReadyAt = 0;
  return {
    enter: () => {
      stacks = 0;
      until = 0;
      warpReadyAt = 0;
      archmageReadyAt = 0;
    },
    multiplier: (now) => {
      const active = now < until ? stacks : 0;
      return gain(resonance * active) * gain(active >= maxStacks ? manaFull : 0);
    },
    act: (now, action, cooldowns) => {
      if (action !== 'job') return;
      stacks = Math.min((now < until ? stacks : 0) + 1, maxStacks);
      until = now + seconds;
      if (now >= warpReadyAt && roll(warpChance)) {
        warpReadyAt = now + warpWait;
        cooldowns.readyAt = cooldowns.readyAt.map((at, index) =>
          index === cooldowns.used ? at : at - warpSeconds * stacks,
        );
      }
      if (!cooldowns.usedByReset && now >= archmageReadyAt && roll(archmageChance)) {
        archmageReadyAt = now + archmageWait;
        cooldowns.readyAt = cooldowns.readyAt.map((at, index) => {
          if (index === cooldowns.used || at <= now) return at;
          cooldowns.reset[index] = true;
          return now;
        });
      }
    },
  };
}

/** 어둠: 기본 공격과 직업 스킬에 맞은 적에게 저주. 파멸 선고가 있으면 처음부터 최대 중첩 */
function darkBattle(set: SetTotals, roll: (percent: number) => boolean): Battle {
  const [curse, chance, maxStacks] = effectOf(set, 'Curse');
  const [chanceMore, more, curseUp] = effectOf(set, 'CurseUp');
  const seconds = BATTLE.DARK_CURSE_SECONDS + more;
  let stacks = effectOf(set, 'Doom')[0] > 0 ? maxStacks : 0;
  let left = seconds;
  let until = 0;
  return {
    enter: () => {
      until = left;
    },
    multiplier: (now) => {
      left = until - now;
      return gain((left > 0 ? stacks : 0) * curse * gain(curseUp));
    },
    act: (now, action) => {
      if (action === 'char' || !roll(chance + chanceMore)) return;
      stacks = Math.min((now < until ? stacks : 0) + 1, maxStacks);
      until = now + seconds;
    },
  };
}

const BATTLES = { Fire: fireBattle, Water: waterBattle, Earth: earthBattle, Grass: grassBattle, Dark: darkBattle };
export type BattleAttribute = keyof typeof BATTLES;

/** 교체 스킬 시전이 끝난 뒤 필드에서 하는 행동 수 */
function fieldActions({ castSeconds, normalSeconds }: FairyTiming): number {
  return Math.max(Math.round((BATTLE.FIELD_SECONDS - castSeconds) / normalSeconds), 1);
}

/** 발동에 따라 켜지고 꺼지는 효과의 평균 배수. 늘 켜져 있는 스탯 (모든 스킬 데미지, 일반 몬스터 데미지) 은 넣지 않는다 */
export function averageBattleMultiplier(attribute: BattleAttribute, set: SetTotals, timing: FairyTiming): number {
  const random = seededRandom(BATTLE.SEED);
  const roll = (percent: number) => percent > 0 && random() * PERCENT_DIVISOR < percent;
  const battle = BATTLES[attribute](set, roll, random);
  const cool = 1 - Math.min(set.sums.get(STATS.COOL_REDUCTION) ?? 0, PERCENT_DIVISOR) / PERCENT_DIVISOR;
  const jobCooldowns = timing.jobCooldowns.map((seconds) => seconds * cool);
  const ticks = fieldActions(timing);
  const charEvery = timing.charSeconds === null ? 0 : Math.round(timing.charSeconds / timing.normalSeconds);
  let sum = 0;
  for (let field = 0; field < BATTLE.FIELD_COUNT; field += 1) {
    battle.enter();
    const cooldowns: JobCooldowns = {
      readyAt: jobCooldowns.map(() => 0),
      used: -1,
      usedByReset: false,
      reset: jobCooldowns.map(() => false),
    };
    for (let tick = 0; tick < ticks; tick += 1) {
      const now = timing.castSeconds + tick * timing.normalSeconds;
      // 이번 행동으로 건 버프는 다음 행동부터 붙는다
      sum += battle.multiplier(now);
      const job = cooldowns.readyAt.findIndex((at) => at <= now);
      if (job >= 0) {
        cooldowns.used = job;
        cooldowns.usedByReset = cooldowns.reset[job];
        cooldowns.reset[job] = false;
        cooldowns.readyAt[job] = now + jobCooldowns[job];
        battle.act(now, 'job', cooldowns);
      } else {
        battle.act(now, charEvery > 0 && (tick + 1) % charEvery === 0 ? 'char' : 'normal', cooldowns);
      }
    }
  }
  return sum / (BATTLE.FIELD_COUNT * ticks);
}

/** 한 번 행동할 때 chance (0 ~ 1) 로 걸리고 seconds 동안 가는 버프가 필드에 있는 동안 켜져 있는 비율. 처음에는 꺼져 있다 */
export function buffUptime(chance: number, seconds: number, timing: FairyTiming | undefined): number {
  if (chance <= 0) return 0;
  if (!timing) return 1;
  const actions = fieldActions(timing);
  const lasting = seconds / timing.normalSeconds;
  let sum = 0;
  for (let before = 0; before < actions; before += 1) {
    sum += 1 - Math.pow(1 - Math.min(chance, 1), Math.min(before, lasting));
  }
  return sum / actions;
}
