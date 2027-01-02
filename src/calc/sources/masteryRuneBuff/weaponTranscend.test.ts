import { describe, expect, it } from 'vitest';
import { exclusiveWeaponLines } from '@/calc/sources/heroWeaponCardPet/weapon';
import { chancesWithBattleState } from '@/calc/sources/masteryRuneBuff/battleState';
import {
  reachedTranscend,
  weaponTranscendBattleLines,
  weaponTranscendSpeedLines,
} from '@/calc/sources/masteryRuneBuff/weaponTranscend';
import { TRANSCEND_ALWAYS, TRANSCEND_BATTLE, TRANSCEND_SWAP_HITS, TRANSCEND_SWAP_ROWS } from '@/consts/weaponTranscend';
import { tableRows } from '@/data/statTables';
import { changeSkillHits } from '@/dpm/changeSkillHits';
import { swapCycle } from '@/dpm/swapCycle';
import buffTexts from '@/i18n/calc/buff.ko.json';
import { loadTestTables } from '@/test/loadTestTables';

const tables = loadTestTables();
const label = (key: string): string => key;
/** 히어로 이름, 무기 번호, ★ 로 만든 입력값 (교체 켜짐 100%) */
const wearing = (hero: string, weaponId: number, star: number, target = 'boss', more: Record<string, string> = {}) => ({
  charName: hero,
  [`exclusiveOwnedStar_${weaponId}`]: String(star),
  swapUptimePercent: '100',
  summaryTarget: target,
  ...more,
});
type Values = ReturnType<typeof wearing>;
const battle = (values: Values) =>
  weaponTranscendBattleLines(values, tables, label).map(({ stat, value }) => [stat, value]);
const speed = (values: Values) => weaponTranscendSpeedLines(values, tables, label).map(({ value }) => value);
const always = (values: Values, stat: string) =>
  exclusiveWeaponLines(values, tables, label)
    .filter((line) => line.stat === stat)
    .map((line) => line.value);
/** 교체 간격 중 초만큼 켜진 비율 */
const share = (seconds: number) => Math.min(seconds / swapCycle(tables)!.fullSeconds, 1);
const swapRow = (skillId: string) => tableRows(tables.ChangeSkill).find((row) => row.skillId === skillId);
const swapHits = (skillId: string, values: Values) =>
  changeSkillHits(swapRow(skillId), 1, reachedTranscend(values, tables).rows).hits;

