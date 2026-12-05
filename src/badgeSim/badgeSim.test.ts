import { describe, expect, it } from 'vitest';
import stickerSetTable from '@public/data/tables/CardStickerSet.json';
import masteryTable from '@public/data/tables/Mastery.json';
import type { StatTables } from '@/data/statTables';
import {
  badgeTotal,
  combinedLog,
  kindLog,
  layoutBucketLogs,
  layoutShapeEffects,
  shapeActive,
  statBucket,
} from '@/badgeSim/badgeSim';

const tables = { CardStickerSet: stickerSetTable, Mastery: masteryTable } as StatTables;
const conditions = { monster: 'Boss', attribute: 'Fire', specialty: 'Boss' };
const log = (multiplier: number) => Math.log10(multiplier);

describe('statBucket', () => {
  it('세트 표와 얼티밋 대상 스탯이 모두 묶음에 들어간다', () => {
    expect(statBucket('_per_attackDamage_BossAtk')).toBe('attack');
    expect(statBucket('_per_fireHero_AttackDamage')).toBe('attack');
    expect(statBucket('_per_skillDamage_TargetUnitNormal')).toBe('skillAll');
    expect(statBucket('_per_FireHero_AllSkillDamage')).toBe('skillAll');
    expect(statBucket('_per_CharSkillDamage')).toBe('char');
    expect(statBucket('_per_ChangeSkillDamage')).toBe('change');
    expect(statBucket('_per_buffAndActiveDmg')).toBe('job');
    expect(statBucket('_per_FireHero_CriticalDmg')).toBe('crit');
    expect(statBucket('_per_bossMonsterDamage')).toBe('monster');
    expect(statBucket('_per_hp')).toBe('hp');
    for (const row of stickerSetTable.rows) expect(statBucket(row[4])).not.toBeNull();
  });
});

describe('layoutBucketLogs', () => {
  it('보스 모양 8개: 세트 2, 8 단계 (몬스터 데미지), 4 단계 (공격력), 6 단계 (스킬), 얼티밋 2^8', () => {
    const logs = layoutBucketLogs(tables, { '1': 8 }, conditions);
    // 점수 = 8 × 100. 2세트 24 + 0.09 × 800 = 96%, 8세트 90 + 1.35 × 800 = 1170%
    expect(logs.monster).toBeCloseTo(log(1.96) + log(12.7) + 8 * log(2), 9);
    // 4세트 50 + 0.75 × 800 = 650%
    expect(logs.attack).toBeCloseTo(log(7.5), 9);
    // 6세트 70 + 1.05 × 800 = 910%
    expect(logs.skillAll).toBeCloseTo(log(10.1), 9);
    expect(logs.char).toBe(0);
    expect(logs.hp).toBeUndefined();
    // 6개면 8세트 단계는 목록에 있지만 안 열림
    const [six] = layoutShapeEffects(tables, { '1': 6 }, conditions);
    expect(six.tiers.map((tier) => [tier.setCount, tier.unlocked])).toEqual([
      [2, true],
      [4, true],
      [6, true],
      [8, false],
    ]);
  });

  it('조건이 안 맞는 모양은 세트도 얼티밋도 0, 점수 합에는 들어간다', () => {
    const logs = layoutBucketLogs(tables, { '2': 8, '12': 2 }, conditions);
    expect(logs.monster).toBe(0);
    // 버니 2개: 2세트 공격력 20 + 0.075 × 1000 = 95%, 얼티밋 전용 스킬 2^2
    expect(logs.attack).toBeCloseTo(log(1.95), 9);
    expect(logs.char).toBeCloseTo(2 * log(2), 9);
    expect(shapeActive('2', conditions)).toBe(false);
    expect(shapeActive('12', conditions)).toBe(true);
  });

  it('배지 수 합, 공격 종류 최종, 비중으로 합치기', () => {
    expect(badgeTotal({ '1': 6, '4': 6, '8': 6, '12': 6 })).toBe(24);
    const logs = layoutBucketLogs(tables, { '11': 6, '12': 6 }, conditions);
    expect(kindLog(logs, 'char')).toBeCloseTo(logs.attack + logs.monster + logs.crit + logs.skillAll + logs.char, 12);
    expect(combinedLog(logs, { char: 1, change: 0 })).toBeCloseTo(kindLog(logs, 'char'), 12);
    expect(combinedLog(logs, { char: 0, change: 0 })).toBeNull();
    const half = combinedLog(logs, { char: 50, change: 50 })!;
    expect(Math.pow(10, half)).toBeCloseTo(
      (Math.pow(10, kindLog(logs, 'char')) + Math.pow(10, kindLog(logs, 'change'))) / 2,
      3,
    );
  });
});
