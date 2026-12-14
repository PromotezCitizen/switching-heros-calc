/** 연성 "능력치 합계" 줄: 게임 목록과 같은 순서의 세로 목록. 맨 아래 개수 칸도 같은 줄 모양 (이름 왼쪽, 칸 오른쪽) */
import { useTranslation } from 'react-i18next';
import { Box, Group, List, Stack, Text } from '@mantine/core';
import { GameNumberRow, NumberField } from '@/components/StoreFields';
import { CONSTS } from '@/CONSTS';
import { CALC_KEY_PREFIX } from '@/calc/storeKeys';
import { ARTIFACT_TOTAL_FIELDS } from '@/calc/sources/artifact';

export default function ArtifactPanel() {
  const { t: translate } = useTranslation();
  return (
    <Stack gap="xs">
      <List size="sm" spacing={2} mb="xs">
        {(translate('calc.artifact.help', { returnObjects: true }) as unknown as string[]).map((line) => (
          <List.Item key={line}>{line}</List.Item>
        ))}
      </List>
      {ARTIFACT_TOTAL_FIELDS.map((field) => (
        <GameNumberRow
          key={field.id}
          storeKey={CALC_KEY_PREFIX + field.id}
          label={translate(`calc.artifact.fields.${field.id}.label`)}
          example={translate(`calc.artifact.fields.${field.id}.example`)}
        />
      ))}
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="md">
        <Stack gap={0} pt={6} style={{ flex: 1, minWidth: 0 }}>
          <Text size="sm">{translate('calc.artifact.sameGradeLabel')}</Text>
          <Text size="xs">{translate('calc.artifact.sameGradeNote')}</Text>
        </Stack>
        <Box w={CONSTS.display.LIST_INPUT_WIDTH}>
          <NumberField
            storeKey={CALC_KEY_PREFIX + CONSTS.masteryRuneBuff.ALCHEMY_SAME_GRADE_FIELD}
            label={translate('calc.artifact.sameGradeLabel')}
            hideLabel
            min={0}
            max={CONSTS.masteryRuneBuff.ALCHEMY_SLOTS}
          />
        </Box>
      </Group>
    </Stack>
  );
}
