/** 일기장: 현재 책 번호 + 슬롯 12개 레벨을 입력하면 누적 효과를 계산해 보여 준다 */
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Card, Group, Image, List, SimpleGrid, Stack, Text } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { NumberField } from '@/components/StoreFields';
import { CALC_KEY_PREFIX } from '@/calc/storeKeys';
import { DIARY_BOOK_FIELD, DIARY_SLOT_ICONS, diarySlotField, diarySlotResults } from '@/calc/sources/textLines/diary';
import type { TabPanelProps } from '@/calc/types';

const ICON_FOLDER = 'icons/Atlas_diary_icon';

interface DiarySlotCardProps {
  slot: number;
  icon: string;
  /** 누적 효과 글: 소수 첫째 자리에서 반올림한 % (책 번호가 없으면 '') */
  percentText: string;
  /** 레벨 칸 최대값 (책 번호가 없으면 없음) */
  maxLevel?: number;
}

/** 슬롯 하나 (memo: 슬롯 레벨 하나를 바꾸면 누적 효과 글이 바뀐 슬롯만 다시 그린다) */
const DiarySlotCard = memo(function DiarySlotCard({ slot, icon, percentText, maxLevel }: DiarySlotCardProps) {
  const { t: translate } = useTranslation();
  const { DIARY_ICON_SIZE, DIARY_LEVEL_INPUT_WIDTH } = CONSTS.textLines;
  return (
    <Card withBorder>
      <Group gap="xs" wrap="nowrap" align="center">
        <Image
          src={`${import.meta.env.BASE_URL}${ICON_FOLDER}/${icon}.png`}
          alt=""
          w={DIARY_ICON_SIZE}
          h={DIARY_ICON_SIZE}
          fit="contain"
        />
        <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
          <Text size="xs" lineClamp={1} title={translate(`calc.diary.slots.${slot}`)}>
            {translate(`calc.diary.slots.${slot}`)}
          </Text>
          <Group gap="xs" wrap="nowrap">
            <Box w={DIARY_LEVEL_INPUT_WIDTH} style={{ flex: 'none' }}>
              <NumberField
                storeKey={CALC_KEY_PREFIX + diarySlotField(slot)}
                label={translate('calc.diary.slotLevel')}
                hideLabel
                min={0}
                max={maxLevel}
              />
            </Box>
            <Text size="xs" style={{ whiteSpace: 'nowrap' }}>
              {percentText}
            </Text>
          </Group>
        </Stack>
      </Group>
    </Card>
  );
});

export default function DiaryPanel({ values, tables }: TabPanelProps) {
  const { t: translate } = useTranslation();
  const results = diarySlotResults(values, tables);
  return (
    <Stack gap="xs">
      <List size="sm" spacing={2}>
        {(translate('calc.diary.help', { returnObjects: true }) as unknown as string[]).map((line) => (
          <List.Item key={line}>{line}</List.Item>
        ))}
      </List>
      <Group maw={CONSTS.display.LIST_INPUT_WIDTH * 2}>
        <NumberField
          storeKey={CALC_KEY_PREFIX + DIARY_BOOK_FIELD}
          label={translate('calc.diary.book')}
          hint={translate('calc.diary.bookHint')}
          min={0}
        />
      </Group>
      {/* 슬롯 12개: 화면 폭과 상관없이 늘 4행 × 3열 */}
      <SimpleGrid cols={CONSTS.display.DIARY_SLOT_COLUMNS} spacing="sm">
        {DIARY_SLOT_ICONS.map((icon, index) => {
          const slot = index + 1;
          const result = results.find((candidate) => candidate.slot === slot);
          return (
            <DiarySlotCard
              key={slot}
              slot={slot}
              icon={icon}
              percentText={result ? `${Math.round(result.cumulativePercent)}%` : ''}
              maxLevel={result?.maxLevel}
            />
          );
        })}
      </SimpleGrid>
    </Stack>
  );
}
