import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Group, Image, NumberInput, Stack, Text, HoverCard, UnstyledButton } from '@mantine/core';
import SectionTitle from '@/components/SectionTitle';
import { CONSTS } from '@/CONSTS';
import {
  clampedMasteryLevel,
  masteryLevel,
  masteryLevelKey,
  masteryTotals,
  masteryTraits,
  multiplierText,
  plainNumber,
  traitEffectText,
  traitValue,
  type MasteryTrait,
} from '@/calc/sources/masteryRuneBuff/mastery';
import { skippedUltimateNames } from '@/calc/sources/masteryRuneBuff/ultimate';
import { previousStepCleared, ultimateGateCleared, type Allocation } from '@/masteryOptimizer/rules';
import type { CalcValues, TabPanelProps } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import type { Line } from '@/calc/combine';
import { formatLog } from '@/calc/gameNumber';

/** 현재 값 글: 소수점 버린 쉼표 숫자 (버리기 전에 부동소수 오차를 유효 숫자로 정리, 7.9999… → 8). 아주 큰 값만 게임 단위 글자 */
function currentNumber(log: number): string {
  if (!isFinite(log)) return '0';
  return log < PANEL.PLAIN_NUMBER_MAX_LOG
    ? plainNumber(Math.trunc(Number(Math.pow(10, log).toPrecision(PANEL.CURRENT_PRECISION))))
    : formatLog(log);
}
import { chancesFromLines, type Chances } from '@/calc/sources/masteryRuneBuff/chances';
import { swappedHeroValues } from '@/dpm/swappedHeroValues';
import { heroFirstRow, slotHeroName } from '@/calc/sources/hero/character';

const { MASTERY_GROUPS, ULTIMATE_ON_LEVEL, MIN_LEVEL, PANEL } = CONSTS.masteryRuneBuff;

/** 특성 아이콘: 일반 A_<번호>, 얼티밋 UT_<번호> (게임 그림 묶음 Atlas_Characteristics) */
function traitIconPath(trait: MasteryTrait): string {
  return `${import.meta.env.BASE_URL}icons/Atlas_Characteristics/${trait.ultimate ? 'UT_' : 'A_'}${trait.rNo}.png`;
}

/** 이름 칸 높이: 최대 줄 수 × 줄 높이 */
const NODE_NAME_HEIGHT = `calc(${PANEL.NODE_NAME_MAX_LINES} * ${PANEL.NODE_NAME_LINE_HEIGHT} * ${PANEL.NODE_NAME_TEXT_SIZE})`;

/** 늘어난 확률 (%p, log10) → % 글 */
function percentText(percentLog: number): string {
  return `${currentNumber(percentLog)}%`;
}

/** 줄 하나의 % 값 (log10). 0 이하면 null */
function linePercentLog(line: Line): number | null {
  if (line.log !== undefined && line.log !== null) return line.log;
  return line.value && line.value > 0 ? Math.log10(line.value) : null;
}

/**
 * 지금 들어간 값 글: 특성 줄 % 의 합을 배로. 줄이 없으면 1배
 */
function currentValueText(trait: MasteryTrait, allLines: readonly Line[]): string {
  // 스탯 이름이 계산 줄 꼴이 아니면 그 특성 이름 그대로의 줄은 계수 (다른 계산이 읽음) 라 빼고, 실제 효과 줄 (중첩, 초과 단계) 만 더한다
  const lines = PANEL.DIRECT_STAT_PREFIX.test(trait.statName)
    ? allLines
    : allLines.filter((line) => line.stat !== trait.statName);
  const logs = lines.map(linePercentLog).filter((log): log is number => log !== null);
  // 줄 % 의 합 (log10). 가장 큰 값 기준으로 더해 아주 큰 값도 넘치지 않게
  const top = logs.length ? Math.max(...logs) : -Infinity;
  const percentLog = isFinite(top)
    ? top + Math.log10(logs.reduce((sum, log) => sum + Math.pow(10, log - top), 0))
    : -Infinity;
  return multiplierText(percentLog);
}

