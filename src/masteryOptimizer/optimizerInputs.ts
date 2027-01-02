/**
 * 최적 특성 페이지의 계산 입력 (대상 하나): 화면 (OptimizerPage) 과 일괄 계산 (batchRecommend.ts) 이 같은 입력을 쓰게 모아 둔다
 */
import { CONSTS } from '@/CONSTS';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { calcValuesOf } from '@/calc/storeKeys';
import type { CalcValues } from '@/calc/types';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';
import type { OptimizerInputs } from '@/masteryOptimizer/snapshot';
import { readNumber } from '@/store/storedValues';
import { valuesForTarget } from '@/usb/saveImport/contentPresets';

const KEY_PREFIX = 'optimizer.';
export const OPTIMIZER_KEYS = {
  USER_LEVEL: ACCOUNT_KEYS.userLevel,
  TARGET: `${KEY_PREFIX}target`,
  /** 자동 교체 (저장된 값이 없으면 켜짐: 2026-10-28 결정) */
  AUTO_SWAP: `${KEY_PREFIX}autoSwap`,
} as const;

/** 유니크까지 켜짐 (저장된 값이 없으면 꺼짐) */
export function withUniqueOn(storeValues: Record<string, string>): boolean {
  return storeValues[`${KEY_PREFIX}withUnique`] === 'true';
}

/** 직업 특성 기준 슬롯 (저장된 값이 없거나 없는 슬롯이면 기본값) */
export function jobTraitSlotOf(storeValues: Record<string, string>): number {
  const { JOB_TRAIT_SLOTS, JOB_TRAIT_SLOT_DEFAULT } = CONSTS.dpm.OPTIMIZER_RULES;
  const slot = Number(storeValues[`${KEY_PREFIX}jobTraitSlot`]);
  return JOB_TRAIT_SLOTS.includes(slot) ? slot : JOB_TRAIT_SLOT_DEFAULT;
}

/** 자동 교체 켜짐 (저장된 값이 없으면 켜짐) */
export function autoSwapOn(storeValues: Record<string, string>): boolean {
  return storeValues[OPTIMIZER_KEYS.AUTO_SWAP] !== 'false';
}

/** 대상의 콘텐츠 프리셋 칸으로 바꾼 계산 입력값 (계산식 확인기 칸 + VIP 레벨) */
export function optimizerValuesFor(storeValues: Record<string, string>, target: DamageTarget): CalcValues {
  return valuesForTarget(
    { ...calcValuesOf(storeValues), [ACCOUNT_KEYS.vipLevel]: storeValues[ACCOUNT_KEYS.vipLevel] ?? '' },
    target,
  );
}

/** 대미지 계산 조건 중 대상과 상관없는 것 */
export function damageInputsOf(swap: boolean): DamageInputs {
  return { targetsPerSkill: CONSTS.dpm.NORMAL_TARGETS, orbShardHits: {}, targetStatusCount: {}, swap };
}

/** 대상 하나의 대미지 계산 조건 */
export function optimizerInputsFor(storeValues: Record<string, string>, target: DamageTarget): OptimizerInputs {
  return {
    userLevel: readNumber(storeValues, OPTIMIZER_KEYS.USER_LEVEL),
    vipLevel: readNumber(storeValues, ACCOUNT_KEYS.vipLevel),
    target,
    damage: damageInputsOf(autoSwapOn(storeValues)),
  };
}
