import { describe, expect, it } from 'vitest';
import { CONSTS } from '@/CONSTS';
import { loadTestTables } from '@/test/loadTestTables';
import { collectionValues } from '@/usb/saveImport/collectionValues';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';
import {
  ALCHEMY_UNIQUE_RANGE_TABLE,
  artifactSlotValue,
  averageItemLevel,
  parseArtifactUniqueSlots,
  type ArtifactUniqueItem,
} from '@/uniqueOptimizer/artifactUniqueSlots';
import type { AlchemySave } from '@/usb/saveImport/collectionValues';

const { ALCHEMY_UNIQUE_SLOTS_FIELD } = CONSTS.usb;
const tables = loadTestTables();
const NO_PROGRESS = { collectionDic: { k: [], v: [] }, titleData: { obtainList: [] } };

describe('아티팩트 장비마다 유니크 옵션 칸', () => {
  it('세이브 불러오기가 장착 장비마다 장비 레벨, 칸 종류와 값을 적고, 합계 칸은 그대로', () => {
    const { values } = collectionValues(
      NO_PROGRESS,
      {
        equipItemDic: {
          k: [1, 2, 3],
          v: [
            { lv: 1968, rarity: 9, uTypes2: ['spearAttack', 'smite'], uValues: [12.5, 12.4], pValues: [10, 10] },
            { lv: 1970, rarity: 5, uTypes2: ['spearAttack'], uValues: [12.3], pValues: [10, 10] },
            { lv: 5, rarity: 1, uTypes2: [], uValues: [], pValues: [10, 10] },
          ],
        },
        slotData: { slotLvDic: { k: [1], v: [1] } },
      },
      tables,
    );
    expect(parseArtifactUniqueSlots(values[ALCHEMY_UNIQUE_SLOTS_FIELD])).toEqual([
      {
        level: 1968,
        slots: [
          { stat: 'spearAttack', value: 12.5 },
          { stat: 'smite', value: 12.4 },
        ],
      },
      { level: 1970, slots: [{ stat: 'spearAttack', value: 12.3 }] },
      { level: 5, slots: [] },
    ]);
    expect(values.artifactTotalSpearAttack).toBe('24.80');
    expect(values.artifactTotalSmite).toBe('12.40');
  });

  it('비었거나 깨진 글은 null, 모양이 틀린 칸은 뺀다', () => {
    expect(parseArtifactUniqueSlots(undefined)).toBeNull();
    expect(parseArtifactUniqueSlots('')).toBeNull();
    expect(parseArtifactUniqueSlots('{')).toBeNull();
    expect(parseArtifactUniqueSlots('{}')).toBeNull();
    expect(parseArtifactUniqueSlots('[{"level":10,"slots":[{"stat":"smite","value":1},{"stat":2}]},"x"]')).toEqual([
      { level: 10, slots: [{ stat: 'smite', value: 1 }] },
      { level: 0, slots: [] },
    ]);
  });
});

describe('칸 하나의 값: 평균 장비 레벨의 유니크 옵션 범위 가운데', () => {
  const range = tables[ALCHEMY_UNIQUE_RANGE_TABLE];
  const items = (levels: number[]): ArtifactUniqueItem[] => levels.map((level) => ({ level, slots: [] }));

  it('장비 레벨 1968 범위 10.325 ~ 10.45 → 10.3875 (평균은 반올림)', () => {
    expect(averageItemLevel(items([1967, 1968, 1970]))).toBe(1968);
    expect(artifactSlotValue(items([1968]), range)).toBeCloseTo(10.3875, 6);
  });

  it('유니크 옵션이 붙기 전 레벨 (11 미만) 이나 장비가 없으면 0', () => {
    expect(artifactSlotValue(items([5]), range)).toBe(0);
    expect(artifactSlotValue([], range)).toBe(0);
  });

  it('실제 세이브 (1018): 장비 10개 칸 값 10.34 ~ 10.40 이 평균 레벨 가운데 값과 0.05 안쪽', () => {
    const { values } = collectionValues(NO_PROGRESS, saveSubset1018.Alchemy as AlchemySave, tables);
    const saved = parseArtifactUniqueSlots(values[ALCHEMY_UNIQUE_SLOTS_FIELD])!;
    expect(saved).toHaveLength(10);
    const value = artifactSlotValue(saved, range);
    for (const slot of saved.flatMap((item) => item.slots)) expect(Math.abs(slot.value - value)).toBeLessThan(0.05);
  });
});
