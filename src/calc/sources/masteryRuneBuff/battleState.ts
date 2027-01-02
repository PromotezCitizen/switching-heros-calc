/**
 * 전투 중 최대 상태 몫 (: 중첩·켜짐은 최대 상태, 입력 칸 없음). 게임 식은 combat0113.py 44~149 (기계어 정리
 * claude-docs/react-port/x10101-1057-gamecode.md 2절, crit-dmg-atkspeed-gamecode.md), 화면 4시점 일치 확인.
 * 두 줄 묶음 모두 버프 탭 줄이다 (전투 밖 프로필 대조에서는 버프 탭을 빼므로 이 몫이 같이 빠진다):
 * - battleStatLines: 공격속도 204·13·9·58, 치명타 확률 309, 치명타 데미지 연쇄 작렬 109 — 합 계열. 확률 계산 (chancesWithBattleState) 이 먼저 읽는다
 * - battleDamageLines: 흘러넘치는 체력 63, 과충전 연타 102, 한계 돌파 108, 초과된 힘 202, 관통 폭주 203, 콤보 과열 212, 콤보의 정점 213,
 *   무자비 폭주 307, 무자비의 분노 308 — 확률이 문턱을 넘어야 하므로
 *   확률 (chances) 을 받아 공격력 % 줄을 만든다
 */
import { CONSTS } from '@/CONSTS';
import type { RawTable, StatTables } from '@/data/statTables';
import type { Line } from '@/calc/combine';
import type { CalcValues } from '@/calc/types';
import { onAttackBuffLines } from '@/calc/sources/masteryRuneBuff/buff';
import { chancesFromLines, type Chances } from '@/calc/sources/masteryRuneBuff/chances';
import {
  learnedTraitValue,
  masteryTraits,
  plainNumber,
  rushChanceCounts,
  traitNoOfStat,
} from '@/calc/sources/masteryRuneBuff/mastery';
import type { SourceLabel } from '@/calc/sources/masteryRuneBuff/sourceLabel';
import { cardCriticalRateLines, cardKillSpeedLines } from '@/calc/sources/heroWeaponCardPet/card';
import { weaponTranscendSpeedLines } from '@/calc/sources/masteryRuneBuff/weaponTranscend';
import { summaryTarget } from '@/calc/sources/summary/summary';

const { STATS, BATTLE, DOUBLE_ATTACK_THRESHOLD } = CONSTS.masteryRuneBuff;
const PERCENT_DIVISOR = CONSTS.common.PERCENT_DIVISOR;
const { DAMAGE_TARGET_FIELD, MY_HP_LOW_FIELD } = CONSTS.dpm;

/** 복리 중첩 % = ((1 + 값 / 100) ^ 중첩 − 1) × 100. 예: 값 10, 10중첩 → 159.37 */
export function compoundPercent(value: number, stacks: number = BATTLE.COMPOUND_STACKS): number {
  return (Math.pow(1 + value / PERCENT_DIVISOR, stacks) - 1) * PERCENT_DIVISOR;
}

/**
 * 특성 탭에 넣는 전투 중 최대 상태 줄 (합 계열):
 * - 공격속도: 관통의 맹공 204 (복리 10중첩) + 추진력 13 (고정 +50) + 야성 강화 9 + 우격다짐 58
 * - 치명타 확률: 약점 사냥 309 (복리 10중첩)
 * - 치명타 데미지: 연쇄 작렬 109 (복리 10중첩, 기본 120 에 더하는 합 계열)
 * 특성을 안 찍었으면 줄 없음
 */
