import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Stack, Table, Text, Title } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import { statLabel, type StatDescriptions } from '@/calc/statText';
import type { CalcValues } from '@/calc/types';
import { valuesWithLoadout } from '@/cardOptimizer/loadout';
import type { StatTables } from '@/data/statTables';
import { allocationFromValues, chancesOfAllocation } from '@/masteryOptimizer/evaluate';
import type { Allocation } from '@/masteryOptimizer/rules';
import type { OptimizerInputs } from '@/masteryOptimizer/snapshot';
import { averageItemLevel, artifactUniqueItems } from '@/uniqueOptimizer/artifactUniqueSlots';
import type { UniquePick } from '@/uniqueOptimizer/runUniqueRecommendation';
import {
  UNIQUE_CANDIDATES,
  applyLoadout,
  artifactAssignment,
  baseValues,
  uniqueResources,
} from '@/uniqueOptimizer/uniqueLoadout';

const { UNIQUE_CHANCE_DECIMALS } = CONSTS.display;
const SLOT_VALUE_DECIMALS = 2;
const ITEM_JOINER = ', ';
const TABLE_MIN_WIDTH = 280;

interface Props {
  /** 특성 대상 묶음의 프리셋 칸 (특성 추천과 같은 입력) */
  calcValues: CalcValues;
  tables: StatTables;
  descriptions: StatDescriptions;
  inputs: OptimizerInputs;
  /** 추천한 유니크 옵션 배치와 그때의 지금 배치 */
  pick: UniquePick;
  /** 추천한 특성 배분 (추천 뒤 확률을 셀 때) */
  allocation: Allocation;
}

function formatChance(value: number | undefined): string {
  return Number((value ?? 0).toFixed(UNIQUE_CHANCE_DECIMALS)).toLocaleString('ko-KR');
}

/**
 * 특성 추천을 "유니크까지" 돌린 결과의 유니크 옵션 부분 (보기 전용): 확률별 지금, 추천 뒤 확률,
 * 아티팩트 장비마다 달 옵션, 전승된 능력 칸마다 달 옵션
 */
function UniqueResultView({ calcValues, tables, descriptions, inputs, pick, allocation }: Props) {
  const { t: translate } = useTranslation();
  const resources = useMemo(() => uniqueResources(calcValues, tables), [calcValues, tables]);
  const traits = useMemo(() => masteryTraits(tables.Mastery), [tables]);
  // 특성 추천과 같이 카드는 비운다
  const noCardValues = useMemo(() => valuesWithLoadout(calcValues, tables, []), [calcValues, tables]);
  const items = useMemo(() => artifactUniqueItems(calcValues) ?? [], [calcValues]);
  const chances = useMemo(() => {
    if (!resources) return null;
    const recommended = applyLoadout(baseValues(noCardValues, resources), resources, pick.loadout);
    const current = allocationFromValues(noCardValues, traits);
    return {
      now: chancesOfAllocation(noCardValues, traits, tables, current, inputs.target, inputs.damage),
      after: chancesOfAllocation(recommended, traits, tables, allocation, inputs.target, inputs.damage),
    };
  }, [resources, noCardValues, traits, tables, pick, allocation, inputs]);
  const assignment = useMemo(
    () => (resources ? artifactAssignment(pick.loadout.artifact, resources.itemSlotCounts) : null),
    [resources, pick],
  );
  if (!resources) return null;

  const optionName = (stat: string): string =>
    stat ? translate(`calc.summary.rows.${stat}`, { defaultValue: statLabel(descriptions, stat) }) : '-';

  return (
    <Stack gap="sm">
      <Title order={4}>{translate('optimizer.unique.title')}</Title>
      <Text size="sm">
        {translate('optimizer.unique.resources', {
          slots: resources.itemSlotCounts.reduce((sum, count) => sum + count, 0),
          items: resources.itemSlotCounts.filter((count) => count > 0).length,
          level: averageItemLevel(items).toLocaleString('ko-KR'),
          value: resources.slotValue.toFixed(SLOT_VALUE_DECIMALS),
          inherit: resources.inheritSlots.length,
        })}
      </Text>
      {chances && (
        <Table.ScrollContainer minWidth={TABLE_MIN_WIDTH}>
          <Table striped withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{translate('optimizer.unique.chance')}</Table.Th>
                <Table.Th>{translate('optimizer.unique.now')}</Table.Th>
                <Table.Th>{translate('optimizer.unique.after')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {UNIQUE_CANDIDATES.map((chance) => (
                <Table.Tr key={chance}>
                  <Table.Td>{optionName(chance)}</Table.Td>
                  <Table.Td>{formatChance(chances.now[chance])}%</Table.Td>
                  <Table.Td fw={600}>{formatChance(chances.after[chance])}%</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <Text fw={600}>{translate('optimizer.unique.artifactTitle')}</Text>
      <Text size="sm">
        {UNIQUE_CANDIDATES.filter((chance) => (pick.loadout.artifact[chance] ?? 0) > 0)
          .map((chance) =>
            translate('optimizer.unique.slotCount', { name: optionName(chance), count: pick.loadout.artifact[chance] }),
          )
          .join(ITEM_JOINER) || '-'}
      </Text>
      {assignment && (
        <Table.ScrollContainer minWidth={TABLE_MIN_WIDTH}>
          <Table striped withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{translate('optimizer.unique.item')}</Table.Th>
                <Table.Th>{translate('optimizer.unique.now')}</Table.Th>
                <Table.Th>{translate('optimizer.unique.after')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {assignment.map((stats, index) => (
                <Table.Tr key={index}>
                  <Table.Td>{translate('optimizer.unique.itemNumber', { number: index + 1 })}</Table.Td>
                  <Table.Td>
                    {(items[index]?.slots ?? []).map((slot) => optionName(slot.stat)).join(ITEM_JOINER) || '-'}
                  </Table.Td>
                  <Table.Td>{stats.map(optionName).join(ITEM_JOINER) || '-'}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <Text fw={600}>{translate('optimizer.unique.inheritTitle')}</Text>
      {resources.inheritSlots.length > 0 ? (
        <Table.ScrollContainer minWidth={TABLE_MIN_WIDTH}>
          <Table striped withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{translate('optimizer.unique.inheritSlot')}</Table.Th>
                <Table.Th>{translate('optimizer.unique.now')}</Table.Th>
                <Table.Th>{translate('optimizer.unique.after')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {resources.inheritSlots.map((slot, position) => {
                const stat = pick.loadout.inherit[position] ?? '';
                const value = resources.inheritValues[slot.grade]?.[stat];
                return (
                  <Table.Tr key={slot.index}>
                    <Table.Td>
                      {translate('optimizer.unique.inheritSlotName', { number: slot.index, grade: slot.grade })}
                    </Table.Td>
                    <Table.Td>{optionName(pick.current.inherit[position] ?? '')}</Table.Td>
                    <Table.Td>
                      {optionName(stat)}
                      {value !== undefined ? ` ${value.toLocaleString('ko-KR')}%` : ''}
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : (
        <Text size="sm">{translate('optimizer.unique.inheritNone')}</Text>
      )}
    </Stack>
  );
}

export default memo(UniqueResultView);
