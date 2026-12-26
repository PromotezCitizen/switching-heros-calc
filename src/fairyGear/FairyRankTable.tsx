import { useTranslation } from 'react-i18next';
import { Table } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import { layoutRank, type RankedLayout } from '@/fairyGear/fairySetCompare';

/** 보여 주는 순위 수. 지금 장착이 이 밖이면 한 줄 더 */
const SHOWN_RANKS = 5;

interface Props {
  ranking: RankedLayout[];
  attributeName: (attribute: string) => string;
  /** 지금 장착과의 차이 (log10) → 글 */
  versusText: (diffLog: number) => string;
}

/** 가진 가호로 만들 수 있는 배치의 순위 */
export default function FairyRankTable({ ranking, attributeName, versusText }: Props) {
  const { t: translate } = useTranslation();
  const equippedLog = ranking.find((layout) => layout.equipped)?.log ?? 0;
  const shown = ranking.filter((layout, index) => index < SHOWN_RANKS || layout.equipped);
  return (
    <Table.ScrollContainer minWidth={CONSTS.badgeSim.TABLE_MIN_WIDTH}>
      <Table verticalSpacing={4}>
        <Table.Thead>
          <Table.Tr>
            {(['rank', 'layout', 'stage', 'versus'] as const).map((column) => (
              <Table.Th key={column}>{translate(`optimizer.fairyGear.compare.rankColumns.${column}`)}</Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {shown.map((layout) => (
            <Table.Tr key={layout.sets.map(({ attribute, count }) => attribute + count).join() || 'none'}>
              <Table.Td>
                {translate('optimizer.fairyGear.compare.rank', { rank: layoutRank(ranking, layout.log) })}
              </Table.Td>
              <Table.Td>
                {layout.sets.map(({ attribute, count }) => `${attributeName(attribute)} ${count}`).join(', ') ||
                  translate('optimizer.fairyGear.compare.nothingEquipped')}
                {layout.equipped && translate('optimizer.fairyGear.compare.equipped')}
              </Table.Td>
              <Table.Td>
                {layout.sets.map(({ stage }) => translate('optimizer.fairyGear.compare.stage', { stage })).join(', ') ||
                  '-'}
              </Table.Td>
              <Table.Td fw={700}>
                {layout.equipped
                  ? translate('optimizer.fairyGear.compare.baseline')
                  : versusText(layout.log - equippedLog)}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
