/**
 * 유니크 옵션 선별에 쓰는 특성 배분: 켜는 얼티밋 수는 지금 배분 그대로 두고, 배치의 확률에 맞춰 얼티밋을 바꾼다.
 * 문턱 얼티밋 (확률 150% · 200% 초과) 은 문턱을 넘을 때만 값이 있고 못 넘으면 0 이라, 대미지가 큰 순서로 고르면
 * 문턱을 지키는 배치는 문턱 얼티밋을, 버리는 배치는 다음으로 센 얼티밋을 켠 상태로 비교된다
 */
import { CONSTS } from '@/CONSTS';
import type { Chances } from '@/calc/sources/masteryRuneBuff/chances';
import { traitValue, type MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';
import { isUnlocked, levelOf, type Allocation } from '@/masteryOptimizer/rules';

const { CHANCE_ULTIMATES } = CONSTS.masteryRuneBuff;
const { PERCENT_DIVISOR } = CONSTS.dpm;

export interface ScreenAllocationOptions {
  traits: MasteryTrait[];
  /** 지금 배분 */
  allocation: Allocation;
  /** 배분 → 효율 log10 (지금 배치에서). 문턱 얼티밋이 아닌 얼티밋의 대미지를 한 번씩 잰다 */
  evaluate: (allocation: Allocation) => number;
  userLevel: number;
  /** 새로 켜지 않는 특성 (traitPolicyFor 의 ignored) */
  ignored: ReadonlySet<string>;
}

function withoutTrait(allocation: Allocation, rNo: string): Allocation {
  const next = { ...allocation };
  delete next[rNo];
  return next;
}

/** 배치의 확률 → 그 배치에서 쓸 배분. 바꿀 얼티밋이 없으면 지금 배분을 그대로 돌려준다 */
export function makeScreenAllocation({
  traits,
  allocation,
  evaluate,
  userLevel,
  ignored,
}: ScreenAllocationOptions): (chances: Chances) => Allocation {
  const isOn = (trait: MasteryTrait) => levelOf(allocation, trait) > 0;
  const base = evaluate(allocation);
  const entries = traits
    .filter(
      (trait) =>
        trait.ultimate &&
        (isOn(trait) || (!ignored.has(trait.rNo) && isUnlocked(traits, trait, allocation, userLevel))),
    )
    .map((trait) => {
      const rule = CHANCE_ULTIMATES[trait.statName];
      if (rule) return { trait, rule, gain: Math.log10(1 + traitValue(trait, trait.maxLevel) / PERCENT_DIVISOR) };
      const gain = isOn(trait)
        ? base - evaluate(withoutTrait(allocation, trait.rNo))
        : evaluate({ ...allocation, [trait.rNo]: trait.maxLevel }) - base;
      return { trait, rule, gain };
    });
  const onCount = entries.filter(({ trait }) => isOn(trait)).length;

  return (chances) => {
    const ranked = entries
      .map(({ trait, rule, gain }) => ({
        trait,
        gain: rule && !((chances[rule.chance] ?? 0) > rule.threshold) ? 0 : gain,
      }))
      // 대미지가 같으면 지금 켜진 것을 먼저 (까닭 없이 바꾸지 않게)
      .sort((left, right) => right.gain - left.gain || Number(isOn(right.trait)) - Number(isOn(left.trait)));
    const picked = new Set(ranked.slice(0, onCount).map(({ trait }) => trait.rNo));
    if (entries.every(({ trait }) => picked.has(trait.rNo) === isOn(trait))) return allocation;
    const next = { ...allocation };
    for (const { trait } of entries) {
      if (picked.has(trait.rNo)) next[trait.rNo] = trait.maxLevel;
      else delete next[trait.rNo];
    }
    return next;
  };
}
