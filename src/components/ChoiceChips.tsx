import type { ReactNode } from 'react';
import { Chip, Group, Input } from '@mantine/core';
import { CONSTS } from '@/CONSTS';
import LazySelect from '@/components/LazySelect';

export interface ChoiceOption {
  value: string;
  label: string;
}

interface ChoiceChipsProps {
  label?: ReactNode;
  value: string;
  options: ChoiceOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** true 면 체크 표시 없이 고른 버튼만 색으로 칠한다 (버튼 폭이 고를 때 바뀌지 않음) */
  plain?: boolean;
}

/**
 * 고르기 칸. 선택지가 적으면 버튼으로 다 보여 주고 (한 번 눌러 고름, 개수와 상관없이 같은 모양),
 * 많으면 드롭다운 (칸 하나만 차지)
 */
/** 체크 표시를 숨기고, 고르든 안 고르든 글자 좌우 여백을 같게 (좁게) 둔다 */
const PLAIN_CHIP_STYLES = {
  iconWrapper: { display: 'none' },
  label: { paddingInline: CONSTS.display.PLAIN_CHIP_PADDING_X },
} as const;

export default function ChoiceChips({ label, value, options, onChange, disabled, plain }: ChoiceChipsProps) {
  if (options.length > CONSTS.display.CHOICE_BUTTONS_MAX_OPTIONS) {
    return (
      <LazySelect
        label={label}
        data={options}
        value={value}
        disabled={disabled}
        allowDeselect={false}
        onChange={(next) => next !== null && onChange(next)}
      />
    );
  }
  const buttons = (
    <Chip.Group multiple={false} value={value} onChange={(next) => onChange(String(next))}>
      <Group gap={4}>
        {options.map((option) => (
          <Chip
            key={option.value}
            value={option.value}
            disabled={disabled}
            variant={plain ? 'filled' : 'outline'}
            size="xs"
            styles={plain ? PLAIN_CHIP_STYLES : undefined}
          >
            {option.label}
          </Chip>
        ))}
      </Group>
    </Chip.Group>
  );
  return label ? <Input.Wrapper label={label}>{buttons}</Input.Wrapper> : buttons;
}
