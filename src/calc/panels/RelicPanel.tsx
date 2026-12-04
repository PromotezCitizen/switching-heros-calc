import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Card, Group, Image, List, Stack, Text, TextInput } from '@mantine/core';
import AutoGrid from '@/components/AutoGrid';
import ChoiceChips from '@/components/ChoiceChips';
import LazySelect from '@/components/LazySelect';
import SectionTitle from '@/components/SectionTitle';
import { CONSTS } from '@/CONSTS';
import {
  RELIC_MAX_GRADE_FIELD,
  DUNGEON_LINKS,
  RELIC_TAB_LINK_FIELDS,
  lowerGradeRelicFill,
  relicBlessingFromStates,
  relicGradeAllowed,
  relicGrades,
  relicLevelFieldId,
  relicLinkFieldId,
  relicStates,
  usedRelicLinkFields,
  type RelicState,
} from '@/calc/sources/trainingRelic/relic';
import { amountText, lineText } from '@/calc/statText';
import { CALC_KEY_PREFIX } from '@/calc/storeKeys';
import { useCalcStore } from '@/store/useCalcStore';
import type { TabPanelProps } from '@/calc/types';

const { UNOWNED_OPACITY, OWNED_OPACITY, ICON_SIZE, MAX_GRADE_SELECT_WIDTH } = CONSTS.trainingRelic.relic;
/** 한 줄의 글을 고르기 칸 아래쪽에 맞추는 아래 여백 (px) */
const ROW_TEXT_PADDING_BOTTOM = 6;
const MIN_LEVEL = CONSTS.emptyInput.LEVEL;
const { CARD_MIN_WIDTH } = CONSTS.display;

function relicIconPath(iconIndex: string): string {
  return `${import.meta.env.BASE_URL}icons/Atlas_relic/item_relic_${iconIndex}.png`;
}

