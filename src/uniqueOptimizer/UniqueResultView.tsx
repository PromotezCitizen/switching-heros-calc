import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Stack, Table, Text } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import { statLabel, type StatDescriptions } from '@/calc/statText';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { chancesOfAllocation } from '@/masteryOptimizer/evaluate';
import type { Allocation } from '@/masteryOptimizer/rules';
import type { OptimizerInputs } from '@/masteryOptimizer/snapshot';
import { averageItemLevel, artifactUniqueItems } from '@/uniqueOptimizer/artifactUniqueSlots';
import type { UniquePick } from '@/uniqueOptimizer/runUniqueRecommendation';
import {
  UNIQUE_CANDIDATES,
  applyLoadout,
  artifactCombos,
  baseValues,
  uniqueResources,
} from '@/uniqueOptimizer/uniqueLoadout';

const { UNIQUE_CHANCE_DECIMALS } = CONSTS.display;
const SLOT_VALUE_DECIMALS = 2;
const GRADE_JOINER = ', ';
const EMPTY = '-';
/** 표 한 열의 폭 (px): 이름 열과 확률 열 모두 같다 */
const COLUMN_WIDTH = 120;
/** 열 수 = 이름 열 + 확률 5종 */
const COLUMN_COUNT = UNIQUE_CANDIDATES.length + 1;
/** 장비 유니크 옵션 조합 표: 조합 열은 두 열 폭 */
const COMBO_COLUMN_WIDTH = COLUMN_WIDTH * 2;
const COMBO_JOINER = ' + ';

interface Props {
  /** 특성 대상 묶음의 프리셋 칸 (특성 추천과 같은 입력) */
  calcValues: CalcValues;
  tables: StatTables;
  descriptions: StatDescriptions;
  inputs: OptimizerInputs;
  /** 유니크까지 돌린 결과면 추천한 유니크 옵션 배치. 없으면 지금 유니크 칸 그대로 */
  pick?: UniquePick;
  /** 추천한 특성 배분 (추천 뒤 확률을 셀 때) */
  allocation: Allocation;
  /** 아티팩트 배치가 모든 대상 공통 배치면 그 배치를 정한 대상 이름 */
  gearBaseName?: string;
}

function formatChance(value: number | undefined): string {
  return Number((value ?? 0).toFixed(UNIQUE_CHANCE_DECIMALS)).toLocaleString('ko-KR');
}

/**
 * 특성 추천 결과의 확률 표 (보기 전용): 열 = 확률 5종, 줄 = 추천 뒤 확률.
 * "유니크까지" 결과면 전승 능력 칸 수 줄, 장비 하나에 같이 넣을 옵션과 장비 수 표, 자원 요약을 더한다.
 * 지금 장비 칸 수로 나눌 수 없는 결과는 조합 표 대신 장비 유니크 칸 수 줄을 보인다.
 * 아티팩트 배치가 모든 대상 공통 배치면 그 사실을 한 줄로 알린다
 */