/** "~마다" · "~당" 쌓이는 특성의 쌓임 방식: _pow_ 는 값^개수 (곱연산), 그 밖은 값 × 개수 (합연산). 쌓이지 않으면 null */
function stackKindKey(trait: MasteryTrait): string | null {
  if (!PANEL.STACKING_DESC.test(trait.desc)) return null;
  return trait.statName.startsWith(PANEL.POW_PREFIX) || PANEL.STEP_POWER_STATS[trait.statName]
    ? 'calc.mastery.stackMultiply'
    : 'calc.mastery.stackSum';
}

/** 슬롯 하나 (1슬롯 또는 바꾼 입력값의 2슬롯) 의 현재 값 계산 재료 */
interface SlotState {
  values: CalcValues;
  /** 이 슬롯 히어로의 직업, 속성 (직업, 속성이 걸린 줄을 고른다) */
  job?: string;
  attribute?: string;
  lines: Line[];
  linesByTrait: Map<string, Line[]>;
  chances: Chances;
}

function slotStateOf(values: CalcValues, lines: Line[], tables: StatTables): SlotState {
  const linesByTrait = new Map<string, Line[]>();
  for (const line of lines) {
    if (!line.traitNo) continue;
    // 값을 더해 합친 줄은 합친 특성 모두의 줄로 센다
    for (const traitNo of [line.traitNo, ...(line.mergedTraitNos ?? [])]) {
      const list = linesByTrait.get(traitNo) ?? [];
      list.push(line);
      linesByTrait.set(traitNo, list);
    }
  }
  const hero = heroFirstRow(tables, slotHeroName(values, tables));
  return {
    values,
    job: hero?.job,
    attribute: hero?.attribute,
    lines,
    linesByTrait,
    chances: chancesFromLines(lines, values, tables),
  };
}

/** 특성 하나의 현재 값 글 (슬롯 하나 기준) */
function currentValueOf(trait: MasteryTrait, state: SlotState, tables: StatTables): string {
  // 확률 계산 안에서 더해지는 특성 (배가 아니라 확률 % 로 보인다): 이 특성 줄이 있을 때와 없을 때의 확률 차이
  const gainedChance = PANEL.CHANCE_GAIN_STATS[trait.statName];
  if (gainedChance) {
    const without = chancesFromLines(
      state.lines.filter((line) => line.traitNo !== trait.rNo),
      state.values,
      tables,
    );
    const gain = (state.chances[gainedChance] ?? 0) - (without[gainedChance] ?? 0);
    return percentText(gain > 0 ? Math.log10(gain) : -Infinity);
  }
  const chanceName = PANEL.STEP_POWER_STATS[trait.statName];
  if (chanceName) {
    // (1 + 값 / 100)^floor(확률 / 10)
    const steps = Math.floor(Math.trunc(state.chances[chanceName] ?? 0) / PANEL.STEP_POWER_CHANCE_STEP);
    const multiplier = Math.pow(1 + traitValue(trait, masteryLevel(state.values, trait)) / 100, steps);
    return multiplierText(Math.log10((multiplier - 1) * 100));
  }
  // 직업, 속성이 걸린 줄은 이 슬롯 히어로의 직업, 속성이 맞을 때만 센다
  const own = (state.linesByTrait.get(trait.rNo) ?? []).filter((line) => {
    const job = PANEL.JOB_STAT_PATTERN.exec(line.stat)?.[1];
    const attribute = PANEL.ATTRIBUTE_STAT_PATTERN.exec(line.stat)?.[1];
    return (!job || job === state.job) && (!attribute || attribute === state.attribute);
  });
  return currentValueText(trait, own);
}

/** 1슬롯, 2슬롯 히어로에 따라 현재 값이 달라지는 특성인가 */
function heroDependent(trait: MasteryTrait): boolean {
  return (
    PANEL.HERO_DEPENDENT_TRAIT_STATS.includes(trait.statName) ||
    PANEL.HERO_DEPENDENT_STAT.test(trait.statName) ||
    CONSTS.masteryRuneBuff.ULTIMATE_HIDDEN_COUNT_STATS.includes(trait.statName)
  );
}

