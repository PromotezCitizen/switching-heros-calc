import { useTranslation } from 'react-i18next';
import { List, Stack, TextInput } from '@mantine/core';
import SectionTitle from '@/components/SectionTitle';
import { CONSTS } from '@/CONSTS';
import {
  TRAINING_LEVEL_FIELDS,
  TRAINING_STAGE_FIELD,
  trainingItemNumber,
  trainingMaxStage,
  trainingScreenStage,
  trainingSlotRows,
  trainingStageEntered,
} from '@/calc/sources/trainingRelic/training';
import { statLabel } from '@/calc/statText';
import type { TabPanelProps } from '@/calc/types';

const MIN_LEVEL = CONSTS.emptyInput.LEVEL;

/** 훈련: 게임 화면 단계 + 현재 단계 항목 레벨 4칸 */
export default function TrainingPanel({ values, setValue, tables, descriptions }: TabPanelProps) {
  const { t: translate } = useTranslation();
  const stageEntered = trainingStageEntered(values);
  const maxScreenStage = trainingScreenStage(trainingMaxStage(tables));
  const slotRows = trainingSlotRows(values, tables);

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <SectionTitle>{translate('calc.training.stageTitle')}</SectionTitle>
        <List size="sm" spacing={2}>
          {(translate('calc.training.stageHelp', { returnObjects: true }) as unknown as string[]).map((line) => (
            <List.Item key={line}>{line}</List.Item>
          ))}
        </List>
        <TextInput
          type="number"
          inputMode="numeric"
          min={MIN_LEVEL}
          max={maxScreenStage}
          label={translate('calc.training.stageLabel', { max: maxScreenStage })}
          value={values[TRAINING_STAGE_FIELD] ?? ''}
          onChange={(event) => setValue(TRAINING_STAGE_FIELD, event.currentTarget.value)}
        />
      </Stack>

      <Stack gap="xs">
        <SectionTitle>{translate('calc.training.levelsTitle')}</SectionTitle>
        <List size="sm" spacing={2}>
          {(translate('calc.training.levelsHelp', { returnObjects: true }) as unknown as string[]).map((line) => (
            <List.Item key={line}>{line}</List.Item>
          ))}
        </List>
        {/* 항목 라벨이 길어 (예: "전용 스킬 데미지 N% 증가 레벨 (0~3000)") 한 줄에 하나씩 위아래로 */}
        <Stack gap="xs">
          {TRAINING_LEVEL_FIELDS.map((fieldId, index) => {
            const row = slotRows[index];
            if (stageEntered && !row) return null;
            const label =
              stageEntered && row
                ? translate('calc.training.levelForStat', {
                    stat: statLabel(descriptions, row.stat),
                    max: row.maxLevel,
                  })
                : translate('calc.training.levelDefault', { index: trainingItemNumber(index) });
            return (
              <TextInput
                key={fieldId}
                type="number"
                inputMode="numeric"
                min={MIN_LEVEL}
                max={stageEntered && row ? row.maxLevel : undefined}
                label={label}
                value={values[fieldId] ?? ''}
                onChange={(event) => setValue(fieldId, event.currentTarget.value)}
              />
            );
          })}
        </Stack>
      </Stack>
    </Stack>
  );
}
