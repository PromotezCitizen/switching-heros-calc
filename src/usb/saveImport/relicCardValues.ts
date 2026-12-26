/**
 * 저장 데이터 Relic · Card (+ Dispatch 파견 레벨, Progress 던전 기록) → 유물 · 유물 연동 · 몬스터 카드 입력 칸 값.
 * 유물 연동 칸 (relicLink_*) 이 파견·던전·카드 값을 같이 써서 한 곳에서 만든다.
 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables } from '@/data/statTables';
import {
  stickerCountField,
  stickerLevelField,
  stickerOptionField,
  stickerOptionRows,
} from '@/calc/sources/heroWeaponCardPet/card';
import {
  groupBy,
  readDictionary,
  runSection,
  type SaveDictionary,
  type SaveImportResult,
} from '@/usb/saveImport/saveDictionary';

const {
  RELIC_LINK_DUNGEONS,
  RELIC_LINK_ATTRIBUTE_DUNGEONS,
  CARD_GRADE_R,
  CARD_GRADE_SSR,
  DICE_GRADES,
  STICKER_POINTS,
  STICKER_TOP_GRADE,
} = CONSTS.usb;
const SSS_STICKER_COUNT_FIELD = CONSTS.masteryRuneBuff.ULTIMATE_COUNT_FIELDS.EqSSS_StickerCnt;
const DECIMAL_BASE = 10;

export interface RelicSave {
  relicData: { relicGrade: number; relicDic: SaveDictionary<number, number> };
}

export interface CardSave {
  cardDic: SaveDictionary<
    number,
    {
      trsc: number;
      presetDic: SaveDictionary<
        number,
        { slotIdx: number; setEquipList: number[]; eqStickerUidList?: (string | number)[] }
      >;
    }
  >;
  /** 가진 스티커 (배지). 스티커가 열리기 전 저장에는 없다 */
  sticker?: { inventory?: StickerSave[] };
}

interface StickerSave {
  uniqueId: string | number;
  stickerId: number;
  /** DICE_GRADES 의 차례 (1부터) */
  grade: number;
  diceOptions: { sIdx: number }[];
}

/** 던전 최고 기록: 큰 수는 { value, exponent } */
type DungeonRecord = number | { value: number; exponent: number };

export interface DungeonProgress {
  dungeonDataDic: SaveDictionary<number, { recordValue: DungeonRecord }>;
  /** 속성 던전 (8 불 · 9 물 · 10 땅) 기록 */
  dungeonAttDataDic?: SaveDictionary<number, { recordValue: DungeonRecord }>;
  /** 모험 던전 (펫 구출): 이번 주 cur (시작일 · 레벨 · 속성 1 불 · 2 물 · 3 땅) */
  petRescueDungeonData?: { _bestLv?: number[] };
}

function recordText(record: DungeonRecord): string {
  return typeof record === 'number'
    ? String(record)
    : String(Math.round(record.value * Math.pow(DECIMAL_BASE, record.exponent)));
}

