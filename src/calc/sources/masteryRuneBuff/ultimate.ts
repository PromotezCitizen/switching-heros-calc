/**
 * 얼티밋 특성 줄: "_pow_스탯_장착 펫 속성 수 / 편성 히어로 성별·속성 수 / 장착 스킬 종류 수" = × 값^개수,
 * "_per_스탯_HaveCostumeCnt" = 값 × 보유 코스튬 수, "_per_스탯_던전 기록" = 값 × 클리어 단계,
 * "_per_스탯_TargetUnit*" = 1슬롯 히어로 전투 특화가 같을 때 그 스탯, 개수 조건이 없는 "_per_스탯" = 그 스탯 줄.
 * 같은 스탯의 얼티밋 (이름 뒤에 2 가 붙은 짝) 은 "_pow_" 면 값을 먼저 더해 줄 하나로 만들고 ((값1 + 값2)^개수),
 * "_per_" 면 특성마다 줄을 따로 만들어 서로 곱한다 ((1 + 값1%) × (1 + 값2%)).
 * 확률 150%·200% 초과 얼티밋은 버프 탭 (chances.ts chanceUltimateLines) 이 만든다.
 * 아티팩트 유니크 옵션 수·스킬 문양 수 등 개수나 조건을 모르는 얼티밋은 줄 대신 이름만 돌려준다.
 * 기존 stat-calc.html equippedPetCounts·ultimateLines (755~785), renderEquipCounts 개수 부분 (404~429).
 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type RawTable, type StatTables } from '@/data/statTables';
import { heroFirstRow, slotHeroName } from '@/calc/sources/hero/character';
import { integerFieldValue } from '@/calc/sources/trainingRelic/fieldNumbers';
import { relicLinkFieldId } from '@/calc/sources/trainingRelic/relic';
import type { Line } from '@/calc/combine';
import type { CalcValues } from '@/calc/types';
import { multiplierPercentLog } from '@/calc/sources/masteryRuneBuff/buff';
import {
  masteryLevel,
  masteryTraits,
  traitName,
  traitValue,
  type MasteryTrait,
} from '@/calc/sources/masteryRuneBuff/mastery';
import type { SourceLabel } from '@/calc/sources/masteryRuneBuff/sourceLabel';

const {
  ULTIMATE_PET_COUNT_KEYS,
  ULTIMATE_HERO_ATTRIBUTE_COUNT_KEYS,
  ULTIMATE_SKILL_COUNT_KEYS,
  ULTIMATE_DUNGEON_RECORD_KEYS,
  ULTIMATE_TARGET_UNIT_KEYS,
  CHANCE_ULTIMATES,
  CHANCE_COUNT_ULTIMATES,
  ULTIMATE_HIDDEN_COUNT_STATS,
  ULTIMATE_PERK_COUNT_TARGETS,
  COSTUME_COUNT_KEY,
  COSTUME_COUNT_FIELD,
  PET_SLOT_FIELD_PREFIX,
  HERO_FIELDS,
  ULTIMATE_WEAPON_STAR_SUM_THRESHOLDS,
  ULTIMATE_SAME_GRADE_ALCHEMY_THRESHOLDS,
  ULTIMATE_COUNT_FIELDS,
  ULTIMATE_STICKER_COUNT_PATTERN,
  ULTIMATE_STICKER_TARGETS,
  ULTIMATE_HERO_SWAP_KEY,
  ULTIMATE_ARTIFACT_SLOT_SUM_KEY,
  ULTIMATE_TRANS_MISSION_KEY,
  ULTIMATE_PET_REGION_PREFIX,
  ULTIMATE_LAB_LEVEL_KEY,
  ULTIMATE_LIBRARY_PATTERN,
} = CONSTS.masteryRuneBuff;
const PET_SLOTS = CONSTS.heroWeaponCardPet.pet.SLOTS;
/** _pow_ / _per_ + 스탯 (밑줄 없는 한 단어) + 개수·조건 꼬리말 (없으면 개수 조건 없는 단순 스탯) */
const ULTIMATE_STAT_PATTERN = /^_(pow|per)_([A-Za-z]+)(?:_(\w+))?$/;
/** 얼티밋 "남자/여자 히어로 1명마다" 의 수 이름 → Character 표 gender 값 */
const ULTIMATE_GENDER_COUNT_KEYS: Record<string, string> = { EqMaleHeroCnt: '1', EqFemaleHeroCnt: '2' };
const SAME_GENDER_KEY = 'EqSameGenderHero';
const DIFFERENT_GENDER_KEY = 'EqDiffGenderHero';
const GENDER_PAIR_PATTERN = new RegExp(`^_per_(\\w+?)_(${SAME_GENDER_KEY}|${DIFFERENT_GENDER_KEY})$`);
const SAME_ATTRIBUTE_KEY = 'EqSameAttHero';
const DIFFERENT_ATTRIBUTE_KEY = 'EqDiffAttHero';
const ATTRIBUTE_PAIR_PATTERN = new RegExp(`^_per_(\\w+?)_(${SAME_ATTRIBUTE_KEY}|${DIFFERENT_ATTRIBUTE_KEY})$`);

