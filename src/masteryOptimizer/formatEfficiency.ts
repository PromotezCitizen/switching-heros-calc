import { CONSTS } from '@/CONSTS';

/** 효율 (공격 한 번씩 대미지 합의 log10 값) 을 화면 글자로. 대미지가 없으면 '-' */
export function formatEfficiency(efficiency: number | null | undefined): string {
  if (efficiency === null || efficiency === undefined || !Number.isFinite(efficiency)) return '-';
  return efficiency.toFixed(CONSTS.dpm.EFFICIENCY_DECIMALS);
}