/** 같은 단계끼리 묶는다 (특성은 이미 단계 순으로 정렬되어 있음). 열리는 레벨은 단계 안에서 같다 */
function groupBySteps(traits: MasteryTrait[]): { step: number; unlockLevel: number; traits: MasteryTrait[] }[] {
  const steps: { step: number; unlockLevel: number; traits: MasteryTrait[] }[] = [];
  for (const trait of traits) {
    const last = steps[steps.length - 1];
    if (last && last.step === trait.step) last.traits.push(trait);
    else steps.push({ step: trait.step, unlockLevel: trait.unlockLevel, traits: [trait] });
  }
  return steps;
}

interface TraitNodeProps {
  trait: MasteryTrait;
  level: number;
  /** 늘 같은 함수여야 한다 (memo: 레벨이 바뀐 칸만 다시 그림) */
  onChangeLevel: (trait: MasteryTrait, level: number) => void;
  /** true 면 값을 바꾸는 입력 (아이콘 클릭 · 레벨 칸 · 최대 버튼) 을 모두 보기 전용으로 만든다 (추천 결과 화면) */
  readOnly?: boolean;
  /** 앞 단계 조건 (일반: 앞 단계 특성 하나가 최대, 얼티밋: 같은 종류 마지막 단계 특성 하나가 최대) 을 못 채움. 올리기는 막고 내리기만 된다 */
  locked?: boolean;
  /** 지금 들어간 값 글을 꺼내는 함수 (모든 탭 줄을 받은 경우만, 쌓이는 특성에만 보인다). 말풍선이 열릴 때만 부른다 */
  currentOf?: (trait: MasteryTrait) => string | undefined;
  /** 표시하는 칸이면 그 안내 글 (아이콘에 테두리, 말풍선에 이 글) */
  markNote?: string;
}

/** 말풍선의 지금 값 글: 말풍선이 열릴 때만 그려지므로, 무거운 지금 값 계산도 그때 처음 한다 */
function CurrentText({
  trait,
  currentOf,
}: {
  trait: MasteryTrait;
  currentOf: (trait: MasteryTrait) => string | undefined;
}) {
  const { t: translate } = useTranslation();
  const current = currentOf(trait);
  return current === undefined ? null : <>{` ${translate('calc.mastery.current', { value: current })}`}</>;
}

/**
 * 특성 칸 하나: 아이콘 위에 올리면 이름·효과 말풍선, 아래에 이름과 레벨.
 * 일반 = 아이콘을 누르면 최대 (최대면 0) + 레벨 칸, 얼티밋 = 아이콘을 눌러 켬/끔.
 * memo: 특성 하나를 바꿀 때 나머지 100여 칸은 다시 그리지 않는다 (전에는 클릭마다 나무 전체를 다시 그려 0.7초)
 */
