import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Box, Button, Chip, Group, List, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { CONSTS } from '@/CONSTS';
import MasteryPanel from '@/calc/panels/MasteryPanel';
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import { skillRows } from '@/calc/sources/skill/skill';
import { statDescription, statLabel, type StatDescriptions } from '@/calc/statText';
import { formatEfficiency } from '@/masteryOptimizer/formatEfficiency';
import { TARGET_PRESET_FIELD, valuesForTarget } from '@/usb/saveImport/contentPresets';
import { calcValuesOf } from '@/calc/storeKeys';
import type { CalcValues } from '@/calc/types';
import ChoiceChips from '@/components/ChoiceChips';
import { FlagField, GroupedSelectField } from '@/components/StoreFields';
import CardRecommendSection from '@/cardOptimizer/CardRecommendSection';
import UniqueResultView from '@/uniqueOptimizer/UniqueResultView';
import { GEAR_BASE_MISMATCH, NO_ARTIFACT_ITEMS } from '@/uniqueOptimizer/runUniqueRecommendation';
import { useStatTables, type StatTables } from '@/data/statTables';
import { expandedTabLines } from '@/calc/tabLines';
import { CALC_TABS } from '@/calc/tabs';
import { OWNED_CARDS_KEY } from '@/usb/saveImport/ownedCards';
import FairyGearSection from '@/fairyGear/FairyGearSection';
import { OWNED_FAIRY_GEAR_FIELD } from '@/usb/saveImport/fairyGearValues';
import { bundleTarget, masteryBundleTarget, OPTIMIZER_TARGETS } from '@/masteryOptimizer/targetBundles';
import { useJsonData } from '@/data/useJsonData';
import type { DamageTarget } from '@/dpm/targetDamage';
import { valuesWithAllocation } from '@/masteryOptimizer/evaluate';
import { OPTIMIZER_TABLES } from '@/masteryOptimizer/optimizerTables';
import { usedPoints } from '@/masteryOptimizer/rules';
import { jobTraitSlotOf } from '@/masteryOptimizer/optimizerInputs';
import { optimizerSnapshot, type OptimizerInputs } from '@/masteryOptimizer/snapshot';
import { masteryResultKey, parseMasteryResult, type StoredMasteryResult } from '@/masteryOptimizer/storedResult';
import {
  GEAR_BASE_MISSING,
  gearArtifactKey,
  gearBaseTarget,
  gearSignature,
  sameArtifact,
  storedGearArtifact,
  type StoredGearArtifact,
} from '@/masteryOptimizer/gearBase';
import { monsterKindTraitIds } from '@/masteryOptimizer/monsterKindTraits';
import { useRecommendation } from '@/masteryOptimizer/useRecommendation';
import { useBatchRecommendation } from '@/masteryOptimizer/useBatchRecommendation';
import {
  BATCH_CARD_TARGETS,
  BATCH_FAIRY_GEAR_TARGETS,
  BATCH_MASTERY_TARGETS,
  type BatchParts,
} from '@/masteryOptimizer/batchRecommend';
import { batchMinutes, batchTimeText } from '@/masteryOptimizer/batchTime';
import { OPTIMIZER_KEYS } from '@/masteryOptimizer/optimizerKeys';
import { readNumber } from '@/store/storedValues';
import { useCalcStore } from '@/store/useCalcStore';
import { useShallow } from 'zustand/react/shallow';
import { useUiValue } from '@/store/useUiStore';

const { TARGETS, NORMAL_TARGETS, MAX_TARGETS, OPTIMIZER_RULES } = CONSTS.dpm;
const { STICKY_HEADER_HEIGHT_VAR, STICKY_HEADER_Z_INDEX } = CONSTS.display;
/** 바로 가기로 간 칸과 위에 붙은 최적화 대상 칸 사이 간격 (px, 페이지 칸 간격 md 와 같음) */
const SECTION_SCROLL_GAP = 16;
/** 최적화 대상 묶음 (대상 종류 순서: 일반 · 보스 · 히어로) */
const TARGET_UNITS = ['normal', 'boss', 'hero'] as const;
const USER_LEVEL_KEY = OPTIMIZER_KEYS.userLevel;
const TARGET_KEY = OPTIMIZER_KEYS.target;
/** 묶인 대상 버튼 이름을 잇는 글 */
const TARGET_LABEL_JOINER = ', ';
const AUTO_SWAP_KEY = OPTIMIZER_KEYS.autoSwap;
const WITH_UNIQUE_KEY = OPTIMIZER_KEYS.withUnique;
const JOB_TRAIT_SLOT_KEY = OPTIMIZER_KEYS.jobTraitSlot;
/** 맨 밑 효율 내역 표에 보이는 줄 종류: 전용 스킬, 교체 스킬 */
const SHOWN_PART_KINDS: readonly string[] = ['char', 'swap'];
/** 추정한 값을 알리는 코드의 앞부분 (src/dpm: `estimate:<이름>:<스킬 번호>`) */
const ESTIMATE_PREFIX = 'estimate';
/** 추천 계산 버튼 순서: 특성만, 몬스터 카드만, 가호만, 전부 */
const BATCH_PARTS: readonly BatchParts[] = ['mastery', 'cards', 'fairyGear', 'all'];
/** 일괄 계산에서 고른 대상 (이 기기에 기억, JSON 배열). 없으면 전부 */
const BATCH_MASTERY_PICK_KEY = 'optimizer.batch.masteryTargets';
const BATCH_CARD_PICK_KEY = 'optimizer.batch.cardTargets';

