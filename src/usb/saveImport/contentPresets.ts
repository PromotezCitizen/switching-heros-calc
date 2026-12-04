/**
 * 콘텐츠별 프리셋: 게임은 콘텐츠마다 다른 프리셋을 쓴다 (저장 Default.presetData).
 * 예: presetId (지금) 2 "스테이지", bossId 3 "보스전", dungeonId1 6 "각던", dungeonId11 5 "악몽던전", guildRaidId 3, guildRaidGlobalId 1, pveId 4
 * (claude-docs/react-port/hp-gap-2026-11-01.md 끝 절. dungeonId1 = 각성 · dungeonId11 = 악몽은 프리셋 이름으로 맞춤, dungeonId2~10 은 미확인).
 * 저장 가져오기는 현재 프리셋으로 칸을 채우고, 다른 프리셋 (이름이 있는 프리셋 전부와 콘텐츠가 쓰는 프리셋) 은 "현재와 다른 칸" 만 PRESET_OVERRIDES_FIELD 에 JSON 으로 둔다.
 * 프리셋 이름과 지금 프리셋 번호도 칸으로 남겨 계정 페이지 프리셋 칸이 읽는다 (presetEntries).
 * 최적화 대상을 고르면 그 대상의 프리셋 칸을 덮어 계산한다 (valuesForTarget)
 */
import type { CalcValues } from '@/calc/types';

/** 저장 presetData 에서 읽는 콘텐츠 프리셋 칸 */
export const CONTENT_PRESET_KEYS = [
  'presetId',
  'stageId',
  'bossId',
  'guildRaidId',
  'guildRaidGlobalId',
  'pveId',
  ...Array.from({ length: 11 }, (_, index) => `dungeonId${index + 1}`),
] as const;
/** 입력 칸: 콘텐츠 프리셋 번호 (JSON {칸: 프리셋}) · 프리셋별로 현재와 다른 칸 (JSON {프리셋: {칸: 값}}) */
export const CONTENT_PRESETS_FIELD = 'contentPresets';
export const PRESET_OVERRIDES_FIELD = 'presetOverrides';
/** 입력 칸: 프리셋 이름 (JSON {프리셋: 이름}, 저장 presetData.names) · 지금 프리셋 번호 (저장 presetData.presetId) */
export const PRESET_NAMES_FIELD = 'presetNames';
export const CURRENT_PRESET_FIELD = 'currentPreset';
/**
 * 입력 칸: 계산기 칸 값이 지금 어느 프리셋 값인지 (프리셋 바꾸기로 바뀜, 없으면 CURRENT_PRESET_FIELD).
 * PRESET_OVERRIDES_FIELD 는 이 프리셋 값과 다른 칸이다
 */
export const SHOWN_PRESET_FIELD = 'shownPreset';
/**
 * 기본 프리셋: 프리셋마다 달라지는 칸만 따로 갖고, 공통 칸은 다른 프리셋과 같이 쓴다 (presetFamilies).
 * 다른 입력값 (저장 불러오기, 다른 프리셋) 에 바뀌지 않고, 기본을 보면서 고친 칸과
 * 다른 프리셋 값 가져오기 (loadDefaultChanges) 로만 바뀐다. 처음은 빈 값.
 * 보이는 동안은 계산기 칸 값이 기본 값이고, 떠날 때 (프리셋 바꾸기, 저장 불러오기) 그 값을 DEFAULT_PRESET_FIELD 에 JSON 으로 둔다.
 * 보이는 동안 DEFAULT_PRESET_FIELD 는 기본으로 들어올 때 값이라, 게임 프리셋 값의 기준으로 쓴다.
 * 게임 프리셋을 불러온 적이 없으면 보이는 프리셋은 기본이다
 */
export const DEFAULT_PRESET_KEY = -1;
export const DEFAULT_PRESET_FIELD = 'defaultPreset';
/** 보스전 프리셋 칸 (게임 프리셋 화면의 보스 표시) */
const BOSS_PRESET_KEY = 'bossId';
/** 프리셋 정보 칸: 프리셋마다 다른 칸을 고를 때 뺀다 */
const PRESET_META_FIELDS = new Set([
  CONTENT_PRESETS_FIELD,
  PRESET_OVERRIDES_FIELD,
  PRESET_NAMES_FIELD,
  CURRENT_PRESET_FIELD,
  SHOWN_PRESET_FIELD,
  DEFAULT_PRESET_FIELD,
]);

/**
 * 최적화 대상 → 그 콘텐츠의 프리셋 칸 (칸 뜻은 preset-dungeon-ids-2026-12-03.md).
 * 속성 던전은 불 · 물 · 땅이 칸이 따로인데 (dungeonId5 · 6 · 7) 대상에 속성 구분이 없어 물 (dungeonId6) 로 계산한다
 */
