import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Box, Button, Group, Image, Paper, Select, Stack, Tabs, Text, Tooltip } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { useCalcStore } from '@/store/useCalcStore';
import { CALC_KEY_PREFIX, calcValuesOf, storedCalcValuesOf } from '@/calc/storeKeys';
import { tableRows, useStatTables, type StatTables } from '@/data/statTables';
import type { CalcValues } from '@/calc/types';
import { SLIDE_TAB_STYLE } from '@/components/slideTabs';
import SlideTabsList from '@/components/SlideTabsList';
import { heroByName } from '@/calc/sources/heroWeaponCardPet/shared';
import { HeroImage } from '@/calc/sources/hero/HeroPicker';
import {
  SKILL_EQUIP_SLOT_NUMBERS,
  secondSkillEquipField,
  skillEquipField,
  skillIconPath,
} from '@/calc/sources/skill/skill';
import {
  CARD_SLOT_NUMBERS,
  cardPairs,
  cardSetStates,
  cardSlotField,
  selectedCardRow,
  type CardSetTier,
} from '@/calc/sources/heroWeaponCardPet/card';
import {
  PET_SLOT_NUMBERS,
  ownedPetRow,
  petOptionStatField,
  petOptionStats,
  petOptionValueField,
  petSlotField,
} from '@/calc/sources/heroWeaponCardPet/pet';
import { screenLog } from '@/calc/sources/heroWeaponCardPet/shared';
import {
  inheritStatField,
  inheritValueField,
  libraryArchiveLevel,
  openInheritSlots,
} from '@/calc/sources/heroWeaponCardPet/library';
import { presetInheritBundle } from '@/usb/saveImport/inheritBundles';
import { lineText, type StatDescriptions } from '@/calc/statText';
import { useJsonData } from '@/data/useJsonData';
import UniqueChances from '@/account/UniqueChances';
import { iconUrl, PickerImage } from '@/calc/panels/heroWeaponCardPet/IconPicker';
import { cardSetIcon, useCardNames } from '@/calc/panels/heroWeaponCardPet/cardPanelParts';
import {
  shownPresetKey,
  DEFAULT_PRESET_KEY,
  loadDefaultChanges,
  presetEntries,
  switchPresetChanges,
  type PresetEntry,
} from '@/usb/saveImport/contentPresets';

const { HERO_1, HERO_2 } = CONSTS.hero.FIELDS;
const { CARD_ICON_PREFIX } = CONSTS.heroWeaponCardPet.card;
const { THUMBNAIL_PREFIX } = CONSTS.heroWeaponCardPet.pet;
const { SKILL_PERK_TARGET_LEVELS } = CONSTS.usb;
const {
  SHOWN_CONTENTS,
  BOSS_ICON,
  BOSS_ICON_SIZE,
  HERO_ICON_SIZE,
  WEAPON_ICON_SIZE,
  SKILL_ICON_SIZE,
  CARD_ICON_SIZE,
  SET_ICON_SIZE,
  PET_ICON_SIZE,
  EXCLUSIVE_WEAPON_ICON_PREFIX,
  PRESET_TAB_PADDING_Y,
  PRESET_TAB_PADDING_X,
  EFFECT_COLUMN_WIDTH,
} = CONSTS.usb.PRESET_VIEW;
const TABLE_NAMES = ['Character', 'WeaponChar', 'Skill', 'Mastery', 'Card', 'CardSet', 'Pet', 'DiceOption'] as const;
/** 프리셋 번호 칸: 기본 탭 크기보다 작게 (작은 버튼 높이), 줄 위아래와 번호 사이가 벌어지지 않게 */
const PRESET_TAB_STYLE = { padding: `${PRESET_TAB_PADDING_Y}px ${PRESET_TAB_PADDING_X}px` };

/** 히어로 칸: 1슬롯 (charName, 전용 무기 exclusiveEquipped, 스킬 skillEquip_) · 2슬롯 (charName2, exclusiveEquipped2, skillEquip2_) */
const HERO_SLOTS = [
  { heroField: HERO_1, weaponEquippedField: 'exclusiveEquipped', skillField: skillEquipField },
  { heroField: HERO_2, weaponEquippedField: 'exclusiveEquipped2', skillField: secondSkillEquipField },
];

/** 저장소 값 → 접두사 뗀 계산 칸 값과 프리셋 목록 */
function usePresetState() {
  const storeValues = useCalcStore((state) => state.values);
  const values = useMemo(() => calcValuesOf(storeValues), [storeValues]);
  return { values, entries: presetEntries(values) };
}

