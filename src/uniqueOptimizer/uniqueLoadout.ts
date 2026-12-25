/**
 * 유니크 옵션 배치: 아티팩트 유니크 옵션 칸과 전승된 능력 칸에 어떤 옵션을 다는가.
 * - 아티팩트: 장비마다 칸 수 (0 ~ 2) 는 그대로, 칸 값은 모두 같다 (평균 장비 레벨 범위 가운데, artifactSlotValue).
 *   한 장비에는 서로 다른 확률만 단다 → 확률별 칸 수만 고르면 되고, 가능한 조건은 "합 = 전체 칸 수, 확률 하나의 칸 수 ≤ 칸 있는 장비 수"
 *   (장비 칸이 2 이하라 이 조건이면 늘 장비마다 서로 다르게 나눌 수 있다, artifactAssignment)
 * - 전승된 능력: 열린 칸마다 등급은 그대로, 고른 옵션의 그 등급 최댓값 (DiceOption diceId 2 statMax). 같은 옵션을 여러 칸에 달 수 있다
 * - 후보 옵션은 두 곳 모두 UNIQUE_CANDIDATES 5종
 * - 기본 확률: 아티팩트 확률 합계 칸과 전승된 능력 칸 (고를 수 있는 칸) 을 비운 입력값 (baseValues) 에서 출발한다
 */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import { tableRows, type StatTables } from '@/data/statTables';
import {
  inheritGradeField,
  inheritStatField,
  inheritValueField,
  libraryArchiveLevel,
  openInheritSlots,
} from '@/calc/sources/heroWeaponCardPet/library';
import { parseGameNumber } from '@/calc/gameNumber';
import {
  ALCHEMY_UNIQUE_RANGE_TABLE,
  artifactSlotValue,
  artifactUniqueItems,
} from '@/uniqueOptimizer/artifactUniqueSlots';

const { ALCHEMY_SUM_FIELDS, ALCHEMY_SUM_DECIMALS, LIBRARY_DICE_ID } = CONSTS.usb;
const DICE_TABLE = 'DiceOption';
/** 전승된 능력 등급 (낮은 것부터) */
const INHERIT_GRADES = ['C', 'B', 'A', 'S', 'SS', 'SSS'] as const;

/** 아티팩트 유니크 옵션 확률 이름 → 합계 칸 */
const ARTIFACT_FIELD_BY_CHANCE: Record<string, string> = Object.fromEntries(
  Object.entries(ALCHEMY_SUM_FIELDS).map(([field, chance]) => [chance, field]),
);
/** 아티팩트 유니크 옵션 확률 7종 */
export const UNIQUE_CHANCES: readonly string[] = Object.values(ALCHEMY_SUM_FIELDS);
/**
 * 고르는 후보 옵션 (아티팩트 칸, 전승된 능력 칸 모두): 관통, 스위칭 부스트, 무자비, 스킬 콤보, 매직 가드.
 * 연타, 슈퍼 치명타와 전승된 능력의 다른 옵션 (공격력 등) 은 고르지 않는다
 */
export const UNIQUE_CANDIDATES: readonly string[] = ['spearAttack', 'switchingBoost', 'smite', 'skillCombo', 'barrier'];

/** 고를 수 있는 전승된 능력 칸 하나 */
export interface InheritSlot {
  /** 칸 번호 (1 ~ 8) */
  index: number;
  grade: string;
}

export interface UniqueResources {
  /** 장착 장비마다 유니크 옵션 칸 수 */
  itemSlotCounts: number[];
  /** 아티팩트 칸 하나의 값 (%) */
  slotValue: number;
  /** 고를 수 있는 전승된 능력 칸 (열려 있고 등급을 아는 칸) */
  inheritSlots: InheritSlot[];
  /** 등급 → (옵션 → 그 등급 최댓값) */
  inheritValues: Record<string, Record<string, number>>;
}

