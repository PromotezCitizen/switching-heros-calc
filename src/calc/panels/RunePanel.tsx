import { useTranslation } from 'react-i18next';
import type { RawTable } from '@/data/statTables';
import { Box, Card, Group, Image, List, NumberInput, SimpleGrid, Stack, Text } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { CONSTS } from '@/CONSTS';
import SectionTitle from '@/components/SectionTitle';
import { formatLog } from '@/calc/gameNumber';
import {
  attributeRunes,
  runeFieldKey,
  runeLabField,
  runeLabMaxLevel,
  runeLabReward,
  runeLabUnlocked,
  runeLevel,
  runeLevelLimit,
  runeValue,
  type AttributeRune,
} from '@/calc/sources/masteryRuneBuff/rune';
import { statLabel, type StatDescriptions } from '@/calc/statText';
import type { CalcValues, TabPanelProps } from '@/calc/types';

const { CORE_RUNE_KEY, CORE_RUNE_ICON, RUNE_ICON_PREFIX, RUNE_ICON_SLOT_OFFSET, MIN_LEVEL, PANEL, LAB } =
  CONSTS.masteryRuneBuff;
const { RUNE_CARD_WIDTH, RUNE_CARD_HEIGHT, RUNE_HEX_RADIUS, RUNE_GRID_COLUMNS } = PANEL;
const { RUNE_STONE_LEVEL_FIELD, RUNE_STONE_DEFAULT_LEVEL, RUNE_STONE_MAX_LEVEL } = CONSTS.masteryRuneBuff;
/** 육각형 꼭짓점 6개: 맨 위에서 시작해 시계 방향 (60° 간격) */
const HEX_START_DEGREES = -90;
const HEX_STEP_DEGREES = 60;
const DEGREES_TO_RADIANS = Math.PI / 180;
/** 가로로 이웃한 카드 사이 빈칸 (좌우 꼭짓점 x = 반지름 × cos 30°) */
const HEX_COLUMN_X = RUNE_HEX_RADIUS * Math.cos(30 * DEGREES_TO_RADIANS);
const CARD_GAP = HEX_COLUMN_X - RUNE_CARD_WIDTH;
/** 세로 반지름: 위아래로 이웃한 카드 사이 빈칸도 가로 빈칸과 같게 (정육각형이면 위아래 빈칸이 카드 높이보다 커서 비어 보인다) */
const HEX_RADIUS_Y = RUNE_CARD_HEIGHT + CARD_GAP;
/** 육각형 배치에 필요한 폭 · 높이 */
const HEX_WIDTH = 2 * HEX_COLUMN_X + RUNE_CARD_WIDTH;
const HEX_HEIGHT = 2 * HEX_RADIUS_Y + RUNE_CARD_HEIGHT;

/** 룬 아이콘: 속성 룬 슬롯 0~5 = ICON_rune1~6, 코어 = ICON_center_rune */
function runeIconPath(rune: AttributeRune): string {
  const name =
    rune.key === CORE_RUNE_KEY ? CORE_RUNE_ICON : RUNE_ICON_PREFIX + (Number(rune.key) + RUNE_ICON_SLOT_OFFSET);
  return `${import.meta.env.BASE_URL}icons/Atlas_AttributeRune/${name}.png`;
}

interface RuneCardProps {
  rune: AttributeRune;
  values: CalcValues;
  setValue: TabPanelProps['setValue'];
  descriptions: StatDescriptions;
}

/** 룬 카드 하나: 아이콘 · 이름 · 효과 이름, 레벨 칸 / 최대, 그 레벨의 누적 효과 */
function RuneCard({ rune, values, setValue, descriptions }: RuneCardProps) {
  const { t: translate } = useTranslation();
  const name = translate(`calc.rune.names.${rune.key}`, { defaultValue: rune.key });
  const value = runeValue(rune, runeLevel(values, rune));
  const fieldKey = runeFieldKey(rune);
  return (
    <Card withBorder padding="xs" h="100%">
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <Image src={runeIconPath(rune)} w={PANEL.ICON_SIZE} h={PANEL.ICON_SIZE} alt="" />
        <Stack gap={0}>
          <Text fw={600} size="sm">
            {name}
          </Text>
          <Text size="xs">
            {descriptions[rune.stat] !== undefined ? statLabel(descriptions, rune.stat) : rune.stat}
          </Text>
        </Stack>
      </Group>
      <Group gap="xs" mt="xs" wrap="nowrap">
        <NumberInput
          size="xs"
          w={PANEL.LEVEL_INPUT_WIDTH}
          hideControls
          min={MIN_LEVEL}
          max={runeLevelLimit(rune, values)}
          clampBehavior="none"
          allowNegative={false}
          aria-label={translate('calc.rune.levelInput', { name })}
          value={values[fieldKey] ?? ''}
          onChange={(next) => setValue(fieldKey, String(next))}
        />
        <Text size="xs">{translate('calc.rune.maxLevel', { max: runeLevelLimit(rune, values) })}</Text>
      </Group>
      <Text size="xs" mt="xs">
        {value
          ? translate('calc.rune.effect', { value: formatLog(Math.log10(value)) })
          : translate('calc.rune.notLearned')}
      </Text>
    </Card>
  );
}

