/**
 * 몬스터 종류 (일반, 보스, 히어로) 에 따라 바뀌는 특성: 같은 단계에 일반, 보스, 히어로 몬스터 셋이 나란히 있다.
 * 일반, 보스, 히어로 특성 추천은 이 칸이 서로 다르다 (트리에 표시한다).
 * "전투 특화 히어로" 특성은 대상이 아니라 히어로 종류에 따라 바뀌므로 넣지 않는다.
 * 방어 특성 (곡예, 방탄, 위기회피와 그 2) 은 추천이 대상과 관계없이 곡예 하나만 찍으므로 넣지 않는다
 */
import type { MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';

/** 설명에 몬스터 종류가 들어간 특성 */
const MONSTER_KIND_PATTERN = /(일반|보스|히어로) 몬스터/;
/** 히어로 종류에 따라 바뀌는 특성 (몬스터 종류 글이 들어 있어도 뺀다) */
const HERO_SPECIALTY_PATTERN = /전투 특화/;
/** 받는 피해 감소 특성 (방어 특성) */
const DEFENSE_STAT_PATTERN = /^damageReduction_/;

/** 몬스터 종류에 따라 바꿔 찍는 특성 번호 */
export function monsterKindTraitIds(traits: readonly MasteryTrait[]): Set<string> {
  return new Set(
    traits
      .filter(
        (trait) =>
          MONSTER_KIND_PATTERN.test(trait.desc) &&
          !HERO_SPECIALTY_PATTERN.test(trait.desc) &&
          !DEFENSE_STAT_PATTERN.test(trait.statName),
      )
      .map((trait) => trait.rNo),
  );
}