export function relicCardValues(
  relic: RelicSave,
  card: CardSave,
  dispatchLevel: number | undefined,
  progress: DungeonProgress,
  presetKey: number,
  tables: StatTables,
): SaveImportResult {
  const values: Record<string, string> = {};
  const notes: string[] = [];

  // 유물: 최고 등급 (표에 나오는 등급 순서의 relicGrade 번째), 유물별 레벨
  runSection(notes, '유물', () => {
    const grades = [...new Set(tableRows(tables.Relic).map((row) => row.grade))];
    const maxGrade = grades[relic.relicData.relicGrade - 1];
    if (maxGrade) values.relicMaxGrade = maxGrade;
    else notes.push('등급을 알 수 없는 유물이 있어서 그 유물은 뺐어요');
    for (const [relicId, level] of readDictionary(relic.relicData.relicDic)) {
      if (level) values[`relic_${relicId}`] = String(level);
    }
  });

  // 유물 연동: 파견 레벨, 던전 최고 기록
  runSection(notes, '유물 연동 (파견 레벨)', () => {
    if (typeof dispatchLevel !== 'number') throw new Error('파견 레벨을 찾지 못했어요');
    values.relicLink_dispatchLevel = String(dispatchLevel);
  });
  runSection(notes, '유물 연동 (던전 기록)', () => {
    const dungeons = readDictionary(progress.dungeonDataDic);
    for (const [dungeonKey, field] of Object.entries(RELIC_LINK_DUNGEONS)) {
      const record = dungeons.get(Number(dungeonKey))?.recordValue;
      if (record === undefined) continue;
      values[`relicLink_${field}`] = recordText(record);
    }
  });
  runSection(notes, '속성 던전 기록', () => {
    const dungeons = readDictionary(progress.dungeonAttDataDic ?? { k: [], v: [] });
    for (const [dungeonKey, field] of Object.entries(RELIC_LINK_ATTRIBUTE_DUNGEONS)) {
      const record = dungeons.get(Number(dungeonKey))?.recordValue;
      values[`relicLink_${field}`] = record === undefined ? '' : recordText(record);
    }
  });
  // 모험 던전: 계산에는 안 쓰고 속성별 최고 기록만 (유물 탭에 보여 줌). _bestLv = [불, 물, 땅]
  runSection(notes, '모험 던전', () => {
    const best = progress.petRescueDungeonData?._bestLv ?? [];
    [1, 2, 3].forEach((attribute, index) => {
      values[`petRescueBest_${attribute}`] = best[index] === undefined ? '' : String(best[index]);
    });
  });

  // 몬스터 카드: 쓰는 프리셋의 슬롯 카드·등급·세트 선택, 세트 점수 합, R · SSR 보유 수
  runSection(notes, '몬스터 카드', () => {
    const cardRows = groupBy(tableRows(tables.Card), (row) => row.cardId);
    const gradeCounts = new Map<string, number>();
    let setPoint = 0;
    for (const [cardId, owned] of readDictionary(card.cardDic)) {
      const row = cardRows.get(String(cardId))?.find((candidate) => candidate.star === String(owned.trsc));
      if (!row) {
        notes.push('계산기에 아직 없는 카드가 있어서 그 카드는 비워 뒀어요');
        continue;
      }
      gradeCounts.set(row.grade, (gradeCounts.get(row.grade) ?? 0) + 1);
      const slotInfo = readDictionary(owned.presetDic).get(presetKey);
      if (!slotInfo?.slotIdx) continue;
      const slot = slotInfo.slotIdx;
      values[`cardSlot${slot}`] = String(cardId);
      values[`cardSlotGrade${slot}`] = `${row.grade}_${row.star}`;
      setPoint += Number(row.setPoint);
      slotInfo.setEquipList.forEach((setId, index) => {
        values[`cardSetPick${slot}_${index + 1}`] = String(setId);
      });
    }
    values.relicLink_cardSetBonus = String(setPoint);
    values.relicLink_rCards = String(gradeCounts.get(CARD_GRADE_R) ?? 0);
    values.relicLink_ssrCards = String(gradeCounts.get(CARD_GRADE_SSR) ?? 0);
  });

  // 스티커: 이 프리셋의 편성 카드에 붙인 것의 모양별 수와 점수, 옵션별 줄 수. 없는 것은 빈칸
  runSection(notes, '몬스터 카드 스티커', () => {
    const inventory = new Map((card.sticker?.inventory ?? []).map((sticker) => [String(sticker.uniqueId), sticker]));
    const counts = new Map<string, number>();
    const add = (field: string, amount: number) => counts.set(field, (counts.get(field) ?? 0) + amount);
    for (const [, owned] of readDictionary(card.cardDic)) {
      const slotInfo = readDictionary(owned.presetDic).get(presetKey);
      if (!slotInfo?.slotIdx) continue;
      for (const uid of slotInfo.eqStickerUidList ?? []) {
        const sticker = inventory.get(String(uid));
        const grade = sticker && DICE_GRADES[sticker.grade - 1];
        if (!sticker || !grade || STICKER_POINTS[grade] === undefined) {
          notes.push('읽지 못한 스티커가 있어서 그 스티커는 뺐어요');
          continue;
        }
        add(stickerCountField(String(sticker.stickerId)), 1);
        add(stickerLevelField(String(sticker.stickerId)), STICKER_POINTS[grade]);
        if (grade === STICKER_TOP_GRADE) add(SSS_STICKER_COUNT_FIELD, 1);
        for (const option of sticker.diceOptions) add(stickerOptionField(String(option.sIdx)), 1);
      }
    }
    const stickerIds = groupBy(tableRows(tables.CardStickerSet), (row) => row.stickerId).keys();
    const fields = [
      ...[...stickerIds].flatMap((stickerId) => [stickerCountField(stickerId), stickerLevelField(stickerId)]),
      ...stickerOptionRows(tables).map((row) => stickerOptionField(row.statIdx)),
      SSS_STICKER_COUNT_FIELD,
    ];
    for (const field of fields) values[field] = String(counts.get(field) ?? '');
  });

  return { values, notes };
}
