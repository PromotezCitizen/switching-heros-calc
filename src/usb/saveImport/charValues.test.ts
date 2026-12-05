import { describe, expect, it } from 'vitest';
import characterTable from '@public/data/tables/Character.json';
import affinityTable from '@public/data/tables/CharacterAffinity.json';
import costumeTable from '@public/data/tables/Costume.json';
import diceOptionTable from '@public/data/tables/DiceOption.json';
import iconTable from '@public/data/tables/Icon.json';
import type { StatTables } from '@/data/statTables';
import { charValues, type CharSave } from '@/usb/saveImport/charValues';
import saveSubset from '@/usb/saveImport/saveSubset0154.json';

const tables = {
  Character: characterTable,
  CharacterAffinity: affinityTable,
  Costume: costumeTable,
  DiceOption: diceOptionTable,
  Icon: iconTable,
} as StatTables;
const option = (statType: string) => ({ statType, grade: 'SSS', unitLv: 10 });

/** 저장 예시의 히어로의 기록만 바꾼 저장 */
function charWith(libraryData: Partial<CharSave['_libraryData']>): CharSave {
  const base = (saveSubset as unknown as { Char: CharSave }).Char;
  return { ...base, _libraryData: { ...base._libraryData, ...libraryData } };
}

describe('전승된 능력: 프리셋마다 자기 묶음', () => {
  const char = charWith({
    _optionDic: {
      k: [0, 1],
      v: [
        { list: [option('smite'), option('switchingBoost'), option('spearAttack')] },
        { list: [option('superCritical')] },
      ],
    } as CharSave['_libraryData']['_optionDic'],
    _presetDic: { k: [0, 3], v: [0, 1] } as CharSave['_libraryData']['_presetDic'],
  });

  it('_presetDic 에 적힌 묶음을 읽고, 묶음이 더 짧으면 남는 칸을 비운다', () => {
    const first = charValues(char, 0, tables).values;
    expect([first.inheritStat1, first.inheritStat2, first.inheritStat3]).toEqual([
      'smite',
      'switchingBoost',
      'spearAttack',
    ]);
    const fourth = charValues(char, 3, tables).values;
    expect([fourth.inheritStat1, fourth.inheritStat2, fourth.inheritStat3]).toEqual(['superCritical', '', '']);
    expect(fourth.inheritValue1).not.toBe('');
    expect(fourth.inheritValue2).toBe('');
  });

  it('프리셋이 _presetDic 에 없거나 _presetDic 자체가 없으면 기본 묶음 (0)', () => {
    expect(charValues(char, 7, tables).values.inheritStat1).toBe('smite');
    const withoutPresets = charWith({ _optionDic: char._libraryData._optionDic, _presetDic: undefined });
    expect(charValues(withoutPresets, 3, tables).values.inheritStat1).toBe('smite');
  });
});
