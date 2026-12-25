/** 가호: 보유 가호 등급·성 (속성별), 장착 가호 10칸. 가호 추천이 이 값을 읽는다 */
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Group, List, Stack, Text, Title } from '@mantine/core';
import AutoGrid from '@/components/AutoGrid';
import SectionTitle from '@/components/SectionTitle';
import { CONSTS } from '@/CONSTS';
import { tableRows, type TableRow } from '@/data/statTables';
import IconPicker, { PickerImage } from '@/calc/panels/heroWeaponCardPet/IconPicker';
import { unique } from '@/calc/sources/heroWeaponCardPet/shared';
import { CALC_KEY_PREFIX } from '@/calc/storeKeys';
import type { TabPanelProps } from '@/calc/types';
import { useCalcStore } from '@/store/useCalcStore';
import {
  EQUIPPED_FAIRY_GEAR_FIELD,
  OWNED_FAIRY_GEAR_FIELD,
  equippedFairyGearSlots,
  equippedFairyGearSlotsText,
  formatOwnedFairyGear,
  parseOwnedFairyGear,
} from '@/usb/saveImport/fairyGearValues';

const { ATTRIBUTES, GEARS_PER_ATTRIBUTE, ICON_PREFIX, SLOT_COUNT, TABLES } = CONSTS.fairyGear;
const { PICKER_BUTTON_IMAGE_SIZE, UNUSED_OPACITY } = CONSTS.heroWeaponCardPet.ui;
/** 가호 칸 하나의 최소 폭과 안쪽 여백 (px): 속성 하나의 5개가 한 줄에, 등급 버튼 6개가 한 줄에 들어가는 크기 */
const CARD_MIN_WIDTH = 188;
const CARD_PADDING = 8;
/** 안내 줄 (calc.fairyGear.help.<키>) */
const HELP_KEYS = ['owned', 'import', 'notCounted'] as const;

/** 가호 하나: 성장 단계 순서의 표 줄 (등급, 성, 세트 포인트) */
interface Gear {
  gearId: string;
  attribute: string;
  rows: TableRow[];
}

function useGearName() {
  const { t: translate } = useTranslation();
  /** 속성 안의 번호 (1 ~ 5, 게임의 조각 이름과 같은 번호) */
  const gearName = (gear: Gear) =>
    translate('optimizer.fairyGear.fullName', {
      attribute: translate(`optimizer.fairyGear.attributes.${gear.attribute}`),
      number: ((Number(gear.gearId) - 1) % GEARS_PER_ATTRIBUTE) + 1,
    });
  return { translate, gearName };
}

interface OwnedGearCardProps {
  gear: Gear;
  /** 성장 단계 (없으면 미보유) */
  level: number | undefined;
  /** 성장 단계 바꾸기 (undefined = 없음) */
  onChange: (gearId: string, level: number | undefined) => void;
}

/** 보유 가호 카드 하나 (memo: 그 가호의 등급·성을 바꿀 때만 다시 그린다) */
const OwnedGearCard = memo(function OwnedGearCard({ gear, level, onChange }: OwnedGearCardProps) {
  const { translate, gearName } = useGearName();
  const { gearId, rows } = gear;
  const row = level === undefined ? undefined : rows[Math.min(level, rows.length - 1)];
  const shownGrade = row?.grade ?? '';
  // 등급 버튼: 같은 성이 그 등급에 있으면 유지, 없으면 첫 성
  const pickGrade = (grade: string) => {
    if (!grade) return onChange(gearId, undefined);
    const sameStar = rows.findIndex((candidate) => candidate.grade === grade && candidate.star === row?.star);
    onChange(gearId, sameStar >= 0 ? sameStar : rows.findIndex((candidate) => candidate.grade === grade));
  };
  return (
    <Card withBorder padding={CARD_PADDING} style={{ opacity: row ? undefined : UNUSED_OPACITY }}>
      <Stack gap="xs" align="center">
        <PickerImage path={ICON_PREFIX + gearId} size={PICKER_BUTTON_IMAGE_SIZE} />
        <Text fw={600}>{gearName(gear)}</Text>
        <Group gap={2} justify="center">
          {['', ...unique(rows.map((candidate) => candidate.grade))].map((grade) => (
            <Button
              key={grade || 'none'}
              size="compact-xs"
              variant={grade === shownGrade ? 'filled' : 'default'}
              aria-pressed={grade === shownGrade}
              onClick={() => pickGrade(grade)}
            >
              {grade || translate('calc.fairyGear.none')}
            </Button>
          ))}
        </Group>
        {row && (
          <Group gap={2} justify="center">
            {rows.map(
              (candidate, index) =>
                candidate.grade === row.grade && (
                  <Button
                    key={candidate.star}
                    size="compact-xs"
                    variant={candidate === row ? 'filled' : 'default'}
                    aria-pressed={candidate === row}
                    onClick={() => onChange(gearId, index)}
                  >
                    {translate('calc.fairyGear.starText', { star: candidate.star })}
                  </Button>
                ),
            )}
          </Group>
        )}
        <Text size="sm">
          {row
            ? translate('optimizer.fairyGear.points', { points: row.setPoint })
            : translate('calc.fairyGear.notOwned')}
        </Text>
      </Stack>
    </Card>
  );
});

