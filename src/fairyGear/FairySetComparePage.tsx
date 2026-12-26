import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Accordion,
  Alert,
  Button,
  Center,
  Group,
  Loader,
  NumberInput,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useShallow } from 'zustand/react/shallow';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { CONSTS } from '@/CONSTS';
import { formatLog } from '@/calc/gameNumber';
import { calcValuesOf } from '@/calc/storeKeys';
import type { CalcValues } from '@/calc/types';
import AutoGrid from '@/components/AutoGrid';
import ChoiceChips from '@/components/ChoiceChips';
import { useStatTables } from '@/data/statTables';
import { criticalStatsOf } from '@/fairyGear/criticalStats';
import { fairyLayoutSets, type FairyCounts } from '@/fairyGear/fairySetCompare';
import { fairySetText } from '@/fairyGear/fairySetTexts';
import { autoSwapOn, damageInputsOf } from '@/masteryOptimizer/optimizerInputs';
import { OPTIMIZER_TABLES } from '@/masteryOptimizer/optimizerTables';
import { useCalcStore } from '@/store/useCalcStore';
import { useUiValue } from '@/store/useUiStore';

const SIM = CONSTS.badgeSim;
const { ATTRIBUTES, GEARS_PER_ATTRIBUTE, SLOT_COUNT } = CONSTS.fairyGear;
const { UNUSED_OPACITY } = CONSTS.heroWeaponCardPet.ui;
const STATE_KEY = 'fairySetCompare';
/** 속성별 개수 칸: 한 줄에 3개씩 (배지 시뮬레이션과 같다), 칸 사이 간격 (px) */
const INPUTS_PER_ROW = 3;
const INPUT_GAP = 6;
const INPUT_GRID_WIDTH = SIM.COUNT_INPUT_WIDTH * INPUTS_PER_ROW + INPUT_GAP * (INPUTS_PER_ROW - 1);
/** 값이 갈리는 대상: 땅 세트의 일반 몬스터 데미지는 일반 몬스터에게만 붙는다 */
const UNITS = ['boss', 'normal'] as const;
/** 계정 값 (치명타, 체력 조건 효과) 을 읽을 때 쓰는 대상 */
const UNIT_TARGETS = { boss: 'stageBoss', normal: 'stage' } as const;
/** 배치 카드 안의 접는 칸: 배지 시뮬레이션과 같다 */
const COMPACT_ACCORDION_STYLES = {
  control: { paddingInline: SIM.EFFECTS_PADDING, minHeight: 0 },
  label: { paddingBlock: SIM.EFFECTS_LABEL_PADDING, fontSize: 'var(--mantine-font-size-sm)' },
  content: { padding: SIM.EFFECTS_PADDING },
} as const;

interface Layout {
  name: string;
  counts: FairyCounts;
}
interface CompareState {
  unit: (typeof UNITS)[number];
  layouts: Layout[];
}

const DEFAULT_STATE: CompareState = {
  unit: UNITS[0],
  layouts: [
    { name: '5/5', counts: { Fire: 5, Dark: 5 } },
    { name: '5/3/2', counts: { Fire: 5, Earth: 3, Water: 2 } },
    { name: '2/2/2/2/2', counts: { Fire: 2, Water: 2, Earth: 2, Grass: 2, Dark: 2 } },
  ],
};