export function battleStatLines(values: CalcValues, masteryTable: RawTable, sourceLabel: SourceLabel): Line[] {
  const traits = masteryTraits(masteryTable);
  const lines: Line[] = [];
  const add = (
    traitStat: string,
    stat: string,
    value: number,
    sourceKey: string,
    params: Record<string, string | number> = {},
  ) => {
    if (value)
      lines.push({ source: sourceLabel(sourceKey, params), stat, value, traitNo: traitNoOfStat(traits, traitStat) });
  };
  add(
    STATS.SPEAR_ATTACK_SPEED_UP,
    STATS.ATTACK_SPEED,
    compoundPercent(learnedTraitValue(traits, values, STATS.SPEAR_ATTACK_SPEED_UP)),
    'calc.buff.battle.spearAttackSpeedSource',
    { stacks: BATTLE.COMPOUND_STACKS },
  );
  // 13 추진력: 표 값은 발동 확률이라 공격속도에는 고정 50 (찍었을 때만)
  add(
    STATS.DOUBLE_ATTACK_SPEED_UP,
    STATS.ATTACK_SPEED,
    learnedTraitValue(traits, values, STATS.DOUBLE_ATTACK_SPEED_UP) ? BATTLE.DOUBLE_ATTACK_SPEED_UP_PERCENT : 0,
    'calc.buff.battle.doubleAttackSpeedSource',
  );
  add(
    STATS.BERSERK_ADD_SPEED,
    STATS.ATTACK_SPEED,
    learnedTraitValue(traits, values, STATS.BERSERK_ADD_SPEED),
    'calc.buff.battle.berserkSpeedSource',
  );
  add(
    STATS.SMITE_ADD_SPEED,
    STATS.ATTACK_SPEED,
    learnedTraitValue(traits, values, STATS.SMITE_ADD_SPEED),
    'calc.buff.battle.smiteSpeedSource',
  );
  add(
    STATS.SMITE_CRITICAL_RATE_UP,
    STATS.CRITICAL_RATE,
    compoundPercent(learnedTraitValue(traits, values, STATS.SMITE_CRITICAL_RATE_UP)),
    'calc.buff.battle.smiteCriticalRateSource',
    { stacks: BATTLE.COMPOUND_STACKS },
  );
  add(
    STATS.SUPER_CRITICAL_CHAIN,
    STATS.CRITICAL_DAMAGE_SUM,
    compoundPercent(learnedTraitValue(traits, values, STATS.SUPER_CRITICAL_CHAIN)),
    'calc.buff.battle.superCriticalChainSource',
    { stacks: BATTLE.COMPOUND_STACKS },
  );
  return lines;
}

/**
 * 버프 탭의 확률: 다른 탭 줄 + 전투 중 최대 상태 줄 (공격속도·치명타 확률·치명타 데미지) + 몬스터를 공격할 때 켜지는 줄로 계산한다.
 * 연타 속도 과열·슈퍼 치명타 꿰뚫기 단계가 전투 중 공격속도·치명타 확률을 먹기 때문이다 (combat0113.py 63~67).
 * 돌려주는 battleLines 는 버프 탭 줄에 그대로 넣는다 (전투 밖 프로필 대조에서 버프 탭을 빼면 이 몫도 같이 빠진다)
 */
export function chancesWithBattleState(
  otherLines: Line[],
  values: CalcValues,
  tables: StatTables,
  masteryTable: RawTable,
  sourceLabel: SourceLabel,
): { chances: Chances; battleLines: Line[] } {
  // 카드의 처치 공격속도, 공격 시 치명타 확률과 공격속도, 전용 무기 공격속도도 연타, 슈퍼 치명타 확률에 들어가므로 여기서 같이 넣는다
  const battleLines = [
    ...battleStatLines(values, masteryTable, sourceLabel),
    ...cardKillSpeedLines(otherLines, sourceLabel, summaryTarget(values)),
    ...cardCriticalRateLines(otherLines, sourceLabel, summaryTarget(values), values[DAMAGE_TARGET_FIELD]),
    ...onAttackBuffLines(otherLines, summaryTarget(values), sourceLabel),
    ...weaponTranscendSpeedLines(values, tables, sourceLabel),
  ];
  return { chances: chancesFromLines([...otherLines, ...battleLines], values, tables), battleLines };
}

/**
 * 버프 탭에 넣는 전투 중 최대 상태 공격력 % 줄 (곱 계열). chances = 다른 탭 줄 + 전투 중 줄로 계산한 확률.
 * - 63 흘러넘치는 체력: 체력 가득이면 값 % (내 체력이 깎여 있다고 표시된 대미지 계산이 아니면 항상 켜짐). 매직 가드 기본 항이 0 이면 (magicGuardOn false) 꺼짐 — 게임 m2137 이 그 앞에서 끝난다
 * - 102 과충전 연타: 연타 100% 초과면 값 %
 * - 108 한계 돌파: floor((슈퍼 치명타 − 100) / 10) 단계 × 값 % (0단계면 없음)
 * - 202 초과된 힘: 관통 100% 초과면 값 %
 * - 307 무자비 폭주: 무자비 100% 초과면 값 % (대상 상태이상 조건은 넣지 않음)
 */
