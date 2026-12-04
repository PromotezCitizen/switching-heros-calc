import { useState } from 'react';
import { Combobox, Select, TextInput, type SelectProps } from '@mantine/core';

type SelectData = SelectProps['data'];
/** 크기를 안 주면 xs: 누르기 전 칸 (TextInput, 테마 기본 xs) 과 누른 뒤 Select (테마 기본 없음) 의 크기를 같게 */
const DEFAULT_SIZE = 'xs';

/** 고른 값의 표시 글 (선택지가 글 / {value, label} / 묶음 어느 모양이든) */
function selectedLabel(data: SelectData, value: string): string {
  for (const item of data ?? []) {
    if (typeof item === 'string') {
      if (item === value) return item;
    } else if ('group' in item) {
      const found = selectedLabel(item.items as SelectData, value);
      if (found) return found;
    } else if (item.value === value) {
      return item.label;
    }
  }
  return '';
}

/**
 * 드롭다운 (Mantine Select 와 같은 쓰임). 누르기 전에는 고른 값만 보이는 가벼운 칸이고,
 * 누르면 그때 드롭다운을 만들어 바로 연다. 드롭다운이 많은 화면 (카드·펫 등) 을 열 때 느려지지 않게 하려는 것
 */
export default function LazySelect(props: SelectProps) {
  const [opened, setOpened] = useState(false);
  const size = props.size ?? DEFAULT_SIZE;
  if (opened) {
    // 한 번 연 뒤에는 드롭다운을 그대로 둔다. 닫힐 때 가벼운 칸으로 되돌리면, 선택지를 누르는 순간 닫힘이 먼저 처리돼
    // 드롭다운이 값을 넘기기 전에 사라져 고른 값이 들어가지 않는다
    return <Select {...props} size={size} defaultDropdownOpened autoFocus />;
  }
  const { label, placeholder, disabled, style, value, data, w } = props;
  const open = () => {
    if (!disabled) setOpened(true);
  };
  return (
    <TextInput
      readOnly
      label={label}
      placeholder={placeholder}
      disabled={disabled}
      style={style}
      w={w}
      size={size}
      aria-label={props['aria-label']}
      // 빈 글 값 (예: '없음' 선택지) 도 선택지에 있으면 그 이름을 보인다
      value={value === null || value === undefined ? '' : selectedLabel(data, value)}
      rightSection={<Combobox.Chevron />}
      rightSectionPointerEvents="none"
      styles={{ input: { cursor: disabled ? undefined : 'pointer' } }}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') open();
      }}
    />
  );
}
