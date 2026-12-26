import { describe, expect, it } from 'vitest';
import '@/i18n';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { targetDamageWithSwap } from '@/dpm/swapDamage';
import type { CalcValues } from '@/calc/types';
import { criticalStatsOf } from '@/fairyGear/criticalStats';
import { fairySetLog } from '@/fairyGear/fairySetEffect';
import { hpEffectLossLog } from '@/fairyGear/fireHpCap';
import { damageInputsOf } from '@/masteryOptimizer/optimizerInputs';
import { loadTestTables } from '@/test/loadTestTables';
import { importSave, pickDefault, type SaveFiles } from '@/usb/saveImport/importSave';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';

const tables = loadTestTables();
const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & { Default: Parameters<typeof pickDefault>[0] };
const imported = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);
/** 카드는 1번 칸만 (체력 70% 이상 카드를 넣고 뺀다), 흘러넘치는 체력 (특성 63) 은 뺀 계정 */
const NO_CARDS = Object.fromEntries([1, 2, 3, 4, 5, 6].map((slot) => [`cardSlot${slot}`, '']));
const VALUES: CalcValues = {
  ...imported.values,
  ...NO_CARDS,
  [ACCOUNT_KEYS.vipLevel]: imported.accountValues[ACCOUNT_KEYS.vipLevel],
  mastery_63: '',
};
/** 씨도그 해피: 체력 70% 이상일 때 치명타 데미지 */
const WITH_HP_CARD: CalcValues = { ...VALUES, cardSlot1: '36', cardSlotGrade1: 'SSS_1' };
const OWNED = { fairyGearOwned: '1:0;6:0' };
const FIRE = { ...OWNED, fairyGearEquipped: '1' };
const WATER = { ...OWNED, fairyGearEquipped: '6' };
const INPUTS = damageInputsOf(false);

const damage = (values: CalcValues) => targetDamageWithSwap(values, tables, 'stageBoss', INPUTS).totalLog;

describe('불 가호 세트를 끼우면 내 체력 70% 이상 효과가 꺼진다', () => {
  it('불을 끼우면 체력 70% 이상 카드가 없는 것과 같고, 물은 그대로다', () => {
    const cardGain = damage(WITH_HP_CARD) - damage(VALUES);
    expect(cardGain).toBeGreaterThan(0.01);
    expect(damage({ ...WITH_HP_CARD, ...WATER })).toBeCloseTo(damage(WITH_HP_CARD), 9);
    expect(damage({ ...WITH_HP_CARD, ...FIRE })).toBeCloseTo(damage({ ...WITH_HP_CARD, dpmMyHpLow: 'true' }), 9);
    expect(damage({ ...WITH_HP_CARD, ...FIRE })).toBeLessThan(damage(WITH_HP_CARD) - 0.01);
  });

  it('흘러넘치는 체력 (특성 63) 도 꺼진다: 값 50 이면 ×1.5 를 잃는다', () => {
    const learned = { ...VALUES, mastery_60: '20', mastery_63: '20' };
    expect(damage(learned) - damage({ ...learned, ...FIRE })).toBeCloseTo(Math.log10(1.5), 6);
  });

  it('가호 추천에서는 불 세트에만 그 손해가 붙고, 지금 불을 끼웠는지와 상관없이 같다', () => {
    const loss = hpEffectLossLog(WITH_HP_CARD, tables, 'stageBoss', INPUTS);
    expect(loss).toBeLessThan(-0.01);
    expect(hpEffectLossLog({ ...WITH_HP_CARD, ...FIRE }, tables, 'stageBoss', INPUTS)).toBeCloseTo(loss, 9);
    const critical = criticalStatsOf(WITH_HP_CARD, tables, 'stageBoss', INPUTS);
    const setLoss = (attribute: 'Fire' | 'Water') =>
      fairySetLog(tables, attribute, 1, 'boss', critical) -
      fairySetLog(tables, attribute, 1, 'boss', { ...critical, hpEffectLossLog: 0 });
    expect(setLoss('Fire')).toBeCloseTo(loss, 9);
    expect(setLoss('Water')).toBe(0);
  });
});
