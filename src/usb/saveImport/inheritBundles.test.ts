import { describe, expect, it } from 'vitest';
import {
  INHERIT_BUNDLES_FIELD,
  INHERIT_PRESET_BUNDLES_FIELD,
  PRESET_NAMES_FIELD,
  PRESET_OVERRIDES_FIELD,
  SHOWN_PRESET_FIELD,
  presetValues,
} from '@/usb/saveImport/contentPresets';
import {
  bundleFieldValues,
  inheritBundleKeys,
  presetInheritBundle,
  presetsUsingBundle,
  setBundleFieldChanges,
  setPresetBundleChanges,
} from '@/usb/saveImport/inheritBundles';

const bundles = {
  '0': [
    { stat: 'smite', value: '20' },
    { stat: 'spearAttack', value: '10' },
  ],
  '1': [{ stat: 'superCritical', value: '15' }],
};
/** 프리셋 0, 1, 3 이 있고 3 만 묶음 1. 보이는 프리셋은 0 */
const values = {
  [PRESET_NAMES_FIELD]: JSON.stringify({ '0': 'a', '1': 'b', '3': 'c' }),
  [SHOWN_PRESET_FIELD]: '0',
  [INHERIT_BUNDLES_FIELD]: JSON.stringify(bundles),
  [INHERIT_PRESET_BUNDLES_FIELD]: JSON.stringify({ '0': 0, '3': 1 }),
  [PRESET_OVERRIDES_FIELD]: JSON.stringify({
    '3': { inheritStat1: 'superCritical', inheritValue1: '15', inheritStat2: '', inheritValue2: '' },
  }),
  inheritStat1: 'smite',
  inheritValue1: '20',
  inheritStat2: 'spearAttack',
  inheritValue2: '10',
};
const stats = (preset: number, from: Record<string, string>) => {
  const preseted = presetValues(from, preset);
  return [preseted.inheritStat1 ?? '', preseted.inheritStat2 ?? ''];
};

describe('전승된 능력 묶음', () => {
  it('묶음 키, 프리셋이 쓰는 묶음 (안 적힌 프리셋은 기본 묶음), 묶음을 쓰는 프리셋', () => {
    expect(inheritBundleKeys(values)).toEqual([0, 1]);
    expect(presetInheritBundle(values, 3)).toBe(1);
    expect(presetInheritBundle(values, 1)).toBe(0);
    expect(presetInheritBundle(values, -1)).toBeNull();
    expect(presetInheritBundle({}, 0)).toBeNull();
    expect(presetsUsingBundle(values, 0)).toEqual([0, 1]);
    expect(presetsUsingBundle(values, 1)).toEqual([3]);
    expect(bundleFieldValues(bundles['1']).inheritStat1).toBe('superCritical');
    expect(bundleFieldValues(bundles['1']).inheritStat2).toBe('');
  });

  it('묶음을 고치면 그 묶음을 쓰는 프리셋만 바뀐다 (보이는 프리셋의 묶음)', () => {
    const next = { ...values, ...setBundleFieldChanges(values, 0, 'inheritStat2', 'skillCombo') };
    expect(stats(0, next)).toEqual(['smite', 'skillCombo']);
    expect(stats(1, next)).toEqual(['smite', 'skillCombo']);
    expect(stats(3, next)).toEqual(['superCritical', '']);
    expect(JSON.parse(next[INHERIT_BUNDLES_FIELD])['0'][1].stat).toBe('skillCombo');
  });

  it('보이지 않는 프리셋만 쓰는 묶음을 고쳐도 보이는 프리셋은 그대로', () => {
    const next = { ...values, ...setBundleFieldChanges(values, 1, 'inheritStat2', 'barrier') };
    expect(stats(0, next)).toEqual(['smite', 'spearAttack']);
    expect(stats(1, next)).toEqual(['smite', 'spearAttack']);
    expect(stats(3, next)).toEqual(['superCritical', 'barrier']);
  });

  it('프리셋의 묶음을 바꾸면 그 프리셋만 새 묶음 값이 된다', () => {
    const next = { ...values, ...setPresetBundleChanges(values, 0, 1) };
    expect(stats(0, next)).toEqual(['superCritical', '']);
    expect(stats(1, next)).toEqual(['smite', 'spearAttack']);
    expect(stats(3, next)).toEqual(['superCritical', '']);
    expect(presetInheritBundle(next, 0)).toBe(1);
    expect(presetsUsingBundle(next, 0)).toEqual([1]);
  });
});
