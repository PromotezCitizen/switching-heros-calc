import { useDeferredValue, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Group, Stack, Text } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { chancesFromLines } from '@/calc/sources/masteryRuneBuff/chances';
import { linesByGroup } from '@/calc/sources/summary/summary';
import { calcValuesOf } from '@/calc/storeKeys';
import { CALC_TAB_GROUPS, groupTabs } from '@/calc/tabGroups';
import { useStatTables } from '@/data/statTables';
import { useCalcStore } from '@/store/useCalcStore';

const { UNIQUE_CHANCES, UNIQUE_CHANCE_DECIMALS, UNIQUE_CHANCE_WIDTH } = CONSTS.display;
/** 모든 탭 (종합 탭 빼고) 과 그 탭들이 읽는 표 */
const GROUPS = CALC_TAB_GROUPS.map((group) => ({
  id: group.id,
  tabs: groupTabs(group.tabIds).filter((tab) => tab.id !== CONSTS.summary.TAB_ID),
}));
const TABLE_NAMES = [...new Set(GROUPS.flatMap((group) => group.tabs).flatMap((tab) => tab.tableNames ?? []))];

/**
 * 지금 보는 프리셋의 유니크 옵션 확률 (게임 프로필 창의 ⓤ 줄, 연타 빼고): 모든 탭 값을 합쳐 대미지 계산과 같은 함수로 낸다.
 * 모든 칸을 읽으므로 계산은 미뤄서 (useDeferredValue) 입력이 느려지지 않게 한다. 보기 전용
 */
export default function UniqueChances() {
  const { t: translate } = useTranslation();
  const loaded = useStatTables(TABLE_NAMES);
  const storeValues = useDeferredValue(useCalcStore((state) => state.values));
  const chances = useMemo(() => {
    if (loaded.status !== 'ready') return null;
    const values = calcValuesOf(storeValues);
    const lines = linesByGroup(GROUPS, values, loaded.data).flatMap((group) => group.lines);
    return chancesFromLines(lines, values, loaded.data);
  }, [loaded, storeValues]);
  if (!chances) return null;
  return (
    <Stack gap={4}>
      <Text fw={600} size="sm">
        {translate('account.preset.unique')}
      </Text>
      <Group gap="md">
        {UNIQUE_CHANCES.map((chance) => (
          <Stack key={chance} gap={0} w={UNIQUE_CHANCE_WIDTH}>
            <Text size="xs">{translate(`calc.summary.rows.${chance}`)}</Text>
            <Text size="sm" fw={600}>
              {translate('account.preset.uniqueValue', {
                value: Number((chances[chance] ?? 0).toFixed(UNIQUE_CHANCE_DECIMALS)).toLocaleString('ko-KR'),
              })}
            </Text>
          </Stack>
        ))}
      </Group>
    </Stack>
  );
}