const petAttributeCache = new WeakMap<RawTable, Map<string, string>>();

/** 펫 번호 → 속성 (같은 번호가 여러 행이면 나중 행, 기존과 같음) */
function petAttributes(petTable: RawTable): Map<string, string> {
  let attributes = petAttributeCache.get(petTable);
  if (!attributes) {
    attributes = new Map(tableRows(petTable).map((row) => [row.petId, row.attribute]));
    petAttributeCache.set(petTable, attributes);
  }
  return attributes;
}

/**
 * 펫 탭의 장착 펫 칸 (petSlot<번호>) 값을 칸 번호 순으로.
 * 칸 이름 목록 전체를 훑지 않고 칸 번호로 하나씩 읽는다 (읽은 칸만 구독하도록)
 */
export function equippedPetIds(values: CalcValues): string[] {
  const petIds: string[] = [];
  for (let slot = 1; slot <= PET_SLOTS; slot += 1) {
    const petId = values[PET_SLOT_FIELD_PREFIX + slot];
    if (petId !== undefined) petIds.push(petId);
  }
  return petIds;
}

/** 장착 펫 id 목록 → 속성별 수 (표에 없는 id 는 건너뜀) */
export function equippedPetCounts(petIds: readonly string[], petTable: RawTable): Record<string, number> {
  const attributes = petAttributes(petTable);
  const counts: Record<string, number> = {};
  for (const petId of petIds) {
    const attribute = attributes.get(petId);
    if (attribute !== undefined) counts[attribute] = (counts[attribute] ?? 0) + 1;
  }
  return counts;
}

/** 보유 코스튬 수 (음수·숫자 아님은 0) */
export function costumeCount(values: CalcValues): number {
  return Math.max(Number(values[COSTUME_COUNT_FIELD]) || 0, 0);
}

export interface UltimateResult {
  lines: Line[];
  /** 개수 대응을 몰라 줄을 만들지 않은 얼티밋 특성 이름 */
  skipped: string[];
}

/**
 * 1·2슬롯 히어로의 성별 번호 (Character 표 gender, 1 = 남 · 2 = 여, 앱 코드 확인). 비었거나 히어로 표에서 보유가 아닌 슬롯은 뺀다
 */
export function formationHeroGenders(values: CalcValues, tables: StatTables): string[] {
  return HERO_FIELDS.map((field) => heroFirstRow(tables, slotHeroName(values, tables, field))?.gender).filter(
    (gender): gender is string => !!gender,
  );
}

