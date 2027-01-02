import { CONSTS } from '@/CONSTS';
import type { DamageTarget } from '@/dpm/targetDamage';
import type { Allocation } from '@/masteryOptimizer/rules';
import type { UniquePick } from '@/uniqueOptimizer/runUniqueRecommendation';

/** 추천 특성 결과를 저장하는 칸의 앞부분: 최적화 대상마다 따로 저장한다 (대상을 바꿨다 돌아와도 다시 계산하지 않게) */
const RESULT_KEY_PREFIX = 'optimizer.masteryResult.';

/** 저장하는 추천 특성 결과 */
export interface StoredMasteryResult {
  allocation: Allocation;
  /** 비교 기준 (아무것도 없는 상태) 의 효율. 모르면 null */
  baseEfficiency: number | null;
  efficiency: number;
  /** 유니크까지 돌린 결과면 고른 유니크 배치 */
  unique?: UniquePick;
}

/**
 * 결과를 저장하는 칸 이름의 뒷부분: `<최적화 대상>.<자동 교체 상태>`.
 * 자동 교체를 켰을 때와 껐을 때는 계산하는 대미지가 달라서 결과를 따로 저장한다
 */
export function resultSlot(target: DamageTarget, autoSwap: boolean): string {
  return `${target}.${autoSwap ? 'swap' : 'single'}`;
}

/** 유니크까지 돌린 결과는 칸 이름 끝에 붙여 따로 저장한다 */
const UNIQUE_SUFFIX = '.unique';

/** 직업 특성 기준 슬롯이 기본값이 아닌 결과는 칸 이름 끝에 슬롯을 붙여 따로 저장한다 */
const JOB_TRAIT_SLOT_SUFFIX = '.job';

export function jobTraitSlotSuffix(jobTraitSlot: number): string {
  return jobTraitSlot === CONSTS.dpm.OPTIMIZER_RULES.JOB_TRAIT_SLOT_DEFAULT
    ? ''
    : `${JOB_TRAIT_SLOT_SUFFIX}${jobTraitSlot}`;
}

export function masteryResultKey(
  target: DamageTarget,
  autoSwap: boolean,
  withUnique = false,
  jobTraitSlot: number = CONSTS.dpm.OPTIMIZER_RULES.JOB_TRAIT_SLOT_DEFAULT,
): string {
  return `${RESULT_KEY_PREFIX}${resultSlot(target, autoSwap)}${withUnique ? UNIQUE_SUFFIX : ''}${jobTraitSlotSuffix(jobTraitSlot)}`;
}

function isLoadout(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const { artifact, inherit } = value as Record<string, unknown>;
  return typeof artifact === 'object' && artifact !== null && Array.isArray(inherit);
}

function uniquePickOf(value: unknown): UniquePick | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { loadout, current } = value as Record<string, unknown>;
  return isLoadout(loadout) && isLoadout(current) ? (value as UniquePick) : undefined;
}

/** 저장된 글을 결과로 읽는다 (없거나 모양이 다르면 null) */
export function parseMasteryResult(text: string | undefined): StoredMasteryResult | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Partial<StoredMasteryResult>;
    const { allocation, baseEfficiency, efficiency, unique } = parsed;
    if (!allocation || typeof allocation !== 'object' || typeof efficiency !== 'number') return null;
    const pick = uniquePickOf(unique);
    return {
      allocation,
      baseEfficiency: typeof baseEfficiency === 'number' ? baseEfficiency : null,
      efficiency,
      ...(pick ? { unique: pick } : {}),
    };
  } catch {
    return null;
  }
}
