import { describe, expect, it } from 'vitest';
import awakenTable from '@public/data/tables/CharacterAwaken.json';
import charSkillTable from '@public/data/tables/CharSkill.json';
import characterTable from '@public/data/tables/Character.json';
import { charSkillRow } from '@/dpm/charSkillCycle';

describe('전용 스킬 행: 각성했으면 최대 단계, 안 했으면 3단계', () => {
  it('에이카 (205) 각성 1 이상 → 최대 단계 12217 (평타 10번마다)', () => {
    for (const level of [1, 5, 10, 15]) {
      const row = charSkillRow(awakenTable, charSkillTable, characterTable, '205', level);
      expect(row?.skillId, `각성 ${level}`).toBe('12217');
    }
    expect(charSkillRow(awakenTable, charSkillTable, characterTable, '205', 1)?.buffPer).toBe('10');
  });
  it('각성 0 → 히어로 표의 3단계 전용 스킬 (에이카 2218, 평타 30번마다)', () => {
    const row = charSkillRow(awakenTable, charSkillTable, characterTable, '205', 0);
    expect(row?.skillId).toBe('2218');
    expect(row?.coolTime).toBe('3');
    expect(row?.buffPer).toBe('30');
  });
  it('각성 표에 전용 스킬이 없는 히어로는 각성해도 히어로 표의 3단계', () => {
    const awakenedIds = new Set(
      awakenTable.rows.map((row) => row[awakenTable.columns.indexOf('charId')]).filter(Boolean),
    );
    const charIds = characterTable.rows.map((row) => String(row[characterTable.columns.indexOf('charId')]));
    const withoutAwaken = charIds.find(
      (charId) =>
        !awakenTable.rows.some(
          (row) =>
            row[awakenTable.columns.indexOf('charId')] === charId && row[awakenTable.columns.indexOf('charSkillId')],
        ),
    );
    expect(awakenedIds.size).toBeGreaterThan(0);
    expect(withoutAwaken).toBeDefined();
    expect(charSkillRow(awakenTable, charSkillTable, characterTable, withoutAwaken!, 10)?.coolTime).toBe('3');
  });
});