export interface UniqueLoadout {
  /** 확률 → 아티팩트 칸 수 (없으면 0) */
  artifact: Record<string, number>;
  /** inheritSlots 순서대로 고른 옵션 (스탯 이름) */
  inherit: string[];
}

/** 전승된 능력 등급별 옵션 최댓값 */
function inheritValueTable(tables: StatTables): Record<string, Record<string, number>> {
  const byGrade: Record<string, Record<string, number>> = {};
  const dice = tables[DICE_TABLE];
  for (const row of dice ? tableRows(dice) : []) {
    if (row.diceId !== LIBRARY_DICE_ID) continue;
    (byGrade[row.grade] ??= {})[row.statType] = Number(row.statMax);
  }
  return byGrade;
}

/** 칸 등급: 불러온 등급, 없으면 값이 들어가는 범위 중 가장 높은 등급 (범위가 겹쳐 짐작). 모르면 null */
function slotGrade(values: CalcValues, tables: StatTables, index: number): string | null {
  const saved = values[inheritGradeField(index)];
  if (saved) return saved;
  const stat = values[inheritStatField(index)];
  const parsed = parseGameNumber(values[inheritValueField(index)]);
  const dice = tables[DICE_TABLE];
  if (!stat || !parsed || !dice) return null;
  const value = Math.pow(10, parsed.log);
  const rows = tableRows(dice).filter(
    (row) =>
      row.diceId === LIBRARY_DICE_ID &&
      row.statType === stat &&
      Number(row.statMin) <= value &&
      value <= Number(row.statMax),
  );
  const grades = rows.map((row) => INHERIT_GRADES.indexOf(row.grade as (typeof INHERIT_GRADES)[number]));
  const best = Math.max(-1, ...grades);
  return best >= 0 ? INHERIT_GRADES[best] : null;
}

/** 지금 입력값의 자원. 아티팩트 장비 정보가 없으면 (세이브를 불러오지 않음) null */
export function uniqueResources(values: CalcValues, tables: StatTables): UniqueResources | null {
  const items = artifactUniqueItems(values);
  if (!items) return null;
  const openSlots = openInheritSlots(libraryArchiveLevel(values));
  const inheritSlots: InheritSlot[] = [];
  for (let index = 1; index <= openSlots; index += 1) {
    const grade = slotGrade(values, tables, index);
    if (grade) inheritSlots.push({ index, grade });
  }
  return {
    itemSlotCounts: items.map((item) => item.slots.length),
    slotValue: artifactSlotValue(items, tables[ALCHEMY_UNIQUE_RANGE_TABLE]),
    inheritSlots,
    inheritValues: inheritValueTable(tables),
  };
}

/** 지금 계정의 배치 (아티팩트 칸 종류별 수, 고를 수 있는 전승된 능력 칸의 옵션) */
export function currentLoadout(values: CalcValues, resources: UniqueResources): UniqueLoadout {
  const artifact: Record<string, number> = {};
  for (const item of artifactUniqueItems(values) ?? [])
    for (const slot of item.slots) artifact[slot.stat] = (artifact[slot.stat] ?? 0) + 1;
  return {
    artifact,
    inherit: resources.inheritSlots.map((slot) => values[inheritStatField(slot.index)] ?? ''),
  };
}

/** 아티팩트 배치가 가능한가: 칸 수 합 = 전체 칸, 확률 하나의 칸 수 ≤ 칸 있는 장비 수, 후보 옵션 (UNIQUE_CANDIDATES) 만 */
export function artifactFeasible(artifact: Record<string, number>, itemSlotCounts: readonly number[]): boolean {
  const total = itemSlotCounts.reduce((sum, count) => sum + count, 0);
  const items = itemSlotCounts.filter((count) => count > 0).length;
  let sum = 0;
  for (const [chance, count] of Object.entries(artifact)) {
    if (count === 0) continue;
    if (!UNIQUE_CANDIDATES.includes(chance) || count < 0 || count > items || !Number.isInteger(count)) return false;
    sum += count;
  }
  return sum === total;
}

