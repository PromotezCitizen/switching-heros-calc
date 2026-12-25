import { describe, expect, it } from 'vitest';
import alchemySlotTable from '@public/data/tables/AlchemySlot.json';
import awakenTable from '@public/data/tables/Awaken.json';
import { EQUIPPED_FAIRY_GEAR_FIELD, OWNED_FAIRY_GEAR_FIELD } from '@/usb/saveImport/fairyGearValues';
import { OWNED_CARDS_KEY } from '@/usb/saveImport/ownedCards';
import { HUNTING_KEYS } from '@/hunting/huntingKeys';
import cardTable from '@public/data/tables/Card.json';
import characterTable from '@public/data/tables/Character.json';
import affinityTable from '@public/data/tables/CharacterAffinity.json';
import collectionTable from '@public/data/tables/Collection.json';
import contentMissionTable from '@public/data/tables/ContentMission.json';
import costumeTable from '@public/data/tables/Costume.json';
import diceTable from '@public/data/tables/DiceOption.json';
import iconTable from '@public/data/tables/Icon.json';
import petTable from '@public/data/tables/Pet.json';
import relicTable from '@public/data/tables/Relic.json';
import titleTable from '@public/data/tables/Title.json';
import trainingTable from '@public/data/tables/Training.json';
import weaponCharTable from '@public/data/tables/WeaponChar.json';
import weaponJobTable from '@public/data/tables/WeaponJob.json';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { CONSTS } from '@/CONSTS';
import { parseGameNumber } from '@/calc/gameNumber';
import savedValues from '@/calc/sources/summary/testValues0154.json';
import type { StatTables } from '@/data/statTables';
import { importSave, missingSaveKeys, pickDefault, topKeys, type SaveFiles } from '@/usb/saveImport/importSave';
import { readDictionary } from '@/usb/saveImport/saveDictionary';
import saveSubset from '@/usb/saveImport/saveSubset0154.json';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';
import { exclusiveWeaponIdOfHero } from '@/calc/sources/heroWeaponCardPet/weapon';
import { libraryArchiveLevel } from '@/calc/sources/heroWeaponCardPet/library';

/**
 * 2026-10-12 01:54 저장 데이터 (필요한 키만 뽑은 사본 saveSubset0154.json) 를 변환해
 * 같은 저장 데이터로 Python 변환 스크립트가 만든 입력값 (testValues0154.json, 화면 값과 맞춘 것) 과 대조한다
 */
const tables = {
  AlchemySlot: alchemySlotTable,
  Awaken: awakenTable,
  Card: cardTable,
  Character: characterTable,
  CharacterAffinity: affinityTable,
  Collection: collectionTable,
  ContentMission: contentMissionTable,
  Costume: costumeTable,
  DiceOption: diceTable,
  Icon: iconTable,
  Pet: petTable,
  Relic: relicTable,
  Title: titleTable,
  Training: trainingTable,
  WeaponChar: weaponCharTable,
  WeaponJob: weaponJobTable,
} as StatTables;
const expected: Record<string, string> = savedValues.values;

/**
 * 저장 데이터에서 오지 않는 칸 (Python 이 따로 넣은 값): 전투 중 최대 상태 3개, 프로필 비교값 2개,
 * 영혼 연성 레벨 (잠김 여부를 저장 데이터로 못 가려 Python 도 빈칸), Python 판의 다발 화살 옵션 칸 (지금은 스킬마다 옵션 칸 skillOption_<스킬>_<칸>)
 */
