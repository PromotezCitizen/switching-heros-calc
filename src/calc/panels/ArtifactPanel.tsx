/** 연성 "능력치 합계" 15줄: 게임 목록과 같은 순서의 세로 목록 */
import { useTranslation } from 'react-i18next';
import { List, Stack } from '@mantine/core';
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
      <NumberField
        storeKey={CALC_KEY_PREFIX + CONSTS.masteryRuneBuff.ALCHEMY_SAME_GRADE_FIELD}
        label={translate('calc.artifact.sameGradeLabel')}
        min={0}
        max={CONSTS.masteryRuneBuff.ALCHEMY_SLOTS}
      />
    </Stack>
  );
}