/** 연결된 콘텐츠 이름 (뜻을 확인한 칸만, SHOWN_CONTENTS 순서) */
function useLinkedText() {
  const { t: translate } = useTranslation();
  return (entry: PresetEntry) => {
    const names = (SHOWN_CONTENTS as readonly string[])
      .filter((field) => entry.contents.includes(field))
      .map((field) => translate(`account.preset.contents.${field}`));
    return names.length > 0 ? names.join(', ') : translate('account.preset.noLinked');
  };
}

/** 게임 프리셋 화면 표시: 스테이지 프리셋 E, 보스전 프리셋 해골 */
function PresetMarks({ entry }: { entry: PresetEntry }) {
  const { t: translate } = useTranslation();
  if (!entry.current && !entry.boss) return null;
  return (
    <Group gap={2} wrap="nowrap">
      {entry.current && (
        <Tooltip label={translate('account.preset.stageMark')} withArrow>
          <Badge size="xs" color="red">
            E
          </Badge>
        </Tooltip>
      )}
      {entry.boss && (
        <Tooltip label={translate('account.preset.bossMark')} withArrow>
          <Image src={iconUrl(BOSS_ICON)} w={BOSS_ICON_SIZE} h={BOSS_ICON_SIZE} alt="" />
        </Tooltip>
      )}
    </Group>
  );
}

/**
 * 계정 페이지 맨 위 프리셋 줄: 불러온 저장의 프리셋 번호 (게임 화면 번호). 번호를 누르면 계산기 칸 전체 (모든 하위 탭) 가
 * 그 프리셋 값으로 바뀐다. 번호는 한 줄로 두고 넘치면 옆으로 민다 (끌기, 휠). 고른 프리셋의 이름과 연결된 콘텐츠는 아래 줄
 */
export default function PresetFields() {
  const { t: translate } = useTranslation();
  const linkedText = useLinkedText();
  const setValues = useCalcStore((state) => state.setValues);
  const { entries } = usePresetState();
  const [loadSource, setLoadSource] = useState<string | null>(null);
  const shown = entries.find((entry) => entry.shown);
  const shownKey = shown ? shown.key : DEFAULT_PRESET_KEY;

  // 계정 공통 값을 붙이지 않은 칸 값으로 바꾼다 (공통 값이 프리셋 칸으로 들어가지 않게)
  const apply = (changesOf: (values: CalcValues) => Record<string, string>) => {
    const changes = changesOf(storedCalcValuesOf(useCalcStore.getState().values));
    setValues(Object.fromEntries(Object.entries(changes).map(([key, value]) => [CALC_KEY_PREFIX + key, value])));
  };
  const switchTo = (preset: number) => apply((values) => switchPresetChanges(values, preset));
  const loadDefault = () => {
    if (loadSource !== null) apply((values) => loadDefaultChanges(values, Number(loadSource)));
  };

  return (
    <Stack gap={4}>
      {/* 번호 줄은 하위 탭 줄과 같은 SlideTabsList: 넘치면 손가락으로 밀고, 마우스는 끌거나 휠로 민다.
          이름 풍선은 아래로 띄운다 (위로 띄우면 페이지 탭 줄 선에 걸친다) */}
      <Tabs value={String(shownKey)} onChange={(next) => next !== null && switchTo(Number(next))} variant="pills">
        <SlideTabsList>
          <Text fw={600} size="sm" style={{ ...SLIDE_TAB_STYLE, alignSelf: 'center' }} mr="xs">
            {translate('account.preset.title')}
          </Text>
          <Tooltip
            label={translate('account.preset.defaultHint')}
            withArrow
            position="bottom"
            style={{ whiteSpace: 'pre-line' }}
          >
            <Tabs.Tab value={String(DEFAULT_PRESET_KEY)} style={{ ...SLIDE_TAB_STYLE, ...PRESET_TAB_STYLE }}>
              {translate('account.preset.default')}
            </Tabs.Tab>
          </Tooltip>
          {entries.map((entry) => (
            <Tooltip key={entry.key} label={entry.name} withArrow disabled={!entry.name} position="bottom">
              <Tabs.Tab
                value={String(entry.key)}
                style={{ ...SLIDE_TAB_STYLE, ...PRESET_TAB_STYLE }}
                rightSection={entry.current || entry.boss ? <PresetMarks entry={entry} /> : undefined}
              >
                {entry.key + 1}
              </Tabs.Tab>
            </Tooltip>
          ))}
        </SlideTabsList>
      </Tabs>
      {shown && (
        <Text size="sm">
          {translate('account.preset.linked')}: {linkedText(shown)}
        </Text>
      )}
      {/* 기본 프리셋: 다른 프리셋 값을 가져오는 칸 (기본 값은 이것으로만 바뀐다) */}
      {!shown && entries.length > 0 && (
        <Group gap="xs">
          <Select
            size="xs"
            placeholder={translate('account.preset.loadSource')}
            value={loadSource}
            onChange={setLoadSource}
            data={entries.map((entry) => ({
              value: String(entry.key),
              label: entry.name ? `${entry.key + 1} ${entry.name}` : String(entry.key + 1),
            }))}
          />
          <Button size="xs" disabled={loadSource === null} onClick={loadDefault}>
            {translate('account.preset.load')}
          </Button>
        </Group>
      )}
    </Stack>
  );
}

