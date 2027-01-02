/**
 * 전용 무기 초월 전투 효과 줄 (표 consts/weaponTranscend.ts TRANSCEND_BATTLE). 1슬롯 히어로가 전용 무기를 끼고 그 행의 ★ 에 닿았을 때만.
 * 중첩은 늘 최대, 교체 스킬이 켜는 효과는 교체 간격 중 켜진 비율만큼 넣는다
 */
import { CONSTS } from '@/CONSTS';
import type { Line } from '@/calc/combine';
import { heroFirstRow, slotHeroName } from '@/calc/sources/hero/character';
import { rosterAwakenField } from '@/calc/sources/hero/rosterFields';
import { rowsOf } from '@/calc/sources/heroWeaponCardPet/shared';
import { equippedExclusiveStar } from '@/calc/sources/heroWeaponCardPet/weapon';
import { stintShare, swapUptime } from '@/calc/sources/masteryRuneBuff/battleEffects';
import { plainNumber } from '@/calc/sources/masteryRuneBuff/mastery';
import type { SourceLabel } from '@/calc/sources/masteryRuneBuff/sourceLabel';
import { summaryTarget } from '@/calc/sources/summary/summary';
import type { CalcValues } from '@/calc/types';
import { TRANSCEND_BATTLE, TRANSCEND_STAT_NAMES, type TranscendEffect } from '@/consts/weaponTranscend';
import type { StatTables, TableRow } from '@/data/statTables';
import { changeSkillRow, charSkillRow } from '@/dpm/charSkillCycle';

const PERCENT = CONSTS.common.PERCENT_DIVISOR;
const { SPEED, TAKEN, MULTIPLY_PREFIX } = TRANSCEND_STAT_NAMES;
const LABEL = 'calc.buff.battle.weapon';

export interface ReachedTranscend {
  star: number;
  /** statType → 행 (★ 에 닿은 행만) */
  rows: Map<string, TableRow>;
}

/** 1슬롯 히어로가 낀 전용 무기에서 열린 초월 행 (안 꼈으면 빈 목록) */
export function reachedTranscend(values: CalcValues, tables: StatTables): ReachedTranscend {
  const rows = new Map<string, TableRow>();
  const hero = heroFirstRow(tables, slotHeroName(values, tables));
  const weaponId = hero && rowsOf(tables, 'WeaponChar').find((row) => row.charId === hero.charId)?.weaponId;
  const star = weaponId ? equippedExclusiveStar(values, tables, weaponId) : 0;
  if (!(star > 0)) return { star: 0, rows };
  for (const row of rowsOf(tables, 'WeaponTranscend')) {
    if (row.weaponType === weaponId && Number(row.star) <= star) rows.set(row.statType, row);
  }
  return { star, rows };
}

/** 1슬롯 히어로의 교체, 전용 스킬 행 */
function skillRowOf(values: CalcValues, tables: StatTables, skill: 'swap' | 'char'): TableRow | undefined {
  const hero = heroFirstRow(tables, slotHeroName(values, tables));
  if (!hero) return undefined;
  const awakenLevel = Number(values[rosterAwakenField(hero.charId)]) || 0;
  return skill === 'swap'
    ? changeSkillRow(tables.CharacterAwaken, tables.ChangeSkill, hero.charId, awakenLevel, hero.changeSkillId)
    : charSkillRow(tables.CharacterAwaken, tables.CharSkill, tables.Character, hero.charId, awakenLevel);
}

const columnOf = (row: TableRow | undefined, column: string) => Number(row?.[column]) || 0;

/** 효과 값 (중첩 1번) */
function effectValue(effect: TranscendEffect, row: TableRow, { star, rows }: ReachedTranscend): number {
  const other = (source: [string, string] | undefined) => (source ? columnOf(rows.get(source[0]), source[1]) : 0);
  const base = other(effect.REPLACE) || columnOf(row, effect.VALUE);
  const added = base * (effect.PER_STAR ? star : 1) + other(effect.PLUS) + other(effect.PLUS_PER_STAR) * star;
  return added * (other(effect.MULTIPLY) || 1);
}

