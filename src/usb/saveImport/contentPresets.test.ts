import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRESET_KEY,
  importIntoDefault,
  loadDefaultChanges,
  presetDiff,
  presetEntries,
  presetValues,
  switchPresetChanges,
  targetPresetKey,
  valuesForTarget,
} from '@/usb/saveImport/contentPresets';

const values = {
  charName: '티르',
  mastery_1: '20',
  currentPreset: '2',
  contentPresets: JSON.stringify({ presetId: 2, bossId: 3, dungeonId1: 6, dungeonId11: 5 }),
  presetOverrides: JSON.stringify({ 6: { mastery_1: '0', mastery_2: '5' }, 3: { charName: '에이카' } }),
};

describe('콘텐츠별 프리셋', () => {
  it('대상 → 프리셋: 각성 = dungeonId1, 스테이지 보스 = bossId, 스테이지 = presetId, 속성 던전 = 물 (dungeonId6), 칸이 없으면 null', () => {
    expect(targetPresetKey(values, 'awaken')).toBe(6);
    expect(targetPresetKey(values, 'stageBoss')).toBe(3);
    expect(targetPresetKey(values, 'stage')).toBe(2);
    expect(targetPresetKey(values, 'attributeBoss')).toBeNull();
    const withWater = { ...values, contentPresets: JSON.stringify({ dungeonId5: 1, dungeonId6: 4, dungeonId7: 7 }) };
    expect(
      ['attributeNormal', 'attributeBoss', 'attributeHero'].map((target) => targetPresetKey(withWater, target)),
    ).toEqual([4, 4, 4]);
  });

  it('대상 프리셋의 다른 칸을 덮는다. 다른 칸이 없는 프리셋 (악몽 5) · 정보 없는 대상은 그대로', () => {
    expect(valuesForTarget(values, 'awaken')).toMatchObject({ charName: '티르', mastery_1: '0', mastery_2: '5' });
    expect(valuesForTarget(values, 'stageBoss').charName).toBe('에이카');
    expect(valuesForTarget(values, 'nightmare')).toBe(values);
    expect(valuesForTarget({ charName: '티르' }, 'awaken')).toEqual({ charName: '티르' });
  });

  it('다른 칸만: 값이 바뀐 칸, 다른 프리셋에만 있는 칸, 현재에만 있는 칸 (빈칸으로)', () => {
    expect(presetDiff({ a: '1', b: '2', c: '3' }, { a: '1', b: '9', d: '4' })).toEqual({ b: '9', c: '', d: '4' });
  });

  it('프리셋 정보 칸 (이름, 지금 프리셋) 은 다른 칸으로 치지 않는다', () => {
    expect(
      presetDiff({ presetNames: '{}', currentPreset: '2' }, { presetNames: '{"1":"x"}', currentPreset: '3' }),
    ).toEqual({});
  });
});

describe('프리셋 목록 (presetEntries)', () => {
  it('이름이 있는 프리셋을 키 순서로, 스테이지 (presetId) 와 보스전 (bossId) 표시, 연결된 콘텐츠', () => {
    const entries = presetEntries({
      presetNames: JSON.stringify({ 3: '보스전', 0: '기본던전', 2: '스테이지' }),
      currentPreset: '3',
      contentPresets: JSON.stringify({ presetId: 3, bossId: 3, guildRaidId: 3, stageId: 0, pveId: 4 }),
    });
    expect(entries).toEqual([
      { key: 0, name: '기본던전', current: false, boss: false, shown: false, contents: ['stageId'] },
      { key: 2, name: '스테이지', current: false, boss: false, shown: false, contents: [] },
      {
        key: 3,
        name: '보스전',
        current: true,
        boss: true,
        shown: true,
        contents: ['presetId', 'bossId', 'guildRaidId'],
      },
    ]);
  });

  it('불러온 적이 없으면 빈 목록', () => {
    expect(presetEntries({})).toEqual([]);
  });

  it('프리셋 값: 그 프리셋의 다른 칸을 덮고, 보이는 프리셋은 그대로', () => {
    expect(presetValues(values, 6).mastery_2).toBe('5');
    expect(presetValues({ ...values, currentPreset: '2' }, 2)).toEqual({ ...values, currentPreset: '2' });
  });
});