const TraitNode = memo(function TraitNode({
  trait,
  level,
  onChangeLevel,
  readOnly,
  locked,
  currentOf,
  markNote,
}: TraitNodeProps) {
  const { t: translate } = useTranslation();
  const name = translate(`calc.mastery.names.${trait.rNo}`, { defaultValue: trait.statName });
  const active = level > 0;
  // 일반 특성은 지금 레벨의 효과, 얼티밋은 켬/끔뿐이라 켰을 때 효과 (값이 하나)
  const effectText = traitEffectText(trait, trait.ultimate ? ULTIMATE_ON_LEVEL : level);
  const stackKey = stackKindKey(trait);
  const note = translate(`calc.mastery.notes.${trait.rNo}`, { defaultValue: '' });
  // 추천 계산에서 뺀 이유는 넣는 법 안내와 따로 보인다
  const excludedReason = translate(`calc.mastery.excludedReasons.${trait.rNo}`, { defaultValue: '' });
  const lockedText = locked
    ? translate(trait.ultimate ? 'calc.mastery.lockedUltimate' : 'calc.mastery.lockedPrevious')
    : '';
  // 조건을 못 채웠으면 올리기는 막고 내리기만 받는다
  const changeLevel = (next: number) => onChangeLevel(trait, locked ? Math.min(next, level) : next);
  const icon = (
    <Image
      src={traitIconPath(trait)}
      w={PANEL.NODE_ICON_SIZE}
      h={PANEL.NODE_ICON_SIZE}
      alt={name}
      style={{ ...(!active ? PANEL.INACTIVE_ICON_STYLE : {}), ...(markNote ? PANEL.MARKED_ICON_STYLE : {}) }}
    />
  );
  return (
    <Stack gap={2} align="center" w={PANEL.NODE_WIDTH}>
      {/* 마우스를 설명 위로 옮겨도 닫히지 않아 글을 골라 복사할 수 있다 */}
      <HoverCard width={PANEL.TOOLTIP_MAX_WIDTH} shadow="md" position="top" withinPortal>
        <HoverCard.Dropdown p="xs">
          <Text size="xs" fw={700}>
            {name}
            {stackKey && ` (${translate(stackKey)})`}
          </Text>
          <Text size="xs">
            {effectText}
            {stackKey && currentOf && <CurrentText trait={trait} currentOf={currentOf} />}
          </Text>
          {/* 특성별 안내 (예: 같은 등급 연성장비 조건에서 GR · GR+ 는 다른 등급) */}
          {note && (
            <Text size="xs" mt={4}>
              {note}
            </Text>
          )}
          {excludedReason && (
            <Text size="xs" mt={4}>
              {excludedReason}
            </Text>
          )}
          {lockedText && (
            <Text size="xs" mt={4}>
              {lockedText}
            </Text>
          )}
          {markNote && (
            <Text size="xs" mt={4} fw={700}>
              {markNote}
            </Text>
          )}
        </HoverCard.Dropdown>
        <HoverCard.Target>
          {readOnly ? (
            <Box>{icon}</Box>
          ) : trait.ultimate ? (
            <UnstyledButton
              aria-label={name}
              aria-pressed={active}
              onClick={() => changeLevel(active ? MIN_LEVEL : ULTIMATE_ON_LEVEL)}
            >
              {icon}
            </UnstyledButton>
          ) : (
            <UnstyledButton
              aria-label={translate('calc.mastery.fillMax', { name })}
              // 누르면 최대 레벨, 이미 최대면 0
              onClick={() => changeLevel(level >= trait.maxLevel ? MIN_LEVEL : trait.maxLevel)}
            >
              {icon}
            </UnstyledButton>
          )}
        </HoverCard.Target>
      </HoverCard>
      {/* 이름 칸과 아래 줄은 높이를 고정해 모든 칸 높이가 같다 */}
      <Text
        size={PANEL.NODE_NAME_TEXT_SIZE}
        ta="center"
        lineClamp={PANEL.NODE_NAME_MAX_LINES}
        lh={PANEL.NODE_NAME_LINE_HEIGHT}
        h={NODE_NAME_HEIGHT}
        w="100%"
        title={name}
      >
        {name}
      </Text>
      {/* 얼티밋은 켬/끔을 아이콘 색으로만 보이고, 아래 줄은 비워 일반 칸과 높이를 맞춘다 */}
      {trait.ultimate ? (
        <Box h={PANEL.NODE_LEVEL_INPUT_HEIGHT} />
      ) : (
        <Group gap={2} wrap="nowrap" align="center" h={PANEL.NODE_LEVEL_INPUT_HEIGHT}>
          {/* 보기 전용이면 입력 칸 대신 레벨 글자 (칸 100여 개를 새로 그릴 때 입력 부품을 만들지 않는다) */}
          {readOnly ? (
            <Text size={PANEL.NODE_SMALL_TEXT_SIZE} fw={700} c={locked && active ? 'red' : undefined}>
              {level.toLocaleString('ko-KR')}
            </Text>
          ) : (
            <NumberInput
              size="xs"
              w={PANEL.NODE_LEVEL_INPUT_WIDTH}
              styles={{
                input: {
                  paddingInline: PANEL.NODE_LEVEL_INPUT_PADDING,
                  height: PANEL.NODE_LEVEL_INPUT_HEIGHT,
                  minHeight: PANEL.NODE_LEVEL_INPUT_HEIGHT,
                },
              }}
              hideControls
              min={MIN_LEVEL}
              max={trait.maxLevel}
              allowNegative={false}
              allowDecimal={false}
              aria-label={translate('calc.mastery.levelInput', { name })}
              value={level}
              error={locked && active}
              onChange={(next) => changeLevel(Number(next) || MIN_LEVEL)}
            />
          )}
          {readOnly ? (
            <Text size={PANEL.NODE_SMALL_TEXT_SIZE}>{translate('calc.mastery.maxLevel', { max: trait.maxLevel })}</Text>
          ) : (
            <UnstyledButton
              aria-label={translate('calc.mastery.levelMax')}
              title={translate('calc.mastery.levelMax')}
              onClick={() => changeLevel(trait.maxLevel)}
            >
              <Text size={PANEL.NODE_SMALL_TEXT_SIZE}>
                {translate('calc.mastery.maxLevel', { max: trait.maxLevel })}
              </Text>
            </UnstyledButton>
          )}
        </Group>
      )}
    </Stack>
  );
});