/** 스킬에 켜 둔 문양 수 (해금 레벨 칸 중 문양을 고른 칸 수, 게임 프리셋 화면의 숫자) */
function skillPerkCount(values: CalcValues, skillId: string): number {
  return SKILL_PERK_TARGET_LEVELS.filter((level) => values[`skillPerk_${skillId}_${level}`]).length;
}

/** 장착 펫 옵션 효과 글 (펫 탭 계산과 같은 조건: 열린 옵션 수, 그 펫의 선택지에 있는 능력치, 값이 있는 것만) */
function petOptionTexts(
  values: CalcValues,
  tables: StatTables,
  descriptions: StatDescriptions,
  slot: number,
): string[] {
  const petId = values[petSlotField(slot)] ?? '';
  const row = ownedPetRow(values, tables, petId);
  const optionCount = row ? Number(row.optionCnt) : 0;
  const choices = petOptionStats(tables, petId);
  const texts: string[] = [];
  for (let number = 1; number <= optionCount; number++) {
    const stat = values[petOptionStatField(slot, number)] ?? '';
    const log = screenLog(values, petOptionValueField(slot, number));
    if (stat && choices.includes(stat) && log !== null) texts.push(lineText(descriptions, { source: '', stat, log }));
  }
  return texts;
}

/** 같은 글은 한 줄로 합치고 개수를 붙인다 (처음 나온 순서) */
function mergeSameTexts(texts: string[]): string[] {
  const counts = new Map<string, number>();
  for (const text of texts) counts.set(text, (counts.get(text) ?? 0) + 1);
  return [...counts].map(([text, count]) => (count > 1 ? `${text} ×${count}` : text));
}

/**
 * 모든 줄이 같은 문구로 시작하면 그 앞부분을 떼어 낸다. 앞부분은 단어 경계 (공백) 까지.
 * needComma 면 앞부분에 쉼표가 있을 때만 (카드, 펫: 조건 문구만 묶고 "보스 몬스터" 같은 낱말은 안 묶음)
 */
function splitCommonHead(texts: string[], needComma = true): { head: string; rests: string[] } {
  if (texts.length < 2) return { head: '', rests: texts };
  let length = texts[0].length;
  for (const text of texts) {
    let index = 0;
    while (index < length && index < text.length && text[index] === texts[0][index]) index++;
    length = index;
  }
  const cut = texts[0].lastIndexOf(' ', length);
  const head = cut > 0 ? texts[0].slice(0, cut) : '';
  if (!head || (needComma && !head.includes(','))) return { head: '', rests: texts };
  return { head, rests: texts.map((text) => text.slice(cut + 1)) };
}

/** 효과 글 여러 줄 (작은 글씨): 같은 글은 합치고, 공통 앞부분은 한 번만 */
function EffectTexts({ texts }: { texts: string[] }) {
  const { head, rests } = splitCommonHead(mergeSameTexts(texts));
  return (
    <>
      {head && <Text size="xs">{head}</Text>}
      {rests.map((text) => (
        <Text key={text} size="xs" pl={head ? 'sm' : undefined}>
          {text}
        </Text>
      ))}
    </>
  );
}

/**
 * 세트 효과: 채운 단계의 효과를 능력치별로 더해 한 줄씩 (계산에서도 같은 능력치는 더한다),
 * 효과 글의 공통 앞부분은 한 번만
 */
