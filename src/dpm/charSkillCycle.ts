/**
 * 전용 스킬 행 (단계 규칙, consts CHAR_SKILL.BASE_STAGE): 각성 레벨이 1 이상이면 각성 표 (CharacterAwaken) 에서 그 히어로의 마지막
 * (최대 단계) charSkillId, 0 이면 히어로 표 (Character) 의 그 히어로 charSkillId 중 BASE_STAGE 단계 (없으면 가장 높은 단계).
 * 발동 조건 종류 = 행 buffDuration (char_skill_desc_1~4), 1 = 일반 공격 buffPer 번마다 (T436 m2495 카운터, 코드 확정)
 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type RawTable, type TableRow } from '@/data/statTables';

const { BASE_STAGE, STAGE_COLUMN } = CONSTS.dpm.CHAR_SKILL;

export function charSkillRow(
  awakenTable: RawTable | undefined,
  charSkillTable: RawTable | undefined,
  characterTable: RawTable | undefined,
  charId: string,
  awakenLevel: number,
): TableRow | undefined {
  if (!charSkillTable) return undefined;
  const skills = tableRows(charSkillTable);
  const byId = (skillId: string | undefined) => (skillId ? skills.find((row) => row.skillId === skillId) : undefined);
  if (awakenLevel >= 1) {
    const awakened = awakenTable
      ? tableRows(awakenTable)
          .filter((row) => row.charId === charId && row.charSkillId)
          .sort((left, right) => Number(left.lv) - Number(right.lv))
          .at(-1)?.charSkillId
      : undefined;
    if (awakened) return byId(awakened);
  }
  if (!characterTable) return undefined;
  const baseRows = [
    ...new Set(
      tableRows(characterTable)
        .filter((row) => row.charId === charId && row.charSkillId)
        .map((row) => row.charSkillId),
    ),
  ]
    .map(byId)
    .filter((row): row is TableRow => row !== undefined)
    .sort((left, right) => Number(left[STAGE_COLUMN]) - Number(right[STAGE_COLUMN]));
  return baseRows.find((row) => Number(row[STAGE_COLUMN]) === BASE_STAGE) ?? baseRows.at(-1);
}

/**
 * 교체 스킬 행: 각성 표에서 그 레벨 이하 마지막 changeSkillId (각성 5단계부터 11xxx), 없으면 히어로 표의 changeSkillId (등급 · 성마다 같은 값)
 */
export function changeSkillRow(
  awakenTable: RawTable | undefined,
  changeSkillTable: RawTable | undefined,
  charId: string,
  awakenLevel: number,
  heroChangeSkillId: string | undefined,
): TableRow | undefined {
  if (!changeSkillTable) return undefined;
  const awakened = awakenTable
    ? tableRows(awakenTable)
        .filter((row) => row.charId === charId && Number(row.lv) <= awakenLevel && row.changeSkillId)
        .sort((left, right) => Number(left.lv) - Number(right.lv))
        .at(-1)?.changeSkillId
    : undefined;
  const skillId = awakened || heroChangeSkillId;
  return skillId ? tableRows(changeSkillTable).find((row) => row.skillId === skillId) : undefined;
}