describe('전용 무기 초월 전투 효과 (consts/weaponTranscend.ts)', () => {
  it('표의 행 번호와 값 칸이 WeaponTranscend 에 있고, 효과 이름 글이 있다', () => {
    const rows = new Map(tableRows(tables.WeaponTranscend).map((row) => [row.statType, row]));
    const names: Record<string, string> = buffTexts.battle.weapon.stats;
    const filled = (statType: string, column: string) =>
      expect(Number(rows.get(statType)?.[column]), `${statType} ${column}`).toBeGreaterThan(0);
    for (const [statType, effect] of Object.entries(TRANSCEND_ALWAYS)) filled(statType, effect.VALUE);
    for (const [statType, change] of Object.entries({ ...TRANSCEND_SWAP_ROWS, ...TRANSCEND_SWAP_HITS }))
      filled(statType, change.VALUE);
    for (const [statType, effects] of Object.entries(TRANSCEND_BATTLE))
      for (const effect of effects) {
        filled(statType, effect.VALUE);
        if (effect.STACKS) filled(statType, effect.STACKS);
        const others = [
          effect.REPLACE,
          effect.PLUS,
          effect.PLUS_PER_STAR,
          effect.MULTIPLY,
          ...(effect.SWAP?.ROWS ?? []),
        ];
        for (const source of others) if (source) filled(...source);
        for (const stat of effect.STATS) expect(names[stat], stat).toBeTruthy();
      }
  });

  it('무기가 없거나 ★ 이 모자라면 없다', () => {
    expect(speed(wearing('린', 1001, 9))).toEqual([]);
    expect(speed(wearing('에이카', 1001, 15))).toEqual([]);
    expect(battle({ ...wearing('린', 1001, 15), exclusiveOwnedStar_1001: '' })).toEqual([]);
  });

  it('린: ★10 공격속도 150 × 2, ★12 최종 공격력 4배, ★7 받는 피해, ★1 은 히어로만, ★15 는 늘', () => {
    expect(speed(wearing('린', 1001, 10))).toEqual([300]);
    expect(battle(wearing('린', 1001, 12, 'boss'))).toEqual([
      ['_per_BossMonsterDamage', 750 * share(20)],
      ['_multiply_AttackDamage', 4],
    ]);
    expect(battle(wearing('린', 1001, 1, 'hero'))).toEqual([['_per_CharSkillDamage', 400]]);
    expect(battle(wearing('린', 1001, 7, 'boss', { swapUptimePercent: '0' }))).toEqual([]);
    expect(always(wearing('린', 1001, 15), '_per_HeroMonsterDamage')).toEqual([300]);
  });

  it('공격속도가 속도 과열을 거쳐 연타 확률에 들어간다 (10% 마다 +1)', () => {
    const base = [
      { source: '', stat: 'attackSpeed', value: 350 },
      { source: '', stat: 'doubleAttackOverPer', value: 1 },
    ];
    const chanceOf = (star: number) =>
      chancesWithBattleState(base, wearing('린', 1001, star), tables, tables.Mastery, label).chances.doubleAttack;
    expect(chanceOf(10) - chanceOf(9)).toBe(30);
  });

  it('루나 ★15: 보스 배율은 월광 베기에 붙고, 초월 단계를 곱한다', () => {
    const lines = battle(wearing('루나', 1004, 15));
    expect(lines).toContainEqual(['_per_ChangeSkillDamage', 500]);
    expect(lines).toContainEqual(['_per_CharSkillDamage', 15 * 15]);
    expect(lines).toContainEqual(['_per_attackDamage', 400]);
    expect(battle(wearing('루나', 1004, 15, 'normal'))).toEqual([['_multiply_AttackDamage', 3]]);
    expect(always(wearing('루나', 1004, 15), '_per_BossMonsterDamage')).toEqual([300]);
  });

  it('배수 효과: 파이크 ★15 불주먹 15배 = +1400%, ★10 보스 7배', () => {
    expect(battle(wearing('파이크', 1006, 15))).toContainEqual(['_per_ChangeSkillDamage', 1400]);
    expect(always(wearing('파이크', 1006, 15), '_multiply_BossMonsterDamage')).toEqual([7]);
  });

  it('스킬 행에서 읽는 중첩: 페니 가위 6개, 카이토 수룡 4방향 × 2', () => {
    expect(speed(wearing('페니', 1005, 15))).toEqual([600]);
    expect(battle(wearing('페니', 1005, 15))).toContainEqual(['_per_attackDamage', 900]);
    const kaito = battle(wearing('카이토', 1002, 15)).find(([stat]) => stat === '_per_attackDamage')!;
    const stacks = Number(kaito[1]) / (150 * share(18));
    expect([6, 8]).toContain(Math.round(stacks));
  });

  it('다른 행이 바꾸는 값: 아이작 ★12 중첩당 40, 리코 ★10 공격속도 650, 로차 ★15 축복 2배, 카엘 ★15 3배, 미르 ★12', () => {
    expect(battle(wearing('아이작', 1014, 11))).toContainEqual(['_per_attackDamage', 100]);
    expect(battle(wearing('아이작', 1014, 12))).toContainEqual(['_per_attackDamage', 800]);
    expect(speed(wearing('리코', 1015, 9))).toEqual([150]);
    expect(speed(wearing('리코', 1015, 10))).toEqual([650]);
    expect(battle(wearing('로차', 1023, 15, 'hero'))).toContainEqual(['_per_HeroMonsterDamage', 1000 * share(18)]);
    expect(battle(wearing('카엘', 1024, 15))).toContainEqual(['_per_allSkillDamage', 1500]);
    expect(battle(wearing('미르', 1031, 12))).toContainEqual(['_per_attackDamage', (500 + 100 * 12) * share(10)]);
  });

  it('교체 스킬이 켜는 최종 공격력 배수는 꺼진 동안 1배로 평균 낸다 (리슈 ★15)', () => {
    expect(battle(wearing('리슈', 1022, 15, 'normal'))).toContainEqual(['_multiply_AttackDamage', 1 + 4 * share(16)]);
  });

  it('교체 스킬 적중 수: 횟수, 지속, 간격, 복리', () => {
    expect(swapHits('1012', wearing('라스칼', 1003, 15))).toBe(15 * 2 * 2);
    expect(swapHits('1015', wearing('페니', 1005, 7))).toBe((6 + 6) / 0.5);
    expect(swapHits('1109', wearing('레이', 1007, 1))).toBe((2 * (6 + 6)) / 0.5);
    expect(swapHits('1212', wearing('크로우', 1011, 4))).toBe(12);
    expect(swapHits('1203', wearing('보니', 1012, 10))).toBe(1 + 15);
    expect(swapHits('1206', wearing('바이슨', 1013, 4))).toBe(16);
    expect(swapHits('1303', wearing('데이지', 1017, 12))).toBe(12 + 5 + 5);
    expect(swapHits('1318', wearing('리슈', 1022, 4))).toBe((6 + 10) / 0.5);
    expect(swapHits('1221', wearing('썬더', 1025, 1))).toBe((8 + 8) / 0.5);
    expect(swapHits('1121', wearing('모모리', 1027, 7))).toBe(18);
    expect(swapHits('1106', wearing('마리', 1010, 4))).toBeCloseTo((3 * (Math.pow(1.25, 10) - 1)) / 0.25, 6);
    expect(swapHits('1106', wearing('마리', 1010, 3))).toBe(30);
  });
});
