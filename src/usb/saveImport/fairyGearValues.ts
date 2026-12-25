/**
 * 저장 데이터 Equip 의 가호 → 보유 가호와 장착한 가호 (둘 다 계산기 칸: 샌드박스는 따로 갖고, 보유는 게임 프리셋끼리 같다).
 * 보유 형식: `가호번호:성장 단계;다음 가호` (성장 단계 = 그 가호의 시작 등급 0성부터 센 순서, 0 부터)
 * 장착 형식: `가호번호,가호번호,…` (장착 순서, 화면에서 비운 칸은 빈 글)
 */
import { readDictionary, type SaveDictionary } from '@/usb/saveImport/saveDictionary';

export const OWNED_FAIRY_GEAR_FIELD = 'fairyGearOwned';
export const EQUIPPED_FAIRY_GEAR_FIELD = 'fairyGearEquipped';
const GEAR_SEPARATOR = ';';
const LEVEL_SEPARATOR = ':';
const SLOT_SEPARATOR = ',';
/** 프리셋이 장착 목록을 따로 고르지 않았을 때 쓰는 목록 */
const DEFAULT_LOADOUT = 0;

/** 가호가 없던 버전이나 해금 전 저장에는 없는 칸들 */
export interface FairyGearSave {
  fairyBlessingDataDic?: SaveDictionary<number, { fairyBlessingId: number; lv: number }>;
  /** 장착 목록 번호 → 칸마다 장착한 가호 */
  equipFairyBlessingDataDic?: SaveDictionary<number, { slotList: { fairyBlessingId: number }[] }>;
  /** 프리셋 → 장착 목록 번호 */
  fairyPresetDic?: SaveDictionary<number, number>;
}

export interface OwnedFairyGear {
  gearId: string;
  level: number;
}

export function ownedFairyGearText(equip: FairyGearSave): string {
  if (!equip.fairyBlessingDataDic) return '';
  return formatOwnedFairyGear(
    [...readDictionary(equip.fairyBlessingDataDic).values()].map((gear) => ({
      gearId: String(gear.fairyBlessingId),
      level: gear.lv,
    })),
  );
}

/** 보유 가호 목록 → 저장 글 (가호 번호 순) */
export function formatOwnedFairyGear(owned: OwnedFairyGear[]): string {
  return [...owned]
    .sort((left, right) => Number(left.gearId) - Number(right.gearId))
    .map((gear) => gear.gearId + LEVEL_SEPARATOR + gear.level)
    .join(GEAR_SEPARATOR);
}

export function parseOwnedFairyGear(text: string): OwnedFairyGear[] {
  if (!text) return [];
  return text.split(GEAR_SEPARATOR).map((part) => {
    const [gearId, level] = part.split(LEVEL_SEPARATOR);
    return { gearId, level: Number(level) || 0 };
  });
}

export function equippedFairyGearText(equip: FairyGearSave, presetKey: number): string {
  if (!equip.equipFairyBlessingDataDic) return '';
  const chosen = equip.fairyPresetDic ? readDictionary(equip.fairyPresetDic).get(presetKey) : undefined;
  const loadout = readDictionary(equip.equipFairyBlessingDataDic).get(chosen ?? DEFAULT_LOADOUT);
  return (loadout?.slotList ?? [])
    .map((slot) => slot.fairyBlessingId)
    .filter((gearId) => gearId > 0)
    .join(SLOT_SEPARATOR);
}

export function parseEquippedFairyGear(text: string | undefined): string[] {
  return text ? text.split(SLOT_SEPARATOR).filter((gearId) => gearId !== '') : [];
}

/** 장착 글 → 칸마다 가호 번호 (빈 칸은 빈 글) */
export function equippedFairyGearSlots(text: string | undefined, slotCount: number): string[] {
  const slots = text ? text.split(SLOT_SEPARATOR) : [];
  return Array.from({ length: slotCount }, (_, index) => slots[index] ?? '');
}

/** 칸마다 가호 번호 → 장착 글 (모두 비었으면 빈 글) */
export function equippedFairyGearSlotsText(slots: string[]): string {
  return slots.some((gearId) => gearId !== '') ? slots.join(SLOT_SEPARATOR) : '';
}