/** 켜진 비율 (0 ~ 1). 교체 스킬이 켜는 효과가 아니면 1 */
function effectShare(
  effect: TranscendEffect,
  values: CalcValues,
  tables: StatTables,
  reached: ReachedTranscend,
): number {
  const swap = effect.SWAP;
  if (!swap) return 1;
  const uptime = swapUptime(values);
  if (!(uptime > 0)) return 0;
  const seconds =
    (swap.ROWS ?? []).reduce((sum, [statType, column]) => sum + columnOf(reached.rows.get(statType), column), 0) +
    (swap.COLUMN ? columnOf(skillRowOf(values, tables, 'swap'), swap.COLUMN) : 0) +
    (swap.SECONDS ?? 0);
  return uptime * stintShare(tables, seconds);
}

function effectStacks(effect: TranscendEffect, row: TableRow, values: CalcValues, tables: StatTables): number {
  if (effect.STACKS) return columnOf(row, effect.STACKS);
  const fromSkill = effect.SKILL_STACKS;
  if (!fromSkill) return 1;
  const skillRow = skillRowOf(values, tables, fromSkill.SKILL);
  return fromSkill.COLUMNS.reduce((sum, column) => sum + columnOf(skillRow, column), 0) * (fromSkill.TIMES ?? 1);
}

function effectLines(
  values: CalcValues,
  tables: StatTables,
  sourceLabel: SourceLabel,
  wants: (stat: string) => boolean,
): Line[] {
  const reached = reachedTranscend(values, tables);
  if (!reached.rows.size) return [];
  const target = summaryTarget(values);
  const hero = slotHeroName(values, tables) ?? '';
  const lines: Line[] = [];
  for (const row of reached.rows.values()) {
    for (const effect of TRANSCEND_BATTLE[row.statType] ?? []) {
      if (effect.TARGETS && !effect.TARGETS.includes(target)) continue;
      const stats = effect.STATS.filter(wants);
      if (!stats.length) continue;
      const share = effectShare(effect, values, tables, reached);
      const stacks = effectStacks(effect, row, values, tables);
      if (!(share > 0) || !(stacks > 0)) continue;
      const value = effectValue(effect, row, reached) * stacks;
      const suffix = (stacks > 1 ? 'Stacks' : '') + (effect.SWAP ? 'Share' : '');
      for (const stat of stats) {
        // 배수 스탯은 꺼진 동안 1배, % 스탯의 배수 효과는 (값 − 1) × 100 %
        const multiply = stat.startsWith(MULTIPLY_PREFIX);
        const percent = effect.TIMES ? (value - 1) * PERCENT : value;
        lines.push({
          source: sourceLabel(`${LABEL}.source${suffix}`, {
            hero,
            star: row.star,
            effect: sourceLabel(`${LABEL}.stats.${stat}`),
            stacks,
            percent: plainNumber(share * PERCENT),
          }),
          stat: stat === TAKEN ? CONSTS.summary.TARGET_STATS[target].MONSTER_DAMAGE : stat,
          value: multiply ? 1 + (value - 1) * share : percent * share,
        });
      }
    }
  }
  return lines;
}

/** 공격속도 줄. 연타 확률에 들어가므로 확률 계산보다 먼저 넣는다 (battleState.ts) */
export const weaponTranscendSpeedLines = (values: CalcValues, tables: StatTables, sourceLabel: SourceLabel): Line[] =>
  effectLines(values, tables, sourceLabel, (stat) => stat === SPEED);

/** 공격속도를 뺀 나머지 전투 효과 줄 */
export const weaponTranscendBattleLines = (values: CalcValues, tables: StatTables, sourceLabel: SourceLabel): Line[] =>
  effectLines(values, tables, sourceLabel, (stat) => stat !== SPEED);
