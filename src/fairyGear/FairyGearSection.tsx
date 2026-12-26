import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Box, Button, Card, Group, LoadingOverlay, Paper, Stack, Text, Title } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { PickerImage } from '@/calc/panels/heroWeaponCardPet/IconPicker';
import type { CalcValues } from '@/calc/types';
import AutoGrid from '@/components/AutoGrid';
import type { StatTables } from '@/data/statTables';
import type { DamageInputs, DamageTarget } from '@/dpm/targetDamage';
import FairySetCards from '@/fairyGear/FairySetCards';
import { fairyGearResultKey, parseFairyGearResult, runFairyGearRecommendation } from '@/fairyGear/fairyGearResult';
import { fairySetStage } from '@/fairyGear/fairySetEffect';
import { fairyGears, type FairyGear } from '@/fairyGear/recommendFairyGear';
import { formatEfficiency } from '@/masteryOptimizer/formatEfficiency';
import { useCalcStore } from '@/store/useCalcStore';
import {
  EQUIPPED_FAIRY_GEAR_FIELD,
  OWNED_FAIRY_GEAR_FIELD,
  parseEquippedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

const { ATTRIBUTES, GEARS_PER_ATTRIBUTE, ICON_PREFIX } = CONSTS.fairyGear;
const { CARD_MIN_WIDTH } = CONSTS.display;
const { PICKER_BUTTON_IMAGE_SIZE } = CONSTS.heroWeaponCardPet.ui;
/** 계산 중 덮개: 보여 줄 결과가 없을 때도 스피너가 보이는 최소 높이 (px) */
const LOADING_MIN_HEIGHT = 120;
/** 계산을 시작하기 전에 계산 중 표시가 먼저 그려지게 두는 시간 (ms) */
const PAINT_DELAY_MS = 50;

interface Props {
  /** 최적화 대상의 프리셋 칸을 덮은 입력값 */
  calcValues: CalcValues;
  tables: StatTables;
  target: DamageTarget;
  inputs: DamageInputs;
  /** 일괄 계산이 도는 중이면 버튼을 잠근다 */
  externalLocked?: boolean;
}

const pointsOf = (gears: FairyGear[]): number => gears.reduce((sum, gear) => sum + gear.setPoint, 0);

/** 가호 추천: 가진 가호 중 장착할 것. 버튼을 누르면 계산하고, 결과는 최적화 대상마다 저장한다 */
export default function FairyGearSection({ calcValues, tables, target, inputs, externalLocked = false }: Props) {
  const { t: translate } = useTranslation();
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const ownedText = calcValues[OWNED_FAIRY_GEAR_FIELD] ?? '';
  const gears = useMemo(() => fairyGears(tables, parseOwnedFairyGear(ownedText)), [tables, ownedText]);
  const storedText = useCalcStore((state) => state.values[fairyGearResultKey(target)]);
  const result = useMemo(() => parseFairyGearResult(storedText), [storedText]);

  const start = () => {
    setRunning(true);
    setFailure(null);
    timer.current = window.setTimeout(() => {
      try {
        const next = runFairyGearRecommendation(calcValues, tables, target, inputs);
        if (next) useCalcStore.getState().setValue(fairyGearResultKey(target), JSON.stringify(next));
      } catch (error) {
        setFailure(String(error));
      } finally {
        setRunning(false);
      }
    }, PAINT_DELAY_MS);
  };

  const equippedText = calcValues[EQUIPPED_FAIRY_GEAR_FIELD];
  const shown = useMemo(() => {
    if (!result) return null;
    const equippedIds = parseEquippedFairyGear(equippedText);
    const equipped = gears.filter((gear) => equippedIds.includes(gear.gearId));
    const recommended = gears.filter((gear) => result.gearIds.includes(gear.gearId));
    const setStates = ATTRIBUTES.map((attribute) => {
      const points = pointsOf(recommended.filter((gear) => gear.attribute === attribute));
      const currentPoints = pointsOf(equipped.filter((gear) => gear.attribute === attribute));
      return {
        attribute,
        gearIds: recommended.filter((gear) => gear.attribute === attribute).map((gear) => gear.gearId),
        points,
        stage: fairySetStage(tables, attribute, points),
        currentPoints,
        currentStage: fairySetStage(tables, attribute, currentPoints),
      };
    })
      .filter((set) => set.points > 0)
      .sort((left, right) => right.points - left.points);
    return {
      recommended,
      setStates,
    };
  }, [result, gears, equippedText, tables]);

  /** 속성 안의 번호 (1 ~ 5, 게임의 조각 이름과 같은 번호) */
  const gearName = (gear: FairyGear) =>
    translate('optimizer.fairyGear.fullName', {
      attribute: translate(`optimizer.fairyGear.attributes.${gear.attribute}`),
      number: ((Number(gear.gearId) - 1) % GEARS_PER_ATTRIBUTE) + 1,
    });

  return (
    <Paper withBorder p="md">
      <Title order={3} mb="sm">
        {translate('optimizer.fairyGear.title')}
      </Title>
      <Text size="sm" mb="sm" style={{ whiteSpace: 'pre-line' }}>
        {translate('optimizer.fairyGear.help')}
      </Text>
      {gears.length === 0 ? (
        <Alert color="yellow">{translate('optimizer.fairyGear.noOwned')}</Alert>
      ) : (
        <>
          <Button onClick={start} disabled={running || externalLocked}>
            {translate('optimizer.recommendStart')}
          </Button>
          {running && <Text mt="sm">{translate('optimizer.recommendStarting')}</Text>}
          {failure && (
            <Alert color="red" mt="sm">
              {translate('optimizer.recommendFailed', { message: failure })}
            </Alert>
          )}
          {result && !running && (
            <Text fw={600} mt="sm">
              {translate('optimizer.recommendDone', {
                before: formatEfficiency(result.before),
                after: formatEfficiency(result.after),
              })}
            </Text>
          )}
          <Box pos="relative" mt="md" mih={running ? LOADING_MIN_HEIGHT : undefined}>
            <LoadingOverlay visible={running} />
            {shown && (
              <Stack gap="xs">
                <Title order={4}>{translate('optimizer.fairyGear.shownTitle')}</Title>
                {/* 속성마다 한 칸, 칸 안에 가호를 세로로. 칸 순서와 폭은 아래 세트 효과와 같다 */}
                <AutoGrid minItemWidth={CARD_MIN_WIDTH.large} gap="var(--mantine-spacing-sm)">
                  {shown.setStates.map((set) => (
                    <Card key={set.attribute} withBorder padding="sm">
                      <Stack gap="xs">
                        <Text fw={700} ta="center">
                          {translate(`optimizer.fairyGear.attributes.${set.attribute}`)}
                        </Text>
                        {shown.recommended
                          .filter((gear) => gear.attribute === set.attribute)
                          .map((gear) => (
                            <Group key={gear.gearId} gap="sm" wrap="nowrap">
                              <PickerImage path={ICON_PREFIX + gear.gearId} size={PICKER_BUTTON_IMAGE_SIZE} />
                              <Stack gap={0}>
                                <Text fw={600} size="sm">
                                  {gearName(gear)}
                                </Text>
                                <Text size="sm">
                                  {translate('optimizer.fairyGear.grade', { grade: gear.grade, star: gear.star })}
                                </Text>
                                <Text size="sm">
                                  {translate('optimizer.fairyGear.points', { points: gear.setPoint })}
                                </Text>
                              </Stack>
                            </Group>
                          ))}
                      </Stack>
                    </Card>
                  ))}
                </AutoGrid>
                <Title order={4}>{translate('optimizer.fairyGear.setTitle')}</Title>
                <FairySetCards setStates={shown.setStates} />
              </Stack>
            )}
          </Box>
        </>
      )}
    </Paper>
  );
}
