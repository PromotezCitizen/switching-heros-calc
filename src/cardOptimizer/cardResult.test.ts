import { describe, expect, it } from 'vitest';
import { EXCLUDED_RECOMMEND_CARDS, recommendCandidates } from '@/cardOptimizer/cardResult';
import type { OwnedCard } from '@/cardOptimizer/loadout';

function card(cardId: string): OwnedCard {
  return { cardId, star: '1', setsByMark: [] };
}

describe('카드 추천 후보', () => {
  it('정글 원숭이, 무법자 스켈레톤, 설원 독수리, 원숭이왕의 수하는 후보에서 빠진다', () => {
    expect(EXCLUDED_RECOMMEND_CARDS).toEqual(['12', '19', '26', '28']);
    const owned = ['12', '19', '22', '26', '28', '33', '36'].map(card);
    expect(recommendCandidates(owned).map((entry) => entry.cardId)).toEqual(['22', '33', '36']);
  });
});
