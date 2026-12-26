/**
 * 게임 저장 파일 (data_a_*_<종류>.json) 묶음 → 입력 칸 값. 휴대폰 USB 불러오기와 폴더 불러오기 (앱플레이어) 가 같이 쓴다.
 * 파일을 어디서 읽는지만 다르고 (read), 고르는 규칙 · 변환은 같다.
 */
import { CONSTS } from '@/CONSTS';
import { CALC_KEY_PREFIX, storedCalcValuesOf } from '@/calc/storeKeys';
import type { StatTables } from '@/data/statTables';
import {
  DEFAULT_PRESET_FIELD,
  PRESET_OVERRIDES_FIELD,
  importIntoDefault,
  keyFamily,
  leaveDefaultChanges,
} from '@/usb/saveImport/contentPresets';
import {
  importSave,
  missingSaveKeys,
  pickDefault,
  SAVE_FILE_KINDS,
  topKeys,
  type SaveFileKind,
  type SaveFiles,
} from '@/usb/saveImport/importSave';

const { SAVE_FILE_PATTERN } = CONSTS.usb;

/** 저장 파일 이름만 이름순으로 */
export function saveFileNames(names: string[]): string[] {
  return names.filter((name) => SAVE_FILE_PATTERN.test(name)).sort((left, right) => left.localeCompare(right));
}

/** 종류의 파일 이름 (이름순 첫 파일) */
export function saveFileFor(names: string[], kind: SaveFileKind): string | undefined {
  return names.find((name) => name.endsWith(`_${kind}.json`));
}

/** 없는 종류 */
export function missingSaveKinds(names: string[]): SaveFileKind[] {
  return SAVE_FILE_KINDS.filter((kind) => saveFileFor(names, kind) === undefined);
}

export interface SaveImportOutcome {
  /** 저장소에 넣을 값 (계산 칸은 앞부분을 붙인 키) */
  storeValues: Record<string, string>;
  /** 게임 업데이트로 찾지 못한 데이터 키 */
  missingKeys: string[];
  /** 채우지 못한 항목 */
  notes: string[];
  count: number;
}

/** 스티커 고유 번호 (19자리) 가 들어가는 자리: 숫자로 읽으면 끝자리가 뭉개져 글자로 바꿔 읽는다 */
const UID_FIELD = /"uniqueId"\s*:\s*\d+|"eqStickerUidList"\s*:\s*\[[^\]]*\]/g;
const UID_NUMBER = /\d+/g;

/** 바이트 → JSON (원본은 이 함수 밖으로 넘기지 않는다) */
function parseJson(bytes: Uint8Array): unknown {
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text.replace(UID_FIELD, (field) => field.replace(UID_NUMBER, '"$&"')));
}

/** 종류마다 파일을 읽어 입력 칸 값으로. 없는 종류가 있으면 부르기 전에 missingSaveKinds 로 막는다 */
export async function importSaveFiles(
  names: string[],
  read: (name: string) => Promise<Uint8Array>,
  tables: StatTables,
): Promise<SaveImportOutcome> {
  const loaded: Record<string, unknown> = {};
  const keysByKind: Partial<Record<SaveFileKind, string[]>> = {};
  for (const kind of SAVE_FILE_KINDS) {
    const name = saveFileFor(names, kind);
    if (name === undefined) throw new Error('필요한 게임 저장 파일이 없어요');
    const parsed = parseJson(await read(name));
    keysByKind[kind] = topKeys(parsed);
    loaded[kind] = kind === 'Default' ? pickDefault(parsed as Parameters<typeof pickDefault>[0]) : parsed;
  }
  const result = importSave(loaded as unknown as SaveFiles, tables);
  return {
    storeValues: {
      ...Object.fromEntries(Object.entries(result.values).map(([key, value]) => [CALC_KEY_PREFIX + key, value])),
      ...result.accountValues,
    },
    missingKeys: missingSaveKeys(keysByKind),
    notes: result.notes,
    count: Object.keys(result.values).length + Object.keys(result.accountValues).length,
  };
}

/**
 * 저장 값 기준으로 넣을 값: 불러온 칸과 같은 종류인데 이번 저장에 없는 칸 (지금 저장소에 있는 칸) 은 비운다.
 * 종류는 불러온 칸과 다른 프리셋의 다른 칸 (PRESET_OVERRIDES_FIELD) 에서 모은다. 불러오지 않는 칸 (손 입력) 은 그대로 둔다
 */
export function replaceImportedValues(
  current: Record<string, string>,
  imported: Record<string, string>,
): Record<string, string> {
  const overrides = JSON.parse(imported[CALC_KEY_PREFIX + PRESET_OVERRIDES_FIELD] || '{}') as Record<
    string,
    Record<string, string>
  >;
  const families = new Set(
    [
      ...Object.keys(imported),
      ...Object.values(overrides).flatMap((preset) => Object.keys(preset).map((key) => CALC_KEY_PREFIX + key)),
    ].map(keyFamily),
  );
  const cleared: Record<string, string> = {};
  for (const key of Object.keys(current)) {
    if (!(key in imported) && families.has(keyFamily(key))) cleared[key] = '';
  }
  // 기본 프리셋: 보는 중이면 지금 칸 값이 기본 값이라 먼저 기본 값으로 두고, 공통 칸을 저장 값으로 채운다 (기본 숫자가 더 크면 기본 값)
  const currentCalc = storedCalcValuesOf(current);
  const defaultText = leaveDefaultChanges(currentCalc)[DEFAULT_PRESET_FIELD] ?? currentCalc[DEFAULT_PRESET_FIELD];
  cleared[CALC_KEY_PREFIX + DEFAULT_PRESET_FIELD] = importIntoDefault(defaultText, storedCalcValuesOf(imported));
  return { ...cleared, ...imported };
}