function UniqueResultView({ calcValues, tables, descriptions, inputs, pick, allocation, gearBaseName }: Props) {
  const { t: translate } = useTranslation();
  const resources = useMemo(() => uniqueResources(calcValues, tables), [calcValues, tables]);
  const traits = useMemo(() => masteryTraits(tables.Mastery), [tables]);
  const items = useMemo(() => artifactUniqueItems(calcValues) ?? [], [calcValues]);
  // 추천 특성 배분 (유니크까지면 추천 배치도) 을 넣은 확률
  const chances = useMemo(() => {
    const values =
      pick && resources ? applyLoadout(baseValues(calcValues, resources), resources, pick.loadout) : calcValues;
    return chancesOfAllocation(values, traits, tables, allocation, inputs.target, inputs.damage);
  }, [resources, calcValues, traits, tables, pick, allocation, inputs]);
  // 전승 능력: 옵션마다 칸 수, 등급이 섞이면 등급별 칸 수
  const inheritCells = useMemo(() => {
    const byStat = new Map<string, Map<string, number>>();
    if (pick && resources) {
      resources.inheritSlots.forEach((slot, position) => {
        const stat = pick.loadout.inherit[position] ?? '';
        if (!stat) return;
        const grades = byStat.get(stat) ?? new Map<string, number>();
        grades.set(slot.grade, (grades.get(slot.grade) ?? 0) + 1);
        byStat.set(stat, grades);
      });
    }
    return byStat;
  }, [resources, pick]);

  const combos = useMemo(
    () => (pick && resources ? artifactCombos(pick.loadout.artifact, resources.itemSlotCounts) : null),
    [pick, resources],
  );

  const optionName = (stat: string): string =>
    translate(`calc.summary.rows.${stat}`, { defaultValue: statLabel(descriptions, stat) });
  const slotText = (count: number): string => (count > 0 ? translate('optimizer.unique.slots', { count }) : EMPTY);
  const inheritText = (stat: string): string => {
    const grades = inheritCells.get(stat);
    if (!grades) return EMPTY;
    const total = [...grades.values()].reduce((sum, count) => sum + count, 0);
    if (grades.size === 1) return slotText(total);
    return `${slotText(total)} (${[...grades].map(([grade, count]) => `${grade} ${count}`).join(GRADE_JOINER)})`;
  };
  const showUnique = Boolean(pick && resources);

  return (
    <Stack gap={4}>
      {showUnique && (
        <Text fw={600} size="sm">
          {translate('optimizer.unique.title')}
        </Text>
      )}
      {/* 내용만큼만 차지하는 작은 표 */}
      <Table.ScrollContainer minWidth={0}>
        <Table
          withTableBorder
          withColumnBorders
          fz="sm"
          w={COLUMN_WIDTH * COLUMN_COUNT}
          verticalSpacing="xs"
          horizontalSpacing="md"
          style={{ tableLayout: 'fixed' }}
        >
          {/* 열마다 같은 폭 */}
          <colgroup>
            {Array.from({ length: COLUMN_COUNT }, (_, index) => (
              <col key={index} style={{ width: COLUMN_WIDTH }} />
            ))}
          </colgroup>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              {UNIQUE_CANDIDATES.map((chance) => (
                <Table.Th key={chance}>{optionName(chance)}</Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            <Table.Tr>
              <Table.Th>{translate('optimizer.unique.chance')}</Table.Th>
              {UNIQUE_CANDIDATES.map((chance) => (
                <Table.Td key={chance} fw={700}>
                  {formatChance(chances[chance])}%
                </Table.Td>
              ))}
            </Table.Tr>
            {showUnique && pick && (
              <>
                {!combos && (
                  <Table.Tr>
                    <Table.Th>{translate('optimizer.unique.artifactRow')}</Table.Th>
                    {UNIQUE_CANDIDATES.map((chance) => (
                      <Table.Td key={chance}>{slotText(pick.loadout.artifact[chance] ?? 0)}</Table.Td>
                    ))}
                  </Table.Tr>
                )}
                <Table.Tr>
                  <Table.Th>{translate('optimizer.unique.inheritRow')}</Table.Th>
                  {UNIQUE_CANDIDATES.map((chance) => (
                    <Table.Td key={chance}>{inheritText(chance)}</Table.Td>
                  ))}
                </Table.Tr>
              </>
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {combos && (
        <Table.ScrollContainer minWidth={0}>
          <Table
            withTableBorder
            withColumnBorders
            fz="sm"
            w={COMBO_COLUMN_WIDTH + COLUMN_WIDTH}
            verticalSpacing="xs"
            horizontalSpacing="md"
            style={{ tableLayout: 'fixed' }}
          >
            <colgroup>
              <col style={{ width: COMBO_COLUMN_WIDTH }} />
              <col style={{ width: COLUMN_WIDTH }} />
            </colgroup>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{translate('optimizer.unique.combo')}</Table.Th>
                <Table.Th>{translate('optimizer.unique.comboItems')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {combos.map(({ stats, items: count }) => (
                <Table.Tr key={stats.join()}>
                  <Table.Td>{stats.map(optionName).join(COMBO_JOINER)}</Table.Td>
                  <Table.Td>{translate('optimizer.unique.items', { count })}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {showUnique && gearBaseName && (
        <Text size="xs">{translate('optimizer.gearBase.common', { base: gearBaseName })}</Text>
      )}
      {showUnique && resources && (
        <Text size="xs">
          {translate('optimizer.unique.resources', {
            slots: resources.itemSlotCounts.reduce((sum, count) => sum + count, 0),
            items: resources.itemSlotCounts.filter((count) => count > 0).length,
            level: averageItemLevel(items).toLocaleString('ko-KR'),
            value: resources.slotValue.toFixed(SLOT_VALUE_DECIMALS),
            inherit: resources.inheritSlots.length,
          })}
        </Text>
      )}
    </Stack>
  );
}

export default memo(UniqueResultView);
