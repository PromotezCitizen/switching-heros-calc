/** 칭호 "누적 능력치 확인" (공격력·체력 증가) */
import { useTranslation } from 'react-i18next';
import { List, Stack } from '@mantine/core';
import { TITLE_FIELDS } from '@/calc/sources/textLines/collection';
import type { TabPanelProps } from '@/calc/types';
import { ScreenValueInput } from '@/calc/panels/TextLinesFields';

export default function TitlePanel({ values, setValue }: TabPanelProps) {
  const { t: translate } = useTranslation();
  return (
    <Stack gap="xs">
      <List size="sm" spacing={2}>
        {(translate('calc.title.help', { returnObjects: true }) as unknown as string[]).map((line) => (
          <List.Item key={line}>{line}</List.Item>
        ))}
      </List>
      {TITLE_FIELDS.map((field) => (
        <ScreenValueInput
          key={field.id}
          values={values}
          setValue={setValue}
          fieldId={field.id}
          translationPrefix={`calc.title.fields.${field.id}`}
        />
      ))}
    </Stack>
  );
}