/** 기억한 대상 글 → 고른 대상 (목록에 있는 것만, 순서는 목록 순서). 글이 없거나 깨졌으면 전부 */
function pickedTargets(text: string | undefined, all: readonly DamageTarget[]): DamageTarget[] {
  if (text === undefined) return [...all];
  try {
    const picked = new Set(JSON.parse(text) as string[]);
    return all.filter((target) => picked.has(target));
  } catch {
    return [...all];
  }
}
/** 카드 조건부 효과 코드 (`conditionStatsNotCounted:<스탯>,<스탯>`, src/dpm/targetDamage.ts) */
const CONDITION_STATS_KEY = 'conditionStatsNotCounted';
/** 대미지 계산이 못 넣은 몫의 코드 중 "지원하지 않는 스킬" 앞부분 (src/dpm/targetDamage.ts) */
const UNSUPPORTED_PREFIX = 'unsupported';
/** 특성 화면 (MasteryPanel) 은 추천 결과를 보여 주기만 한다: 값을 바꾸는 입력은 무시 (늘 같은 함수여야 패널이 다시 그리지 않음) */
const IGNORE_CHANGE = (): void => undefined;
const NO_DESCRIPTIONS: StatDescriptions = {};

function formatCount(value: number): string {
  return value.toLocaleString('ko-KR');
}

/** 특성 나무 툴팁의 "현재" 값용: 모든 탭 줄 */
const allTabLines = (values: CalcValues, tables: StatTables) => expandedTabLines(CALC_TABS, values, tables);

