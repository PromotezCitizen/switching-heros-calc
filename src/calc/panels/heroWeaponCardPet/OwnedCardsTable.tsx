import { useTranslation } from 'react-i18next';
import { Accordion, Box, Group, Image, List, Paper, Stack, Text } from '@mantine/core';
import LazySelect from '@/components/LazySelect';
import SectionTitle from '@/components/SectionTitle';
import { CONSTS } from '@/CONSTS';
import type { StatTables } from '@/data/statTables';
import { cardDisplayStar, cardGrades, cardIds, cardRowsOf } from '@/calc/sources/heroWeaponCardPet/card';
import { iconUrl } from '@/calc/panels/heroWeaponCardPet/IconPicker';
import { useCardNames } from '@/calc/panels/heroWeaponCardPet/cardPanelParts';
import { formatOwnedCards, parseOwnedCards, type OwnedCard } from '@/cardOptimizer/loadout';
import { useCalcStore } from '@/store/useCalcStore';
import { OWNED_CARDS_KEY } from '@/usb/saveImport/ownedCards';

const { CARD_ICON_PREFIX } = CONSTS.heroWeaponCardPet.card;
const { UNUSED_OPACITY, OWNED_CARD_TILE_MIN_WIDTH } = CONSTS.heroWeaponCardPet.ui;
const { ICON_SIZE, SELECT_WIDTH } = CONSTS.hero.roster;
const NOT_OWNED = '';

interface GradeGroup {
  /** 묶음의 첫 등급 (카드의 가장 낮은 등급) */
  grade: string;
  /** 등급이 여러 개인 카드 묶음 (SSS 이상): 타일에 등급 고르기를 둔다 */
  multiGrade: boolean;
  cardIds: string[];
}

/** 카드를 가장 낮은 등급으로 묶는다 (Card 표 순서: B, A, S, SS, SSS 이상) */
function gradeGroups(tables: StatTables): GradeGroup[] {
  const groups: GradeGroup[] = [];
  for (const cardId of cardIds(tables)) {
    const grades = cardGrades(tables, cardId);
    const last = groups[groups.length - 1];
    if (last && last.grade === grades[0]) last.cardIds.push(cardId);
    else groups.push({ grade: grades[0], multiGrade: grades.length > 1, cardIds: [cardId] });
  }
  return groups;
}

/**
 * 보유 카드: 등급 묶음마다 카드 타일 (아이콘, 이름, 성. "없음" = 미보유). 등급이 여러 개인 카드만 등급 고르기가 있다.
 * 저장 칸은 공통 값 account.cardOwned (폰 불러오기와 같은 글 형식).
 * 편성 칸에서 카드를 고를 때의 기본 등급 · 성과 카드 추천 후보로 쓰인다. 마크 칸 세트는 화면에 보이지 않고 불러온 값을 그대로 둔다
 */