/** 1·2슬롯 히어로의 속성 (Character 표 attribute). 비었거나 히어로 표에서 보유가 아닌 슬롯은 뺀다 */
export function formationHeroAttributes(values: CalcValues, tables: StatTables): string[] {
  return HERO_FIELDS.map((field) => heroFirstRow(tables, slotHeroName(values, tables, field))?.attribute).filter(
    (attribute): attribute is string => !!attribute,
  );
}

/** 1·2슬롯 히어로의 전투 특화 (Character 표 targetUnit). 비었거나 히어로 표에서 보유가 아닌 슬롯은 뺀다 */
export function formationHeroTargetUnits(values: CalcValues, tables: StatTables): string[] {
  return HERO_FIELDS.map((field) => heroFirstRow(tables, slotHeroName(values, tables, field))?.targetUnit).filter(
    (unit): unit is string => !!unit,
  );
}

/** 슬롯 (1, 2) 히어로의 직업 (Character 표 job). 없는 슬롯이거나, 비었거나, 히어로 표에서 보유가 아니면 없음 */
export function formationHeroJob(values: CalcValues, tables: StatTables, slot: number): string | undefined {
  const field = HERO_FIELDS[slot - 1];
  return field ? heroFirstRow(tables, slotHeroName(values, tables, field))?.job || undefined : undefined;
}

/** 1·2슬롯 두 히어로가 다 있을 때 값이 같은지 / 다른지 (한 명이면 둘 다 아님) */
export function formationPair(formationValues: readonly string[]): { same: boolean; different: boolean } {
  const full = formationValues.length === HERO_FIELDS.length;
  const same = full && formationValues.every((value) => value === formationValues[0]);
  return { same, different: full && !same };
}

/** 1슬롯 히어로의 전투 특화 (Character 표 targetUnit: Boss / Normal / Hero). 비었으면 undefined */
export function slotHeroTargetUnit(values: CalcValues, tables: StatTables): string | undefined {
  return heroFirstRow(tables, slotHeroName(values, tables, HERO_FIELDS[0]))?.targetUnit || undefined;
}

/** 줄을 만들 때 다른 탭에서 가져오는 개수·조건 */
export interface UltimateContext {
  /** 스킬 탭 장착 5칸의 skillType 별 수 (equippedSkillTypeCounts) */
  skillTypeCounts?: Record<string, number>;
  /** 1슬롯 히어로의 전투 특화 (slotHeroTargetUnit) */
  targetUnit?: string;
  /** 두 히어로가 장착한 전용 무기 초월 ★ 합 (equippedWeaponStarSum) */
  weaponStarSum?: number;
  /** 장착 연성장비 중 같은 등급이 가장 많은 등급의 개수 (입력칸 alchemySameGradeMax) */
  alchemySameGradeCount?: number;
  /** 교체 등장 후 지속 효과 (HeroSwap) 가 켜진 시간 비율 % (입력칸 swapUptimePercent). 없으면 0 = 적용 안 함 */
  swapUptimePercent?: number;
  /** 모양 (stickerId) → 지금 프리셋 카드에 붙은 그 모양 배지 수 (stickerShapeCounts) */
  stickerCounts?: Record<string, number>;
  /** 장착 5칸 스킬에 켜 둔 문양 수 (equippedSkillPerkCount) */
  skillPerkCount?: number;
  /** 아티팩트 10칸 슬롯 레벨의 합 */
  artifactSlotLevelSum?: number;
  /** 계산하는 히어로가 낀 전용 무기의 클리어한 미션 수 */
  transMissionCount?: number;
  /** 속성 → 펫 지역 레벨 (펫 지역이 안 열렸으면 비움) */
  petRegionLevels?: Record<string, number>;
  /** 룬 미지의 비석 레벨 (룬 연구소가 안 열렸으면 0) */
  runeStoneLevel?: number;
  /** 직업 → 히어로의 기록 책 레벨 */
  libraryLevels?: Record<string, number>;
}