/** 유물: 최대 등급, 유물의 축복, 등급별 유물 레벨, 연동 수치 칸 */
export default function RelicPanel({ values, setValue, tables, descriptions }: TabPanelProps) {
  const { t: translate } = useTranslation();
  /* 보고 있는 등급 (화면 전용, 저장 안 함) */
  const [shownGrade, setShownGrade] = useState<string | null>(null);
  const setStoreValues = useCalcStore((state) => state.setValues);
  const grades = relicGrades(tables);
  const maxGrade = values[RELIC_MAX_GRADE_FIELD] ?? '';
  const visibleGrade = shownGrade && relicGradeAllowed(grades, shownGrade, maxGrade) ? shownGrade : null;
  const states = relicStates(values, tables);
  /* 뽑은 유물 = 레벨 1 이상 (최대 등급 이하 유물만 센다) */
  const ownedCount = states.filter((state) => state.level).length;
  const usedLinks = usedRelicLinkFields(states);
  const blessing = relicBlessingFromStates(states, tables);

  /* 보유 유물을 위에, 미보유를 아래에 (등급 안에서는 표 순서) */
  const shownStates = visibleGrade ? states.filter((state) => state.row.grade === visibleGrade) : [];
  const sortedStates = [...shownStates.filter((state) => state.level), ...shownStates.filter((state) => !state.level)];

  /** 최대 등급과 낮은 등급 유물 채우기를 저장소에 한 번에 넣는다 (유물마다 따로 넣으면 수백 번 저장) */
  function changeMaxGrade(grade: string) {
    const changes = { [RELIC_MAX_GRADE_FIELD]: grade, ...lowerGradeRelicFill(values, tables, grade) };
    setStoreValues(
      Object.fromEntries(Object.entries(changes).map(([fieldId, text]) => [CALC_KEY_PREFIX + fieldId, text])),
    );
  }

  /* 유물 효과 = 기본 값 + 강화 값 × 레벨. 미보유 (레벨 0) 는 강화 부분만 0 이라 기본 값이 문구에 나온다 (계산에는 효과 없음: state.value 는 0) */
  function effectText({ row, level, value }: RelicState): string {
    return lineText(descriptions, { source: '', stat: row.statType, value: level ? value : Number(row.baseVal) });
  }

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <List size="sm" spacing={2}>
          {(translate('calc.relic.maxGradeHelp', { returnObjects: true }) as unknown as string[]).map((line) => (
            <List.Item key={line}>{line}</List.Item>
          ))}
        </List>
        {/* 최고 등급, 뽑은 개수, 유물의 축복을 한 줄에 (좁으면 다음 줄로) */}
        <Group gap="lg" align="flex-end">
          <Box w={MAX_GRADE_SELECT_WIDTH}>
            <ChoiceChips
              label={translate('calc.relic.maxGradeLabel')}
              value={maxGrade}
              onChange={changeMaxGrade}
              options={[
                { value: '', label: translate('calc.relic.none') },
                ...grades.map((grade) => ({ value: grade, label: grade })),
              ]}
            />
          </Box>
          <Text size="sm" pb={ROW_TEXT_PADDING_BOTTOM}>
            {translate('calc.relic.countLine', { owned: ownedCount, max: states.length })}
          </Text>
          <Text size="sm" pb={ROW_TEXT_PADDING_BOTTOM}>
            {translate('calc.relic.blessingLine', { value: amountText(blessing) })}
          </Text>
        </Group>
      </Stack>

      <Stack gap="xs">
        <SectionTitle>{translate('calc.relic.levelsTitle')}</SectionTitle>
        <List size="sm" spacing={2}>
          {(translate('calc.relic.levelsHelp', { returnObjects: true }) as unknown as string[]).map((line) => (
            <List.Item key={line}>{line}</List.Item>
          ))}
        </List>
        {/* 등급 고르기 (최고 등급 칸과 같은 드롭다운) 와 그 등급 개수를 한 줄에 */}
        <Group gap="lg" align="flex-end">
          <LazySelect
            w={MAX_GRADE_SELECT_WIDTH}
            label={translate('calc.relic.gradesLabel')}
            data={[
              { value: '', label: translate('calc.relic.none') },
              ...[...grades]
                .reverse()
                .filter((grade) => relicGradeAllowed(grades, grade, maxGrade))
                .map((grade) => ({ value: grade, label: grade })),
            ]}
            value={visibleGrade ?? ''}
            onChange={(next) => setShownGrade(next || null)}
          />
          {visibleGrade && (
            <Text size="sm" pb={ROW_TEXT_PADDING_BOTTOM}>
              {translate('calc.relic.gradeCount', {
                grade: visibleGrade,
                owned: shownStates.filter((state) => state.level).length,
                max: shownStates.length,
              })}
            </Text>
          )}
        </Group>
        {visibleGrade ? (
          <AutoGrid minItemWidth={CARD_MIN_WIDTH.small}>
            {sortedStates.map((state) => {
              const { row } = state;
              const name = translate(`calc.relic.names.${row.relicId}`);
              const fieldId = relicLevelFieldId(row.relicId);
              return (
                <Card
                  key={row.relicId}
                  withBorder
                  padding="xs"
                  style={{ opacity: state.level ? OWNED_OPACITY : UNOWNED_OPACITY }}
                >
                  <Stack gap="xs" align="center">
                    <Image
                      src={relicIconPath(row.iconIdx)}
                      alt=""
                      w={ICON_SIZE}
                      h={ICON_SIZE}
                      onError={(event) => {
                        event.currentTarget.style.visibility = 'hidden';
                      }}
                    />
                    <Text size="sm" fw={600} ta="center">
                      {name}
                    </Text>
                    <Group gap="xs" wrap="nowrap">
                      <TextInput
                        type="number"
                        inputMode="numeric"
                        min={MIN_LEVEL}
                        max={row.maxLv}
                        aria-label={translate('calc.relic.levelAria', { name })}
                        value={values[fieldId] ?? ''}
                        onChange={(event) => setValue(fieldId, event.currentTarget.value)}
                      />
                      <Text size="sm">/ {row.maxLv}</Text>
                    </Group>
                    <Text size="xs" ta="center">
                      {effectText(state)}
                    </Text>
                  </Stack>
                </Card>
              );
            })}
          </AutoGrid>
        ) : null}
      </Stack>

      <Stack gap="xs">
        <SectionTitle>{translate('calc.relic.linksTitle')}</SectionTitle>
        <List size="sm" spacing={2}>
          {(translate('calc.relic.linksHelp', { returnObjects: true }) as unknown as string[]).map((line) => (
            <List.Item key={line}>{line}</List.Item>
          ))}
        </List>
        {/* 라벨이 길어 (예: "SSR 등급 이상 몬스터 카드 수") 한 줄에 하나씩 위아래로 */}
        <Stack gap="xs">
          {RELIC_TAB_LINK_FIELDS.filter((field) => usedLinks.has(field) && !DUNGEON_LINKS.includes(field)).map(
            (field) => {
              const fieldId = relicLinkFieldId(field);
              return (
                <TextInput
                  key={field}
                  type="number"
                  inputMode="numeric"
                  min={MIN_LEVEL}
                  label={translate(`calc.relic.links.${field}`)}
                  value={values[fieldId] ?? ''}
                  onChange={(event) => setValue(fieldId, event.currentTarget.value)}
                />
              );
            },
          )}
        </Stack>
        {![...usedLinks].some((field) => !(DUNGEON_LINKS as readonly string[]).includes(field)) && (
          <Text size="sm">{translate('calc.relic.noLinks')}</Text>
        )}
      </Stack>
    </Stack>
  );
}