export const ATTRIBUTE_DUNGEON_PRESET_FIELD = 'dungeonId6';
export const TARGET_PRESET_FIELD: Record<string, string> = {
  stage: 'presetId',
  stageBoss: 'bossId',
  attributeNormal: ATTRIBUTE_DUNGEON_PRESET_FIELD,
  attributeBoss: ATTRIBUTE_DUNGEON_PRESET_FIELD,
  attributeHero: ATTRIBUTE_DUNGEON_PRESET_FIELD,
  awaken: 'dungeonId1',
  nightmare: 'dungeonId11',
  guildRaid: 'guildRaidId',
  globalRaidNormal: 'guildRaidGlobalId',
  globalRaidBoss: 'guildRaidGlobalId',
  globalRaidHero: 'guildRaidGlobalId',
  pvp: 'pveId',
};

function parseObject<Value>(text: string | undefined): Record<string, Value> {
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Value>) : {};
  } catch {
    return {};
  }
}

/** 이 대상이 쓰는 프리셋 번호 (모르면 null = 현재 프리셋) */
export function targetPresetKey(values: CalcValues, target: string): number | null {
  const field = TARGET_PRESET_FIELD[target];
  const preset = field ? parseObject<number>(values[CONTENT_PRESETS_FIELD])[field] : undefined;
  return typeof preset === 'number' ? preset : null;
}

/** 계산기 칸 값이 지금 어느 프리셋 값인지 (게임 프리셋 정보가 없으면 기본 프리셋) */
export function shownPresetKey(values: CalcValues): number {
  const text = values[SHOWN_PRESET_FIELD] || values[CURRENT_PRESET_FIELD];
  return text ? Number(text) : DEFAULT_PRESET_KEY;
}

/** 칸 종류: 숫자를 # 로 바꾼 이름 (mastery_12 → mastery_#) */
export function keyFamily(key: string): string {
  return key.replace(/\d+/g, '#');
}

/**
 * 프리셋마다 달라지는 칸 종류: 게임 프리셋의 다른 칸과 기본 프리셋에 둔 칸의 종류.
 * 그 밖의 칸 (계정 공통 값) 은 모든 프리셋이 같이 쓴다
 */
function presetFamilies(values: CalcValues): Set<string> {
  const overrides = parseObject<Record<string, string>>(values[PRESET_OVERRIDES_FIELD]);
  return new Set(
    [
      ...Object.values(overrides).flatMap((preset) => Object.keys(preset)),
      ...Object.keys(parseObject(values[DEFAULT_PRESET_FIELD])),
    ].map(keyFamily),
  );
}

/** 프리셋마다 달라지는 칸 값 (빈칸 제외): 기본 프리셋으로 둘 값 */
export function defaultPresetText(values: CalcValues): string {
  const families = presetFamilies(values);
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) => value !== '' && !PRESET_META_FIELDS.has(key) && families.has(keyFamily(key)),
      ),
    ),
  );
}

/** 기본 프리셋 값: 프리셋마다 달라지는 칸은 둔 값 (없으면 빈칸), 공통 칸과 프리셋 정보 칸은 지금 값 */
function defaultValues(values: CalcValues): CalcValues {
  const saved = parseObject<string>(values[DEFAULT_PRESET_FIELD]);
  const families = presetFamilies(values);
  const result: CalcValues = { ...saved };
  for (const [key, value] of Object.entries(values)) {
    const own = !PRESET_META_FIELDS.has(key) && families.has(keyFamily(key));
    result[key] = own ? (saved[key] ?? '') : value;
  }
  return result;
}

/**
 * 프리셋 하나의 입력값. 보이는 프리셋은 지금 값 그대로, 보이지 않는 기본 프리셋은 둔 값.
 * 게임 프리셋은 기준 값에 그 프리셋의 다른 칸을 덮는다 (다른 칸 정보가 없으면 기준 값).
 * 기준 값은 지금 값이고, 기본을 보는 중이면 기본으로 들어올 때 값 (기본에서 고친 칸이 게임 프리셋에 들어가지 않게)
 */
export function presetValues(values: CalcValues, preset: number): CalcValues {
  const shown = shownPresetKey(values);
  if (preset === shown) return values;
  if (preset === DEFAULT_PRESET_KEY) return defaultValues(values);
  const base = shown === DEFAULT_PRESET_KEY ? defaultValues(values) : values;
  const overrides = parseObject<Record<string, string>>(values[PRESET_OVERRIDES_FIELD])[String(preset)];
  return overrides ? { ...base, ...overrides } : base;
}