export default function OwnedCardsTable({ tables }: { tables: StatTables }) {
  const { t: translate } = useTranslation();
  const { cardName } = useCardNames();
  const ownedText = useCalcStore((state) => state.values[OWNED_CARDS_KEY] ?? '');
  const setStoreValue = useCalcStore((state) => state.setValue);
  const owned = parseOwnedCards(ownedText);
  const ownedById = new Map(owned.map((card) => [card.cardId, card]));

  /** 카드 하나의 성을 바꾼다 (빈 값 = 미보유로 목록에서 뺌). 마크 세트는 있던 그대로 */
  const changeStar = (cardId: string, star: string) => {
    const others = owned.filter((card) => card.cardId !== cardId);
    const previous = ownedById.get(cardId);
    const next: OwnedCard[] = star ? [...others, { cardId, star, setsByMark: previous?.setsByMark ?? [] }] : others;
    setStoreValue(OWNED_CARDS_KEY, formatOwnedCards(next));
  };

  const tile = (cardId: string, multiGrade: boolean) => {
    const card = ownedById.get(cardId);
    const rows = cardRowsOf(tables, cardId);
    const row = card ? rows.find((candidate) => candidate.star === card.star) : undefined;
    const grade = row?.grade ?? NOT_OWNED;
    const name = cardName(cardId);
    const none = { value: NOT_OWNED, label: translate('calc.card.none') };
    const starChoices = (ofGrade: string) =>
      rows
        .filter((candidate) => candidate.grade === ofGrade)
        .map((candidate) => ({
          value: candidate.star,
          label: translate('calc.card.starText', { star: cardDisplayStar(tables, candidate) }),
        }));
    return (
      <Paper key={cardId} withBorder p={6} style={{ opacity: card ? undefined : UNUSED_OPACITY }}>
        <Stack gap={4}>
          <Group gap={6} wrap="nowrap">
            <Image src={iconUrl(CARD_ICON_PREFIX + cardId)} w={ICON_SIZE} h={ICON_SIZE} fit="contain" alt="" />
            <Text size="sm" truncate>
              {name}
            </Text>
          </Group>
          <Group gap={6} wrap="nowrap">
            {multiGrade && (
              // 등급을 고르면 그 등급 첫 성, "없음" 이면 미보유
              <LazySelect
                size="xs"
                w={SELECT_WIDTH}
                aria-label={translate('calc.card.ownedGradeLabel', { name })}
                data={[none, ...cardGrades(tables, cardId).map((value) => ({ value, label: value }))]}
                value={grade}
                allowDeselect={false}
                onChange={(next) =>
                  changeStar(
                    cardId,
                    next ? (rows.find((candidate) => candidate.grade === next)?.star ?? NOT_OWNED) : NOT_OWNED,
                  )
                }
              />
            )}
            {/* 등급이 하나인 카드는 성 고르기의 "없음" 이 미보유 */}
            <LazySelect
              size="xs"
              w={SELECT_WIDTH}
              aria-label={translate('calc.card.ownedStarLabel', { name })}
              disabled={multiGrade && !grade}
              data={multiGrade ? starChoices(grade) : [none, ...starChoices(rows[0]?.grade ?? NOT_OWNED)]}
              value={row ? row.star : multiGrade ? null : NOT_OWNED}
              allowDeselect={false}
              onChange={(next) =>
                multiGrade ? next && changeStar(cardId, next) : changeStar(cardId, next ?? NOT_OWNED)
              }
            />
          </Group>
        </Stack>
      </Paper>
    );
  };

  return (
    <Accordion variant="contained">
      <Accordion.Item value="owned">
        <Accordion.Control>{translate('calc.card.ownedTitle', { count: owned.length })}</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="xs">
            <List size="sm" spacing={2}>
              {(translate('calc.card.ownedHelp', { returnObjects: true }) as unknown as string[]).map((line) => (
                <List.Item key={line}>{line}</List.Item>
              ))}
            </List>
            {gradeGroups(tables).map((group) => (
              <Stack key={group.grade} gap={4}>
                <SectionTitle>
                  {translate('calc.card.ownedGroup', {
                    grade: group.multiGrade
                      ? translate('calc.card.ownedGroupAbove', { grade: group.grade })
                      : group.grade,
                    owned: group.cardIds.filter((cardId) => ownedById.has(cardId)).length,
                    total: group.cardIds.length,
                  })}
                </SectionTitle>
                {/* auto-fill: 카드가 적은 묶음도 빈 열을 남겨, 모든 묶음의 타일 폭이 같다 (줄을 채우려고 타일을 늘리지 않는다) */}
                <Box
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${OWNED_CARD_TILE_MIN_WIDTH}px), 1fr))`,
                    gap: 'var(--mantine-spacing-xs)',
                  }}
                >
                  {group.cardIds.map((cardId) => tile(cardId, group.multiGrade))}
                </Box>
              </Stack>
            ))}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}
