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
import {
  fairyLayoutSets,
  layoutRank,
  ownedSetPoints,
  rankFairyLayouts,
  type FairyCounts,
} from '@/fairyGear/fairySetCompare';
import FairyRankTable from '@/fairyGear/FairyRankTable';
import { fairySetText } from '@/fairyGear/fairySetTexts';
import { fairyGears } from '@/fairyGear/recommendFairyGear';
import { autoSwapOn, damageInputsOf } from '@/masteryOptimizer/optimizerInputs';
import { OPTIMIZER_TABLES } from '@/masteryOptimizer/optimizerTables';
import { useCalcStore } from '@/store/useCalcStore';
import { useUiValue } from '@/store/useUiStore';
import { valuesForTarget } from '@/usb/saveImport/contentPresets';
import {
  EQUIPPED_FAIRY_GEAR_FIELD,
  OWNED_FAIRY_GEAR_FIELD,
  parseEquippedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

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
/** 가호 기준: 가진 가호 (세트 포인트가 높은 것부터 끼움) / 모두 최고 등급 */
const BASES = ['mine', 'best'] as const;
/** 계정 값 (치명타, 체력 조건 효과) 을 읽을 때 쓰는 대상 */
const UNIT_TARGETS = { boss: 'stageBoss', normal: 'stage' } as const;
/** 지금보다 이 배율 (log10) 아래면 분수로 적는다 */
const FRACTION_BELOW_LOG = -1;
/** 이 배율 (log10) 아래는 게임 단위 (A, B…) 대신 쉼표 숫자로 적는다 */
const PLAIN_NUMBER_LOG = 6;
const RATIO_DECIMALS = 2;
function ratioNumber(log: number): string {
  if (log >= PLAIN_NUMBER_LOG) return formatLog(log);
  const ratio = 10 ** log;
  return ratio.toLocaleString('ko-KR', { maximumFractionDigits: ratio >= 100 ? 0 : RATIO_DECIMALS });
}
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
  basis: (typeof BASES)[number];
  unit: (typeof UNITS)[number];
  layouts: Layout[];
}