/**
 * 특성 탭: 게임 특성 화면처럼 단계마다 한 줄에 아이콘과 레벨 칸만 놓는다.
 * 이름·효과는 아이콘 위에 올렸을 때 말풍선으로. 레벨은 칸 mastery_<rNo> 에 저장
 */
function MasteryPanel({
  values,
  setValue,
  tables,
  readOnly,
  traitLines,
  markedTraits,
  markNote,
}: TabPanelProps & {
  readOnly?: boolean;
  /** 모든 탭 줄 (있으면 툴팁에 특성마다 지금 들어간 값) */
  traitLines?: (values: CalcValues, tables: StatTables) => Line[];
  /** 표시할 특성 번호 (아이콘에 테두리, 추천 결과 화면) */
  markedTraits?: ReadonlySet<string>;
  /** 표시한 칸의 말풍선 안내 글 */
  markNote?: string;
}) {
  const { t: translate } = useTranslation();
  const changeLevel = useCallback(
    (trait: MasteryTrait, level: number) =>
      setValue(masteryLevelKey(trait.rNo), String(clampedMasteryLevel(trait, level))),
    [setValue],
  );
  /** 보기 전용일 때 보여 줄 묶음 (스탯, 스킬, 히어로 버튼으로 하나씩) */
  const [pickedGroup, setPickedGroup] = useState<string>(MASTERY_GROUPS[0]);
  const masteryTable = tables.Mastery;
  const traits = useMemo(() => (masteryTable ? masteryTraits(masteryTable) : []), [masteryTable]);
  // 지금 계정에 붙을 수 있는 값: 설명과 같은 기준 (얼티밋은 켠 것으로, 일반 특성은 지금 레벨) 으로 지금 계정의 개수, 확률로 계산한다.
  // 2슬롯 히어로가 있으면 1슬롯, 2슬롯을 바꾼 입력값으로 한 번 더 계산해 두 값을 같이 보인다.
  // 모든 탭 줄을 다시 만드는 무거운 계산이라 칸 위에 올려 말풍선이 처음 열릴 때 한 번만 하고,
  // 입력값, 표, 줄 함수가 바뀔 때까지 그 결과를 쓴다 (나무를 그릴 때는 계산하지 않음)
  const currentOf = useMemo(() => {
    if (!traitLines || !traits.length) return undefined;
    let cached: Map<string, string | undefined> | null = null;
    return (trait: MasteryTrait) => {
      cached ??= buildTexts();
      return cached.get(trait.rNo);
    };
    function buildTexts(): Map<string, string | undefined> {
      const texts = new Map<string, string | undefined>();
      if (!traitLines) return texts;
      const potential: CalcValues = { ...values };
      for (const trait of traits) {
        if (trait.ultimate) potential[masteryLevelKey(trait.rNo)] = String(ULTIMATE_ON_LEVEL);
      }
      const swapped = swappedHeroValues(potential);
      const slotStates = (swapped ? [potential, swapped] : [potential]).map((slotValues) =>
        slotStateOf(slotValues, traitLines(slotValues, tables), tables),
      );
      for (const trait of traits) {
        // 히어로에 따라 달라지는 특성만 1슬롯, 2슬롯을 나눠 보인다
        const states = heroDependent(trait) ? slotStates : slotStates.slice(0, 1);
        const [first, second] = states.map((state) => currentValueOf(trait, state, tables));
        texts.set(trait.rNo, second === undefined ? first : translate('calc.mastery.currentSlots', { first, second }));
      }
      return texts;
    }
  }, [traits, traitLines, values, tables, translate]);
  if (!masteryTable) return null;

  const totals = masteryTotals(traits, values);
  // 앞 단계 조건: 최적 추천과 같은 규칙 (masteryOptimizer/rules.ts)
  const allocation: Allocation = Object.fromEntries(traits.map((trait) => [trait.rNo, masteryLevel(values, trait)]));
  const lockedSet = new Set(
    traits
      .filter(
        (trait) =>
          !(trait.ultimate
            ? ultimateGateCleared(traits, trait, allocation)
            : previousStepCleared(traits, trait, allocation)),
      )
      .map((trait) => trait.rNo),
  );
  const violationNames = traits
    .filter((trait) => lockedSet.has(trait.rNo) && (allocation[trait.rNo] ?? 0) > 0)
    .map((trait) => translate(`calc.mastery.names.${trait.rNo}`, { defaultValue: trait.statName }));
  // 켠 얼티밋 중 계산하지 못하는 것 (특성 레벨 칸만 읽음)
  const skippedUltimates = skippedUltimateNames(values, masteryTable, (key, params) => translate(key, params ?? {}));
  const resetTraits = (targets: MasteryTrait[]) => {
    for (const trait of targets) setValue(masteryLevelKey(trait.rNo), '');
  };
  /** 단계마다 한 줄: 왼쪽에 단계 이름과 열리는 레벨, 가운데에 특성 칸 */
  const stepRows = (list: MasteryTrait[]) =>
    groupBySteps(list).map(({ step, unlockLevel, traits: stepTraits }) => (
      // 일반 특성 단계 (1~18) 뒤에 얼티밋 단계 (1~7) 가 다시 1부터 나오므로 key 에 둘을 구분해 넣는다
      <Group
        key={`${stepTraits[0].ultimate ? 'ultimate' : 'trait'}-${step}`}
        gap={PANEL.NODE_GAP}
        wrap="nowrap"
        align="flex-start"
      >
        {/* 단계 이름 아래에 열리는 레벨 (같은 레벨에 단계 두 개가 열리는 곳이 있어 옆 칸과 맞춰 보게) */}
        <Stack gap={0} w={PANEL.STAGE_LABEL_WIDTH} pt={PANEL.STAGE_LABEL_TOP_OFFSET} style={{ whiteSpace: 'nowrap' }}>
          <Text size="xs">{translate('calc.mastery.step', { step })}</Text>
          <Text size="xs">{translate('calc.mastery.unlockLevel', { level: unlockLevel.toLocaleString('ko-KR') })}</Text>
        </Stack>
        {/* 특성 칸은 줄 가운데에 일정한 간격으로 */}
        <Group justify="center" gap={PANEL.TRAIT_ROW_GAP} wrap="nowrap" align="flex-start" style={{ flex: 1 }}>
          {stepTraits.map((trait) => (
            <TraitNode
              key={trait.rNo}
              trait={trait}
              level={masteryLevel(values, trait)}
              onChangeLevel={changeLevel}
              readOnly={readOnly}
              locked={!readOnly && lockedSet.has(trait.rNo)}
              currentOf={currentOf}
              markNote={markedTraits?.has(trait.rNo) ? markNote : undefined}
            />
          ))}
        </Group>
      </Group>
    ));

  return (
    <Stack gap="sm">
      <Group gap="md" align="center">
        <SectionTitle>{translate('calc.mastery.pointsTitle')}</SectionTitle>
        <Text size="sm">
          {translate('calc.mastery.pointsTotal')} {plainNumber(totals.points)}
        </Text>
        {MASTERY_GROUPS.map((group) => (
          <Text key={group} size="sm">
            {translate(`calc.mastery.groups.${group}`)} {plainNumber(totals.pointsByGroup[group] ?? 0)}
          </Text>
        ))}
        {!readOnly && (
          <Button size="compact-xs" variant="default" onClick={() => resetTraits(traits)}>
            {translate('calc.mastery.resetAll')}
          </Button>
        )}
      </Group>
      {!readOnly && <Text size="xs">{translate('calc.mastery.pointsHint')}</Text>}
      {/* 보기 전용: 묶음을 버튼으로 골라 하나만 보인다 */}
      {readOnly && (
        <Group gap={4}>
          {MASTERY_GROUPS.map((group) => (
            <Button
              key={group}
              size="compact-sm"
              variant={group === pickedGroup ? 'filled' : 'default'}
              aria-pressed={group === pickedGroup}
              onClick={() => setPickedGroup(group)}
            >
              {translate(`calc.mastery.groups.${group}`)}
            </Button>
          ))}
        </Group>
      )}
      {!readOnly && violationNames.length > 0 && (
        <Text size="xs" c="red">
          {translate('calc.mastery.lockedViolations', { names: violationNames.join(', ') })}
        </Text>
      )}
      {skippedUltimates.length > 0 && (
        <Text size="xs" c="orange">
          {translate('calc.ultimate.skipped', { names: skippedUltimates.join(', ') })}
        </Text>
      )}

      {/* 스탯·스킬·히어로를 좌우로 나란히 놓는다. 화면이 좁으면 쌓지 않고 가로 스크롤 */}
      <Box style={{ overflow: 'auto', maxHeight: PANEL.TREE_MAX_HEIGHT }}>
        <Group gap={PANEL.COLUMN_GAP} wrap="nowrap" align="flex-start" justify="space-between">
          {(readOnly ? [pickedGroup] : MASTERY_GROUPS).map((group) => {
            const groupTraits = traits.filter((trait) => trait.group === group);
            if (readOnly) {
              // 보기 전용은 한 묶음만: 일반 특성과 얼티밋을 두 칸으로, 폭이 두 칸을 넘으면 좌우로 (좁으면 얼티밋이 아래로)
              const parts = [
                groupTraits.filter((trait) => !trait.ultimate),
                groupTraits.filter((trait) => trait.ultimate),
              ].filter((part) => part.length > 0);
              return (
                <Group key={group} gap={PANEL.COLUMN_GAP} wrap="wrap" align="flex-start" style={{ flex: 1 }}>
                  {parts.map((part) => (
                    <Stack
                      key={part[0].ultimate ? 'ultimate' : 'trait'}
                      gap={PANEL.STAGE_ROW_GAP}
                      miw={PANEL.COLUMN_WIDTH}
                      style={{ flex: 1 }}
                    >
                      {stepRows(part)}
                    </Stack>
                  ))}
                </Group>
              );
            }
            return (
              <Stack key={group} gap={PANEL.STAGE_ROW_GAP} miw={PANEL.COLUMN_WIDTH} style={{ flex: 1 }}>
                {/* 안쪽에서 스크롤해도 열 제목이 맨 위에 남는다 */}
                <Group
                  gap="xs"
                  align="center"
                  pos="sticky"
                  top={0}
                  py={PANEL.COLUMN_HEADER_PADDING}
                  bg="var(--mantine-color-body)"
                  style={{ zIndex: PANEL.COLUMN_HEADER_Z_INDEX }}
                >
                  <SectionTitle>{translate(`calc.mastery.groups.${group}`)}</SectionTitle>
                  <Button size="compact-xs" variant="subtle" onClick={() => resetTraits(groupTraits)}>
                    {translate('calc.mastery.resetGroup')}
                  </Button>
                </Group>
                {stepRows(groupTraits)}
              </Stack>
            );
          })}
        </Group>
      </Box>
    </Stack>
  );
}

/** 넘기는 값이 그대로면 다시 그리지 않는다 (추천 계산 중 진행 메시지로 부모가 다시 그려질 때) */
export default memo(MasteryPanel);
