/**
 * 저장 데이터 (Char + Default 의 프리셋 번호) → 히어로·수집 입력 칸 값.
 * 식별 정보 (_uid 등) 는 읽지 않는다. 읽는 키는 CharSave · DefaultPreset 에 적은 것뿐.
 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables, type TableRow } from '@/data/statTables';
import {
  groupBy,
  readDictionary,
  runSection,
  type SaveDictionary,
  type SaveImportResult,
} from '@/usb/saveImport/saveDictionary';
import { inheritGradeField } from '@/calc/sources/heroWeaponCardPet/library';
import { INHERIT_BUNDLES_FIELD, INHERIT_PRESET_BUNDLES_FIELD } from '@/usb/saveImport/contentPresets';
import { multiplierLogFromPercent, percentTextFromMultiplierLog } from '@/usb/saveImport/saveText';

const { LIBRARY_DICE_ID, LIBRARY_OPTION_KEY, PET_REGION_ATTRIBUTES } = CONSTS.usb;

interface LibraryOption {
  statType: string;
  grade: string;
  unitLv: number;
}

export interface CharSave {
  _presetDic: SaveDictionary<number, { slot1: number; slot2: number }>;
  charList: { id: number; gradeLv: number; awakeLv: number }[];
  affinityExpDic: SaveDictionary<number, number>;
  _libraryData: {
    _subLvDic: SaveDictionary<string, number>;
    _optionDic: SaveDictionary<number, { list: LibraryOption[] }>;
    /** 게임 프리셋 키 → 그 프리셋이 쓰는 전승된 능력 묶음 (_optionDic 키). 없으면 LIBRARY_OPTION_KEY */
    _presetDic?: SaveDictionary<number, number>;
    /** 기록 보관소 레벨 (게임이 계산에 쓰는 값) */
    mainLv?: number;
  };
  diaryData: { tabIdx: number; levelBySlotId: SaveDictionary<number, number> };
  heroMineData: { lv: number; eqList: number[] };
  _cosDic: SaveDictionary<number, { lv: number }>;
  iconIdList: number[];
  petRegionData: { regions: { attIdx?: number; lv: number }[] };
}

/** 누적 호감도 경험치 → 호감도 레벨 (레벨마다 그 레벨의 exp 를 다 채우면 다음 레벨) */
function affinityLevel(rows: TableRow[], exp: number): number {
  let level = 0;
  let remaining = exp;
  for (const row of rows) {
    const need = Number(row.exp || 0);
    if (!(need > 0 && remaining >= need)) break;
    remaining -= need;
    level = Number(row.lv) + 1;
  }
  return level;
}