const NOT_FROM_SAVE = new Set([
  'summaryEnemyCountReached',
  'berserkStacks',
  'killerActive',
  'atk',
  'hp',
  'soulForgeLevel',
  'skillOption252',
  'mineAwakenLevel',
  'fairyBondLevel',
  'fairyBlessingOn',
]);
/** 기록 보관소 레벨은 저장 mainLv 를 그대로 (2026-11-07, 파이썬 변환에 없는 칸). 따로 대조 */
const ARCHIVE_LEVEL_KEY = 'libraryArchiveLevel';
/** 속성 던전 기록 · 모험 던전 진행도 (2026-11-07 추가, 파이썬 변환에 없는 칸). 따로 대조 */
/** 얼티밋 개수용으로 나중에 넣은 칸 (파이썬 변환에 없는 칸): 전용 무기 클리어 미션 수, 미지의 비석 레벨 */
const NEW_ULTIMATE_COUNT_KEY = /^(weaponTransMissionCount2?|runeStoneLevel|runeLab_(Fire|Water|Earth))$/;
/** 전승된 능력 묶음 목록과 프리셋 → 묶음 표, 칸 등급 (파이썬 변환에 없는 칸) */
const INHERIT_BUNDLE_KEY = /^(inherit(Preset)?Bundles|inheritGrade\d+)$/;
// 아티팩트 장비마다 유니크 옵션 칸 (유니크 옵션 추천용, Python 변환에 없는 칸)
const ARTIFACT_UNIQUE_SLOTS_KEY = CONSTS.usb.ALCHEMY_UNIQUE_SLOTS_FIELD;
/** 이 시험 저장들보다 뒤에 생긴 저장 키 (빠진 키로 알린다) */
const LATER_SAVE_KEYS = ['Dispatch.labData'];
const NEW_DUNGEON_KEY = /^(relicLink_dungeon(Fire|Water|Earth)|petRescueBest_[123])$/;
/** 호감도 0 도 칸에 적는다 (2026-11-07, 파이썬 변환에 없는 칸) */
const ZERO_AFFINITY_KEY = /^heroOwnedAffinity_/;
/** 광산 각성 총합은 이제 불러오지 않고 히어로 탭 각성 레벨 합으로 계산한다 (2026-11-07). 각성 0 도 칸에 적어 파이썬 변환에 없는 칸이 생긴다 */
const ZERO_AWAKEN_KEY = /^heroOwnedAwaken_/;
/** 무기 옵션은 전용 무기마다 (exclusiveOption*_<무기>_<칸>) 로 옮겼고 예전 1슬롯 칸은 비운다 (2026-11-07). 따로 대조한다 */
const WEAPON_OPTION_KEY = /^(weaponOption(Stat|Value)\d+|exclusiveOption(Stat|Value)_\d+_\d+)$/;
/** 스킬마다 옵션 칸: Python 변환에는 없는 칸이라 따로 대조한다 */
const SKILL_OPTION_KEY = /^skillOption_\d+_\d+$/;
/** 스킬 문양 칸: 이것도 Python 변환에는 없는 칸이라 skillRuneValues.test.ts 에서 따로 대조한다 */
const SKILL_PERK_KEY = /^skillPerk_\d+_\d+$/;
/** 2슬롯 히어로의 장착 스킬 · 전용 무기 장착 (교체 DPM 용): 이것도 Python 변환에는 없는 칸이라 swapDamage.test.ts 에서 따로 대조한다 */
const SECOND_HERO_KEY =
  /^(contentPresets|presetOverrides|presetNames|presetFamilies|coinPowerLevel|currentPreset|shownPreset|alchemySameGradeMax|weaponSssOptionCount2?|skillEquip2_\d+|exclusiveEquipped2|weaponOption2(Stat|Value)\d+|frameOwned_\d+|ancientMastered|ancientProgress|ancientCurrentConst|ancientCurrentStep|ancientStepLevel_d+|soulForgeLevel|soulForgeSlot_\d+|coreMasteryLevel|figureLevel_\d+|normalMonsterFood)$/;
const NUMBER_KEY =
  /(^inheritValue|^weaponOptionValue|^petOption\d+_\d+Value|^artifactTotal(Smite|Barrier|DoubleAttack|SuperCritical|SwitchingBoost|SpearAttack|SkillCombo)$)/;
const LOG_TOLERANCE = 1e-6;
const VIP_LEVEL_0154 = '11';
const FAIRY_LEVEL_0154 = '648';

