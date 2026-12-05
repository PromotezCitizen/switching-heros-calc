import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Group, Image, NumberInput, Stack, Text } from '@mantine/core';
import { applyCalcChanges } from '@/account/applyCalcChanges';
import ChoiceChips from '@/components/ChoiceChips';
import HorizontalScrollRow from '@/components/HorizontalScrollRow';
import SectionTitle from '@/components/SectionTitle';
import { CONSTS } from '@/CONSTS';
import {
  bookEffectSum,
  bookLevelField,
  bookStat,
  inheritStatField,
  inheritValueField,
  ARCHIVE_LEVEL_FIELD,
  libraryArchiveLevel,
  openInheritSlots,
} from '@/calc/sources/heroWeaponCardPet/library';
import { numberValue } from '@/calc/sources/heroWeaponCardPet/shared';
import { lineText } from '@/calc/statText';
import type { TabPanelProps } from '@/calc/types';
import { iconUrl } from '@/calc/panels/heroWeaponCardPet/IconPicker';
import StatValueRows, { diceStatChoices } from '@/calc/panels/heroWeaponCardPet/StatValueRows';
import { shownPresetKey } from '@/usb/saveImport/contentPresets';
import {
  bundleFieldValues,
  inheritBundleKeys,
  inheritBundles,
  presetInheritBundle,
  presetsUsingBundle,
  setBundleFieldChanges,
  setPresetBundleChanges,
} from '@/usb/saveImport/inheritBundles';

const { JOBS, MIN_NUMBER } = CONSTS.heroWeaponCardPet;
const { INHERIT_ROWS, BOOK_ICONS } = CONSTS.heroWeaponCardPet.library;
const { CARD_ICON_SIZE, BOOK_CARD_MIN_WIDTH, LINK_LEVEL_INPUT_WIDTH } = CONSTS.heroWeaponCardPet.ui;
const INHERIT_ROW_NUMBERS = Array.from({ length: INHERIT_ROWS }, (_, index) => index + 1);

/** 책 효과 문구 앞의 "검사 히어로의 " (카드에 책 이름이 있어 뺀다) */
const JOB_HERO_PREFIX = /^\S+ 히어로의 /;

/**
 * 히어로의 기록: 기록 보관소 (책 4권 레벨, 보관소 레벨은 자동) + 전승된 능력.
 * 전승된 능력은 불러온 묶음이 있으면 묶음 번호를 골라 묶음마다 고치고, 보는 프리셋이 쓰는 묶음도 여기서 바꾼다
 */
