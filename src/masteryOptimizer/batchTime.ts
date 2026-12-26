/** 추천 계산 버튼 아래에 적는 예상 시간 */
import { CONSTS } from '@/CONSTS';
import type { BatchParts } from '@/masteryOptimizer/batchRecommend';

const { MASTERY_MINUTES, MASTERY_WITH_UNIQUE_MINUTES, CARD_MINUTES, MINUTES_STEP, MINUTES_STEP_FROM } =
  CONSTS.dpm.BATCH;
const MINUTES_PER_HOUR = 60;

export interface BatchCounts {
  mastery: number;
  cards: number;
}

/** 이 버튼이 걸리는 분 (10분부터 5분 단위, 그보다 짧으면 1분 단위 반올림). 가호는 몇 초라 세지 않는다 */
export function batchMinutes(parts: BatchParts, counts: BatchCounts, withUnique: boolean): number {
  const mastery = parts === 'all' || parts === 'mastery' ? counts.mastery : 0;
  const cards = parts === 'all' || parts === 'cards' ? counts.cards : 0;
  const minutes = mastery * (withUnique ? MASTERY_WITH_UNIQUE_MINUTES : MASTERY_MINUTES) + cards * CARD_MINUTES;
  if (minutes === 0) return 0;
  const step = minutes < MINUTES_STEP_FROM ? 1 : MINUTES_STEP;
  return Math.max(step, Math.round(minutes / step) * step);
}

/** 분 → 번역 키와 값 (optimizer.batch.time) */
export function batchTimeText(minutes: number): { key: string; values: { hours: number; minutes: number } } {
  const values = { hours: Math.floor(minutes / MINUTES_PER_HOUR), minutes: minutes % MINUTES_PER_HOUR };
  if (minutes === 0) return { key: 'seconds', values };
  if (values.hours === 0) return { key: 'minutes', values };
  return { key: values.minutes === 0 ? 'hours' : 'hoursMinutes', values };
}