/**
 * 스탯 이름만 보고 계산할 수 있는 얼티밋인지 (개수·조건 값과 상관없음).
 * 확률 문턱 얼티밋 (CHANCE_ULTIMATES) 은 다른 탭 줄로 확률을 계산하는 버프 탭이 줄을 만든다
 */
export function ultimateComputable(statName: string): boolean {
  if (CHANCE_ULTIMATES[statName] || CHANCE_COUNT_ULTIMATES[statName] !== undefined) return true;
  if (ULTIMATE_HIDDEN_COUNT_STATS.includes(statName)) return true;
  if (GENDER_PAIR_PATTERN.test(statName) || ATTRIBUTE_PAIR_PATTERN.test(statName)) return true;
  const stickerMatch = ULTIMATE_STICKER_COUNT_PATTERN.exec(statName);
  if (stickerMatch) return ULTIMATE_STICKER_TARGETS[stickerMatch[1]] !== undefined;
  if (ULTIMATE_LIBRARY_PATTERN.test(statName)) return true;
  const match = ULTIMATE_STAT_PATTERN.exec(statName);
  if (!match) return false;
  const [, kind, , countKey] = match;
  // 개수 조건이 없는 단순 스탯 (예: 전용 스킬 데미지 n% 증가). 이름에 개수가 안 붙었지만 개수를 곱하는 것은 제외
  if (!countKey) return kind === 'per' && !ULTIMATE_HIDDEN_COUNT_STATS.includes(statName);
  if (kind === 'pow') {
    return Boolean(
      ULTIMATE_HERO_ATTRIBUTE_COUNT_KEYS[countKey] ||
      ULTIMATE_GENDER_COUNT_KEYS[countKey] ||
      ULTIMATE_PET_COUNT_KEYS[countKey] ||
      ULTIMATE_SKILL_COUNT_KEYS[countKey],
    );
  }
  return (
    countKey === COSTUME_COUNT_KEY ||
    countKey === ULTIMATE_HERO_SWAP_KEY ||
    countKey === ULTIMATE_ARTIFACT_SLOT_SUM_KEY ||
    countKey === ULTIMATE_TRANS_MISSION_KEY ||
    countKey === ULTIMATE_LAB_LEVEL_KEY ||
    countKey.startsWith(ULTIMATE_PET_REGION_PREFIX) ||
    ULTIMATE_WEAPON_STAR_SUM_THRESHOLDS[countKey] !== undefined ||
    ULTIMATE_SAME_GRADE_ALCHEMY_THRESHOLDS[countKey] !== undefined ||
    ULTIMATE_COUNT_FIELDS[countKey] !== undefined ||
    Boolean(ULTIMATE_DUNGEON_RECORD_KEYS[countKey] || ULTIMATE_TARGET_UNIT_KEYS[countKey])
  );
}

/** 켠 얼티밋 중 계산하지 못하는 것의 이름 (특성 레벨 칸만 읽는다) */
export function skippedUltimateNames(values: CalcValues, masteryTable: RawTable, sourceLabel: SourceLabel): string[] {
  return masteryTraits(masteryTable)
    .filter((trait) => trait.ultimate && masteryLevel(values, trait) > 0 && !ultimateComputable(trait.statName))
    .map((trait) => traitName(trait, sourceLabel));
}

/** 찍은 얼티밋을 줄 하나로 만들 묶음으로 나눈다 (처음 나온 순서): 같은 스탯의 "_pow_" 는 한 묶음, 나머지는 하나씩 */
function learnedUltimateGroups(values: CalcValues, masteryTable: RawTable): MasteryTrait[][] {
  const groups = new Map<string, MasteryTrait[]>();
  for (const trait of masteryTraits(masteryTable)) {
    if (!trait.ultimate || !(masteryLevel(values, trait) > 0)) continue;
    const key = trait.statName.startsWith('_pow_') ? trait.statName : trait.rNo;
    const group = groups.get(key);
    if (group) group.push(trait);
    else groups.set(key, [trait]);
  }
  return [...groups.values()];
}