export default function LibraryPanel({ values, setValue, tables, descriptions }: TabPanelProps) {
  const { t: translate } = useTranslation();
  const archiveLevel = libraryArchiveLevel(values);
  const openSlots = openInheritSlots(archiveLevel);
  // 전승된 능력 묶음: 게임 프리셋을 보는 중이고 불러온 묶음이 있으면 묶음마다 고친다 (없으면 칸을 직접 고친다)
  const shownPreset = shownPresetKey(values);
  const presetBundle = presetInheritBundle(values, shownPreset);
  const bundleKeys = inheritBundleKeys(values);
  // 보려고 고른 묶음 (프리셋을 바꾸면 그 프리셋이 쓰는 묶음으로 돌아간다)
  const [picked, setPicked] = useState<{ preset: number; bundle: number } | null>(null);
  const bundle =
    presetBundle === null
      ? null
      : picked && picked.preset === shownPreset && bundleKeys.includes(picked.bundle)
        ? picked.bundle
        : presetBundle;
  const bundleUsers = bundle === null ? [] : presetsUsingBundle(values, bundle);
  return (
    <Stack gap="xs">
      <Group gap="xs">
        <SectionTitle>{translate('calc.library.archiveTitle')}</SectionTitle>
        <Text size="sm">
          {translate(values[ARCHIVE_LEVEL_FIELD] ? 'calc.library.archiveLevelImported' : 'calc.library.archiveLevel', {
            level: archiveLevel,
          })}
        </Text>
      </Group>
      {/* 책 4권 한 줄: 아이콘 · 이름 · 레벨 칸 · 효과. 칸 폭이 모자라면 가로 스크롤 */}
      <HorizontalScrollRow itemWidth={BOOK_CARD_MIN_WIDTH}>
        {JOBS.map((job) => {
          const book = translate(`calc.library.books.${job}`);
          const level = numberValue(values, bookLevelField(job));
          const sum = bookEffectSum(tables, job, level);
          return (
            <Card key={job} withBorder padding="xs">
              <Stack gap={4} align="center">
                <Image src={iconUrl(BOOK_ICONS[job])} w={CARD_ICON_SIZE} h={CARD_ICON_SIZE} fit="contain" alt="" />
                <Text size="sm" fw={600}>
                  {book}
                </Text>
                <NumberInput
                  size="xs"
                  w={LINK_LEVEL_INPUT_WIDTH}
                  hideControls
                  min={MIN_NUMBER}
                  allowNegative={false}
                  allowDecimal={false}
                  placeholder={translate('calc.library.levelPlaceholder')}
                  aria-label={translate('calc.library.bookLevelLabel', { book })}
                  value={values[bookLevelField(job)] ?? ''}
                  onChange={(next) => {
                    setValue(bookLevelField(job), String(next));
                    // 손으로 고치면 불러온 보관소 레벨을 비우고 책 레벨로 계산한다
                    if (values[ARCHIVE_LEVEL_FIELD]) setValue(ARCHIVE_LEVEL_FIELD, '');
                  }}
                />
                <Text size="xs" ta="center">
                  {sum
                    ? lineText(descriptions, { source: book, stat: bookStat(job), value: sum }).replace(
                        JOB_HERO_PREFIX,
                        '',
                      )
                    : '-'}
                </Text>
              </Stack>
            </Card>
          );
        })}
      </HorizontalScrollRow>

      <SectionTitle mt="xs">{translate('calc.library.inheritTitle')}</SectionTitle>
      {bundle !== null && (
        <Stack gap={4}>
          <Group gap="xs" align="center">
            <Text size="sm">{translate('calc.library.bundleLabel')}</Text>
            <ChoiceChips
              plain
              value={String(bundle)}
              options={bundleKeys.map((key) => ({ value: String(key), label: String(key + 1) }))}
              onChange={(next) => setPicked({ preset: shownPreset, bundle: Number(next) })}
            />
            {bundle === presetBundle ? (
              <Text size="xs">{translate('calc.library.bundleInUse', { preset: shownPreset + 1 })}</Text>
            ) : (
              <Button
                size="compact-xs"
                variant="default"
                onClick={() => applyCalcChanges((stored) => setPresetBundleChanges(stored, shownPreset, bundle))}
              >
                {translate('calc.library.bundleUse', { preset: shownPreset + 1 })}
              </Button>
            )}
          </Group>
          <Text size="xs">
            {translate('calc.library.bundleUsers', {
              presets: bundleUsers.length
                ? bundleUsers.map((preset) => preset + 1).join(', ')
                : translate('calc.library.none'),
            })}
          </Text>
        </Stack>
      )}
      {openSlots ? (
        <StatValueRows
          rowNumbers={INHERIT_ROW_NUMBERS.filter((index) => index <= openSlots)}
          statField={inheritStatField}
          valueField={inheritValueField}
          values={bundle === null ? values : bundleFieldValues(inheritBundles(values)[String(bundle)])}
          setValue={
            bundle === null
              ? setValue
              : (fieldId, text) => applyCalcChanges((stored) => setBundleFieldChanges(stored, bundle, fieldId, text))
          }
          choices={diceStatChoices(tables, CONSTS.usb.LIBRARY_DICE_ID, descriptions)}
          noneLabel={translate('calc.library.none')}
          statLabel={(index) => translate('calc.library.statLabel', { index })}
          valueLabel={(index) => translate('calc.library.valueLabel', { index })}
          valuePlaceholder={translate('calc.library.valuePlaceholder')}
        />
      ) : (
        <Text size="xs">{translate('calc.library.inheritLocked')}</Text>
      )}
    </Stack>
  );
}