describe('프리셋 바꾸기 (switchPresetChanges)', () => {
  const imported = {
    charName: '티르',
    mastery_1: '20',
    currentPreset: '2',
    presetNames: JSON.stringify({ 2: '스테이지', 3: '보스전', 6: '각던' }),
    presetOverrides: JSON.stringify({ 6: { mastery_1: '0', mastery_2: '5' }, 3: { charName: '에이카' } }),
  };
  const apply = (base: Record<string, string>, preset: number) => ({ ...base, ...switchPresetChanges(base, preset) });

  it('칸을 그 프리셋 값으로 바꾸고, 다른 프리셋의 다른 칸을 새 프리셋 기준으로 다시 만든다', () => {
    const at6 = apply(imported, 6);
    expect(at6).toMatchObject({ charName: '티르', mastery_1: '0', mastery_2: '5', shownPreset: '6' });
    expect(presetValues(at6, 2)).toMatchObject({ charName: '티르', mastery_1: '20', mastery_2: '' });
    expect(presetValues(at6, 3)).toMatchObject({ charName: '에이카', mastery_1: '20', mastery_2: '' });
  });

  it('갔다가 돌아오면 처음 값과 같다 (장착 프리셋 E 는 그대로)', () => {
    const back = apply(apply(apply(imported, 6), 3), 2);
    expect(back).toMatchObject({
      charName: '티르',
      mastery_1: '20',
      mastery_2: '',
      currentPreset: '2',
      shownPreset: '2',
    });
  });

  it('지금 보이는 프리셋을 누르면 바뀌는 칸 없음', () => {
    expect(switchPresetChanges(imported, 2)).toEqual({});
  });
});

describe('기본 프리셋 (웹 샌드박스)', () => {
  const imported = {
    charName: '티르',
    relic_1: '30',
    mastery_1: '20',
    currentPreset: '2',
    presetNames: JSON.stringify({ 2: '스테이지', 6: '각던' }),
    presetOverrides: JSON.stringify({ 6: { mastery_1: '0', mastery_2: '5' }, 3: { charName: '에이카' } }),
    presetFamilies: JSON.stringify(['mastery_#', 'charName']),
  };
  const apply = (base: Record<string, string>, changes: Record<string, string>) => ({ ...base, ...changes });
  const toDefault = apply(imported, switchPresetChanges(imported, DEFAULT_PRESET_KEY));

  it('처음은 공통 칸까지 빈 값, 게임 프리셋 값은 그대로 돌아온다', () => {
    expect(toDefault).toMatchObject({
      charName: '',
      mastery_1: '',
      relic_1: '',
      shownPreset: String(DEFAULT_PRESET_KEY),
    });
    expect(apply(toDefault, switchPresetChanges(toDefault, 6))).toMatchObject({
      charName: '티르',
      relic_1: '30',
      mastery_1: '0',
      mastery_2: '5',
    });
  });

  it('기본에서 고친 값 (공통 칸 포함) 은 기본에 남고, 계정 값에는 들어가지 않는다', () => {
    const edited = { ...toDefault, mastery_9: '3', relic_1: '99' };
    const at2 = apply(edited, switchPresetChanges(edited, 2));
    expect(at2).toMatchObject({ mastery_9: '', relic_1: '30' });
    expect(apply(at2, switchPresetChanges(at2, DEFAULT_PRESET_KEY))).toMatchObject({ mastery_9: '3', relic_1: '99' });
  });

  it('불러오기 버튼: 프리셋마다 달라지는 칸만 그 프리셋 값으로, 공통 칸은 기본 값 그대로', () => {
    const edited = { ...toDefault, relic_1: '99' };
    const loaded = apply(edited, loadDefaultChanges(edited, 6));
    expect(loaded).toMatchObject({ charName: '티르', mastery_1: '0', mastery_2: '5', relic_1: '99' });
    const at6 = apply({ ...loaded, mastery_1: '7' }, switchPresetChanges({ ...loaded, mastery_1: '7' }, 6));
    expect(at6).toMatchObject({ mastery_1: '0', relic_1: '30' });
    expect(apply(at6, switchPresetChanges(at6, DEFAULT_PRESET_KEY)).mastery_1).toBe('7');
  });

  it('저장 불러오기: 공통 칸만 채우고, 기본 숫자가 더 크거나 숫자가 아닌 값이 있으면 기본 값', () => {
    const own = JSON.stringify({
      relic_1: '50',
      relic_2: '10',
      killerActive: 'false',
      mastery_1: '3',
      relic_4: '2.5aa',
    });
    const saved = {
      relic_1: '40',
      relic_2: '20',
      relic_3: '7',
      relic_4: '1ab',
      killerActive: 'true',
      mastery_1: '9',
      presetFamilies: JSON.stringify(['mastery_#']),
    };
    expect(JSON.parse(importIntoDefault(own, saved))).toEqual({
      relic_1: '50',
      relic_2: '20',
      relic_3: '7',
      relic_4: '1ab',
      killerActive: 'false',
      mastery_1: '3',
    });
  });
});