export function ultimateLines(
  values: CalcValues,
  masteryTable: RawTable,
  petTable: RawTable,
  petIds: readonly string[],
  sourceLabel: SourceLabel,
  heroGenders: readonly string[] = [],
  heroAttributes: readonly string[] = [],
  context: UltimateContext = {},
): UltimateResult {
  const result: UltimateResult = { lines: [], skipped: [] };
  const petCounts = equippedPetCounts(petIds, petTable);
  const costumes = costumeCount(values);
  const genderPair = formationPair(heroGenders);
  const attributePair = formationPair(heroAttributes);
  const skillTypeCounts = context.skillTypeCounts ?? {};
  /** 줄을 만든 특성 번호 → 그 줄에 값을 더한 다른 특성 번호 */
  const mergedTraitNos = new Map<string, string[]>();
  for (const group of learnedUltimateGroups(values, masteryTable)) {
    const [trait, ...merged] = group;
    const name = group.map((item) => traitName(item, sourceLabel)).join(', ');
    if (merged.length)
      mergedTraitNos.set(
        trait.rNo,
        merged.map((item) => item.rNo),
      );
    // 조건 모양이 아니거나 개수를 모르는 얼티밋은 계산하지 못한다
    if (!ultimateComputable(trait.statName)) {
      result.skipped.push(name);
      continue;
    }
    // 확률 문턱 얼티밋은 버프 탭 줄 (chanceUltimateLines)
    if (CHANCE_ULTIMATES[trait.statName] || CHANCE_COUNT_ULTIMATES[trait.statName] !== undefined) continue;
    const value = group.reduce((sum, item) => sum + traitValue(item, masteryLevel(values, item)), 0);
    // 같은 / 다른 성별·속성 히어로 장착 시 스킬 데미지: 1·2슬롯 두 히어로를 비교 (두 명 다 있을 때만)
    const pairMatch = GENDER_PAIR_PATTERN.exec(trait.statName) ?? ATTRIBUTE_PAIR_PATTERN.exec(trait.statName);
    if (pairMatch) {
      const [, stat, pairKey] = pairMatch;
      const applies =
        (pairKey === SAME_GENDER_KEY && genderPair.same) ||
        (pairKey === DIFFERENT_GENDER_KEY && genderPair.different) ||
        (pairKey === SAME_ATTRIBUTE_KEY && attributePair.same) ||
        (pairKey === DIFFERENT_ATTRIBUTE_KEY && attributePair.different);
      if (applies) result.lines.push({ traitNo: trait.rNo, source: name, stat: `_per_${stat}`, value });
      continue;
    }
    // 배지 모양 컬렉션: 그 모양 배지 수만큼 거듭 곱함 (전투 특화 대상은 1슬롯 히어로 특화가 맞을 때만)
    const stickerMatch = ULTIMATE_STICKER_COUNT_PATTERN.exec(trait.statName);
    if (stickerMatch) {
      const target = ULTIMATE_STICKER_TARGETS[stickerMatch[1]];
      const count = context.stickerCounts?.[stickerMatch[1]] ?? 0;
      if (count && (!target.targetUnit || context.targetUnit === target.targetUnit)) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.stickerSource', { name, value, count }),
          stat: target.stat,
          log: multiplierPercentLog(count * Math.log10(value)),
        });
      }
      continue;
    }
    // 스킬 문양 개수 × 값 %: 장착 5칸 스킬에 켜 둔 문양 수
    if (ULTIMATE_HIDDEN_COUNT_STATS.includes(trait.statName)) {
      const count = context.skillPerkCount ?? 0;
      if (count) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.perkSource', { name, count }),
          stat: ULTIMATE_PERK_COUNT_TARGETS[trait.statName],
          value: value * count,
        });
      }
      continue;
    }
    // 히어로의 기록 책 레벨 × 값 %: 그 직업 히어로 스킬 데미지 (직업 판정은 스탯 이름이 한다)
    const libraryMatch = ULTIMATE_LIBRARY_PATTERN.exec(trait.statName);
    if (libraryMatch) {
      const bookLevel = context.libraryLevels?.[libraryMatch[2]] ?? 0;
      if (bookLevel) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.countSource', { name, count: bookLevel }),
          stat: `_per_${libraryMatch[1]}`,
          value: value * bookLevel,
        });
      }
      continue;
    }
    const [, kind, target, countKey] = ULTIMATE_STAT_PATTERN.exec(trait.statName) as RegExpExecArray;
    const stat = `_per_${target}`;
    if (!countKey) {
      result.lines.push({ traitNo: trait.rNo, source: name, stat: trait.statName, value });
    } else if (kind === 'pow') {
      // × 값^개수: 불·물·땅 / 남자·여자 히어로 (편성 = 1·2슬롯), 장착 펫 속성, 장착 스킬 종류
      let count: number;
      let labelKey = 'calc.ultimate.heroSource';
      if (ULTIMATE_HERO_ATTRIBUTE_COUNT_KEYS[countKey]) {
        count = heroAttributes.filter((attribute) => attribute === ULTIMATE_HERO_ATTRIBUTE_COUNT_KEYS[countKey]).length;
      } else if (ULTIMATE_GENDER_COUNT_KEYS[countKey]) {
        count = heroGenders.filter((gender) => gender === ULTIMATE_GENDER_COUNT_KEYS[countKey]).length;
      } else if (ULTIMATE_PET_COUNT_KEYS[countKey]) {
        count = petCounts[ULTIMATE_PET_COUNT_KEYS[countKey]] ?? 0;
        labelKey = 'calc.ultimate.petSource';
      } else {
        count = skillTypeCounts[ULTIMATE_SKILL_COUNT_KEYS[countKey]] ?? 0;
        labelKey = 'calc.ultimate.skillSource';
      }
      if (count) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel(labelKey, { name, value, count }),
          stat,
          log: multiplierPercentLog(count * Math.log10(value)),
        });
      }
    } else if (
      countKey === ULTIMATE_ARTIFACT_SLOT_SUM_KEY ||
      countKey === ULTIMATE_TRANS_MISSION_KEY ||
      countKey === ULTIMATE_LAB_LEVEL_KEY ||
      countKey.startsWith(ULTIMATE_PET_REGION_PREFIX)
    ) {
      // 개수 × 값 %: 아티팩트 칸 레벨 합, 전용 무기 클리어 미션 수, 룬 미지의 비석 레벨, 펫 지역 레벨
      const count =
        countKey === ULTIMATE_ARTIFACT_SLOT_SUM_KEY
          ? (context.artifactSlotLevelSum ?? 0)
          : countKey === ULTIMATE_TRANS_MISSION_KEY
            ? (context.transMissionCount ?? 0)
            : countKey === ULTIMATE_LAB_LEVEL_KEY
              ? (context.runeStoneLevel ?? 0)
              : (context.petRegionLevels?.[countKey.slice(ULTIMATE_PET_REGION_PREFIX.length)] ?? 0);
      if (count) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.countSource', { name, count }),
          stat,
          value: value * count,
        });
      }
    } else if (countKey === COSTUME_COUNT_KEY) {
      if (costumes) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.costumeSource', { name, count: costumes }),
          stat,
          value: value * costumes,
        });
      }
    } else if (ULTIMATE_DUNGEON_RECORD_KEYS[countKey]) {
      // 던전 클리어 단계 × 값 % (유물 연동 칸의 던전 기록)
      const record = integerFieldValue(values, relicLinkFieldId(ULTIMATE_DUNGEON_RECORD_KEYS[countKey]));
      if (record) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.dungeonSource', { name, count: record }),
          stat,
          value: value * record,
        });
      }
    } else if (ULTIMATE_WEAPON_STAR_SUM_THRESHOLDS[countKey] !== undefined) {
      // 두 히어로가 장착한 전용 무기 초월 ★ 합이 문턱 이상일 때만
      const starSum = context.weaponStarSum ?? 0;
      if (starSum >= ULTIMATE_WEAPON_STAR_SUM_THRESHOLDS[countKey]) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.weaponStarSource', { name, count: starSum }),
          stat,
          value,
        });
      }
    } else if (ULTIMATE_SAME_GRADE_ALCHEMY_THRESHOLDS[countKey] !== undefined) {
      // 같은 등급 연성장비가 문턱 개수 이상일 때만
      const sameGrade = context.alchemySameGradeCount ?? 0;
      if (sameGrade >= ULTIMATE_SAME_GRADE_ALCHEMY_THRESHOLDS[countKey]) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.alchemySameGradeSource', { name, count: sameGrade }),
          stat,
          value,
        });
      }
    } else if (ULTIMATE_COUNT_FIELDS[countKey] !== undefined) {
      // 개수 × 값 %: 전용 무기 SSS 옵션 수 · SSS 배지 수 (입력칸)
      const count = Math.max(Number(values[ULTIMATE_COUNT_FIELDS[countKey]]) || 0, 0);
      if (count) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.countSource', { name, count }),
          stat,
          value: value * count,
        });
      }
    } else if (countKey === ULTIMATE_HERO_SWAP_KEY) {
      // 교체 등장 후 20초간: 켜진 시간 비율만큼의 평균 (줄 하나 = × (1 + 값 × 비율 / 100))
      const uptime = context.swapUptimePercent ?? 0;
      if (uptime > 0) {
        result.lines.push({
          traitNo: trait.rNo,
          source: sourceLabel('calc.ultimate.heroSwapSource', { name, percent: uptime }),
          stat,
          value: (value * uptime) / 100,
        });
      }
    } else if (context.targetUnit === ULTIMATE_TARGET_UNIT_KEYS[countKey]) {
      // 전투 특화 히어로 스탯: 계산하는 히어로 (1슬롯) 의 전투 특화가 같을 때만
      result.lines.push({
        traitNo: trait.rNo,
        source: sourceLabel('calc.ultimate.targetUnitSource', { name }),
        stat,
        value,
      });
    }
  }
  for (const line of result.lines) {
    const merged = line.traitNo && mergedTraitNos.get(line.traitNo);
    if (merged) line.mergedTraitNos = merged;
  }
  return result;
}