/**
 * 장비마다 다는 확률 (장비 순서대로, 장비 안에서는 서로 다름). 장비마다 남은 칸 수가 가장 많은 확률부터 단다 (같으면 후보 순서).
 * 가능하지 않은 배치면 null
 */
export function artifactAssignment(
  artifact: Record<string, number>,
  itemSlotCounts: readonly number[],
): string[][] | null {
  if (!artifactFeasible(artifact, itemSlotCounts)) return null;
  const left = new Map(UNIQUE_CANDIDATES.map((stat) => [stat, artifact[stat] ?? 0]));
  return itemSlotCounts.map((slots) => {
    const chosen = [...left]
      .filter(([, count]) => count > 0)
      .sort((first, second) => second[1] - first[1])
      .slice(0, slots)
      .map(([stat]) => stat);
    for (const stat of chosen) left.set(stat, (left.get(stat) ?? 0) - 1);
    return chosen;
  });
}

/** 장비 하나에 같이 다는 옵션 묶음과 그런 장비 수 */
export interface ArtifactCombo {
  /** 후보 순서 */
  stats: string[];
  items: number;
}

/** 같은 옵션을 다는 장비끼리 묶은 목록 (장비 수가 많은 것부터, 칸 없는 장비는 뺀다). 가능하지 않은 배치면 null */
export function artifactCombos(
  artifact: Record<string, number>,
  itemSlotCounts: readonly number[],
): ArtifactCombo[] | null {
  const assigned = artifactAssignment(artifact, itemSlotCounts);
  if (!assigned) return null;
  const combos = new Map<string, ArtifactCombo>();
  for (const chosen of assigned) {
    if (chosen.length === 0) continue;
    const stats = UNIQUE_CANDIDATES.filter((stat) => chosen.includes(stat));
    const key = stats.join();
    combos.set(key, { stats, items: (combos.get(key)?.items ?? 0) + 1 });
  }
  return [...combos.values()].sort((left, right) => right.items - left.items);
}

/** 기본 입력값: 아티팩트 확률 합계와 고를 수 있는 전승된 능력 칸을 비운다 */
export function baseValues(values: CalcValues, resources: UniqueResources): CalcValues {
  const base: CalcValues = { ...values };
  for (const field of Object.keys(ALCHEMY_SUM_FIELDS)) base[field] = (0).toFixed(ALCHEMY_SUM_DECIMALS);
  for (const slot of resources.inheritSlots) {
    base[inheritStatField(slot.index)] = '';
    base[inheritValueField(slot.index)] = '';
  }
  return base;
}

/** 기본 입력값에 배치를 넣은 입력값 */
export function applyLoadout(base: CalcValues, resources: UniqueResources, loadout: UniqueLoadout): CalcValues {
  const next: CalcValues = { ...base };
  for (const [chance, count] of Object.entries(loadout.artifact)) {
    const field = ARTIFACT_FIELD_BY_CHANCE[chance];
    if (field) next[field] = (count * resources.slotValue).toFixed(ALCHEMY_SUM_DECIMALS);
  }
  resources.inheritSlots.forEach((slot, position) => {
    const stat = loadout.inherit[position];
    const value = stat ? resources.inheritValues[slot.grade]?.[stat] : undefined;
    next[inheritStatField(slot.index)] = value === undefined ? '' : stat;
    next[inheritValueField(slot.index)] = value === undefined ? '' : String(value);
  });
  return next;
}

/** 등급에서 고를 수 있는 전승된 능력 옵션 (후보 옵션 중 그 등급 값이 있는 것) */
export function inheritChoices(resources: UniqueResources, grade: string): string[] {
  return UNIQUE_CANDIDATES.filter((stat) => resources.inheritValues[grade]?.[stat] !== undefined);
}
