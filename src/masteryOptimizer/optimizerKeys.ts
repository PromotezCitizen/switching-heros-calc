/** 추천 계산이 쓰는 저장소 칸 이름 */
import { ACCOUNT_KEYS } from '@/account/accountKeys';

const KEY_PREFIX = 'optimizer.';

export const OPTIMIZER_KEYS = {
  /** 유저 레벨 (총 특성 포인트) */
  userLevel: ACCOUNT_KEYS.userLevel,
  /** 최적화 대상 */
  target: `${KEY_PREFIX}target`,
  /** 자동 교체 (저장된 값이 없으면 켜짐: 2026-10-28 결정) */
  autoSwap: `${KEY_PREFIX}autoSwap`,
  /** 유니크까지: 특성 추천이 아티팩트 유니크 칸, 전승된 능력 칸도 함께 고른다 (저장된 값이 없으면 꺼짐) */
  withUnique: `${KEY_PREFIX}withUnique`,
  /** 직업 특성 기준 슬롯 (저장된 값이 없으면 OPTIMIZER_RULES.JOB_TRAIT_SLOT_DEFAULT) */
  jobTraitSlot: `${KEY_PREFIX}jobTraitSlot`,
} as const;