/** 연구실 안내 줄 (calc.rune.labHow.<키>) */
const LAB_HOW_KEYS = ['combine', 'others'] as const;

interface LabCardProps {
  attribute: string;
  labTable: RawTable | undefined;
  /** 같은 속성 공격력을 주는 속성 룬 (아이콘과 합친 값에 씀) */
  rune: AttributeRune | undefined;
  values: CalcValues;
  setValue: TabPanelProps['setValue'];
  descriptions: StatDescriptions;
}

/** 연구실 카드: 속성 아이콘, 이름, 효과, 레벨 칸 / 최대, 그 레벨 효과, 룬과 합친 값 (게임 누적 능력치 화면 값) */
function LabCard({ attribute, labTable, rune, values, setValue, descriptions }: LabCardProps) {
  const { t: translate } = useTranslation();
  const name = translate('calc.rune.labLevelInput', { attribute: translate(`calc.rune.labAttributes.${attribute}`) });
  const field = runeLabField(attribute);
  const level = Math.floor(Number(values[field]) || MIN_LEVEL);
  const reward = labTable ? runeLabReward(labTable, attribute, level) : null;
  const maxLevel = labTable ? runeLabMaxLevel(labTable, attribute) : 0;
  const stat = rune?.stat ?? '';
  const runePercent = rune ? runeValue(rune, runeLevel(values, rune)) : 0;
  // 룬과 연구실은 따로 곱해진다: (1 + 룬/100) × (1 + 연구실/100) − 1 을 % 로 (log 로 계산해 큰 수도 안전)
  const combinedLog = reward ? Math.log10(1 + runePercent / 100) + Math.log10(1 + reward.value / 100) + 2 : null;
  return (
    <Card withBorder padding="xs" h="100%">
      <Group gap="xs" wrap="nowrap" align="flex-start">
        {rune && <Image src={runeIconPath(rune)} w={PANEL.ICON_SIZE} h={PANEL.ICON_SIZE} alt="" />}
        <Stack gap={0}>
          <Text fw={600} size="sm">
            {name}
          </Text>
          <Text size="xs">{descriptions[stat] !== undefined ? statLabel(descriptions, stat) : stat}</Text>
        </Stack>
      </Group>
      <Group gap="xs" mt="xs" wrap="nowrap">
        <NumberInput
          size="xs"
          w={PANEL.LEVEL_INPUT_WIDTH}
          hideControls
          min={MIN_LEVEL}
          max={maxLevel || undefined}
          allowNegative={false}
          allowDecimal={false}
          aria-label={name}
          value={values[field] ?? ''}
          onChange={(next) => setValue(field, String(next))}
        />
        <Text size="xs">{translate('calc.rune.maxLevel', { max: maxLevel })}</Text>
      </Group>
      <Text size="xs" mt="xs">
        {reward
          ? translate('calc.rune.labEffect', { value: formatLog(Math.log10(reward.value)) })
          : translate('calc.rune.labNoEffect')}
      </Text>
      {combinedLog !== null && (
        <Text size="xs" fw={700}>
          {translate('calc.rune.labCombined', { value: formatLog(combinedLog) })}
        </Text>
      )}
    </Card>
  );
}

/**
 * 룬 탭: 게임 화면처럼 가운데 코어 룬, 둘레 육각형 꼭짓점에 속성 룬 6개 (맨 위부터 시계 방향, 슬롯 순서).
 * 영역이 육각형 폭보다 좁으면 코어를 맨 앞에 둔 2열 · 1열 격자. 카드 아래 = 그 레벨의 누적 값
 */