export function charValues(char: CharSave, presetKey: number, tables: StatTables): SaveImportResult {
  const values: Record<string, string> = {};
  const notes: string[] = [];

  // 히어로 표: 히어로마다 등급 단계 (gradeLv 1 부터) 순서대로 행이 있다
  const rowsByHero = groupBy(tableRows(tables.Character), (row) => row.charId);
  const heroName = (charId: number) => rowsByHero.get(String(charId))?.[0]?.name ?? '';

  // 쓰는 프리셋의 1·2 슬롯 히어로
  runSection(notes, '히어로 프리셋', () => {
    const preset = readDictionary(char._presetDic).get(presetKey);
    if (!preset) throw new Error('사용 중인 히어로 프리셋을 찾지 못했어요');
    values.charName = heroName(preset.slot1);
    values.charName2 = heroName(preset.slot2);
  });

  // 보유 히어로: 등급·별·각성·호감도
  runSection(notes, '보유 히어로', () => {
    const affinityRowsByHero = groupBy(tableRows(tables.CharacterAffinity), (row) => row.charId);
    for (const rows of affinityRowsByHero.values()) rows.sort((left, right) => Number(left.lv) - Number(right.lv));
    const affinityExp = readDictionary(char.affinityExpDic);
    for (const hero of char.charList) {
      const id = String(hero.id);
      const row = rowsByHero.get(id)?.[hero.gradeLv - 1];
      if (!row) {
        notes.push(
          '계산기에 아직 없는 히어로가 있어서 그 히어로는 비워 뒀어요 (게임 업데이트로 새로 생긴 히어로로 보여요)',
        );
        continue;
      }
      values[`heroOwnedGrade_${id}`] = row.grade;
      values[`heroOwnedStar_${id}`] = row.star;
      // 각성 0 도 적는다: 광산 각성 총합이 이 칸의 합이라 전에 불러온 값이 남으면 안 된다
      values[`heroOwnedAwaken_${id}`] = String(hero.awakeLv ?? 0);
      const level = affinityLevel(affinityRowsByHero.get(id) ?? [], affinityExp.get(hero.id) ?? 0);
      // 호감도 0 도 적는다: 전에 불러온 값이 남지 않게
      values[`heroOwnedAffinity_${id}`] = String(level);
    }
  });

  // 히어로의 기록: 직업별 레벨 + 계승 옵션 (주사위 표 값 = 최소 + 단계 × 단위)
  runSection(notes, '히어로의 기록', () => {
    for (const [job, level] of readDictionary(char._libraryData._subLvDic)) {
      values[`library_${job}`] = String(Math.trunc(level));
    }
    // 기록 보관소 레벨은 저장값 그대로
    values.libraryArchiveLevel =
      char._libraryData.mainLv === undefined ? '' : String(Math.trunc(char._libraryData.mainLv));
    const diceRows = tableRows(tables.DiceOption).filter((row) => row.diceId === LIBRARY_DICE_ID);
    // 전승된 능력은 묶음 여러 개이고 프리셋마다 쓰는 묶음이 다르다: _presetDic[프리셋] 의 묶음 (없으면 기본 묶음, 게임 m15901)
    const bundles = readDictionary(char._libraryData._optionDic);
    const presetBundles = char._libraryData._presetDic ? readDictionary(char._libraryData._presetDic) : new Map();
    const bundleKey = presetBundles.get(presetKey) ?? LIBRARY_OPTION_KEY;
    // 값 = min(최소 + 단계 × 단위, 최대) (게임 m6053). 표에 없는 능력은 값을 비운다
    const optionValue = (option: LibraryOption): string => {
      const dice = diceRows.find((row) => row.statType === option.statType && row.grade === option.grade);
      return dice
        ? String(Math.min(Number(dice.statMin) + Number(dice.statUnit) * option.unitLv, Number(dice.statMax)))
        : '';
    };
    const bundleOptions = new Map(
      [...bundles].map(([key, bundle]) => [
        key,
        bundle.list.map((option) => ({ stat: option.statType, value: optionValue(option), grade: option.grade })),
      ]),
    );
    // 묶음 전부와 프리셋 → 묶음 표 (히어로의 기록 탭이 묶음마다 보여 주고 고친다, inheritBundles.ts)
    values[INHERIT_BUNDLES_FIELD] = JSON.stringify(Object.fromEntries(bundleOptions));
    values[INHERIT_PRESET_BUNDLES_FIELD] = JSON.stringify(Object.fromEntries(presetBundles));
    const options = bundleOptions.get(bundleKey) ?? [];
    // 다른 묶음보다 칸이 적으면 남는 칸은 비운다 (프리셋끼리 다른 칸으로 잡히게)
    const slotCount = Math.max(0, ...[...bundleOptions.values()].map((list) => list.length));
    for (let slot = 1; slot <= slotCount; slot += 1) {
      values[`inheritStat${slot}`] = options[slot - 1]?.stat ?? '';
      values[`inheritValue${slot}`] = options[slot - 1]?.value ?? '';
      // 칸 등급 (유니크 옵션 추천이 칸마다 등급 최댓값을 쓴다. 등급 범위가 겹쳐 값만으로는 못 정함)
      values[inheritGradeField(slot)] = options[slot - 1]?.grade ?? '';
    }
    const missingGrades = new Set(
      [...bundles.values()].flatMap((bundle) =>
        bundle.list.filter((option) => optionValue(option) === '').map((option) => option.grade),
      ),
    );
    for (const grade of missingGrades) notes.push(`계산기에 아직 없는 전승 능력이 있어서 비워 뒀어요 (${grade} 등급)`);
  });

  // 일기장
  runSection(notes, '일기장', () => {
    values.diaryBook = String(char.diaryData.tabIdx);
    for (const [slot, level] of readDictionary(char.diaryData.levelBySlotId))
      values[`diarySlotLevel${slot}`] = String(level);
  });

  // 광산: 레벨만 (각성 총합은 히어로 탭 각성 레벨 합으로 계산, mine.ts)
  runSection(notes, '광산', () => {
    values.mineLevel = String(char.heroMineData.lv);
  });

  // 코스튬: 보유 코스튬 레벨 값을 곱한 공격력 %, 보유 수
  runSection(notes, '코스튬', () => {
    const costumeRows = new Map(tableRows(tables.Costume).map((row) => [`${row.cosId}/${row.lv}`, row]));
    const costumes = readDictionary(char._cosDic);
    let costumeLog = 0;
    for (const [cosId, costume] of costumes) {
      const row = costumeRows.get(`${cosId}/${costume.lv}`);
      if (row) costumeLog += multiplierLogFromPercent(Number(row.statVal));
    }
    values.costumeAtk = percentTextFromMultiplierLog(costumeLog);
    values.costumeCount = String(costumes.size);
  });

  // 프로필 아이콘: 보유 아이콘 값을 곱한 공격력 %
  runSection(notes, '프로필 아이콘', () => {
    const iconRows = new Map(tableRows(tables.Icon).map((row) => [row.iconId, row]));
    const iconLog = char.iconIdList.reduce((sum, iconId) => {
      const row = iconRows.get(String(iconId));
      return row ? sum + multiplierLogFromPercent(Number(row.statValue)) : sum;
    }, 0);
    values.profileIconAtk = percentTextFromMultiplierLog(iconLog);
  });

  // 펫 지역: 속성별 레벨
  runSection(notes, '펫 지역', () => {
    for (const region of char.petRegionData.regions) {
      const attribute = region.attIdx === undefined ? undefined : PET_REGION_ATTRIBUTES[region.attIdx];
      if (attribute) values[`petRegionLevel_${attribute}`] = String(region.lv);
    }
  });

  return { values, notes };
}
