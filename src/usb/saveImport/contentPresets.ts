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
/** 보스전 프리셋 칸 (게임 프리셋 화면의 보스 표시) */
const BOSS_PRESET_KEY = 'bossId';
/** 프리셋 정보 칸: 프리셋마다 다른 칸을 고를 때 뺀다 */
const PRESET_META_FIELDS = new Set([
  CONTENT_PRESETS_FIELD,
  PRESET_OVERRIDES_FIELD,
  PRESET_NAMES_FIELD,
  CURRENT_PRESET_FIELD,
  SHOWN_PRESET_FIELD,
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

/** 계산기 칸 값이 지금 어느 프리셋 값인지 (모르면 null) */
export function shownPresetKey(values: CalcValues): number | null {
  const text = values[SHOWN_PRESET_FIELD] || values[CURRENT_PRESET_FIELD];
  return text ? Number(text) : null;
}

/** 프리셋 하나의 입력값: 지금 값에 그 프리셋의 다른 칸을 덮는다 (보이는 프리셋이거나 다른 칸 정보가 없으면 그대로) */
export function presetValues(values: CalcValues, preset: number): CalcValues {
  if (preset === shownPresetKey(values)) return values;
  const overrides = parseObject<Record<string, string>>(values[PRESET_OVERRIDES_FIELD])[String(preset)];
  return overrides ? { ...values, ...overrides } : values;
}

/**
 * 프리셋 바꾸기: 계산기 칸을 그 프리셋 값으로 바꾸는 칸 목록 (계산 칸 이름, 접두사 없음).
 * 다른 프리셋의 "다른 칸" 도 새 프리셋 기준으로 다시 만든다 (지금 칸에 손으로 고친 값은 지금 프리셋 값으로 남는다)
 */
export function switchPresetChanges(values: CalcValues, preset: number): Record<string, string> {
  const shown = shownPresetKey(values);
  if (shown === null || preset === shown) return {};
  const presets = new Set([
    shown,
    ...Object.keys(parseObject(values[PRESET_NAMES_FIELD])).map(Number),
    ...Object.keys(parseObject(values[PRESET_OVERRIDES_FIELD])).map(Number),
  ]);
  const target = presetValues(values, preset);
  const overrides: Record<string, Record<string, string>> = {};
  for (const other of presets) {
    if (other !== preset) overrides[other] = presetDiff(target, presetValues(values, other));
  }
  return {
    ...presetDiff(values, target),
    [PRESET_OVERRIDES_FIELD]: JSON.stringify(overrides),
    [SHOWN_PRESET_FIELD]: String(preset),
  };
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