export default function RunePanel({ values, setValue, tables, descriptions }: TabPanelProps) {
  const { t: translate } = useTranslation();
  const { ref, width } = useElementSize();
  const labUnlocked = runeLabUnlocked(values, tables);
  const runeTable = tables.AttributeRune;
  if (!runeTable) return null;
  const runes = attributeRunes(runeTable);
  const core = runes.find((rune) => rune.key === CORE_RUNE_KEY);
  const around = runes.filter((rune) => rune.key !== CORE_RUNE_KEY);
  const hexagon = width >= HEX_WIDTH;
  const card = (rune: AttributeRune) => (
    <RuneCard key={rune.key} rune={rune} values={values} setValue={setValue} descriptions={descriptions} />
  );

  return (
    <Stack gap="xs">
      <SectionTitle>{translate('calc.rune.levelsTitle')}</SectionTitle>
      <List size="sm" spacing={2}>
        {(translate('calc.rune.hint', { returnObjects: true }) as unknown as string[]).map((line) => (
          <List.Item key={line}>{line}</List.Item>
        ))}
      </List>
      <Box ref={ref}>
        {hexagon ? (
          <Box pos="relative" w={HEX_WIDTH} h={HEX_HEIGHT} mx="auto">
            {[
              ...(core ? [{ rune: core, x: 0, y: 0 }] : []),
              ...around.map((rune, index) => {
                const angle = (HEX_START_DEGREES + HEX_STEP_DEGREES * index) * DEGREES_TO_RADIANS;
                return { rune, x: RUNE_HEX_RADIUS * Math.cos(angle), y: HEX_RADIUS_Y * Math.sin(angle) };
              }),
            ].map(({ rune, x, y }) => (
              <Box
                key={rune.key}
                pos="absolute"
                w={RUNE_CARD_WIDTH}
                h={RUNE_CARD_HEIGHT}
                left={HEX_WIDTH / 2 + x - RUNE_CARD_WIDTH / 2}
                top={HEX_HEIGHT / 2 + y - RUNE_CARD_HEIGHT / 2}
              >
                {card(rune)}
              </Box>
            ))}
          </Box>
        ) : (
          <SimpleGrid type="container" cols={RUNE_GRID_COLUMNS} spacing="sm">
            {[...(core ? [core] : []), ...around].map(card)}
          </SimpleGrid>
        )}
      </Box>

      {/* 속성 룬 연구소: 열렸으면 입력, 안 열렸으면 언제 열리는지 (속성 룬 6개 모두 최대 레벨) */}
      <SectionTitle>{translate('calc.rune.labTitle')}</SectionTitle>
      {labUnlocked ? (
        <>
          <List size="sm" spacing={2}>
            {(translate('calc.rune.labHint', { returnObjects: true }) as unknown as string[]).map((line) => (
              <List.Item key={line}>{line}</List.Item>
            ))}
          </List>
          <Stack gap={2}>
            <Text size="sm" fw={600}>
              {translate('calc.rune.labHowTitle')}
            </Text>
            <List size="sm" spacing={2}>
              {LAB_HOW_KEYS.map((key) => (
                <List.Item key={key}>{translate(`calc.rune.labHow.${key}`)}</List.Item>
              ))}
            </List>
          </Stack>
          {/* 미지의 비석 레벨: 얼티밋 3개 (교체, 전용, 직업 스킬 데미지) 가 쓰는 값 */}
          <Group gap="xs" align="center">
            <Text size="sm" fw={600}>
              {translate('calc.rune.stoneLabel')}
            </Text>
            <NumberInput
              size="xs"
              w={PANEL.LEVEL_INPUT_WIDTH}
              hideControls
              min={RUNE_STONE_DEFAULT_LEVEL}
              max={RUNE_STONE_MAX_LEVEL}
              allowNegative={false}
              allowDecimal={false}
              aria-label={translate('calc.rune.stoneLabel')}
              value={values[RUNE_STONE_LEVEL_FIELD] ?? ''}
              onChange={(next) => setValue(RUNE_STONE_LEVEL_FIELD, String(next))}
            />
            <Text size="xs">{translate('calc.rune.stoneHelp', { max: RUNE_STONE_MAX_LEVEL })}</Text>
          </Group>
          <SimpleGrid type="container" cols={PANEL.LAB_GRID_COLUMNS} spacing="sm">
            {LAB.ATTRIBUTES.map((attribute) => (
              <LabCard
                key={attribute}
                attribute={attribute}
                labTable={tables[LAB.TABLE]}
                rune={around.find((rune) => rune.stat === `_per_${attribute}Hero_AttackDamage`)}
                values={values}
                setValue={setValue}
                descriptions={descriptions}
              />
            ))}
          </SimpleGrid>
        </>
      ) : (
        <Text size="sm">{translate('calc.rune.labLocked')}</Text>
      )}
    </Stack>
  );
}
