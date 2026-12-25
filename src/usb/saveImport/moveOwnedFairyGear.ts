/** 예전에 계정 공통 칸 하나에 저장한 보유 가호를 프리셋 칸 (게임 프리셋 공통, 샌드박스 따로) 으로 옮긴다 */
import { CALC_KEY_PREFIX, storedCalcValuesOf } from '@/calc/storeKeys';
import { useCalcStore } from '@/store/useCalcStore';
import {
  DEFAULT_PRESET_FIELD,
  DEFAULT_PRESET_KEY,
  PRESET_NAMES_FIELD,
  PRESET_OVERRIDES_FIELD,
  presetFieldChanges,
  shownPresetKey,
} from '@/usb/saveImport/contentPresets';
import { OWNED_FAIRY_GEAR_FIELD } from '@/usb/saveImport/fairyGearValues';

const OLD_KEY = 'account.fairyGearOwned';

/** 옮길 칸 목록 (저장소 칸 이름). 옮길 것이 없으면 빈 목록 */
export function ownedFairyGearMoves(storeValues: Record<string, string>): Record<string, string> {
  const owned = storeValues[OLD_KEY];
  if (!owned) return {};
  const values = storedCalcValuesOf(storeValues);
  const moved = { [OWNED_FAIRY_GEAR_FIELD]: owned };
  const presets = new Set(
    [PRESET_NAMES_FIELD, PRESET_OVERRIDES_FIELD].flatMap((field) => Object.keys(JSON.parse(values[field] || '{}'))),
  );
  const changes: Record<string, string> = {
    ...presetFieldChanges(values, Object.fromEntries([...presets].map((preset) => [preset, moved]))),
    // 지금 보이는 프리셋 (게임 프리셋이나 샌드박스)
    ...moved,
  };
  // 보이지 않는 샌드박스는 따로 둔 값에 넣는다. 보이는 중이면 이 값은 게임 프리셋의 기준이라 건드리지 않는다
  if (shownPresetKey(values) !== DEFAULT_PRESET_KEY && values[DEFAULT_PRESET_FIELD]) {
    changes[DEFAULT_PRESET_FIELD] = JSON.stringify({ ...JSON.parse(values[DEFAULT_PRESET_FIELD]), ...moved });
  }
  return {
    ...Object.fromEntries(Object.entries(changes).map(([field, value]) => [CALC_KEY_PREFIX + field, value])),
    [OLD_KEY]: '',
  };
}

export function moveOwnedFairyGear(): void {
  const { values, setValues } = useCalcStore.getState();
  const moves = ownedFairyGearMoves(values);
  if (Object.keys(moves).length > 0) setValues(moves);
}