export default function FairyGearPanel({ values, setValue, tables }: TabPanelProps) {
  const { translate, gearName } = useGearName();
  const gears = useMemo(() => {
    const byId = new Map<string, Gear>();
    for (const row of tableRows(tables[TABLES.GEAR])) {
      const gear = byId.get(row.fairyBlessingId);
      if (gear) gear.rows.push(row);
      else byId.set(row.fairyBlessingId, { gearId: row.fairyBlessingId, attribute: row.attribute, rows: [row] });
    }
    return [...byId.values()];
  }, [tables]);

  const ownedText = values[OWNED_FAIRY_GEAR_FIELD] ?? '';
  const levels = useMemo(
    () => new Map(parseOwnedFairyGear(ownedText).map((owned) => [owned.gearId, owned.level])),
    [ownedText],
  );
  const changeOwned = useCallback(
    (gearId: string, level: number | undefined) => {
      const current = useCalcStore.getState().values[CALC_KEY_PREFIX + OWNED_FAIRY_GEAR_FIELD] ?? '';
      const others = parseOwnedFairyGear(current).filter((owned) => owned.gearId !== gearId);
      setValue(
        OWNED_FAIRY_GEAR_FIELD,
        formatOwnedFairyGear(level === undefined ? others : [...others, { gearId, level }]),
      );
    },
    [setValue],
  );

  const slots = equippedFairyGearSlots(values[EQUIPPED_FAIRY_GEAR_FIELD], SLOT_COUNT);
  const pickSlot = (index: number, gearId: string) =>
    setValue(
      EQUIPPED_FAIRY_GEAR_FIELD,
      equippedFairyGearSlotsText(slots.map((current, at) => (at === index ? gearId : current))),
    );
  /** 고를 수 없는 이유: 다른 칸에 장착 중이거나 보유하지 않음 */
  const disabledReason = (gearId: string, index: number) => {
    const usedAt = slots.indexOf(gearId);
    if (usedAt >= 0 && usedAt !== index) return translate('calc.fairyGear.usedInSlot', { slot: usedAt + 1 });
    return levels.has(gearId) ? undefined : translate('calc.fairyGear.pickNotOwned');
  };

  return (
    <Stack gap="md">
      <SectionTitle>{translate('calc.fairyGear.ownedTitle')}</SectionTitle>
      <List size="sm" spacing={2}>
        {HELP_KEYS.map((key) => (
          <List.Item key={key}>{translate(`calc.fairyGear.help.${key}`)}</List.Item>
        ))}
      </List>
      {ATTRIBUTES.map((attribute) => (
        <Stack key={attribute} gap="xs">
          <Title order={5}>{translate(`optimizer.fairyGear.attributes.${attribute}`)}</Title>
          <AutoGrid minItemWidth={CARD_MIN_WIDTH} gap="var(--mantine-spacing-xs)">
            {gears
              .filter((gear) => gear.attribute === attribute)
              .map((gear) => (
                <OwnedGearCard key={gear.gearId} gear={gear} level={levels.get(gear.gearId)} onChange={changeOwned} />
              ))}
          </AutoGrid>
        </Stack>
      ))}

      <SectionTitle>{translate('calc.fairyGear.equipTitle')}</SectionTitle>
      <Text size="sm">{translate('calc.fairyGear.equipHelp')}</Text>
      <AutoGrid minItemWidth={CARD_MIN_WIDTH} gap="var(--mantine-spacing-xs)">
        {slots.map((equippedId, index) => {
          const slot = index + 1;
          const pickLabel = translate('calc.fairyGear.slotPickLabel', { slot });
          const gear = gears.find((candidate) => candidate.gearId === equippedId);
          const level = levels.get(equippedId);
          const row = gear && level !== undefined ? gear.rows[Math.min(level, gear.rows.length - 1)] : undefined;
          return (
            <Card key={slot} withBorder padding={CARD_PADDING}>
              <Stack gap={4} align="center">
                <Text fw={600} size="sm">
                  {translate('calc.fairyGear.slotName', { slot })}
                </Text>
                <IconPicker
                  label={pickLabel}
                  title={translate('calc.fairyGear.pickTitle', { label: pickLabel })}
                  value={equippedId}
                  emptyName={translate('calc.fairyGear.pickEmpty')}
                  options={[
                    { value: '', label: translate('calc.fairyGear.none'), icon: '' },
                    ...gears.map((candidate) => ({
                      value: candidate.gearId,
                      label: gearName(candidate),
                      icon: ICON_PREFIX + candidate.gearId,
                      group: translate(`optimizer.fairyGear.attributes.${candidate.attribute}`),
                      disabledReason: disabledReason(candidate.gearId, index),
                    })),
                  ]}
                  onPick={(picked) => pickSlot(index, picked)}
                  closeLabel={translate('calc.fairyGear.close')}
                />
                {gear && (
                  <Text size="sm">
                    {row
                      ? translate('optimizer.fairyGear.grade', { grade: row.grade, star: row.star })
                      : translate('calc.fairyGear.notOwned')}
                  </Text>
                )}
              </Stack>
            </Card>
          );
        })}
      </AutoGrid>
    </Stack>
  );
}