export interface UltimateCounts {
  /** 장착 펫 속성 → 수 (펫 칸 순서대로 처음 나온 순) */
  petAttributes: Record<string, number>;
  /** 1·2슬롯 히어로의 성별 번호 → 수 */
  heroGenders: Record<string, number>;
  /** 1·2슬롯 히어로의 속성 → 수 */
  heroAttributes: Record<string, number>;
}

/** 얼티밋 특성 개수 안내 (참고용, 앱 코드상 화면 증가 % 에 이미 포함). 히어로는 이름으로 캐릭터 표 첫 행을 찾음 */
export function ultimateCounts(values: CalcValues, petTable: RawTable, characterTable: RawTable): UltimateCounts {
  const counts: UltimateCounts = {
    petAttributes: equippedPetCounts(equippedPetIds(values), petTable),
    heroGenders: {},
    heroAttributes: {},
  };
  const characters = tableRows(characterTable);
  for (const field of HERO_FIELDS) {
    const name = (values[field] ?? '').trim();
    const hero = characters.find((row) => row.name === name);
    if (!hero) continue;
    counts.heroGenders[hero.gender] = (counts.heroGenders[hero.gender] ?? 0) + 1;
    counts.heroAttributes[hero.attribute] = (counts.heroAttributes[hero.attribute] ?? 0) + 1;
  }
  return counts;
}
