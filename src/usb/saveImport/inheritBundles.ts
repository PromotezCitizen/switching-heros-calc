/**
 * 전승된 능력 묶음: 게임은 전승된 능력을 묶음 여러 개로 두고, 프리셋마다 쓰는 묶음을 고른다
 * (저장 Char._libraryData._optionDic 묶음, _presetDic 프리셋 → 묶음).
 * 계산은 프리셋의 칸 (inheritStat<n>, inheritValue<n>) 을 읽으므로, 묶음을 고치거나 프리셋의 묶음을 바꾸면
 * 그 묶음을 쓰는 프리셋의 칸을 함께 바꾼다. 묶음 정보가 없으면 (불러온 적 없음, 기본 프리셋) 칸을 직접 고친다
 */
import { CONSTS } from '@/CONSTS';
import { inheritGradeField, inheritStatField, inheritValueField } from '@/calc/sources/heroWeaponCardPet/library';
import type { CalcValues } from '@/calc/types';
import {
  DEFAULT_PRESET_KEY,
  INHERIT_BUNDLES_FIELD,
  INHERIT_PRESET_BUNDLES_FIELD,
  PRESET_NAMES_FIELD,
  presetFieldChanges,
} from '@/usb/saveImport/contentPresets';

const { INHERIT_ROWS } = CONSTS.heroWeaponCardPet.library;
const { LIBRARY_OPTION_KEY } = CONSTS.usb;

export interface InheritOption {
  stat: string;
  value: string;
  /** 칸 등급 (C ~ SSS, 세이브에서 불러온 것만) */
  grade?: string;
}
export type InheritBundles = Record<string, InheritOption[]>;

function parseObject<Value>(text: string | undefined): Record<string, Value> {
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Value>) : {};
  } catch {
    return {};
  }
}

/** 묶음 목록 (묶음 키 → 능력 목록). 불러온 적이 없으면 빈 객체 */
export function inheritBundles(values: CalcValues): InheritBundles {
  return parseObject<InheritOption[]>(values[INHERIT_BUNDLES_FIELD]);
}

/** 묶음 키 목록 (작은 것부터) */
export function inheritBundleKeys(values: CalcValues): number[] {
  return Object.keys(inheritBundles(values))
    .map(Number)
    .sort((left, right) => left - right);
}

/** 게임 프리셋이 쓰는 묶음 키 (적혀 있지 않으면 기본 묶음). 묶음 정보가 없거나 기본 프리셋이면 null */
export function presetInheritBundle(values: CalcValues, preset: number): number | null {
  if (preset === DEFAULT_PRESET_KEY || inheritBundleKeys(values).length === 0) return null;
  return parseObject<number>(values[INHERIT_PRESET_BUNDLES_FIELD])[String(preset)] ?? LIBRARY_OPTION_KEY;
}

/** 그 묶음을 쓰는 게임 프리셋 키 (이름이 있는 프리셋 중, 작은 것부터) */
export function presetsUsingBundle(values: CalcValues, bundle: number): number[] {
  return Object.keys(parseObject(values[PRESET_NAMES_FIELD]))
    .map(Number)
    .filter((preset) => presetInheritBundle(values, preset) === bundle)
    .sort((left, right) => left - right);
}

/** 묶음의 능력 목록 → 전승된 능력 칸 값 (칸 1 ~ INHERIT_ROWS, 남는 칸은 빈칸) */
export function bundleFieldValues(options: readonly InheritOption[] | undefined): Record<string, string> {
  const fields: Record<string, string> = {};
  for (let slot = 1; slot <= INHERIT_ROWS; slot += 1) {
    fields[inheritStatField(slot)] = options?.[slot - 1]?.stat ?? '';
    fields[inheritValueField(slot)] = options?.[slot - 1]?.value ?? '';
    fields[inheritGradeField(slot)] = options?.[slot - 1]?.grade ?? '';
  }
  return fields;
}

/** 전승된 능력 칸 값 → 능력 목록 (뒤쪽 빈 칸은 뺀다) */
function optionsOfFields(fields: Record<string, string>): InheritOption[] {
  const options: InheritOption[] = [];
  for (let slot = 1; slot <= INHERIT_ROWS; slot += 1) {
    const grade = fields[inheritGradeField(slot)];
    options.push({
      stat: fields[inheritStatField(slot)] ?? '',
      value: fields[inheritValueField(slot)] ?? '',
      ...(grade ? { grade } : {}),
    });
  }
  while (options.length > 0 && !options[options.length - 1].stat && !options[options.length - 1].value) options.pop();
  return options;
}

/** 묶음의 칸 하나를 고친다: 묶음 목록을 바꾸고, 그 묶음을 쓰는 프리셋의 칸도 같이 바꾸는 칸 목록 */
export function setBundleFieldChanges(
  values: CalcValues,
  bundle: number,
  fieldId: string,
  text: string,
): Record<string, string> {
  const bundles = inheritBundles(values);
  const fields = { ...bundleFieldValues(bundles[String(bundle)]), [fieldId]: text };
  const nextBundles = { ...bundles, [String(bundle)]: optionsOfFields(fields) };
  const users = presetsUsingBundle(values, bundle);
  return {
    ...presetFieldChanges(values, Object.fromEntries(users.map((preset) => [String(preset), fields]))),
    [INHERIT_BUNDLES_FIELD]: JSON.stringify(nextBundles),
  };
}

/** 프리셋이 쓰는 묶음을 바꾼다: 프리셋 → 묶음 표를 바꾸고 그 프리셋의 칸을 새 묶음 값으로 바꾸는 칸 목록 */
export function setPresetBundleChanges(values: CalcValues, preset: number, bundle: number): Record<string, string> {
  const mapping = { ...parseObject<number>(values[INHERIT_PRESET_BUNDLES_FIELD]), [String(preset)]: bundle };
  return {
    ...presetFieldChanges(values, { [String(preset)]: bundleFieldValues(inheritBundles(values)[String(bundle)]) }),
    [INHERIT_PRESET_BUNDLES_FIELD]: JSON.stringify(mapping),
  };
}
