/**
 * 몬스터 종류 (일반, 보스, 히어로) 에 따라 바뀌는 특성: 같은 단계에 일반, 보스, 히어로 몬스터 셋이 나란히 있다.
 * 특성 추천은 일반 스테이지로 한 번만 계산하므로, 이 칸은 대상에 맞는 몬스터 종류로 바꿔 찍는다.
 * "전투 특화 히어로" 특성은 대상이 아니라 히어로 종류에 따라 바뀌므로 넣지 않는다
 */
import type { MasteryTrait } from '@/calc/sources/masteryRuneBuff/mastery';

/** 설명에 몬스터 종류가 들어간 특성 */
const MONSTER_KIND_PATTERN = /(일반|보스|히어로) 몬스터/;
/** 히어로 종류에 따라 바뀌는 특성 (몬스터 종류 글이 들어 있어도 뺀다) */
const HERO_SPECIALTY_PATTERN = /전투 특화/;

/** 몬스터 종류에 따라 바꿔 찍는 특성 번호 */
export function monsterKindTraitIds(traits: readonly MasteryTrait[]): Set<string> {
  return new Set(
    traits
      .filter((trait) => MONSTER_KIND_PATTERN.test(trait.desc) && !HERO_SPECIALTY_PATTERN.test(trait.desc))
      .map((trait) => trait.rNo),
  );
}