function SetEffectTexts({ tiers, descriptions }: { tiers: CardSetTier[]; descriptions: StatDescriptions }) {
  const sums = new Map<string, number>();
  for (const tier of tiers) if (tier.reached) sums.set(tier.stat, (sums.get(tier.stat) ?? 0) + tier.value);
  const texts = [...sums].map(([stat, value]) => lineText(descriptions, { source: '', stat, value }));
  const { head, rests } = splitCommonHead(texts, false);
  return (
    <>
      {head && <Text size="xs">{head}</Text>}
      {rests.map((text) => (
        <Text key={text} size="xs" pl={head ? 'sm' : undefined}>
          {text}
        </Text>
      ))}
    </>
  );
}

/** 그림 + 마우스를 올리면 이름 (count 가 있으면 왼쪽 아래 숫자) */
function NamedIcon({ path, name, size, count }: { path: string; name: string; size: number; count?: number }) {
  return (
    <Tooltip label={name} withArrow>
      <Box pos="relative" w={size} h={size}>
        <PickerImage path={path} size={size} />
        {count !== undefined && count > 0 && (
          <Badge size="xs" circle pos="absolute" bottom={-4} left={-4} variant="filled" color="dark">
            {count}
          </Badge>
        )}
      </Box>
    </Tooltip>
  );
}

function PresetContents({
  values,
  tables,
  descriptions,
}: {
  values: CalcValues;
  tables: StatTables;
  descriptions: StatDescriptions;
}) {
  const { translate, cardName, setName } = useCardNames();
  // 세트 마크가 하나 이상인 세트 (많은 것부터), 단계 효과는 채운 단계만
  const cardSets = cardSetStates(values, tables)
    .filter((state) => state.markCount > 0)
    .sort((left, right) => right.markCount - left.markCount);
  const skillNames = new Map(tableRows(tables.Skill).map((row) => [row.skillId, row.name]));
  const weaponRows = tableRows(tables.WeaponChar);
  const inheritBundle = presetInheritBundle(values, shownPresetKey(values));
  // 열린 칸 중 능력을 고른 칸: "설명 문장 (값 넣음)"
  const inheritTexts = Array.from({ length: openInheritSlots(libraryArchiveLevel(values)) }, (_, index) => index + 1)
    .filter((slot) => values[inheritStatField(slot)])
    .map((slot) => {
      const stat = values[inheritStatField(slot)];
      const log = screenLog(values, inheritValueField(slot));
      return log === null ? (descriptions[stat] ?? stat) : lineText(descriptions, { source: '', stat, log });
    });
  const sectionTitle = (key: string) => (
    <Text fw={600} size="sm">
      {translate(`account.preset.${key}`)}
    </Text>
  );

  return (
    <Stack gap="sm">
      <Group align="flex-start" gap="lg">
        <Stack gap="xs">
          {sectionTitle('hero')}
          {HERO_SLOTS.map(({ heroField, weaponEquippedField }) => {
            const hero = heroByName(tables, values[heroField]);
            const weapon = hero ? weaponRows.find((row) => row.charId === hero.charId) : undefined;
            const equipped = values[weaponEquippedField] === 'true' && weapon;
            const level = equipped ? values[`exclusiveOwnedLevel_${weapon.weaponId}`] : '';
            return (
              <Group key={heroField} gap="xs" wrap="nowrap">
                <Tooltip label={hero?.name ?? translate('account.preset.none')} withArrow>
                  <Box>
                    <HeroImage hero={hero} size={HERO_ICON_SIZE} />
                  </Box>
                </Tooltip>
                <Stack gap={0} align="center">
                  <PickerImage
                    path={equipped ? EXCLUSIVE_WEAPON_ICON_PREFIX + weapon.weaponId : ''}
                    size={WEAPON_ICON_SIZE}
                  />
                  <Text size="xs">{equipped ? `+${level || 0}` : translate('account.preset.weaponNone')}</Text>
                </Stack>
              </Group>
            );
          })}
        </Stack>
        <Stack gap="xs">
          {sectionTitle('skill')}
          {HERO_SLOTS.map(({ heroField, skillField }) => (
            <Group key={heroField} gap="xs" mih={HERO_ICON_SIZE}>
              {SKILL_EQUIP_SLOT_NUMBERS.map((slot) => {
                const skillId = values[skillField(slot)] ?? '';
                return (
                  <NamedIcon
                    key={slot}
                    path={skillId ? skillIconPath(skillId) : ''}
                    name={skillId ? (skillNames.get(skillId) ?? skillId) : translate('account.preset.none')}
                    size={SKILL_ICON_SIZE}
                    count={skillId ? skillPerkCount(values, skillId) : undefined}
                  />
                );
              })}
            </Group>
          ))}
        </Stack>
      </Group>
      {sectionTitle('card')}
      <Group gap="md" align="flex-start">
        {CARD_SLOT_NUMBERS.map((slot) => {
          const cardId = values[cardSlotField(slot)] ?? '';
          const row = selectedCardRow(values, tables, slot);
          return (
            <Stack key={slot} gap={2} w={EFFECT_COLUMN_WIDTH}>
              <NamedIcon
                path={cardId ? CARD_ICON_PREFIX + cardId : ''}
                name={cardId ? cardName(cardId) : translate('account.preset.none')}
                size={CARD_ICON_SIZE}
              />
              <Text size="xs" fw={600}>
                {cardId ? cardName(cardId) : translate('account.preset.none')}
              </Text>
              {row && (
                <EffectTexts
                  texts={cardPairs(row).map(([stat, value]) => lineText(descriptions, { source: '', stat, value }))}
                />
              )}
            </Stack>
          );
        })}
      </Group>
      {sectionTitle('cardSet')}
      <Group gap="md" align="flex-start">
        {cardSets.map((state) => (
          <Stack key={state.setId} gap={2} w={EFFECT_COLUMN_WIDTH}>
            <Group gap={4} wrap="nowrap">
              <Image src={iconUrl(cardSetIcon(state.setId))} w={SET_ICON_SIZE} h={SET_ICON_SIZE} fit="contain" alt="" />
              <Text size="xs" fw={600}>
                {translate('account.preset.setCount', { name: setName(state.setId), count: state.markCount })}
              </Text>
            </Group>
            <SetEffectTexts tiers={state.tiers} descriptions={descriptions} />
          </Stack>
        ))}
        {cardSets.length === 0 && <Text size="sm">{translate('account.preset.none')}</Text>}
      </Group>
      {/* 전승된 능력 (보기 전용): 이 프리셋이 쓰는 묶음 번호와 열린 칸의 능력. 고치는 곳은 히어로의 기록 탭 */}
      <Text fw={600} size="sm">
        {inheritBundle === null
          ? translate('account.preset.inherit')
          : translate('account.preset.inheritBundle', { bundle: inheritBundle + 1 })}
      </Text>
      <Stack gap={2}>
        {inheritTexts.length ? (
          <EffectTexts texts={inheritTexts} />
        ) : (
          <Text size="sm">{translate('account.preset.none')}</Text>
        )}
      </Stack>
      {sectionTitle('pet')}
      <Group gap="md" align="flex-start">
        {PET_SLOT_NUMBERS.map((slot) => {
          const petId = values[petSlotField(slot)] ?? '';
          const name = petId ? translate(`calc.pet.petNames.${petId}`) : translate('account.preset.none');
          return (
            <Stack key={slot} gap={2} w={EFFECT_COLUMN_WIDTH}>
              <NamedIcon path={petId ? THUMBNAIL_PREFIX + petId : ''} name={name} size={PET_ICON_SIZE} />
              <Text size="xs" fw={600}>
                {name}
              </Text>
              <EffectTexts texts={petOptionTexts(values, tables, descriptions, slot)} />
            </Stack>
          );
        })}
      </Group>
    </Stack>
  );
}