export default function OptimizerPage() {
  const { t: translate } = useTranslation();
  const storeValues = useCalcStore((state) => state.values);
  const tables = useStatTables(OPTIMIZER_TABLES);
  const descriptions = useJsonData<StatDescriptions>('statDescriptions.json');
  const recommendation = useRecommendation();
  const batch = useBatchRecommendation();
  const [masteryPickText, setMasteryPickText] = useUiValue(BATCH_MASTERY_PICK_KEY);
  const [cardPickText, setCardPickText] = useUiValue(BATCH_CARD_PICK_KEY);
  const batchMasteryTargets = pickedTargets(masteryPickText, BATCH_MASTERY_TARGETS);
  const batchCardTargets = pickedTargets(cardPickText, BATCH_CARD_TARGETS);
  // 계산에는 계산식 확인기 칸 (접두사 뗀 것) 과 VIP 레벨을 넘긴다 (src/dpm 이 읽는 형태)
  const chosenTarget: DamageTarget =
    OPTIMIZER_TARGETS.find((candidate) => candidate === storeValues[TARGET_KEY]) ?? OPTIMIZER_TARGETS[0];
  // 게임 조건이 같은 대상끼리는 한 번만 계산한다 (묶음 앞 대상으로 계산 · 저장, targetBundles.ts)
  const target = bundleTarget(chosenTarget);
  // 특성 추천은 일반, 보스, 히어로 묶음마다 계산, 저장한다 (MASTERY_BUNDLES). 카드 추천은 target 그대로
  const masteryTarget = masteryBundleTarget(chosenTarget);
  // 버튼도 묶는다: 같은 대상으로 계산되는 대상은 버튼 하나, 이름은 이어 붙이고 값은 묶음 앞 대상
  const targetGroups = useMemo(() => {
    return TARGET_UNITS.map((unit) => {
      const merged = new Map<DamageTarget, string[]>();
      for (const value of OPTIMIZER_TARGETS.filter((candidate) => TARGETS[candidate].UNIT === unit)) {
        const representative = bundleTarget(value);
        merged.set(representative, [...(merged.get(representative) ?? []), translate(`optimizer.targets.${value}`)]);
      }
      const options = [...merged].map(([value, labels]) => ({ value, label: labels.join(TARGET_LABEL_JOINER) }));
      return { label: translate(`optimizer.targetGroups.${unit}`), options };
    });
  }, [translate]);
  // 최적화 대상의 콘텐츠 프리셋 칸으로 바꿔 계산한다 (저장 가져오기가 남긴 프리셋별 칸, contentPresets.ts. 정보가 없으면 지금 칸 그대로)
  // 계산 칸과 VIP 레벨만 고른다: 값이 모두 그대로면 같은 객체라, 설정 체크 (유니크까지 등) 를 바꿔도 아래 계산을 다시 하지 않는다
  const accountCalcValues = useCalcStore(
    useShallow((state): CalcValues => ({
      ...calcValuesOf(state.values),
      [ACCOUNT_KEYS.vipLevel]: state.values[ACCOUNT_KEYS.vipLevel] ?? '',
    })),
  );
  const calcValues = useMemo((): CalcValues => valuesForTarget(accountCalcValues, target), [accountCalcValues, target]);
  // 가호는 계산이 가벼워 대상을 고르지 않고 늘 전부 계산한다. 보유 가호 정보가 없으면 계산할 대상도 없다
  const batchFairyGearTargets = calcValues[OWNED_FAIRY_GEAR_FIELD] ? BATCH_FAIRY_GEAR_TARGETS : [];
  const batchTargets: Record<BatchParts, readonly DamageTarget[]> = {
    mastery: batchMasteryTargets,
    cards: batchCardTargets,
    fairyGear: batchFairyGearTargets,
    all: [...batchMasteryTargets, ...batchCardTargets, ...batchFairyGearTargets],
  };
  const masteryCalcValues = useMemo(
    (): CalcValues => valuesForTarget(accountCalcValues, masteryTarget),
    [accountCalcValues, masteryTarget],
  );
  const autoSwap = storeValues[AUTO_SWAP_KEY] !== 'false';
  const withUnique = storeValues[WITH_UNIQUE_KEY] === 'true';
  const jobTraitSlot = jobTraitSlotOf(storeValues);
  const userLevel = readNumber(storeValues, USER_LEVEL_KEY);
  const vipLevel = readNumber(storeValues, ACCOUNT_KEYS.vipLevel);

  const inputs = useMemo((): OptimizerInputs | null => {
    return {
      userLevel,
      vipLevel,
      target,
      damage: {
        targetsPerSkill: NORMAL_TARGETS,
        orbShardHits: {},
        targetStatusCount: {},
        swap: autoSwap,
      },
    };
  }, [userLevel, vipLevel, target, autoSwap]);
  // 직업 특성 기준 슬롯은 특성 추천의 입력에만 넣는다
  const masteryInputs = useMemo(
    (): OptimizerInputs | null => (inputs ? { ...inputs, target: masteryTarget, jobTraitSlot } : null),
    [inputs, masteryTarget, jobTraitSlot],
  );

  // 공통 장비 배치 (유니크까지): 아티팩트 유니크 배치는 값이 가장 낮은 대상에서 정해 모든 대상에 고정한다 (gearBase.ts)
  const gearSign = useMemo(
    () => (withUnique && tables.status === 'ready' ? gearSignature(masteryCalcValues, tables.data, userLevel) : null),
    [withUnique, tables, masteryCalcValues, userLevel],
  );
  const gearText = storeValues[gearArtifactKey(autoSwap, jobTraitSlot)];
  const gearRecord = useMemo(() => storedGearArtifact(gearText, gearSign), [gearText, gearSign]);
  /** 배치를 정하는 대상: 저장된 배치가 있으면 그 배치를 정한 대상, 없으면 지금 값이 가장 낮은 대상 */
  const gearBase = useMemo((): DamageTarget | null => {
    if (!withUnique) return null;
    if (gearRecord) return gearRecord.base;
    if (tables.status !== 'ready' || !inputs) return null;
    return gearBaseTarget((each) => valuesForTarget(accountCalcValues, each), tables.data, inputs.damage).target;
  }, [withUnique, gearRecord, tables, inputs, accountCalcValues]);
  const gearBaseName = gearBase ? translate(`optimizer.targetGroups.${TARGETS[gearBase].UNIT}`) : '';
  /** 지금 대상이 공통 배치를 받아 쓰는가 (배치를 정하는 대상이 아님) */
  const usesGear = withUnique && masteryTarget !== gearBase;
  /** 공통 배치가 없어 이 대상을 계산할 수 없는가 */
  const gearNeeded = usesGear && !gearRecord;

  const snapshot = useMemo(
    () =>
      tables.status === 'ready' && masteryInputs
        ? optimizerSnapshot(masteryCalcValues, tables.data, masteryInputs)
        : null,
    [masteryCalcValues, tables, masteryInputs],
  );
  const traits = useMemo(() => (tables.status === 'ready' ? masteryTraits(tables.data.Mastery) : []), [tables]);
  /** 계산에 못 넣은 몫 · 추정한 값의 코드 (`<코드>:<스킬 번호>` 또는 `estimate:<코드>:<스킬 번호>`, src/dpm) → 한국어 문장 */
  const missingMessage = (code: string): string => {
    const [first, second, third] = code.split(':');
    const isEstimate = first === ESTIMATE_PREFIX;
    const key = isEstimate ? second : first;
    const skillId = (isEstimate ? third : second) ?? '';
    // 조건부 효과 코드 목록은 스탯 설명으로 바꿔 보여 준다
    const skill =
      key === CONDITION_STATS_KEY
        ? skillId
            .split(',')
            .map((stat) =>
              descriptions.status === 'ready' && statDescription(descriptions.data, stat)
                ? statLabel(descriptions.data, stat)
                : stat,
            )
            .join(', ')
        : (skillNames.get(skillId) ?? skillId);
    return translate(`optimizer.missing.${key}`, { skill, defaultValue: translate('optimizer.missing.unknown') });
  };
  /* 직업 스킬 번호 → 이름 (내역 표에 번호 대신 이름을 보여 준다. 전용 스킬은 히어로마다 하나라 이름을 붙이지 않음) */
  const skillNames = useMemo(
    () =>
      new Map<string, string>(
        tables.status === 'ready' ? skillRows(tables.data).map((row) => [row.skillId, row.name]) : [],
      ),
    [tables],
  );
  const { state: recommendState } = recommendation;
  const running = recommendState.status === 'running';
  /** 카드 추천 계산이 도는 중인가 (카드 섹션이 알려 준다) */
  const [cardRunning, setCardRunning] = useState(false);
  /** 특성 · 카드 어느 쪽이든 계산 중이면 자동 교체를 못 바꾼다. 최적화 대상은 바꿔서 다른 대상의 저장된 결과를 볼 수 있다 (계산은 시작한 때의 조건으로 끝난다) */
  const locked = running || cardRunning || batch.running;
  // 저장된 대상이 묶음 앞 대상이 아니면 (버튼이 묶여 그 대상 버튼이 없음) 묶음 앞 대상으로 바꿔 둔다. 계산 중에는 대상을 바꾸지 않는다
  const setStoreValue = useCalcStore((state) => state.setValue);
  useEffect(() => {
    if (!locked && target !== chosenTarget) setStoreValue(TARGET_KEY, target);
  }, [locked, target, chosenTarget, setStoreValue]);
  const done = recommendState.status === 'done' ? recommendState : null;
  /** 지금 최적화 대상과 자동 교체 상태에 맞는 결과 저장 칸 */
  const resultKey = masteryResultKey(masteryTarget, autoSwap, withUnique, jobTraitSlot);
  /** 계산을 시작한 때의 저장 칸: 계산 중에 대상이나 자동 교체를 바꿔도 끝난 결과는 시작한 때의 칸에 저장한다 */
  const runKeyRef = useRef(resultKey);
  /** 계산을 시작한 때의 대상 (다른 대상을 보는 동안 무엇이 계산 중인지 알리는 데 쓴다) */
  const runTargetRef = useRef(masteryTarget);
  /** 공통 배치를 정하는 계산이면 끝났을 때 배치를 저장할 칸과 입력 표시 */
  const runGearRef = useRef<{ key: string; signature: string } | null>(null);
  /** 지금 보는 대상의 계산이 도는 중인가 (진행 문구와 덮개는 이때만) */
  const runningHere = running && runKeyRef.current === resultKey;
  useEffect(() => {
    if (!done) return;
    const stored: StoredMasteryResult = {
      allocation: done.allocation,
      baseEfficiency: done.baseEfficiency,
      efficiency: done.efficiency,
      ...(done.unique ? { unique: done.unique } : {}),
    };
    useCalcStore.getState().setValue(runKeyRef.current, JSON.stringify(stored));
    if (done.unique && runGearRef.current) {
      const gear: StoredGearArtifact = {
        artifact: done.unique.loadout.artifact,
        base: runTargetRef.current,
        signature: runGearRef.current.signature,
      };
      useCalcStore.getState().setValue(runGearRef.current.key, JSON.stringify(gear));
    }
  }, [done]);
  // 보여 주는 결과: 지금 대상과 자동 교체 상태의 저장된 결과 (바꿔도 그 조합의 마지막 결과가 그대로 보인다)
  const storedText = storeValues[resultKey];
  const shown = useMemo(
    () => parseMasteryResult(storedText) ?? (done && runKeyRef.current === resultKey ? done : null),
    [storedText, done, resultKey],
  );
  /** 몬스터 종류에 따라 바꿔 찍는 칸 (트리에 표시) */
  const markedTraits = useMemo(() => monsterKindTraitIds(traits), [traits]);
  /** 추천 레벨을 넣은 입력값 (특성 화면이 읽는 형태: 칸 이름 `mastery_<번호>`) */
  const recommendedValues = useMemo(
    () => (shown ? valuesWithAllocation(masteryCalcValues, traits, shown.allocation) : null),
    [shown, masteryCalcValues, traits],
  );
  /** 보여 주는 유니크까지 결과가 지금 공통 배치와 다른 배치로 계산된 것인가 (다시 계산해야 맞는다) */
  const gearStale =
    withUnique &&
    Boolean(shown?.unique) &&
    !(gearRecord && shown?.unique && sameArtifact(shown.unique.loadout.artifact, gearRecord.artifact));
  const unsupportedSkills = snapshot?.result.missing.some((code) => code.startsWith(UNSUPPORTED_PREFIX)) ?? false;

  const startRecommendation = () => {
    if (tables.status !== 'ready' || !masteryInputs) return;
    runKeyRef.current = resultKey;
    runTargetRef.current = masteryTarget;
    if (gearNeeded) return;
    runGearRef.current =
      withUnique && !usesGear && gearSign
        ? { key: gearArtifactKey(autoSwap, jobTraitSlot), signature: gearSign }
        : null;
    recommendation.start({
      values: masteryCalcValues,
      tables: tables.data,
      inputs: masteryInputs,
      withUnique,
      ...(usesGear && gearRecord ? { fixedArtifact: gearRecord.artifact } : {}),
    });
  };

  /** 특성 추천 한 번의 예상 시간 */
  const oneMasteryTime = batchTimeText(batchMinutes('mastery', { mastery: 1, cards: 0 }, withUnique));

  const shownParts = snapshot?.result.parts.filter((part) => SHOWN_PART_KINDS.includes(part.kind)) ?? [];

  /** 위에 붙은 최적화 대상 칸과 바로 가기 대상 칸 */
  const targetBarRef = useRef<HTMLDivElement>(null);
  const masterySectionRef = useRef<HTMLDivElement>(null);
  const cardSectionRef = useRef<HTMLDivElement>(null);
  const fairyGearSectionRef = useRef<HTMLDivElement>(null);
  const efficiencySectionRef = useRef<HTMLDivElement>(null);
  const sectionLinks = [
    { key: 'mastery', label: translate('optimizer.recommendTitle'), ref: masterySectionRef },
    { key: 'cards', label: translate('optimizer.cards.title'), ref: cardSectionRef },
    { key: 'fairyGear', label: translate('optimizer.fairyGear.title'), ref: fairyGearSectionRef },
    { key: 'efficiency', label: translate('optimizer.efficiencyTitle'), ref: efficiencySectionRef },
  ];
  /** 칸 위쪽이 메인 탭 줄과 위에 붙은 최적화 대상 칸 바로 아래에 오게 스크롤한다 */
  const scrollToSection = (section: HTMLElement | null) => {
    if (!section) return;
    const headerHeight =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue(STICKY_HEADER_HEIGHT_VAR)) || 0;
    const barHeight = targetBarRef.current?.getBoundingClientRect().height ?? 0;
    window.scrollTo({
      top: section.getBoundingClientRect().top + window.scrollY - headerHeight - barHeight - SECTION_SCROLL_GAP,
      behavior: 'smooth',
    });
  };

  const efficiencyText = (() => {
    if (!snapshot || !Number.isFinite(snapshot.efficiency)) return translate('optimizer.efficiencyNone');
    return translate('optimizer.efficiencyOneCast', { efficiency: formatEfficiency(snapshot.efficiency) });
  })();

  return (
    <Stack mt="lg" gap="md">
      {/* 최적화 대상: 내려도 메인 탭 줄 아래에 붙어 있다. 오른쪽 버튼은 결과 칸으로 바로 간다 */}
      <Paper
        ref={targetBarRef}
        withBorder
        p="md"
        pos="sticky"
        top={`var(${STICKY_HEADER_HEIGHT_VAR})`}
        style={{ zIndex: STICKY_HEADER_Z_INDEX - 1 }}
      >
        <Group justify="space-between" align="center" mb="sm" gap="xs">
          <Title order={3}>{translate('optimizer.targetTitle')}</Title>
          <Group gap={6}>
            {sectionLinks.map(({ key, label, ref }) => (
              <Button key={key} size="compact-sm" variant="default" onClick={() => scrollToSection(ref.current)}>
                {label}
              </Button>
            ))}
          </Group>
        </Group>
        {/* 칸 이름은 위 제목 ("최적화 대상") 이 대신한다 */}
        <GroupedSelectField storeKey={TARGET_KEY} groups={targetGroups} />
      </Paper>

      {/* 최적화 대상에 딸린 설정 (위에 붙지 않는다) */}
      <Paper withBorder p="md">
        <Stack gap="sm">
          {/* 특성, 몬스터 카드가 어느 게임 프리셋으로 계산하는지 (각 묶음 앞 대상의 프리셋, 같으면 한 번만) */}
          <Text size="sm">
            {TARGET_PRESET_FIELD[masteryTarget] === TARGET_PRESET_FIELD[target]
              ? translate('optimizer.presetBasisSame', {
                  preset: translate(`optimizer.presetNames.${TARGET_PRESET_FIELD[target]}`),
                })
              : translate('optimizer.presetBasisSplit', {
                  mastery: translate(`optimizer.presetNames.${TARGET_PRESET_FIELD[masteryTarget]}`),
                  card: translate(`optimizer.presetNames.${TARGET_PRESET_FIELD[target]}`),
                })}
          </Text>
          <FlagField
            storeKey={AUTO_SWAP_KEY}
            label={translate('optimizer.autoSwap')}
            defaultChecked
            disabled={locked}
          />
          {/* 유니크까지: 특성 추천 (버튼, 일괄 계산) 이 아티팩트 유니크 칸, 전승된 능력 칸도 함께 고른다 */}
          <FlagField
            storeKey={WITH_UNIQUE_KEY}
            label={translate('optimizer.withUnique')}
            hint={<span style={{ whiteSpace: 'pre-line' }}>{translate('optimizer.withUniqueHelp')}</span>}
            disabled={locked}
          />
          {withUnique && gearBase && (
            <Text size="sm">{translate('optimizer.gearBase.summary', { base: gearBaseName })}</Text>
          )}
          {/* 직업 특성 기준: 고른 슬롯 히어로의 직업 특성만 찍는다. 결과는 슬롯마다 따로 저장한다 */}
          <ChoiceChips
            label={translate('optimizer.jobTraitSlot.label')}
            value={String(jobTraitSlot)}
            options={OPTIMIZER_RULES.JOB_TRAIT_SLOTS.map((slot) => ({
              value: String(slot),
              label: translate('optimizer.jobTraitSlot.option', { slot }),
            }))}
            disabled={locked}
            onChange={(next) => next && setStoreValue(JOB_TRAIT_SLOT_KEY, next)}
          />
          {locked && <Text size="sm">{translate('optimizer.lockedWhileRunning')}</Text>}
          {/* 유저 레벨은 계정 › 기본 정보에서 넣고 여기는 요약만. 맞는 적 수는 고정값 */}
          <Text size="sm">
            {translate('optimizer.settingsSummary', {
              level: userLevel > 0 ? formatCount(userLevel) : '-',
              targets: NORMAL_TARGETS,
              raidTargets: MAX_TARGETS.globalRaidNormal,
            })}
          </Text>
        </Stack>
      </Paper>

      {/* 일괄 계산: 설정 바로 아래, 결과 칸 위 */}
      <Paper withBorder p="md">
        <Title order={3} mb="sm">
          {translate('optimizer.batch.title')}
        </Title>
        <Stack gap="sm">
          {/* 일괄 계산: 가호 묶음 → 특성 묶음 → 카드 묶음, 대상 하나씩 차례로, 끝나는 대상마다 저장 (batchRecommend.ts). 특성만, 카드만, 가호만 버튼은 그 단계만 */}
          <Group align="flex-start">
            {BATCH_PARTS.map((parts) => {
              const runningThis = batch.running && batch.progress?.parts === parts;
              const time = batchTimeText(
                batchMinutes(
                  parts,
                  { mastery: batchMasteryTargets.length, cards: batchCardTargets.length },
                  withUnique,
                ),
              );
              return (
                <Stack key={parts} gap={2} align="center">
                  <Button
                    variant={runningThis ? 'default' : 'light'}
                    onClick={
                      runningThis
                        ? batch.stop
                        : () =>
                            tables.status === 'ready' &&
                            batch.start(tables.data, parts, {
                              mastery: batchMasteryTargets,
                              cards: batchCardTargets,
                            })
                    }
                    disabled={
                      !runningThis &&
                      (batch.running ||
                        tables.status !== 'ready' ||
                        userLevel <= 0 ||
                        running ||
                        cardRunning ||
                        // 고른 대상이 없는 쪽만 계산하는 버튼은 끈다
                        batchTargets[parts].length === 0)
                    }
                  >
                    {translate(runningThis ? 'optimizer.batch.stop' : `optimizer.batch.start.${parts}`)}
                  </Button>
                  {/* 예상 시간: 고른 대상이 없으면 비운다 */}
                  {batchTargets[parts].length > 0 && (
                    <Text size="sm">{translate(`optimizer.batch.time.${time.key}`, time.values)}</Text>
                  )}
                </Stack>
              );
            })}
          </Group>
          {/* 일괄 계산할 대상 고르기 (특성 묶음, 카드 묶음 따로). 계산 중에는 못 바꾼다 */}
          {(
            [
              ['mastery', BATCH_MASTERY_TARGETS, batchMasteryTargets, setMasteryPickText],
              ['cards', BATCH_CARD_TARGETS, batchCardTargets, setCardPickText],
            ] as const
          ).map(([kind, all, picked, setPicked]) => (
            // 이름표는 왼쪽에 고정하고, 칩은 오른쪽 칸 안에서만 줄바꿈된다
            <Group key={kind} gap="xs" align="flex-start" wrap="nowrap">
              <Text size="sm" miw="5rem" lh={`${CONSTS.display.CHIP_XS_ROW_HEIGHT}px`} style={{ flexShrink: 0 }}>
                {translate(`optimizer.batch.pick.${kind}`)}
              </Text>
              <Group gap={6} style={{ flex: 1, minWidth: 0 }}>
                <Chip.Group multiple value={picked} onChange={(next) => setPicked(JSON.stringify(next))}>
                  {all.map((target) => (
                    <Chip key={target} value={target} size="xs" disabled={batch.running}>
                      {/* 특성 칩은 "일반 특성 (스테이지)" 처럼 특성 종류와 가져오는 프리셋 */}
                      {kind === 'mastery'
                        ? translate('optimizer.batch.masteryChip', {
                            unit: translate(`optimizer.targetGroups.${TARGETS[target].UNIT}`),
                            preset: translate(`optimizer.presetNames.${TARGET_PRESET_FIELD[target]}`),
                          })
                        : translate(`optimizer.targetGroups.${TARGETS[target].UNIT}`) +
                          ' ' +
                          translate(`optimizer.targets.${target}`)}
                    </Chip>
                  ))}
                </Chip.Group>
              </Group>
            </Group>
          ))}
          <Text size="sm" style={{ whiteSpace: 'pre-line' }}>
            {translate('optimizer.batch.help')}
          </Text>
          {batch.progress && (
            <Text size="sm">
              {translate(
                `optimizer.batch.${batch.progress.phase === 'done' ? 'done' : 'running'}.${batch.progress.parts}`,
                {
                  masteryDone: batch.progress.masteryDone,
                  mastery: batch.progress.masteryTotal,
                  cardsDone: batch.progress.cardsDone,
                  cards: batch.progress.cardsTotal,
                  fairyGearDone: batch.progress.fairyGearDone,
                  fairyGear: batch.progress.fairyGearTotal,
                  kind:
                    batch.progress.phase === 'done'
                      ? ''
                      : translate(`optimizer.batch.phaseNames.${batch.progress.phase}`),
                  targets:
                    batch.progress.running
                      .map(
                        (name) =>
                          translate(`optimizer.targetGroups.${TARGETS[name].UNIT}`) +
                          ' ' +
                          translate(`optimizer.targets.${name}`),
                      )
                      .join(', ') || '-',
                },
              )}
            </Text>
          )}
          {batch.progress && batch.progress.failed.length > 0 && (
            <Alert color="red">
              {translate('optimizer.batch.failed', {
                list: batch.progress.failed
                  .map((entry) => {
                    const [name, code] = entry.split(': ');
                    return code === GEAR_BASE_MISSING && name in TARGETS
                      ? translate('optimizer.gearBase.batchMissing', {
                          target: translate(`optimizer.targetGroups.${TARGETS[name].UNIT}`),
                        })
                      : entry;
                  })
                  .join(' / '),
              })}
            </Alert>
          )}
        </Stack>
      </Paper>

      {tables.status === 'loading' && <Text>{translate('optimizer.loading')}</Text>}
      {tables.status === 'failed' && <Alert color="red">{translate('optimizer.loadFailed')}</Alert>}
      {snapshot && (
        <>
          <Paper ref={masterySectionRef} withBorder p="md">
            <Title order={3} mb="sm">
              {translate('optimizer.recommendTitle')}
            </Title>
            <Text size="sm" mb="sm" style={{ whiteSpace: 'pre-line' }}>
              {translate('optimizer.recommendHelp', {
                time: translate(`optimizer.batch.time.${oneMasteryTime.key}`, oneMasteryTime.values),
              })}
            </Text>
            {unsupportedSkills && (
              <Alert color="yellow" mb="sm">
                {translate('optimizer.unsupportedWarning')}
              </Alert>
            )}
            <Group>
              {/* 버튼 하나: 계산 중에는 멈추기로 바뀐다 */}
              <Button
                variant={running ? 'default' : 'filled'}
                onClick={running ? recommendation.stop : startRecommendation}
                // 카드 추천과는 따로 돌 수 있다 (서로의 결과를 읽지 않음), 일괄 계산 중에만 막는다
                disabled={!running && (userLevel <= 0 || batch.running || gearNeeded)}
              >
                {translate(running ? 'optimizer.recommendStop' : 'optimizer.recommendStart')}
              </Button>
            </Group>
            {userLevel <= 0 && (
              <Text size="sm" mt="xs">
                {translate('optimizer.userLevelNeeded')}
              </Text>
            )}
            {gearNeeded && gearBase && (
              <Text size="sm" mt="xs">
                {translate('optimizer.gearBase.needed', { base: gearBaseName })}
              </Text>
            )}
            {running && !runningHere && (
              <Text mt="sm">
                {translate('optimizer.runningOther', {
                  target:
                    translate(`optimizer.targetGroups.${TARGETS[runTargetRef.current].UNIT}`) +
                    ' ' +
                    translate(`optimizer.targets.${runTargetRef.current}`),
                })}
              </Text>
            )}
            {runningHere && (
              <Text mt="sm">
                {recommendState.progress?.phase
                  ? translate(`optimizer.phase.${recommendState.progress.phase}`, {
                      evaluations: formatCount(recommendState.progress.evaluations),
                      efficiency: formatEfficiency(recommendState.progress.efficiency),
                    })
                  : recommendState.progress
                    ? translate('optimizer.recommendRunning', {
                        block: formatCount(recommendState.progress.block),
                        evaluations: formatCount(recommendState.progress.evaluations),
                        efficiency: formatEfficiency(recommendState.progress.efficiency),
                      })
                    : translate('optimizer.recommendStarting')}
              </Text>
            )}
            {recommendState.status === 'failed' && (
              <Alert color="red" mt="sm">
                {recommendState.message === NO_ARTIFACT_ITEMS
                  ? translate('optimizer.unique.noItems')
                  : recommendState.message.endsWith(GEAR_BASE_MISMATCH)
                    ? translate('optimizer.gearBase.mismatch', { base: gearBaseName })
                    : translate('optimizer.recommendFailed', { message: recommendState.message })}
              </Alert>
            )}
            {/* 계산 중에도 이전 결과를 그대로 보인다 (진행은 위 문구로 알린다) */}
            <Box mt="sm">
              {shown && (
                <Stack gap="xs">
                  {/* 이어지는 글 줄은 붙여 둔다 */}
                  <Stack gap={2}>
                    <Text fw={600}>
                      {shown.efficiency < (shown.baseEfficiency ?? snapshot.efficiency)
                        ? translate('optimizer.recommendWorse', {
                            before: formatEfficiency(shown.baseEfficiency ?? snapshot.efficiency),
                            after: formatEfficiency(shown.efficiency),
                          })
                        : translate('optimizer.recommendDone', {
                            before: formatEfficiency(shown.baseEfficiency ?? snapshot.efficiency),
                            after: formatEfficiency(shown.efficiency),
                          })}
                    </Text>
                    <Text>
                      {translate('optimizer.recommendPoints', {
                        used: formatCount(usedPoints(traits, shown.allocation)),
                        total: formatCount(snapshot.totalPoints),
                        remaining: formatCount(snapshot.totalPoints - usedPoints(traits, shown.allocation)),
                      })}
                    </Text>
                  </Stack>
                  {gearStale && <Alert color="yellow">{translate('optimizer.gearBase.stale')}</Alert>}
                  {tables.status === 'ready' && masteryInputs && (
                    <UniqueResultView
                      calcValues={masteryCalcValues}
                      tables={tables.data}
                      descriptions={descriptions.status === 'ready' ? descriptions.data : NO_DESCRIPTIONS}
                      inputs={masteryInputs}
                      pick={shown.unique}
                      allocation={shown.allocation}
                      gearBaseName={withUnique && !gearStale && gearBaseName ? gearBaseName : undefined}
                    />
                  )}
                  <Title order={4} mt="md">
                    {translate('optimizer.treeTitle')}
                  </Title>
                  <Text size="sm">{translate('optimizer.treeHelp')}</Text>
                  <Text size="sm">{translate('optimizer.monsterKindHint')}</Text>
                  {recommendedValues && tables.status === 'ready' && (
                    <MasteryPanel
                      values={recommendedValues}
                      setValue={IGNORE_CHANGE}
                      readOnly
                      traitLines={allTabLines}
                      tables={tables.data}
                      descriptions={descriptions.status === 'ready' ? descriptions.data : NO_DESCRIPTIONS}
                      markedTraits={markedTraits}
                      markNote={translate('optimizer.monsterKindNote')}
                    />
                  )}
                </Stack>
              )}
            </Box>
          </Paper>

          {tables.status === 'ready' && (
            <Box ref={cardSectionRef}>
              <CardRecommendSection
                calcValues={calcValues}
                tables={tables.data}
                descriptions={descriptions.status === 'ready' ? descriptions.data : NO_DESCRIPTIONS}
                inputs={inputs}
                ownedText={storeValues[OWNED_CARDS_KEY] ?? ''}
                onRunningChange={setCardRunning}
                externalLocked={batch.running}
              />
            </Box>
          )}

          {tables.status === 'ready' && inputs && (
            <Box ref={fairyGearSectionRef}>
              <FairyGearSection
                calcValues={calcValues}
                tables={tables.data}
                target={target}
                inputs={inputs.damage}
                externalLocked={batch.running}
              />
            </Box>
          )}

          <Paper ref={efficiencySectionRef} withBorder p="md">
            <Title order={3} mb="sm">
              {translate('optimizer.efficiencyTitle')}
            </Title>
            <Text fw={600}>{efficiencyText}</Text>
            {shownParts.length > 0 && (
              <Table.ScrollContainer minWidth={320} mt="sm">
                <Table striped>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>{translate('optimizer.partName')}</Table.Th>
                      <Table.Th>{translate('optimizer.oneCastLog')}</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {shownParts.map((part) => (
                      <Table.Tr key={`${part.hero ?? ''}-${part.kind}-${part.skillId ?? ''}`}>
                        <Table.Td>
                          {part.hero ? `${part.hero} ` : ''}
                          {translate(`optimizer.kind.${part.kind}`)}
                          {part.skillId && part.kind !== 'char' && part.kind !== 'swap'
                            ? ` ${skillNames.get(part.skillId) ?? part.skillId}`
                            : ''}
                        </Table.Td>
                        <Table.Td>{formatEfficiency(part.perMinuteLog)}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
            {snapshot.result.missing.length > 0 && (
              <Stack mt="sm" gap={2}>
                <Text size="sm" fw={600}>
                  {translate('optimizer.missingTitle')}
                </Text>
                <List size="sm" spacing={2}>
                  {snapshot.result.missing.map((code) => (
                    <List.Item key={code} style={{ whiteSpace: 'pre-line' }}>
                      {missingMessage(code)}
                    </List.Item>
                  ))}
                </List>
              </Stack>
            )}
          </Paper>
        </>
      )}

      <Text>{translate('optimizer.intro')}</Text>
      <Text size="sm">{translate('optimizer.accountHint')}</Text>
      {/* 계산에서 뺀 것과 그 이유 */}
      <Paper withBorder p="md">
        <Text size="sm" fw={600} mb={4}>
          {translate('optimizer.excluded.title')}
        </Text>
        <List size="sm" spacing={2}>
          {(translate('optimizer.excluded.items', { returnObjects: true }) as unknown as string[]).map((item) => (
            <List.Item key={item}>{item}</List.Item>
          ))}
        </List>
      </Paper>
    </Stack>
  );
}
