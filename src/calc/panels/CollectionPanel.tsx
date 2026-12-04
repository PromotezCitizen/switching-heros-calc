/** 도감 효과 (공격력·체력 증가) */
import { useTranslation } from 'react-i18next';
import { List, Stack } from '@mantine/core';
import { ENCYCLOPEDIA_FIELDS } from '@/calc/sources/textLines/collection';
import type { TabPanelProps } from '@/calc/types';
import { ScreenValueInput } from '@/calc/panels/TextLinesFields';

export default function CollectionPanel({ values, setValue }: TabPanelProps) {
  const { t: translate } = useTranslation();
  return (
    <Stack gap="xs">
      <List size="sm" spacing={2}>
        {(translate('calc.collection.help', { returnObjects: true }) as unknown as string[]).map((line) => (
          <List.Item key={line}>{line}</List.Item>
        ))}
      </List>
      {ENCYCLOPEDIA_FIELDS.map((field) => (
        <ScreenValueInput
          key={field.id}
          values={values}
          setValue={setValue}
          fieldId={field.id}
          translationPrefix={`calc.collection.fields.${field.id}`}
        />
      ))}
    </Stack>
  );
}