describe('저장 데이터 → 입력 칸 (저장 파일 10종)', () => {
  const DIMENSION_STONE_EXPECTED = Object.fromEntries(
    CONSTS.dimensionStone.PARTS.flatMap((part) => [
      [CONSTS.dimensionStone.LEVEL_KEY_PREFIX + part, '54'],
      [CONSTS.dimensionStone.HELD_KEY_PREFIX + part, ''],
    ]),
  );
  const raw = saveSubset as unknown as Omit<SaveFiles, 'Default'> & { Default: Parameters<typeof pickDefault>[0] };
  const result = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);

  it('표에서 못 찾은 항목 없음', () => {
    expect(result.notes).toEqual([]);
  });

  it('전용 무기 SSS 옵션 수 (1 · 2슬롯): 0 이상 정수 글로 채운다', () => {
    for (const field of ['weaponSssOptionCount', 'weaponSssOptionCount2']) {
      expect(result.values[field], field).toMatch(/^\d+$/);
    }
  });

  it('연성장비 같은 등급 최대 개수: rarity 18 × 7 · 19 × 2 · 20 × 1 → 7 (등급 숫자가 다르면 따로 센다)', () => {
    expect(result.values.alchemySameGradeMax).toBe('7');
  });

  it('Python 변환의 저장 데이터 칸을 빠짐없이 같은 값으로 낸다', () => {
    const expectedKeys = Object.keys(expected)
      .filter((key) => !NOT_FROM_SAVE.has(key) && !WEAPON_OPTION_KEY.test(key))
      .sort();
    // 비운 칸 ('' = 이 프리셋에서 레벨 없는 특성) 은 파이썬 변환에 없는 칸이라 뺀다
    const sameKeys = Object.keys(result.values).filter(
      (key) =>
        !SKILL_OPTION_KEY.test(key) &&
        !SKILL_PERK_KEY.test(key) &&
        !SECOND_HERO_KEY.test(key) &&
        !WEAPON_OPTION_KEY.test(key) &&
        key !== ARCHIVE_LEVEL_KEY &&
        !NEW_DUNGEON_KEY.test(key) &&
        !NEW_ULTIMATE_COUNT_KEY.test(key) &&
        !INHERIT_BUNDLE_KEY.test(key) &&
        key !== ARTIFACT_UNIQUE_SLOTS_KEY &&
        // 보유 가호와 장착한 가호 (Python 변환에 없는 칸, fairyGear.test.ts 에서 따로 대조)
        key !== OWNED_FAIRY_GEAR_FIELD &&
        key !== EQUIPPED_FAIRY_GEAR_FIELD &&
        !(key.startsWith('mastery_') && result.values[key] === '') &&
        !((ZERO_AWAKEN_KEY.test(key) || ZERO_AFFINITY_KEY.test(key)) && result.values[key] === '0'),
    );
    expect(sameKeys.sort()).toEqual(expectedKeys);
    for (const key of expectedKeys) {
      const actual = result.values[key];
      const expectedNumber = parseGameNumber(expected[key]);
      if (NUMBER_KEY.test(key)) {
        expect(Number(actual), key).toBeCloseTo(Number(expected[key]), 6);
      } else if (expectedNumber && /[A-Z]$/.test(expected[key])) {
        expect(Math.abs(parseGameNumber(actual)!.log - expectedNumber.log), key).toBeLessThan(LOG_TOLERANCE);
      } else {
        expect(actual, key).toBe(expected[key]);
      }
    }
  });

  it('속성 던전 기록 (8 불 · 9 물 · 10 땅) 과 모험 던전 속성별 최고 기록 (불 · 물 · 땅) 을 읽는다', () => {
    const progress = raw.Progress as unknown as {
      dungeonAttDataDic: { k: number[]; v: { recordValue: { value: number; exponent: number } }[] };
      petRescueDungeonData: { _bestLv: number[] };
    };
    const fire = progress.dungeonAttDataDic.v[progress.dungeonAttDataDic.k.indexOf(8)].recordValue;
    expect(result.values.relicLink_dungeonFire).toBe(String(Math.round(fire.value * Math.pow(10, fire.exponent))));
    expect(result.values.relicLink_dungeonWater).toBeTruthy();
    expect([1, 2, 3].map((attribute) => result.values[`petRescueBest_${attribute}`])).toEqual(
      progress.petRescueDungeonData._bestLv.map(String),
    );
  });

  it('기록 보관소 레벨: 저장 _libraryData.mainLv 그대로 (불러온 값이 책 레벨 식보다 먼저)', () => {
    const mainLv = (raw.Char as unknown as { _libraryData: { mainLv?: number } })._libraryData.mainLv;
    expect(result.values[ARCHIVE_LEVEL_KEY]).toBe(String(mainLv));
    expect(libraryArchiveLevel(result.values)).toBe(mainLv);
  });

  it('무기 옵션: 1슬롯 히어로가 낀 전용 무기 칸에 예전 1슬롯 칸과 같은 값, 예전 칸은 비움', () => {
    const weaponId = exclusiveWeaponIdOfHero(result.values, tables);
    expect(weaponId).toBeTruthy();
    for (let index = 1; index <= 8; index++) {
      const oldStat = expected[`weaponOptionStat${index}`];
      if (oldStat === undefined) continue;
      expect(result.values[`exclusiveOptionStat_${weaponId}_${index}`], `칸 ${index}`).toBe(oldStat);
      expect(Number(result.values[`exclusiveOptionValue_${weaponId}_${index}`])).toBeCloseTo(
        Number(expected[`weaponOptionValue${index}`]),
        6,
      );
      expect(result.values[`weaponOptionStat${index}`]).toBe('');
    }
  });

  it('스킬 옵션: 세트 1 의 옵션 번호 (rNo) 를 칸 순서대로 (다발 화살 252 = 320 · 319)', () => {
    const skillOptions = readDictionary(raw.Skill.psSkillOptionDic);
    const savedCount = [...skillOptions.values()].reduce(
      (sum, sets) => sum + (readDictionary(sets).get(1)?.diceOptions.length ?? 0),
      0,
    );
    expect(Object.keys(result.values).filter((key) => SKILL_OPTION_KEY.test(key))).toHaveLength(savedCount);
    expect(result.values.skillOption_252_1).toBe('320');
    expect(result.values.skillOption_252_2).toBe('319');
  });

  it('저장 구조가 바뀌어 키가 빠지면 그 항목만 건너뛰고 나머지는 채운다', () => {
    const { diaryData: _diaryData, ...charWithoutDiary } = raw.Char;
    void _diaryData;
    const keysByKind = Object.fromEntries(
      Object.entries({ ...raw, Char: charWithoutDiary }).map(([kind, data]) => [kind, topKeys(data)]),
    );
    expect(missingSaveKeys(keysByKind)).toEqual([...LATER_SAVE_KEYS, 'Default.diaryData / Char.diaryData']);
    const partial = importSave(
      { ...raw, Char: charWithoutDiary as SaveFiles['Char'], Default: pickDefault(raw.Default) },
      tables,
    );
    expect(partial.notes).toHaveLength(1);
    expect(partial.notes[0]).toMatch(/^일기장: /);
    expect(Object.keys(partial.values).some((key) => key.startsWith('diary'))).toBe(false);
    expect(partial.values.mineLevel).toBe(expected.mineLevel);
    expect(Object.keys(partial.values)).toHaveLength(
      Object.keys(result.values).filter((key) => !key.startsWith('diary')).length,
    );
  });

  it('키가 없어 값이 비면 "undefined" 를 칸에 쓰지 않는다 (파견 레벨 Dispatch.lv, 무기 링크 초월)', () => {
    const { lv: _lv, ...dispatchWithoutLevel } = raw.Dispatch;
    void _lv;
    const equipWithoutStar = { ...raw.Equip, weaponLinkData: { ...raw.Equip.weaponLinkData, transcendLv: undefined } };
    const partial = importSave(
      {
        ...raw,
        Dispatch: dispatchWithoutLevel as SaveFiles['Dispatch'],
        Equip: equipWithoutStar as unknown as SaveFiles['Equip'],
        Default: pickDefault(raw.Default),
      },
      tables,
    );
    expect(partial.values.relicLink_dispatchLevel).toBeUndefined();
    expect(partial.values.weaponLinkStar).toBeUndefined();
    expect(Object.values(partial.values).some((value) => /undefined|NaN/.test(value))).toBe(false);
    expect(partial.notes.join('\n')).toMatch(/파견 레벨/);
    expect(partial.notes.join('\n')).toMatch(/읽지 못한 칸이 \d+개 있어서 비워 뒀어요/);
  });

  it('공통 입력: VIP · 요정 레벨 · 광고 제거, 게임 버전 (저장 데이터 _version 5.5 = 스토어 5.50)', () => {
    expect(result.accountValues).toEqual({
      [ACCOUNT_KEYS.vipLevel]: VIP_LEVEL_0154,
      [ACCOUNT_KEYS.fairyLevel]: FAIRY_LEVEL_0154,
      [ACCOUNT_KEYS.adRemoved]: 'true',
      'meta.gameVersion': '5.50',
      [OWNED_CARDS_KEY]: expect.stringMatching(/^\d+:\d+:/),
      ...DIMENSION_STONE_EXPECTED,
    });
    // 가호가 나오기 전 저장이라 빈칸
    expect(result.values[OWNED_FAIRY_GEAR_FIELD]).toBe('');
  });

  it('자료 › 차원의 돌: 칸 레벨 = Alchemy slotLvDic (칸 번호 1~10), 보유 파편 = Default 인벤토리 Fragment<부위> (없으면 비움)', () => {
    const { PARTS, LEVEL_KEY_PREFIX, HELD_KEY_PREFIX } = CONSTS.dimensionStone;
    expect(PARTS.map((part) => result.accountValues[LEVEL_KEY_PREFIX + part])).toEqual(Array(10).fill('54'));
    const withFragments = importSave(
      {
        ...raw,
        Default: pickDefault({
          ...raw.Default,
          _newNotInvenDic: {
            k: ['FragmentHat', 'FragmentCape'],
            v: [
              { value: 7.2484378956376, exponent: 28 },
              { value: 0, exponent: 0 },
            ],
          },
        }),
      },
      tables,
      false,
    );
    expect(parseGameNumber(withFragments.accountValues[HELD_KEY_PREFIX + 'Hat'])!.log).toBeCloseTo(
      Math.log10(7.2484378956376) + 28,
      2,
    );
    expect(withFragments.accountValues[HELD_KEY_PREFIX + 'Cape']).toBe('0');
    expect(withFragments.accountValues[HELD_KEY_PREFIX + 'Ring']).toBe('');
  });

  it('사냥 계산기 오프라인 층은 최대층 (Default.maxStageNo), 없으면 칸을 건드리지 않는다', () => {
    const withStage = importSave(
      {
        ...raw,
        Default: pickDefault({ ...raw.Default, maxStageNo: 7616, selectStageNo: 7000 } as Parameters<
          typeof pickDefault
        >[0]),
      },
      tables,
      false,
    );
    expect(withStage.accountValues[HUNTING_KEYS.offlineFloor]).toBe('7616');
    const without = importSave(
      { ...raw, Default: pickDefault({ ...raw.Default, maxStageNo: undefined }) },
      tables,
      false,
    );
    expect(HUNTING_KEYS.offlineFloor in without.accountValues).toBe(false);
  });
  it('공통 입력: 유저 레벨 (Default.userLv) 은 최적 특성의 유저 레벨 칸으로, 없으면 칸을 건드리지 않는다', () => {
    const withLevel = importSave({ ...raw, Default: pickDefault({ ...raw.Default, userLv: 96052 }) }, tables, false);
    expect(withLevel.accountValues[ACCOUNT_KEYS.userLevel]).toBe('96052');
    expect(ACCOUNT_KEYS.userLevel in result.accountValues).toBe(false);
  });
  it('코인 파워 레벨 (Default.coinPowerData.lv) 은 코인 파워 칸으로, 없으면 (해금 전 저장) 빈칸', () => {
    const withCoin = importSave(
      { ...raw, Default: pickDefault({ ...raw.Default, coinPowerData: { lv: 75 } }) },
      tables,
      false,
    );
    expect(withCoin.values.coinPowerLevel).toBe('75');
    expect(result.values.coinPowerLevel).toBe('');
  });
});

