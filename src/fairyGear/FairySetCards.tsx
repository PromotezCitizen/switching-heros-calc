import { useTranslation } from 'react-i18next';
import { Card, Group, Stack, Text } from '@mantine/core';
import { PickerImage } from '@/calc/panels/heroWeaponCardPet/IconPicker';
import AutoGrid from '@/components/AutoGrid';
import { CONSTS } from '@/CONSTS';
import wiki from '@/i18n/wiki.ko.json';

const { CARD_MIN_WIDTH } = CONSTS.display;
const { ICON_PREFIX } = CONSTS.fairyGear;
const { CARD_ICON_SIZE, UNUSED_OPACITY } = CONSTS.heroWeaponCardPet.ui;
/** 위키 "가호 세트 효과" 의 속성별 표 (제목 = `속성: 직업`, 줄 = 단계, 세트 포인트, 효과) */
const EFFECT_SECTION_TITLE = '가호 세트 효과';
const TITLE_SEPARATOR = ':';

interface EffectTable {
  title: string;
  rows: string[][];
}

const EFFECT_TABLES: EffectTable[] =
  (wiki.terms as { sections?: { title: string; tables?: EffectTable[] }[] }[])
    .flatMap((term) => term.sections ?? [])
    .find((section) => section.title === EFFECT_SECTION_TITLE)?.tables ?? [];

export interface FairySetState {
  attribute: string;
  /** 이 세트를 이루는 추천 가호 번호 */
  gearIds: string[];
  points: number;
  stage: number;
  /** 지금 장착의 포인트와 단계 */
  currentPoints: number;
  currentStage: number;
}

/** 가호 세트 칸들: 끼운 속성마다 포인트, 단계, 단계별 효과 (열린 단계는 진하게) */
export default function FairySetCards({ setStates }: { setStates: FairySetState[] }) {
  const { t: translate } = useTranslation();
  return (
    <AutoGrid minItemWidth={CARD_MIN_WIDTH.large} gap="var(--mantine-spacing-sm)">
      {setStates.map((set) => {
        const name = translate(`optimizer.fairyGear.attributes.${set.attribute}`);
        const effects = EFFECT_TABLES.find((table) => table.title.startsWith(name + TITLE_SEPARATOR));
        return (
          <Card key={set.attribute} withBorder padding="sm">
            <Stack gap={4}>
              <Group gap={4} justify="center">
                {set.gearIds.map((gearId) => (
                  <PickerImage key={gearId} path={ICON_PREFIX + gearId} size={CARD_ICON_SIZE} />
                ))}
              </Group>
              <Text fw={600} ta="center">
                {effects?.title ?? name}
              </Text>
              <Text size="sm" ta="center">
                {translate('optimizer.fairyGear.set', { points: set.points, stage: set.stage })}
              </Text>
              <Text size="xs" ta="center">
                {set.currentPoints > 0
                  ? translate('optimizer.fairyGear.currentSet', { points: set.currentPoints, stage: set.currentStage })
                  : translate('optimizer.fairyGear.currentSetNone')}
              </Text>
              {effects?.rows.map(([stage, points, effect]) => (
                <Text
                  key={stage}
                  size="sm"
                  style={{ whiteSpace: 'pre-line', opacity: Number(stage) <= set.stage ? undefined : UNUSED_OPACITY }}
                >
                  <b>{translate('optimizer.fairyGear.tier', { stage, points })}</b>
                  {`\n${effect}`}
                </Text>
              ))}
            </Stack>
          </Card>
        );
      })}
    </AutoGrid>
  );
}
