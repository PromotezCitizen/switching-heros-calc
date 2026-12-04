import { describe, expect, it } from 'vitest';
import { SAVE_FILE_KINDS } from '@/usb/saveImport/importSave';
import { missingSaveKinds, replaceImportedValues, saveFileFor, saveFileNames } from '@/usb/saveImport/readSaveFiles';

describe('저장 값 기준으로 넣기 (replaceImportedValues)', () => {
  it('불러온 칸과 같은 종류인데 저장에 없는 칸은 비우고, 불러오지 않는 칸은 그대로', () => {
    const current = {
      'calc.shownPreset': '2',
      'calc.mastery_3': '20',
      'calc.mastery_9': '5',
      'calc.killerActive': 'true',
      'calc.skillPerk_7_1': '2',
    };
    const imported = {
      'calc.mastery_3': '10',
      'calc.presetOverrides': JSON.stringify({ 4: { skillPerk_1_2: '1' } }),
    };
    expect(replaceImportedValues(current, imported)).toMatchObject({
      ...imported,
      'calc.mastery_9': '',
      'calc.skillPerk_7_1': '',
    });
  });

  it('기본 프리셋: 보는 중이면 덮기 전 칸 값을 기본 값으로 두고, 공통 칸을 저장 값으로 채운다', () => {
    const current = {
      'calc.shownPreset': '-1',
      'calc.mastery_9': '5',
      'calc.relic_1': '50',
      'calc.killerActive': 'true',
    };
    const result = replaceImportedValues(current, {
      'calc.mastery_3': '10',
      'calc.relic_1': '40',
      'calc.relic_2': '7',
      'calc.shownPreset': '2',
      'calc.presetFamilies': JSON.stringify(['mastery_#']),
    });
    expect(JSON.parse(result['calc.defaultPreset'])).toEqual({
      mastery_9: '5',
      relic_1: '50',
      relic_2: '7',
      killerActive: 'true',
    });
  });
});

describe('저장 파일 고르기 (USB · 폴더 공통)', () => {
  const all = SAVE_FILE_KINDS.map((kind) => `data_a_20261106_${kind}.json`);

  it('저장 파일 이름만 남기고 이름순', () => {
    expect(saveFileNames(['desktop.ini', 'data_a_2_Char.json', 'data_a_1_Char.json', 'other.json'])).toEqual([
      'data_a_1_Char.json',
      'data_a_2_Char.json',
    ]);
  });

  it('종류가 다 있으면 없는 종류 없음, 빠지면 그 종류', () => {
    expect(missingSaveKinds(all)).toEqual([]);
    expect(missingSaveKinds(all.filter((name) => !name.endsWith('_Equip.json')))).toEqual(['Equip']);
  });

  it('종류 파일은 이름 끝 _<종류>.json 으로 찾는다', () => {
    expect(saveFileFor(all, 'Char')).toBe('data_a_20261106_Char.json');
  });
});