/** 새 저장 형식 기준 칸 (일기장 · 광산 · 훈련 · 파견 레벨이 Default 로 옮겨짐). 화면 기대값은 없어 칸이 다 나오는지만 본다 */
const MOVED_SECTION_KEY = /^(diary|mine|training|relicLink_dispatchLevel$)/;
const DISPATCH_LEVEL_1018 = '30';

describe('저장 데이터 → 입력 칸 (2026-10-18 새 저장 형식 layoutVer 1)', () => {
  const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & { Default: Parameters<typeof pickDefault>[0] };
  const result = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);

  it('옮겨진 키를 빠진 키로 알리지 않는다', () => {
    const keysByKind = Object.fromEntries(Object.entries(raw).map(([kind, data]) => [kind, topKeys(data)]));
    expect(missingSaveKeys(keysByKind)).toEqual(LATER_SAVE_KEYS);
  });

  it('표에서 못 찾은 항목 · 못 읽은 칸 없음', () => {
    expect(result.notes).toEqual([]);
  });

  it('옮겨진 일기장 · 광산 · 훈련 · 파견 레벨 칸이 옛 형식과 같은 이름으로 다 나온다', () => {
    const oldKeys = Object.keys(expected)
      .filter((key) => MOVED_SECTION_KEY.test(key) && !NOT_FROM_SAVE.has(key))
      .sort();
    expect(
      Object.keys(result.values)
        .filter((key) => MOVED_SECTION_KEY.test(key))
        .sort(),
    ).toEqual(oldKeys);
    expect(result.values.relicLink_dispatchLevel).toBe(DISPATCH_LEVEL_1018);
  });

  it('게임 버전: float 로 저장된 5.599999… 를 5.60 으로', () => {
    expect(result.accountValues['meta.gameVersion']).toBe('5.60');
  });
});
