import { describe, expect, it } from 'vitest';
import { bundleTarget, masteryBundleTarget, OPTIMIZER_TARGETS } from '@/masteryOptimizer/targetBundles';

describe('추천을 같이 계산하는 대상 (TARGET_BUNDLES, 프리셋은 보지 않음)', () => {
  it('같은 묶음이면 묶음 앞 대상으로 계산한다', () => {
    expect(bundleTarget('attributeNormal')).toBe('stage');
    expect(bundleTarget('attributeBoss')).toBe('stageBoss');
    expect(bundleTarget('guildRaid')).toBe('awaken');
    expect(bundleTarget('globalRaidBoss')).toBe('awaken');
    // 히어로: 체력 유한 (속성 던전) / 체력 무한 (악몽, 글로벌) / PvP 따로
    expect(bundleTarget('pvp')).toBe('pvp');
    expect(bundleTarget('globalRaidHero')).toBe('nightmare');
  });

  it('묶음 앞 대상과 묶음에 없는 대상 (글로벌 일반) 은 자기 자신', () => {
    expect(bundleTarget('stage')).toBe('stage');
    expect(bundleTarget('globalRaidNormal')).toBe('globalRaidNormal');
  });
});

describe('특성 추천 묶음 (MASTERY_BUNDLES): 일반, 보스, 히어로 셋', () => {
  it('일반은 일반 스테이지, 보스는 보스 스테이지, 히어로는 속성 던전으로 계산한다', () => {
    for (const target of ['stage', 'attributeNormal', 'globalRaidNormal'] as const)
      expect(masteryBundleTarget(target)).toBe('stage');
    for (const target of ['stageBoss', 'attributeBoss', 'awaken', 'guildRaid', 'globalRaidBoss'] as const)
      expect(masteryBundleTarget(target)).toBe('stageBoss');
    expect(masteryBundleTarget('attributeHero')).toBe('attributeHero');
  });
  it('최적화 대상에서 PvP, 악몽 던전, 글로벌 길드 레이드 히어로는 뺀다', () => {
    for (const target of ['pvp', 'nightmare', 'globalRaidHero'] as const)
      expect(OPTIMIZER_TARGETS.includes(target)).toBe(false);
    expect(OPTIMIZER_TARGETS).toHaveLength(9);
  });
  it('카드 묶음은 그대로 (각성은 각성, 악몽은 악몽)', () => {
    expect(bundleTarget('awaken')).toBe('awaken');
    expect(bundleTarget('nightmare')).toBe('nightmare');
  });
});