/** 칸을 target 값으로 바꾸고 next 프리셋을 보이게 하는 칸 목록. 게임 프리셋의 "다른 칸" 은 target 기준으로 다시 만든다 */
function showChanges(values: CalcValues, target: CalcValues, next: number): Record<string, string> {
  const presets = new Set([
    shownPresetKey(values),
    ...Object.keys(parseObject(values[PRESET_NAMES_FIELD])).map(Number),
    ...Object.keys(parseObject(values[PRESET_OVERRIDES_FIELD])).map(Number),
  ]);
  presets.delete(DEFAULT_PRESET_KEY);
  const overrides: Record<string, Record<string, string>> = {};
  for (const other of presets) {
    if (other !== next) overrides[other] = presetDiff(target, presetValues(values, other));
  }
  return {
    ...presetDiff(values, target),
    [PRESET_OVERRIDES_FIELD]: JSON.stringify(overrides),
    [SHOWN_PRESET_FIELD]: String(next),
    ...leaveDefaultChanges(values),
  };
}

/** 기본을 보는 중이면 지금 칸 값 (기본에서 고친 값 포함) 을 기본 값으로 두는 칸 목록, 아니면 빈 목록 */
export function leaveDefaultChanges(values: CalcValues): Record<string, string> {
  return shownPresetKey(values) === DEFAULT_PRESET_KEY ? { [DEFAULT_PRESET_FIELD]: defaultPresetText(values) } : {};
}

/**
 * 프리셋 바꾸기: 계산기 칸을 그 프리셋 값으로 바꾸는 칸 목록 (계산 칸 이름, 접두사 없음).
 * 지금 프리셋에서 고친 칸은 그 프리셋 값으로 남는다
 */
export function switchPresetChanges(values: CalcValues, preset: number): Record<string, string> {
  if (preset === shownPresetKey(values)) return {};
  return showChanges(values, presetValues(values, preset), preset);
}

/** 기본 프리셋에 다른 프리셋 값을 가져온다: 기본 값을 바꾸고 기본을 보이게 하는 칸 목록 */
export function loadDefaultChanges(values: CalcValues, preset: number): Record<string, string> {
  const text = defaultPresetText(presetValues(values, preset));
  const target = defaultValues({ ...values, [DEFAULT_PRESET_FIELD]: text });
  return { ...showChanges(values, target, DEFAULT_PRESET_KEY), [DEFAULT_PRESET_FIELD]: text };
}

/** 대상의 프리셋 칸을 덮은 입력값. 대상 프리셋이 현재 프리셋이거나 정보가 없으면 그대로 */
export function valuesForTarget(values: CalcValues, target: string): CalcValues {
  const preset = targetPresetKey(values, target);
  return preset === null ? values : presetValues(values, preset);
}

export interface PresetEntry {
  /** 저장 키 (게임 화면 번호 = 키 + 1) */
  key: number;
  name: string;
  /** 게임에서 장착한 프리셋 = 스테이지 프리셋 (presetId, 게임 화면 E) */
  current: boolean;
  /** 보스전 프리셋 (bossId, 게임 화면 보스 표시) */
  boss: boolean;
  /** 계산기 칸 값이 이 프리셋 값 */
  shown: boolean;
  /** 이 프리셋을 쓰는 콘텐츠 칸 (CONTENT_PRESET_KEYS, presetId = 스테이지 포함) */
  contents: string[];
}

/** 불러온 프리셋 목록 (이름이 있는 프리셋, 키 순서). 불러온 적이 없으면 빈 목록 */
export function presetEntries(values: CalcValues): PresetEntry[] {
  const names = parseObject<string>(values[PRESET_NAMES_FIELD]);
  const contentPresets = parseObject<number>(values[CONTENT_PRESETS_FIELD]);
  const current = Number(values[CURRENT_PRESET_FIELD]);
  const shown = shownPresetKey(values);
  return Object.keys(names)
    .map(Number)
    .sort((left, right) => left - right)
    .map((key) => ({
      key,
      name: names[String(key)] ?? '',
      current: values[CURRENT_PRESET_FIELD] !== undefined && key === current,
      boss: contentPresets[BOSS_PRESET_KEY] === key,
      shown: key === shown,
      contents: CONTENT_PRESET_KEYS.filter((field) => contentPresets[field] === key),
    }));
}

/** 다른 프리셋 값에서 현재 값과 다른 칸만 (현재에만 있는 칸은 빈칸으로) */
export function presetDiff(current: Record<string, string>, other: Record<string, string>): Record<string, string> {
  const diff: Record<string, string> = {};
  for (const key of new Set([...Object.keys(current), ...Object.keys(other)])) {
    if (PRESET_META_FIELDS.has(key)) continue;
    const next = other[key] ?? '';
    if ((current[key] ?? '') !== next) diff[key] = next;
  }
  return diff;
}
