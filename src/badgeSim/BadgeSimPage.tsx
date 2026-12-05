import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Accordion,
  Alert,
  Button,
  Center,
  Group,
  List,
  Loader,
  NumberInput,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import AutoGrid from '@/components/AutoGrid';
import ChoiceChips from '@/components/ChoiceChips';
import { CONSTS } from '@/CONSTS';
import { formatLog } from '@/calc/gameNumber';
import { groupEffectLines } from '@/calc/sources/heroWeaponCardPet/cardEffectGroups';
import { lineText, type StatDescriptions } from '@/calc/statText';
import { useJsonData } from '@/data/useJsonData';
import { useStatTables } from '@/data/statTables';
import {
  badgeTotal,
  combinedLog,
  kindLog,
  layoutBucketLogs,
  layoutShapeEffects,
  shapeActive,
  statBucket,
  type BadgeConditions,
  type BadgeCounts,
} from '@/badgeSim/badgeSim';
import { useUiValue } from '@/store/useUiStore';

const SIM = CONSTS.badgeSim;
const TABLES = ['CardStickerSet', 'Mastery'] as const;
const CONDITION_KINDS = ['monster', 'attribute', 'specialty'] as const;
const EMPTY_DESCRIPTIONS: StatDescriptions = {};
/** 배치 카드 안의 접는 칸: 머리 줄을 낮게, 글자를 작게 */
const COMPACT_ACCORDION_STYLES = {
  control: { paddingInline: SIM.EFFECTS_PADDING, minHeight: 0 },
  label: { paddingBlock: SIM.EFFECTS_LABEL_PADDING, fontSize: 'var(--mantine-font-size-sm)' },
  content: { padding: SIM.EFFECTS_PADDING },
} as const;

interface Layout {
  name: string;
  counts: BadgeCounts;
}
interface SimState {
  conditions: BadgeConditions;
  weights: Record<string, number>;
  layouts: Layout[];
}

const DEFAULT_STATE: SimState = {
  conditions: { ...SIM.DEFAULT_CONDITIONS },
  weights: Object.fromEntries(SIM.WEIGHT_KINDS.map((kind) => [kind, SIM.DEFAULT_WEIGHT])),
  layouts: SIM.DEFAULT_LAYOUTS.map((layout) => ({ name: layout.name, counts: { ...layout.counts } })),
};