/** 기본 정보 안 프리셋 내용 칸: 프리셋 줄에서 고른 프리셋의 히어로, 무기, 스킬과 문양 수, 카드, 펫 (게임 프리셋 화면 배치) */
export function PresetDetailFields() {
  const { t: translate } = useTranslation();
  const { values, entries } = usePresetState();
  const loaded = useStatTables(TABLE_NAMES);
  const descriptions = useJsonData<StatDescriptions>('statDescriptions.json');
  // 게임 프리셋이 하나도 보이지 않으면 기본 프리셋 (이름, 표시, 적용 콘텐츠 없음)
  const shown = entries.find((entry) => entry.shown);

  return (
    <Paper withBorder>
      <Stack>
        <Group gap="xs">
          <Text fw={600}>
            {shown
              ? translate('account.preset.detailTitle', {
                  number: shown.key + 1,
                  name: shown.name || translate('account.preset.noName'),
                })
              : translate('account.preset.defaultDetailTitle')}
          </Text>
          {shown && <PresetMarks entry={shown} />}
        </Group>
        <Text size="xs">{translate('account.preset.detailHint')}</Text>
        {loaded.status === 'ready' && descriptions.status === 'ready' && (
          <PresetContents values={values} tables={loaded.data} descriptions={descriptions.data} />
        )}
        <UniqueChances />
      </Stack>
    </Paper>
  );
}
