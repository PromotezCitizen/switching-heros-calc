import { describe, expect, it } from 'vitest';
import { groupEffectLines, type EffectGroupLabels } from '@/calc/sources/heroWeaponCardPet/cardEffectGroups';

const labels: EffectGroupLabels = {
  target: (monster) => `${monster} 대상`,
  cardCount: '카드 장착 개수마다 공격력 증가',
  cardCountLine: (grade, value) => `${grade} 등급 이상: ${value}`,
  onAttack: '공격 시',
};

describe('groupEffectLines', () => {
  it('몬스터 대상: 주는 데미지와 공격시 줄을 한 머리로', () => {
    expect(
      groupEffectLines(
        [
          '보스 몬스터에게 주는 데미지 1,000% 증가',
          '보스 몬스터 공격시, 5초간 치명타 확률 +7.5%',
          '보스 몬스터 공격시 5초간 공격력 10% 증가',
        ],
        labels,
      ),
    ).toEqual([
      {
        head: '보스 몬스터 대상',
        lines: ['데미지 1,000% 증가', '공격 시 5초간 치명타 확률 +7.5%', '공격 시 5초간 공격력 10% 증가'],
      },
    ]);
  });

  it('쉼표 앞 조건이 같은 줄을 묶고, 조건 없는 줄과 하나뿐인 줄은 그대로', () => {
    expect(
      groupEffectLines(
        [
          '적 처치 시, 3초간 공격력 200% 증가 (최대 5회 중첩)',
          '적 처치 시, 3초간 공격속도 +120% (최대 5회 중첩)',
          '일반 몬스터에게 주는 데미지 500% 증가',
          '공격력 10% 증가',
        ],
        labels,
      ),
    ).toEqual([
      { head: '적 처치 시 3초간 (최대 5회 중첩)', lines: ['공격력 200% 증가', '공격속도 +120%'] },
      { head: null, lines: ['일반 몬스터에게 주는 데미지 500% 증가'] },
      { head: null, lines: ['공격력 10% 증가'] },
    ]);
  });

  it('효과를 받는 히어로가 같은 줄을 묶는다', () => {
    expect(
      groupEffectLines(['불 속성 히어로의 공격력 240% 증가', '불 속성 히어로의 치명타 데미지 2,035% 증가'], labels),
    ).toEqual([{ head: '불 속성 히어로', lines: ['공격력 240% 증가', '치명타 데미지 2,035% 증가'] }]);
  });

  it('쉼표 없는 조건, 카드 장착 개수', () => {
    expect(
      groupEffectLines(
        [
          '주위의 히어로 몬스터 공격력 10% 감소',
          '주위의 히어로 몬스터 공격속도 10% 감소',
          '주위에 히어로 몬스터가 있을 경우 공격력 50% 증가',
          '주위에 히어로 몬스터가 있을 경우 스킬 데미지 50% 증가',
          'SSS 등급 이상 몬스터 카드 장착 개수 x 10% 만큼 공격력 증가',
          'UR+ 등급 이상 몬스터 카드 장착 개수 x 20% 만큼 공격력 증가',
        ],
        labels,
      ),
    ).toEqual([
      { head: '주위의 히어로 몬스터', lines: ['공격력 10% 감소', '공격속도 10% 감소'] },
      { head: '주위에 히어로 몬스터가 있을 경우', lines: ['공격력 50% 증가', '스킬 데미지 50% 증가'] },
      { head: '카드 장착 개수마다 공격력 증가', lines: ['SSS 등급 이상: 10%', 'UR+ 등급 이상: 20%'] },
    ]);
  });
});