/** 저장 글 → 화면 상태 (없거나 깨졌으면 기본) */
function readState(text: string | undefined): SimState {
  if (!text) return DEFAULT_STATE;
  try {
    const saved = JSON.parse(text) as Partial<SimState>;
    return {
      conditions: { ...DEFAULT_STATE.conditions, ...saved.conditions },
      weights: { ...DEFAULT_STATE.weights, ...saved.weights },
      layouts: Array.isArray(saved.layouts) && saved.layouts.length > 0 ? saved.layouts : DEFAULT_STATE.layouts,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

/** 배율 (log10) → "×1.23AB" */
function timesText(log: number): string {
  return `×${formatLog(log)}`;
}

/**
 * 배지 시뮬레이션 페이지: 배지 24칸을 모양별로 나눈 배치 여러 개의 세트 효과와 얼티밋 배율을 나란히 비교한다.
 * 계정 값은 쓰지 않는다 (배지 말고는 같다고 보고 배율만 낸다). 화면 상태는 이 기기에 기억
 */
export default function BadgeSimPage() {
  const { t: translate } = useTranslation();
  const tables = useStatTables(TABLES);
  const descriptionsState = useJsonData<StatDescriptions>('statDescriptions.json');
  const descriptions = descriptionsState.status === 'ready' ? descriptionsState.data : EMPTY_DESCRIPTIONS;
  const [stateText, setStateText] = useUiValue(SIM.STATE_KEY);
  const state = useMemo(() => readState(stateText), [stateText]);
  const update = (next: Partial<SimState>) => setStateText(JSON.stringify({ ...state, ...next }));
  const updateLayout = (index: number, layout: Layout) =>
    update({ layouts: state.layouts.map((current, at) => (at === index ? layout : current)) });

  if (tables.status === 'failed') return <Alert color="red">{translate('badgeSim.loadFailed')}</Alert>;
  if (tables.status !== 'ready')
    return (
      <Center pos="fixed" inset={0} style={{ pointerEvents: 'none' }}>
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">{translate('badgeSim.loading')}</Text>
        </Group>
      </Center>
    );

  const results = state.layouts.map((layout) => {
    const logs = layoutBucketLogs(tables.data, layout.counts, state.conditions);
    return {
      logs,
      kinds: Object.fromEntries(SIM.WEIGHT_KINDS.map((kind) => [kind, kindLog(logs, kind)])),
      combined: combinedLog(logs, state.weights),
    };
  });
  const effectLabels = {
    target: (monster: string) => translate('calc.card.effectTarget', { monster }),
    cardCount: translate('calc.card.effectCardCount'),
    cardCountLine: (grade: string, value: string) => translate('calc.card.effectCardCountLine', { grade, value }),
    onAttack: translate('calc.card.effectOnAttack'),
  };
  /** 세트 단계 문장들: 대상이 모두 같으면 그 부분을 머리로 빼고 남은 글만, 아니면 문장 그대로 (머리 null) */
  const tierTexts = (tiers: { statName: string; percent: number }[]) => {
    const texts = tiers.map((tier) => lineText(descriptions, { source: '', stat: tier.statName, value: tier.percent }));
    const groups = groupEffectLines(texts, effectLabels);
    const shared = groups.length === 1 && groups[0].head !== null && groups[0].lines.length === texts.length;
    return shared ? { head: groups[0].head, lines: groups[0].lines } : { head: null, lines: texts };
  };
  /** 첫 배치와의 차이 (log10) → "첫 배치보다 N배 높음 / 낮음" (N 은 늘 1 이상), 같으면 "첫 배치와 같음" */
  const versusText = (diffLog: number) =>
    Math.abs(diffLog) < SIM.SAME_LOG_TOLERANCE
      ? translate('badgeSim.versusSame')
      : diffLog > 0
        ? translate('badgeSim.versusHigher', { ratio: formatLog(diffLog) })
        : translate('badgeSim.versusLower', { ratio: formatLog(-diffLog) });
  /** 결과 칸: 배율, 첫 배치가 아니면 첫 배치와의 차이 */
  const cell = (log: number | null, baseLog: number | null, index: number) => (
    <Table.Td key={index}>
      {log === null ? (
        '-'
      ) : (
        <>
          <Text size="sm">{timesText(log)}</Text>
          {index > 0 && baseLog !== null && <Text size="xs">{versusText(log - baseLog)}</Text>}
        </>
      )}
    </Table.Td>
  );

  return (
    <Stack mt="md" gap="lg">
      <Stack gap={4}>
        <Title order={3}>{translate('badgeSim.title')}</Title>
        <List size="sm" spacing={2}>
          {(translate('badgeSim.help', { returnObjects: true }) as unknown as string[]).map((line) => (
            <List.Item key={line}>{line}</List.Item>
          ))}
        </List>
      </Stack>

      <Stack gap="xs">
        <Title order={4}>{translate('badgeSim.conditionTitle')}</Title>
        <Group gap="lg" align="flex-start">
          {CONDITION_KINDS.map((kind) => (
            <ChoiceChips
              key={kind}
              plain
              label={translate(`badgeSim.conditions.${kind}`)}
              value={state.conditions[kind]}
              options={SIM.CONDITION_CHOICES[kind].map((value) => ({
                value,
                label: translate(`badgeSim.conditionValues.${kind}.${value}`),
              }))}
              onChange={(value) => update({ conditions: { ...state.conditions, [kind]: value } })}
            />
          ))}
        </Group>
        <Group gap="xs" align="flex-end">
          {SIM.WEIGHT_KINDS.map((kind) => (
            <NumberInput
              key={kind}
              size="xs"
              w={SIM.WEIGHT_INPUT_WIDTH}
              label={translate(`badgeSim.weights.${kind}`)}
              min={0}
              allowNegative={false}
              hideControls
              value={state.weights[kind]}
              onChange={(value) => update({ weights: { ...state.weights, [kind]: Number(value) || 0 } })}
            />
          ))}
          <Text size="xs" pb={6}>
            {translate('badgeSim.weightHelp')}
          </Text>
        </Group>
      </Stack>

      <Stack gap="xs">
        <Title order={4}>{translate('badgeSim.layoutTitle')}</Title>
        <AutoGrid minItemWidth={SIM.LAYOUT_CARD_MIN_WIDTH}>
          {state.layouts.map((layout, index) => {
            const total = badgeTotal(layout.counts);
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
                  {SIM.BUNDLES.map((bundle) => (
                    <Stack key={bundle.key} gap={2}>
                      <Text size="sm" fw={600}>
                        {translate(`badgeSim.bundles.${bundle.key}`)}
                      </Text>
                      <Group gap={6} wrap="nowrap">
                        {bundle.shapes.map((shape) => (
                          <NumberInput
                            key={shape}
                            size="xs"
                            w={SIM.COUNT_INPUT_WIDTH}
                            // 고른 조건과 안 맞는 모양은 효과가 없어 흐리게
                            style={{ opacity: shapeActive(shape, state.conditions) ? undefined : 0.5 }}
                            label={translate('badgeSim.shapeLabel', {
                              target: translate(`badgeSim.shapeLabels.${shape}`),
                              name: translate(`calc.card.stickerNames.${shape}`),
                            })}
                            min={0}
                            max={SIM.SLOT_COUNT}
                            allowNegative={false}
                            allowDecimal={false}
                            hideControls
                            value={layout.counts[shape] ?? 0}
                            onChange={(value) =>
                              updateLayout(index, {
                                ...layout,
                                counts: { ...layout.counts, [shape]: Number(value) || 0 },
                              })
                            }
                          />
                        ))}
                      </Group>
                    </Stack>
                  ))}
                  <Text size="sm" c={total > SIM.SLOT_COUNT ? 'red' : undefined}>
                    {translate(total > SIM.SLOT_COUNT ? 'badgeSim.totalOver' : 'badgeSim.total', {
                      total,
                      max: SIM.SLOT_COUNT,
                    })}
                  </Text>
                  {/* 배지를 단 모양마다 켜진 세트 단계와 얼티밋 (접어 둠, 누르면 펼침). 안 열린 단계는 회색, 조건이 안 맞는 모양은 흐리게 */}
                  <Accordion variant="contained" styles={COMPACT_ACCORDION_STYLES}>
                    <Accordion.Item value="effects">
                      <Accordion.Control>{translate('badgeSim.effectsTitle')}</Accordion.Control>
                      <Accordion.Panel>
                        <Stack gap="xs">
                          {layoutShapeEffects(tables.data, layout.counts, state.conditions).map((effects) => {
                            const tierText = tierTexts(effects.tiers);
                            const notes = [tierText.head, effects.active ? null : translate('badgeSim.inactiveNote')];
                            return (
                              <Stack key={effects.shape} gap={2} style={{ opacity: effects.active ? undefined : 0.5 }}>
                                <Text size="sm" fw={600}>
                                  {notes
                                    .filter((note) => note !== null)
                                    .reduce(
                                      (text, note) => translate('badgeSim.withNote', { text, note }),
                                      translate('badgeSim.shapeHead', {
                                        name: translate(`calc.card.stickerNames.${effects.shape}`),
                                        count: effects.count,
                                      }),
                                    )}
                                </Text>
                                {effects.tiers.map((tier, tierIndex) => (
                                  <Text key={tier.setCount} size="xs" pl="sm" c={tier.unlocked ? undefined : 'dimmed'}>
                                    {translate('badgeSim.tierLine', {
                                      text: tierText.lines[tierIndex],
                                      base: tier.base,
                                      perPoint: tier.perPoint,
                                      points: tier.points.toLocaleString('ko-KR'),
                                    })}
                                  </Text>
                                ))}
                                {effects.ultimate && (
                                  <Text size="xs" pl="sm">
                                    {translate('badgeSim.ultimateLine', {
                                      target: translate(
                                        `badgeSim.ultimateTargets.${statBucket(effects.ultimate.targetStat)}`,
                                      ),
                                      value: effects.ultimate.value,
                                      total: formatLog(effects.ultimate.log),
                                    })}
                                  </Text>
                                )}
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
        {state.layouts.length < SIM.MAX_LAYOUTS && (
          <Group>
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
            <Button size="xs" variant="default" onClick={() => setStateText('')}>
              {translate('badgeSim.reset')}
            </Button>
          </Group>
        )}
      </Stack>

      <Stack gap="xs">
        <Title order={4}>{translate('badgeSim.resultTitle')}</Title>
        <Table.ScrollContainer minWidth={SIM.TABLE_MIN_WIDTH}>
          <Table verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{translate('badgeSim.resultRow')}</Table.Th>
                {state.layouts.map((layout, index) => (
                  <Table.Th key={index}>
                    {layout.name || translate('badgeSim.newLayoutName', { index: index + 1 })}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {SIM.BUCKETS.map((bucket) => (
                <Table.Tr key={bucket}>
                  <Table.Td>{translate(`badgeSim.buckets.${bucket}`)}</Table.Td>
                  {results.map((result, index) => cell(result.logs[bucket], results[0].logs[bucket], index))}
                </Table.Tr>
              ))}
              {SIM.WEIGHT_KINDS.map((kind) => (
                <Table.Tr key={kind}>
                  <Table.Td fw={700}>{translate(`badgeSim.kindTotals.${kind}`)}</Table.Td>
                  {results.map((result, index) => cell(result.kinds[kind], results[0].kinds[kind], index))}
                </Table.Tr>
              ))}
              <Table.Tr>
                <Table.Td fw={700}>{translate('badgeSim.combined')}</Table.Td>
                {results.map((result, index) => cell(result.combined, results[0].combined, index))}
              </Table.Tr>
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Stack>
    </Stack>
  );
}