const DEFAULT_STATE: CompareState = {
  basis: BASES[0],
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
      basis: BASES.find((basis) => basis === saved.basis) ?? DEFAULT_STATE.basis,
      unit: UNITS.find((unit) => unit === saved.unit) ?? DEFAULT_STATE.unit,
      layouts: Array.isArray(saved.layouts) && saved.layouts.length > 0 ? saved.layouts : DEFAULT_STATE.layouts,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

/** 가호 세트 비교 페이지: 가호 10칸을 속성별로 나눈 배치 여러 개의 배율을 나란히 비교하고, 가진 가호로 만들 수 있는 배치의 순위를 보여 준다. 화면 상태는 이 기기에 기억 */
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
  const hasOwned = !!calcValues[OWNED_FAIRY_GEAR_FIELD];
  /** 가진 가호 정보가 없으면 모두 최고 등급으로만 비교한다 */
  const basis = hasOwned ? state.basis : 'best';
  // 내 가호는 추천 가호와 같게 그 대상의 프리셋 값으로 계산한다
  const usedValues = useMemo(
    () => (basis === 'mine' ? valuesForTarget(calcValues, UNIT_TARGETS[state.unit]) : calcValues),
    [basis, calcValues, state.unit],
  );
  const critical = useMemo(
    () =>
      tables.status === 'ready'
        ? criticalStatsOf(usedValues, tables.data, UNIT_TARGETS[state.unit], damageInputsOf(autoSwap))
        : null,
    [tables, usedValues, state.unit, autoSwap],
  );
  const mine = useMemo(() => {
    if (tables.status !== 'ready' || !critical || basis !== 'mine') return null;
    const gears = fairyGears(tables.data, parseOwnedFairyGear(usedValues[OWNED_FAIRY_GEAR_FIELD] ?? ''));
    const equippedIds = parseEquippedFairyGear(usedValues[EQUIPPED_FAIRY_GEAR_FIELD]);
    const ranking = rankFairyLayouts(tables.data, gears, equippedIds, state.unit, critical);
    return {
      ranking,
      points: ownedSetPoints(gears),
      equippedLog: ranking.find((layout) => layout.equipped)?.log ?? 0,
    };
  }, [tables, critical, basis, usedValues, state.unit]);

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
    const sets = fairyLayoutSets(tables.data, layout.counts, state.unit, critical, mine?.points);
    return { sets, log: sets.reduce((sum, set) => sum + set.log, 0) };
  });
  const attributeName = (attribute: string) => translate(`optimizer.fairyGear.attributes.${attribute}`);
  const totalOf = (layout: Layout) => ATTRIBUTES.reduce((sum, attribute) => sum + (layout.counts[attribute] ?? 0), 0);
  /** 지금 장착의 몇 배인지. 1/10 보다 작으면 분수로 */
  const equippedText = (diffLog: number) =>
    Math.abs(diffLog) < SIM.SAME_LOG_TOLERANCE
      ? translate('optimizer.fairyGear.compare.sameAsEquipped')
      : translate('optimizer.fairyGear.compare.times', {
          ratio: diffLog < FRACTION_BELOW_LOG ? `1/${ratioNumber(-diffLog)}` : ratioNumber(diffLog),
        });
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
          label={translate('optimizer.fairyGear.compare.basis')}
          value={basis}
          disabled={!hasOwned}
          options={BASES.map((value) => ({ value, label: translate(`optimizer.fairyGear.compare.bases.${value}`) }))}
          onChange={(value) => update({ basis: BASES.find((candidate) => candidate === value) ?? state.basis })}
        />
        {!hasOwned && <Text size="sm">{translate('optimizer.fairyGear.noOwned')}</Text>}
        <ChoiceChips
          plain
          label={translate('optimizer.fairyGear.compare.unit')}
          value={state.unit}
          options={UNITS.map((value) => ({ value, label: translate(`optimizer.fairyGear.compare.units.${value}`) }))}
          onChange={(value) => update({ unit: UNITS.find((unit) => unit === value) ?? state.unit })}
        />
      </Stack>

      {mine && (
        <Stack gap="xs">
          <Title order={4}>{translate('optimizer.fairyGear.compare.rankTitle')}</Title>
          <FairyRankTable ranking={mine.ranking} attributeName={attributeName} versusText={equippedText} />
        </Stack>
      )}

      <Stack gap="xs">
        <Title order={4}>{translate('badgeSim.layoutTitle')}</Title>
        <AutoGrid minItemWidth={SIM.LAYOUT_CARD_MIN_WIDTH}>
          {state.layouts.map((layout, index) => {
            const total = totalOf(layout);
            /** 가진 것보다 많이 넣은 속성 */
            const short = mine
              ? ATTRIBUTES.filter((attribute) => (layout.counts[attribute] ?? 0) > mine.points[attribute].length)
              : [];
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
                  {mine && short.length > 0 && (
                    <Text size="sm" c="red">
                      {translate('optimizer.fairyGear.compare.short', {
                        list: short
                          .map((attribute) => `${attributeName(attribute)} ${mine.points[attribute].length}`)
                          .join(', '),
                      })}
                    </Text>
                  )}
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
                    {/* 내 가호: 지금 장착과의 차이와 순위 (칸이 넘친 배치는 순위 없음). 모두 최고 등급: 첫 배치와의 차이 */}
                    {mine ? (
                      <>
                        <Text size="xs">
                          {Math.abs(log - mine.equippedLog) < SIM.SAME_LOG_TOLERANCE
                            ? equippedText(0)
                            : translate('optimizer.fairyGear.compare.versusEquipped', {
                                text: equippedText(log - mine.equippedLog),
                              })}
                        </Text>
                        {totalOf(state.layouts[index]) <= SLOT_COUNT && (
                          <Text size="xs">
                            {translate('optimizer.fairyGear.compare.rank', { rank: layoutRank(mine.ranking, log) })}
                          </Text>
                        )}
                      </>
                    ) : (
                      index > 0 && <Text size="xs">{versusText(log - results[0].log)}</Text>
                    )}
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
