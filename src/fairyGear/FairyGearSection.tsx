import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Badge, Box, Button, Card, LoadingOverlay, Paper, Stack, Text, Title } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { PickerImage } from '@/calc/panels/heroWeaponCardPet/IconPicker';
import type { CalcValues } from '@/calc/types';
import HorizontalScrollRow from '@/components/HorizontalScrollRow';
import type { StatTables } from '@/data/statTables';
import type { DamageTarget } from '@/dpm/targetDamage';
import FairySetCards from '@/fairyGear/FairySetCards';
import { fairyGearResultKey, parseFairyGearResult, runFairyGearRecommendation } from '@/fairyGear/fairyGearResult';
import { fairySetStage } from '@/fairyGear/fairySetEffect';
import { fairyGears, type FairyGear } from '@/fairyGear/recommendFairyGear';
import { formatEfficiency } from '@/masteryOptimizer/formatEfficiency';
import { useCalcStore } from '@/store/useCalcStore';
import {
  EQUIPPED_FAIRY_GEAR_FIELD,
  parseEquippedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

const { ATTRIBUTES, GEARS_PER_ATTRIBUTE, ICON_PREFIX } = CONSTS.fairyGear;
const { PICKER_BUTTON_IMAGE_SIZE } = CONSTS.heroWeaponCardPet.ui;
const LIST_JOINER = ', ';
/** 가호 칸 하나의 폭 (px): 가운데 그림과 모서리 표시가 겹치지 않는 폭. 10칸이 화면을 넘치면 가로 스크롤 */
const GEAR_SLOT_WIDTH = 180;
/** "새로 장착" 표시 위치 (모서리에서 px, 몬스터 카드의 "고정" 표시와 같다) */
const BADGE_OFFSET = 6;
/** 계산 중 덮개: 보여 줄 결과가 없을 때도 스피너가 보이는 최소 높이 (px) */
const LOADING_MIN_HEIGHT = 120;
/** 계산을 시작하기 전에 계산 중 표시가 먼저 그려지게 두는 시간 (ms) */
const PAINT_DELAY_MS = 50;

interface Props {
  /** 최적화 대상의 프리셋 칸을 덮은 입력값 */
  calcValues: CalcValues;
  tables: StatTables;
  target: DamageTarget;
  /** 보유 가호 (usb/saveImport/fairyGearValues.ts 형식) */
  ownedText: string;
  /** 일괄 계산이 도는 중이면 버튼을 잠근다 */
  externalLocked?: boolean;
}

const pointsOf = (gears: FairyGear[]): number => gears.reduce((sum, gear) => sum + gear.setPoint, 0);

/** 가호 추천: 가진 가호 중 장착할 것. 버튼을 누르면 계산하고, 결과는 최적화 대상마다 저장한다 */
export default function FairyGearSection({ calcValues, tables, target, ownedText, externalLocked = false }: Props) {
  const { t: translate } = useTranslation();
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const gears = useMemo(() => fairyGears(tables, parseOwnedFairyGear(ownedText)), [tables, ownedText]);
  const storedText = useCalcStore((state) => state.values[fairyGearResultKey(target)]);
  const result = useMemo(() => parseFairyGearResult(storedText), [storedText]);

  const start = () => {
    setRunning(true);
    setFailure(null);
    timer.current = window.setTimeout(() => {
      try {
        const next = runFairyGearRecommendation(calcValues, tables, target, ownedText);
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
      equippedIds,
      removed: equipped.filter((gear) => !result.gearIds.includes(gear.gearId)),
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
      <Text size="sm" mb="sm">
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
                <HorizontalScrollRow itemWidth={GEAR_SLOT_WIDTH}>
                  {shown.recommended.map((gear) => (
                    <Card key={gear.gearId} withBorder padding="sm" h="100%">
                      <Stack gap={4} align="center">
                        <PickerImage path={ICON_PREFIX + gear.gearId} size={PICKER_BUTTON_IMAGE_SIZE} />
                        <Text fw={600} size="sm" ta="center">
                          {gearName(gear)}
                        </Text>
                        <Text size="sm">
                          {translate('optimizer.fairyGear.grade', { grade: gear.grade, star: gear.star })}
                        </Text>
                        <Text size="sm">{translate('optimizer.fairyGear.points', { points: gear.setPoint })}</Text>
                        {!shown.equippedIds.includes(gear.gearId) && (
                          <Badge size="sm" variant="light" pos="absolute" top={BADGE_OFFSET} right={BADGE_OFFSET}>
                            {translate('optimizer.fairyGear.newBadge')}
                          </Badge>
                        )}
                      </Stack>
                    </Card>
                  ))}
                </HorizontalScrollRow>
                {shown.removed.length > 0 && (
                  <Text size="sm">
                    {translate('optimizer.fairyGear.removed', { list: shown.removed.map(gearName).join(LIST_JOINER) })}
                  </Text>
                )}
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
