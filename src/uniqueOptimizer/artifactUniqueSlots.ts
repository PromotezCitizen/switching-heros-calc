/**
 * 아티팩트 장착 장비마다의 장비 레벨과 유니크 옵션 칸 (세이브 불러오기가 칸 ALCHEMY_UNIQUE_SLOTS_FIELD 에 JSON 으로 적는다).
 * 유니크 옵션 추천은 칸의 종류는 버리고 장비마다 칸 수, 그리고 칸 하나의 값만 쓴다 (한 장비에는 서로 다른 확률만 단다).
 * 칸 하나의 값 = 장착 장비 평균 장비 레벨에서 나오는 유니크 옵션 범위 (모든 등급) 의 가운데 (표 AlchemyUniqueRange)
 */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import { tableRows, type RawTable } from '@/data/statTables';

/** 칸 하나: 확률 이름 (doubleAttack, spearAttack …) 과 값 (%) */
export interface ArtifactUniqueSlot {
  stat: string;
  value: number;
}

/** 장비 하나: 장비 레벨과 유니크 옵션 칸들 (0 ~ 2칸) */
export interface ArtifactUniqueItem {
  level: number;
  slots: ArtifactUniqueSlot[];
}

/** 유니크 옵션 범위 표 이름 */
export const ALCHEMY_UNIQUE_RANGE_TABLE = 'AlchemyUniqueRange';

function isSlot(slot: unknown): slot is ArtifactUniqueSlot {
  if (typeof slot !== 'object' || slot === null) return false;
  const { stat, value } = slot as Record<string, unknown>;
  return typeof stat === 'string' && typeof value === 'number' && Number.isFinite(value);
}

function toItem(item: unknown): ArtifactUniqueItem {
  if (typeof item !== 'object' || item === null) return { level: 0, slots: [] };
  const { level, slots } = item as Record<string, unknown>;
  return {
    level: typeof level === 'number' && Number.isFinite(level) ? level : 0,
    slots: Array.isArray(slots) ? slots.filter(isSlot) : [],
  };
}

/** 칸 글 → 장비 목록. 비었거나 읽을 수 없으면 null (세이브를 불러오지 않은 계정) */
export function parseArtifactUniqueSlots(text: string | undefined): ArtifactUniqueItem[] | null {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.map(toItem) : null;
  } catch {
    return null;
  }
}

/** 입력값에서 장비 목록 */
export function artifactUniqueItems(values: CalcValues): ArtifactUniqueItem[] | null {
  return parseArtifactUniqueSlots(values[CONSTS.usb.ALCHEMY_UNIQUE_SLOTS_FIELD]);
}

/** 장비 평균 장비 레벨 (반올림). 장비가 없으면 0 */
export function averageItemLevel(items: readonly ArtifactUniqueItem[]): number {
  if (items.length === 0) return 0;
  return Math.round(items.reduce((sum, item) => sum + item.level, 0) / items.length);
}

/** 칸 하나의 값: 평균 장비 레벨의 유니크 옵션 범위 가운데 (%). 표에 없는 레벨 (유니크 옵션이 붙기 전) 이면 0 */
export function artifactSlotValue(items: readonly ArtifactUniqueItem[], rangeTable: RawTable | undefined): number {
  const level = String(averageItemLevel(items));
  const row = rangeTable ? tableRows(rangeTable).find((candidate) => candidate.itemLv === level) : undefined;
  return row ? (Number(row.statMin) + Number(row.statMax)) / 2 : 0;
}
