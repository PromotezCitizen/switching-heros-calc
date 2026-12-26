/**
 * 불 세트의 광폭은 1단계부터 내 체력을 70% 아래로 깎는다 (상한 50 %, 3단계부터 40 %).
 * 세트 효과는 늘 발동한 것으로 보므로, 불 세트가 있으면 체력 70% 이상 카드 효과와 흘러넘치는 체력 (체력 가득) 은 늘 꺼진다
 */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { targetDamageWithSwap } from '@/dpm/swapDamage';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';

const { MY_HP_LOW_FIELD } = CONSTS.dpm;

/** 내 체력이 깎여 꺼지는 효과의 손해 (log10, 0 이하). 대미지를 계산할 수 없으면 0 */
export function hpEffectLossLog(
  values: CalcValues,
  tables: StatTables,
  target: DamageTarget,
  inputs: DamageInputs,
): number {
  const totalLog = (hpLow: boolean) =>
    targetDamageWithSwap({ ...values, [MY_HP_LOW_FIELD]: String(hpLow) }, tables, target, inputs).totalLog;
  const loss = totalLog(true) - totalLog(false);
  return isFinite(loss) ? loss : 0;
}