export function battleDamageLines(
  values: CalcValues,
  masteryTable: RawTable,
  sourceLabel: SourceLabel,
  chances: Chances,
  magicGuardOn = true,
  activeSkillOn = false,
): Line[] {
  const traits = masteryTraits(masteryTable);
  const lines: Line[] = [];
  const add = (traitStat: string, value: number, sourceKey: string, params: Record<string, string | number> = {}) => {
    if (value)
      lines.push({
        source: sourceLabel(sourceKey, params),
        stat: STATS.ATTACK_PERCENT,
        value,
        traitNo: traitNoOfStat(traits, traitStat),
      });
  };
  // 문턱을 넘은 RUSH_STEP 개수 × 특성 값 (연타 폭주 103 과 같은 꼴)
  const addRush = (stat: string, chance: number, threshold: number, sourceKey: string) => {
    if (!rushChanceCounts(values, chance)) return;
    const steps = Math.floor((chance - threshold) / BATTLE.RUSH_STEP);
    if (steps > 0)
      add(stat, learnedTraitValue(traits, values, stat) * steps, sourceKey, { chance: plainNumber(chance), steps });
  };
  if (magicGuardOn && values[MY_HP_LOW_FIELD] !== 'true')
    add(
      STATS.BARRIER_FULL_DAMAGE,
      learnedTraitValue(traits, values, STATS.BARRIER_FULL_DAMAGE),
      'calc.buff.battle.barrierFullSource',
    );
  const doubleAttack = chances.doubleAttack ?? 0;
  if (doubleAttack > DOUBLE_ATTACK_THRESHOLD) {
    add(STATS.OVERCHARGE, learnedTraitValue(traits, values, STATS.OVERCHARGE), 'calc.buff.battle.overchargeSource', {
      chance: plainNumber(doubleAttack),
      threshold: DOUBLE_ATTACK_THRESHOLD,
    });
  }
  const superCritical = chances.superCritical ?? 0;
  const overSteps = Math.floor(
    (superCritical - BATTLE.SUPER_CRITICAL_OVER_THRESHOLD) / BATTLE.SUPER_CRITICAL_OVER_STEP,
  );
  if (overSteps > 0 && rushChanceCounts(values, superCritical)) {
    add(
      STATS.SUPER_CRITICAL_OVER_DAMAGE,
      learnedTraitValue(traits, values, STATS.SUPER_CRITICAL_OVER_DAMAGE) * overSteps,
      'calc.buff.battle.superCriticalOverSource',
      { chance: plainNumber(superCritical), steps: overSteps },
    );
  }
  const spearAttack = chances.spearAttack ?? 0;
  if (spearAttack > BATTLE.SPEAR_ATTACK_THRESHOLD) {
    add(
      STATS.SPEAR_ATTACK_OVER_DAMAGE,
      learnedTraitValue(traits, values, STATS.SPEAR_ATTACK_OVER_DAMAGE),
      'calc.buff.battle.spearOverSource',
      {
        chance: plainNumber(spearAttack),
        threshold: BATTLE.SPEAR_ATTACK_THRESHOLD,
      },
    );
  }
  addRush(STATS.SPEAR_ATTACK_RUSH, spearAttack, BATTLE.SPEAR_ATTACK_THRESHOLD, 'calc.buff.battle.spearRushSource');
  // 212 · 213 은 액티브 스킬을 쓸 때 걸린다
  const skillCombo = chances.skillCombo ?? 0;
  if (activeSkillOn && skillCombo > BATTLE.SKILL_COMBO_THRESHOLD) {
    add(
      STATS.SKILL_COMBO_OVER_DAMAGE,
      learnedTraitValue(traits, values, STATS.SKILL_COMBO_OVER_DAMAGE),
      'calc.buff.battle.skillComboOverSource',
      {
        chance: plainNumber(skillCombo),
        threshold: BATTLE.SKILL_COMBO_THRESHOLD,
      },
    );
    addRush(STATS.SKILL_COMBO_RUSH, skillCombo, BATTLE.SKILL_COMBO_THRESHOLD, 'calc.buff.battle.skillComboRushSource');
  }
  const smite = chances.smite ?? 0;
  if (smite > BATTLE.SMITE_THRESHOLD) {
    add(
      STATS.SMITE_OVER_DAMAGE,
      learnedTraitValue(traits, values, STATS.SMITE_OVER_DAMAGE),
      'calc.buff.battle.smiteOverSource',
      {
        chance: plainNumber(smite),
        threshold: BATTLE.SMITE_THRESHOLD,
      },
    );
  }
  addRush(STATS.SMITE_RUSH, smite, BATTLE.SMITE_THRESHOLD, 'calc.buff.battle.smiteRushSource');
  return lines;
}
