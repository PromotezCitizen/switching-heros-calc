/**
 * 저장 데이터 Equip 의 가호 → 보유 가호 (공통 입력 한 칸) 와 장착한 가호 (프리셋마다 다를 수 있는 계산기 칸).
 * 보유 형식: `가호번호:성장 단계;다음 가호` (성장 단계 = 그 가호의 시작 등급 0성부터 센 순서, 0 부터)
 * 장착 형식: `가호번호,가호번호,…` (장착 순서)
 */
import { readDictionary, type SaveDictionary } from '@/usb/saveImport/saveDictionary';

export const OWNED_FAIRY_GEAR_KEY = 'account.fairyGearOwned';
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
  return [...readDictionary(equip.fairyBlessingDataDic).values()]
    .sort((left, right) => left.fairyBlessingId - right.fairyBlessingId)
    .map((gear) => `${gear.fairyBlessingId}${LEVEL_SEPARATOR}${gear.lv}`)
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
  return text ? text.split(SLOT_SEPARATOR) : [];
}