/** 저장 글 → 화면 상태 (없거나 깨졌으면 기본) */
function readState(text: string | undefined): CompareState {
  if (!text) return DEFAULT_STATE;
  try {
    const saved = JSON.parse(text) as Partial<CompareState>;
    return {
      unit: UNITS.find((unit) => unit === saved.unit) ?? DEFAULT_STATE.unit,
      layouts: Array.isArray(saved.layouts) && saved.layouts.length > 0 ? saved.layouts : DEFAULT_STATE.layouts,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

/** 가호 세트 비교 페이지: 가호 10칸을 속성별로 나눈 배치 여러 개의 배율을 나란히 비교한다. 화면 상태는 이 기기에 기억 */
export default function FairySetComparePage() {
  const { t: translate } = useTranslation();
  const tables = useStatTables(OPTIMIZER_TABLES);
  const [stateText, setStateText] = useUiValue(STATE_KEY);
  const state = useMemo(() => readState(stateText), [stateText]);
  const update = (next: Partial<CompareState>) => setStateText(JSON.stringify({ ...state, ...next }));
  const updateLayout = (index: number, layout: Layout) =>
    update({ layouts: state.layouts.map((current, at) => (at === index ? layout : current)) });
  const calcValues = useCalcStore(
    useShallow((store): CalcValues => ({
      ...calcValuesOf(store.values),
      [ACCOUNT_KEYS.vipLevel]: store.values[ACCOUNT_KEYS.vipLevel] ?? '',
    })),
  );
  const autoSwap = useCalcStore((store) => autoSwapOn(store.values));
  const critical = useMemo(
    () =>
      tables.status === 'ready'
        ? criticalStatsOf(calcValues, tables.data, UNIT_TARGETS[state.unit], damageInputsOf(autoSwap))
        : null,
    [tables, calcValues, state.unit, autoSwap],
  );

  if (tables.status === 'failed') return <Alert color="red">{translate('optimizer.loadFailed')}</Alert>;
  if (tables.status !== 'ready' || !critical)
    return (
      <Center pos="fixed" inset={0} style={{ pointerEvents: 'none' }}>
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">{translate('optimizer.loading')}</Text>
        </Group>
      </Center>
    );

  const results = state.layouts.map((layout) => {
    const sets = fairyLayoutSets(tables.data, layout.counts, state.unit, critical);
    return { sets, log: sets.reduce((sum, set) => sum + set.log, 0) };
  });
  const attributeName = (attribute: string) => translate(`optimizer.fairyGear.attributes.${attribute}`);
  /** 첫 배치와의 차이 (배지 시뮬레이션과 같은 글) */
  const versusText = (diffLog: number) =>
    Math.abs(diffLog) < SIM.SAME_LOG_TOLERANCE
      ? translate('badgeSim.versusSame')
      : diffLog > 0
        ? translate('badgeSim.versusHigher', { ratio: formatLog(diffLog) })
        : translate('badgeSim.versusLower', { ratio: formatLog(-diffLog) });

  return (
    <Stack mt="md" gap="lg">
      <Stack gap={4}>
        <Title order={3}>{translate('optimizer.fairyGear.compare.title')}</Title>
        <Text size="sm" style={{ whiteSpace: 'pre-line' }}>
          {translate('optimizer.fairyGear.compare.help')}
        </Text>
      </Stack>

      <Stack gap="xs">
        <Title order={4}>{translate('badgeSim.conditionTitle')}</Title>
        <ChoiceChips
          plain
          label={translate('optimizer.fairyGear.compare.unit')}
          value={state.unit}
          options={UNITS.map((value) => ({ value, label: translate(`optimizer.fairyGear.compare.units.${value}`) }))}
          onChange={(value) => update({ unit: UNITS.find((unit) => unit === value) ?? state.unit })}
        />
      </Stack>

      <Stack gap="xs">
        <Title order={4}>{translate('badgeSim.layoutTitle')}</Title>
        <AutoGrid minItemWidth={SIM.LAYOUT_CARD_MIN_WIDTH}>
          {state.layouts.map((layout, index) => {
            const total = ATTRIBUTES.reduce((sum, attribute) => sum + (layout.counts[attribute] ?? 0), 0);
            return (
              <Paper key={index} withBorder p="xs">
                <Stack gap="xs">
                  <Group gap="xs" align="flex-end" justify="space-between">
                    <TextInput
                      size="xs"
                      w={SIM.NAME_INPUT_WIDTH}
                      label={translate('badgeSim.layoutName', { index: index + 1 })}
                      value={layout.name}
                      onChange={(event) => updateLayout(index, { ...layout, name: event.currentTarget.value })}
                    />
                    {state.layouts.length > 1 && (
                      <Button
                        size="compact-xs"
                        variant="default"
                        onClick={() => update({ layouts: state.layouts.filter((_, at) => at !== index) })}
                      >
                        {translate('badgeSim.removeLayout')}
                      </Button>
                    )}
                  </Group>
                  <SimpleGrid cols={INPUTS_PER_ROW} spacing={INPUT_GAP} verticalSpacing="xs" w={INPUT_GRID_WIDTH}>
                    {ATTRIBUTES.map((attribute) => (
                      <NumberInput
                        key={attribute}
                        size="xs"
                        w={SIM.COUNT_INPUT_WIDTH}
                        label={attributeName(attribute)}
                        min={0}
                        max={GEARS_PER_ATTRIBUTE}
                        allowNegative={false}
                        allowDecimal={false}
                        hideControls
                        value={layout.counts[attribute] ?? 0}
                        onChange={(value) =>
                          updateLayout(index, {
                            ...layout,
                            counts: { ...layout.counts, [attribute]: Number(value) || 0 },
                          })
                        }
                      />
                    ))}
                  </SimpleGrid>
                  <Text size="sm" c={total > SLOT_COUNT ? 'red' : undefined}>
                    {translate(`optimizer.fairyGear.compare.${total > SLOT_COUNT ? 'totalOver' : 'total'}`, {
                      total,
                      max: SLOT_COUNT,
                    })}
                  </Text>
                  {/* 끼운 속성마다 단계별 효과 (접어 둠). 안 열린 단계는 흐리게 */}
                  <Accordion variant="contained" styles={COMPACT_ACCORDION_STYLES}>
                    <Accordion.Item value="effects">
                      <Accordion.Control>{translate('optimizer.fairyGear.setTitle')}</Accordion.Control>
                      <Accordion.Panel>
                        <Stack gap="xs">
                          {results[index].sets
                            .filter((set) => set.count > 0)
                            .map((set) => {
                              const text = fairySetText(attributeName(set.attribute));
                              return (
                                <Stack key={set.attribute} gap={2}>
                                  <Text size="sm" fw={600}>
                                    {text?.title ?? attributeName(set.attribute)}
                                  </Text>
                                  {text?.rows.map(([stage, points, effect]) => (
                                    <Text
                                      key={stage}
                                      size="xs"
                                      pl="sm"
                                      style={{
                                        whiteSpace: 'pre-line',
                                        opacity: Number(stage) <= set.stage ? undefined : UNUSED_OPACITY,
                                      }}
                                    >
                                      {`${translate('optimizer.fairyGear.tier', { stage, points })}\n${effect}`}
                                    </Text>
                                  ))}
                                </Stack>
                              );
                            })}
                        </Stack>
                      </Accordion.Panel>
                    </Accordion.Item>
                  </Accordion>
                </Stack>
              </Paper>
            );
          })}
        </AutoGrid>
        <Group>
          {state.layouts.length < SIM.MAX_LAYOUTS && (
            <Button
              size="xs"
              variant="default"
              onClick={() =>
                update({
                  layouts: [
                    ...state.layouts,
                    { name: translate('badgeSim.newLayoutName', { index: state.layouts.length + 1 }), counts: {} },
                  ],
                })
              }
            >
              {translate('badgeSim.addLayout')}
            </Button>
          )}
          <Button size="xs" variant="default" onClick={() => setStateText('')}>
            {translate('badgeSim.reset')}
          </Button>
        </Group>
      </Stack>

      <Stack gap="xs">
        <Title order={4}>{translate('badgeSim.resultTitle')}</Title>
        <Table.ScrollContainer minWidth={SIM.TABLE_MIN_WIDTH}>
          <Table verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{translate('optimizer.fairyGear.compare.set')}</Table.Th>
                {state.layouts.map((layout, index) => (
                  <Table.Th key={index}>
                    {layout.name || translate('badgeSim.newLayoutName', { index: index + 1 })}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {ATTRIBUTES.map((attribute, at) => (
                <Table.Tr key={attribute}>
                  <Table.Td>{attributeName(attribute)}</Table.Td>
                  {results.map(({ sets }, index) => (
                    <Table.Td key={index}>
                      {sets[at].count > 0
                        ? translate('optimizer.fairyGear.compare.cell', {
                            stage: sets[at].stage,
                            ratio: formatLog(sets[at].log),
                          })
                        : '-'}
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
              <Table.Tr>
                <Table.Td fw={700}>{translate('optimizer.fairyGear.compare.combined')}</Table.Td>
                {results.map(({ log }, index) => (
                  <Table.Td key={index}>
                    <Text size="sm" fw={700}>{`×${formatLog(log)}`}</Text>
                    {index > 0 && <Text size="xs">{versusText(log - results[0].log)}</Text>}
                  </Table.Td>
                ))}
              </Table.Tr>
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Stack>
    </Stack>
  );
}
