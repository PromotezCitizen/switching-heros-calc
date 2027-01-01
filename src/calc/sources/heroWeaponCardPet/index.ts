/** 히어로의 기록·무기·몬스터 카드·펫·가호·광산 탭 목록 */
import i18n from 'i18next';
import { CONSTS } from '@/CONSTS';
import CardPanel from '@/calc/panels/CardPanel';
import FairyGearPanel from '@/calc/panels/FairyGearPanel';
import LibraryPanel from '@/calc/panels/LibraryPanel';
import MinePanel from '@/calc/panels/MinePanel';
import PetPanel from '@/calc/panels/PetPanel';
import SoulForgePanel from '@/calc/panels/SoulForgePanel';
import WeaponPanel from '@/calc/panels/WeaponPanel';
import type { CalcTab } from '@/calc/types';
import { cardLines } from '@/calc/sources/heroWeaponCardPet/card';
import { libraryLines } from '@/calc/sources/heroWeaponCardPet/library';
import { mineLines } from '@/calc/sources/heroWeaponCardPet/mine';
import { petLines } from '@/calc/sources/heroWeaponCardPet/pet';
import type { SourceLabel } from '@/calc/sources/heroWeaponCardPet/shared';
import { soulForgeLines, weaponLines } from '@/calc/sources/heroWeaponCardPet/weapon';
import { equippedSetSuperChances } from '@/fairyGear/equippedFairySet';

export {
  cardCountsByGrade,
  cardSlotGradeStars,
  cardStackLines,
  countExpandedLines,
  sssCardCount,
} from '@/calc/sources/heroWeaponCardPet/card';
export type { CardSlotGradeStar } from '@/calc/sources/heroWeaponCardPet/card';
export { equippedPetIds } from '@/calc/sources/heroWeaponCardPet/pet';

/** 출처 글 = 번역 (i18n 이 준비된 뒤 호출된다) */
const sourceLabel: SourceLabel = (translationKey, params) => i18n.t(translationKey, params);

export const heroWeaponCardPetTabs: CalcTab[] = [
  {
    id: 'library',
    tableNames: ['Library', 'DiceOption'],
    Panel: LibraryPanel,
    lines: (values, tables) => libraryLines(values, tables, sourceLabel),
  },
  {
    id: 'weapon',
    tableNames: ['WeaponJob', 'WeaponChar', 'WeaponTranscend', 'Character', 'WeaponLink', 'ContentMission', 'Relic'],
    Panel: WeaponPanel,
    lines: (values, tables) => weaponLines(values, tables, sourceLabel),
  },
  {
    id: 'soulForge',
    tableNames: ['SoulForge'],
    Panel: SoulForgePanel,
    lines: (values, tables) => soulForgeLines(values, tables, sourceLabel),
  },
  {
    id: 'card',
    tableNames: ['Card', 'CardSet', 'CardStickerSet', 'DiceOption'],
    Panel: CardPanel,
    lines: (values, tables) => cardLines(values, tables, sourceLabel),
  },
  {
    id: 'pet',
    tableNames: ['Pet', 'DiceOption', 'PetRegion', 'Option'],
    Panel: PetPanel,
    lines: (values, tables) => petLines(values, tables, sourceLabel),
  },
  {
    // 끼운 세트의 슈퍼 치명타 확률만 줄로 낸다 (얼티밋 문턱 판정에 든다). 나머지 세트 효과는 가호 추천만 읽고, 보유 효과와 장착 옵션은 계산하지 않는다
    id: 'fairyGear',
    tableNames: [CONSTS.fairyGear.TABLES.GEAR, CONSTS.fairyGear.TABLES.SET],
    Panel: FairyGearPanel,
    lines: (values, tables) =>
      equippedSetSuperChances(values, tables).map(({ attribute, stage, percent }) => ({
        source: sourceLabel('calc.fairyGear.setSource', {
          attribute: sourceLabel(`optimizer.fairyGear.attributes.${attribute}`),
          stage,
        }),
        stat: CONSTS.fairyGear.STATS.SUPER_CHANCE,
        value: percent,
      })),
  },
  {
    id: 'mine',
    tableNames: [],
    Panel: MinePanel,
    lines: (values) => mineLines(values, sourceLabel),
  },
];
