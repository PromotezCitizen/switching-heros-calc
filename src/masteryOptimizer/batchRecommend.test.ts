import { describe, expect, it } from 'vitest';
import { BATCH_CARD_TARGETS, BATCH_MASTERY_TARGETS } from '@/masteryOptimizer/batchRecommend';

describe('일괄 계산 대상 (특성 3개, 카드 5개, PvP 와 악몽 던전 묶음은 뺌)', () => {
  it('특성 추천은 일반, 보스, 히어로 묶음 앞 대상 3개', () => {
    expect(BATCH_MASTERY_TARGETS).toEqual(['stage', 'stageBoss', 'attributeHero']);
  });
  it('카드 추천 묶음 앞 대상 5개', () => {
    expect(new Set(BATCH_CARD_TARGETS)).toEqual(
      new Set(['stage', 'globalRaidNormal', 'stageBoss', 'awaken', 'attributeHero']),
    );
    expect(BATCH_CARD_TARGETS).toHaveLength(5);
  });
});
