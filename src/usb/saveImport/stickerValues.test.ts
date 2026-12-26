import { describe, expect, it } from 'vitest';
import { cardLines } from '@/calc/sources/heroWeaponCardPet/card';
import { loadTestTables } from '@/test/loadTestTables';
import { importSaveFiles } from '@/usb/saveImport/readSaveFiles';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';

const tables = loadTestTables();
const PRESET = saveSubset1018.Default.presetData.presetId;
/** 끝자리만 다른 두 번호 (숫자로 읽으면 같아진다) */
const [FIRST, SECOND, OTHER_PRESET] = ['1386048267427840001', '1386048267427840002', '1386048648110080001'];

const slot = (slotIdx: number, uids: string[]) => ({ slotIdx, setEquipList: [], eqStickerUidList: uids });
const sticker = (uniqueId: string, stickerId: number, grade: number, options: number[]) => ({
  uniqueId,
  stickerId,
  grade,
  diceOptions: options.map((sIdx) => ({ id: 6, sIdx, step: 0, isLock: 0 })),
});
const card = {
  cardDic: {
    k: [36, 35],
    v: [
      { trsc: 58, presetDic: { k: [PRESET, PRESET + 1], v: [slot(1, [FIRST]), slot(1, [OTHER_PRESET])] } },
      { trsc: 58, presetDic: { k: [PRESET], v: [slot(2, [SECOND])] } },
    ],
  },
  sticker: {
    inventory: [
      sticker(FIRST, 1, 7, [8, 8, 8, 8, 8, 8]),
      sticker(SECOND, 1, 6, [8, 8, 8, 8, 3]),
      sticker(OTHER_PRESET, 3, 7, [9, 9, 9, 9, 6, 6]),
    ],
  },
};

const load = async (cardSave: unknown) => {
  const files: Record<string, unknown> = { ...saveSubset1018, Card: cardSave };
  const names = Object.keys(files).map((kind) => `data_a_1_${kind}.json`);
  const { storeValues } = await importSaveFiles(
    names,
    async (name) => {
      const text = JSON.stringify(files[name.slice('data_a_1_'.length, -'.json'.length)]);
      // 게임 저장은 번호를 따옴표 없이 적는다
      return new TextEncoder().encode(text.replace(/"(\d{19})"/g, '$1'));
    },
    tables,
  );
  return (field: string) => storeValues[`calc.${field}`];
};

describe('스티커 불러오기', () => {
  it('지금 프리셋 카드에 붙인 스티커의 수, 점수, 옵션 줄 수를 채운다', async () => {
    const value = await load(card);
    expect([value('stickerSetCount_1'), value('stickerSetLevel_1')]).toEqual(['2', '180']);
    expect([value('stickerOption_8'), value('stickerOption_3'), value('stickerOption_9')]).toEqual(['10', '1', '']);
    expect(value('stickerSetCount_3')).toBe('');
    expect(value('sssStickerCount')).toBe('1');
  });

  it('스티커가 없는 저장은 빈칸', async () => {
    const value = await load({ ...card, sticker: undefined, cardDic: { k: [], v: [] } });
    expect([value('stickerSetCount_1'), value('stickerOption_8'), value('sssStickerCount')]).toEqual(['', '', '']);
  });
});

describe('스티커 옵션 계산', () => {
  const optionLines = (values: Record<string, string>) =>
    cardLines(values, tables, (key) => key).filter((line) => line.source === 'calc.card.sources.stickerOption');
  const OPTIONS = { stickerOption_8: '4', stickerOption_3: '1' };

  it('줄마다 따로 들어간다', () => {
    const lines = optionLines({ cardSlot1: '36', cardSlotGrade1: 'URP_51', ...OPTIONS });
    expect(lines.map((line) => [line.stat, line.value])).toEqual([
      ['_per_HeroMonsterDamage', 30],
      ...Array.from({ length: 4 }, () => ['_per_BossMonsterDamage', 75]),
    ]);
  });

  it('스티커를 붙일 수 있는 카드가 없으면 세지 않는다', () => {
    expect(optionLines(OPTIONS)).toEqual([]);
  });
});
