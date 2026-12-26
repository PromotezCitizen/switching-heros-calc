import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Center,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { formatLog } from '@/calc/gameNumber';
import { multiplierPercentLog } from '@/calc/sources/masteryRuneBuff/buff';
import { useStatTables } from '@/data/statTables';
import {
  commonLevelText,
  minAlchemyLevelFor,
  partEffects,
  readSlotLevel,
  setSteps,
  setTotalLogs,
  slotCosts,
  type PartEffect,
} from '@/reference/dimensionStone';
import { useCalcStore } from '@/store/useCalcStore';

const DS = CONSTS.dimensionStone;
const TABLES = ['AlchemySlot'] as const;
const levelKey = (part: string) => DS.LEVEL_KEY_PREFIX + part;
const LEVEL_INPUT_WIDTH = 130;
const TABLE_MIN_WIDTH = 560;
/** 칸 옵션 배치: 폰 1줄, 중간 2줄, 넓으면 5줄 (10칸이 두 줄) */
const PART_GRID_COLUMNS = { base: 1, sm: 2, lg: 5 };

type Costs = ReturnType<typeof slotCosts>;
type Effects = Record<string, PartEffect>;

/** 곱한 배율 log → 게임 표기 % 글 (효과 없으면 0) */
function percentText(multiplierLog: number | undefined): string {
  return multiplierLog ? formatLog(multiplierPercentLog(multiplierLog)) : '0';
}

/**
 * 차원의 돌 탭: 아티팩트 10칸 공통 레벨 하나로 지금 세트 효과 (공격력, 체력), 다음 세트 단계에 몇 등급 돌이 필요한지와
 * 그 단계에 붙는 값, 칸마다 옵션을 보여 준다. 저장소에는 칸마다 레벨이 있고 (불러오기가 채움, 얼티밋 계산도 씀),
 * 여기서 바꾸면 10칸이 같은 레벨이 된다
 */
export default function DimensionStonePage() {
  const { t: translate } = useTranslation();
  const tables = useStatTables(TABLES);
  const costs = useMemo(() => (tables.status === 'ready' ? slotCosts(tables.data) : null), [tables]);
  const effects = useMemo(() => (tables.status === 'ready' ? partEffects(tables.data) : null), [tables]);
  const levelText = useCalcStore((state) => commonLevelText(DS.PARTS.map((part) => state.values[levelKey(part)])));
  const level = readSlotLevel(levelText);

  if (tables.status === 'failed') return <Alert color="red">{translate('dimStone.loadFailed')}</Alert>;
  if (!costs || !effects)
    return (
      // 불러오는 동안 화면 한가운데에
      <Center pos="fixed" inset={0} style={{ pointerEvents: 'none' }}>
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">{translate('dimStone.loading')}</Text>
        </Group>
      </Center>
    );

  return (
    <Stack mt="md" gap="lg">
      <Title order={3}>{translate('dimStone.title')}</Title>
      <LevelInput text={levelText} invalid={levelText !== '' && level === null} />
      <SetSection costs={costs} level={level} />
      {level !== null && <PartTable effects={effects} level={level} />}
    </Stack>
  );
}

/** 세트 단계 결과: 지금 단계, 다음 STEPS_AHEAD 단계마다 붙는 값, 필요한 파편과 돌 */
function SetSection({ costs, level }: { costs: Costs; level: number | null }) {
  const { t: translate } = useTranslation();
  const result = level === null ? null : setSteps(costs, level);
  const setTotals = result ? setTotalLogs(costs, result.setLevel) : {};
  return (
    <Stack gap={4}>
      <Title order={4}>{translate('dimStone.setTitle')}</Title>
      {!result ? (
        <Text size="sm">{translate('dimStone.setNeedsInput')}</Text>
      ) : (
        <>
          <Text size="sm" fw={700}>
            {translate('dimStone.setNow', { set: result.setLevel, min: level })}
          </Text>
          <Text size="sm">
            {translate('dimStone.setTotal', {
              atk: percentText(setTotals[DS.SHOWN_SET_STAT]),
              hp: percentText(setTotals[DS.SET_HP_STAT]),
            })}
          </Text>
          <Table.ScrollContainer minWidth={TABLE_MIN_WIDTH}>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{translate('dimStone.setTarget')}</Table.Th>
                  <Table.Th>{translate('dimStone.setGain')}</Table.Th>
                  <Table.Th>{translate('dimStone.setStone')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {result.steps.map((step) => (
                  <Table.Tr key={step.target}>
                    <Table.Td>
                      {Number.isNaN(step.slotLevel)
                        ? translate('dimStone.beyondMax')
                        : translate('dimStone.setStep', { set: step.target, level: step.slotLevel })}
                    </Table.Td>
                    <Table.Td>
                      {step.stat
                        ? translate('dimStone.gain', {
                            stat: translate(`dimStone.stats.${step.stat}`, { defaultValue: step.stat }),
                            percent: (step.percent ?? 0).toLocaleString('ko-KR'),
                          })
                        : '-'}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" fw={700}>
                        {step.grade === null
                          ? translate('dimStone.noStone')
                          : translate('dimStone.stoneGradeWithLevel', {
                              grade: step.grade,
                              level: minAlchemyLevelFor(step.grade).toLocaleString('ko-KR'),
                            })}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </>
      )}
    </Stack>
  );
}

/** 10칸 공통 레벨 입력 */
function LevelInput({ text, invalid }: { text: string; invalid: boolean }) {
  const { t: translate } = useTranslation();
  const setValues = useCalcStore((state) => state.setValues);
  return (
    <TextInput
      size="xs"
      label={translate('dimStone.levelColumn')}
      description={translate('dimStone.levelHelp')}
      styles={{ input: { width: LEVEL_INPUT_WIDTH } }}
      value={text}
      onChange={(event) => {
        const next = event.currentTarget.value;
        setValues(Object.fromEntries(DS.PARTS.map((part) => [levelKey(part), next])));
      }}
      error={invalid ? translate('dimStone.badLevel') : undefined}
    />
  );
}

/** 칸 하나: 이름과 그 레벨의 칸 옵션 */
function PartCard({ part, effect, level }: { part: string; effect: PartEffect | undefined; level: number }) {
  const { t: translate } = useTranslation();
  return (
    <Paper withBorder p="xs">
      <Text size="sm" fw={700}>
        {translate(`dimStone.parts.${part}`)}
      </Text>
      {effect && (
        <Text size="xs" mt={4}>
          {translate('dimStone.gain', {
            stat: translate(`dimStone.stats.${effect.stat}`, { defaultValue: effect.stat }),
            percent: percentText(effect.prefixLog[level]),
          })}
        </Text>
      )}
    </Paper>
  );
}

/** 10칸 옵션. 화면이 넓으면 칸을 좌우로 나란히 */
function PartTable({ effects, level }: { effects: Effects; level: number }) {
  const { t: translate } = useTranslation();
  return (
    <Stack gap={4}>
      <Title order={4}>{translate('dimStone.partTitle')}</Title>
      <SimpleGrid cols={PART_GRID_COLUMNS} spacing="xs">
        {DS.PARTS.map((part) => (
          <PartCard key={part} part={part} effect={effects[part]} level={level} />
        ))}
      </SimpleGrid>
    </Stack>
  );
}
