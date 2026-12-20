import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CONSTS } from '@/CONSTS';
import MasteryPanel from '@/calc/panels/MasteryPanel';
import { masteryLevelKey, masteryTraits } from '@/calc/sources/masteryRuneBuff/mastery';
import i18n from '@/i18n';
import { loadTestTables } from '@/test/loadTestTables';
import { renderWithProviders } from '@/test/renderWithProviders';

const tables = loadTestTables();
const IGNORE_CHANGE = (): void => undefined;

function renderPanel(readOnly?: boolean) {
  return renderWithProviders(
    <MasteryPanel values={{}} setValue={IGNORE_CHANGE} tables={tables} descriptions={{}} readOnly={readOnly} />,
  );
}

describe('특성 패널 (MasteryPanel) 읽기 전용', () => {
  it('기본은 고칠 수 있다: 초기화 버튼과 레벨 입력 칸이 있다', () => {
    renderPanel();
    expect(screen.getByRole('button', { name: '전체 초기화' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: '이 종류 초기화' }).length).toBeGreaterThan(0);
    const levelInputs = screen.getAllByRole('textbox').filter((input) => !(input as HTMLInputElement).readOnly);
    expect(levelInputs.length).toBeGreaterThan(0);
  });

  it('읽기 전용이면 초기화 버튼과 레벨 입력 칸이 없다 (레벨은 글자로, 고칠 수 있을 때는 입력 칸)', () => {
    const editable = renderPanel();
    expect(screen.getAllByRole('textbox').length).toBeGreaterThan(0);
    editable.unmount();
    renderPanel(true);
    expect(screen.queryByRole('button', { name: '전체 초기화' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: '이 종류 초기화' })).toHaveLength(0);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('읽기 전용이면 아이콘 · 최대 레벨 칸이 버튼이 아니다 (고칠 수 있을 때는 버튼이다)', () => {
    const editable = renderPanel();
    expect(screen.queryAllByRole('button', { name: /최대 레벨로 채우기|^최대$/ }).length).toBeGreaterThan(0);
    editable.unmount();
    renderPanel(true);
    expect(screen.queryAllByRole('button', { name: /최대 레벨로 채우기|^최대$/ })).toHaveLength(0);
  });
});

describe('특성 패널 보기 전용 묶음 버튼', () => {
  const { MASTERY_GROUPS } = CONSTS.masteryRuneBuff;
  const traits = masteryTraits(tables.Mastery);
  const nameOf = (rNo: string, fallback: string) => i18n.t(`calc.mastery.names.${rNo}`, { defaultValue: fallback });
  const firstTraitOf = (group: string) => traits.find((trait) => trait.group === group && !trait.ultimate)!;

  it('보기 전용이면 묶음 버튼으로 하나만 보이고, 레벨 입력 안내는 없다', () => {
    renderPanel(true);
    expect(screen.queryByText(i18n.t('calc.mastery.pointsHint'))).toBeNull();
    const [first, second] = MASTERY_GROUPS;
    const firstTrait = firstTraitOf(first);
    const secondTrait = firstTraitOf(second);
    expect(
      screen.getByRole('button', { name: i18n.t(`calc.mastery.groups.${first}`) }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getAllByAltText(nameOf(firstTrait.rNo, firstTrait.statName)).length).toBeGreaterThan(0);
    expect(screen.queryAllByAltText(nameOf(secondTrait.rNo, secondTrait.statName))).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: i18n.t(`calc.mastery.groups.${second}`) }));
    expect(screen.queryAllByAltText(nameOf(firstTrait.rNo, firstTrait.statName))).toHaveLength(0);
    expect(screen.getAllByAltText(nameOf(secondTrait.rNo, secondTrait.statName)).length).toBeGreaterThan(0);
  });

  it('고칠 수 있는 화면은 묶음을 모두 보이고 레벨 입력 안내가 있다', () => {
    renderPanel();
    expect(screen.getByText(i18n.t('calc.mastery.pointsHint'))).toBeTruthy();
    for (const group of MASTERY_GROUPS) {
      const trait = firstTraitOf(group);
      expect(screen.getAllByAltText(nameOf(trait.rNo, trait.statName)).length).toBeGreaterThan(0);
    }
  });

  it('"옵션 1개 마다" 얼티밋 (3001 잠재력 해방, 3007 한계 돌파) 은 쌓이는 특성으로 본다', () => {
    for (const rNo of ['3001', '3007']) {
      const trait = traits.find((candidate) => candidate.rNo === rNo)!;
      expect(CONSTS.masteryRuneBuff.PANEL.STACKING_DESC.test(trait.desc)).toBe(true);
    }
  });
});

describe('특성 패널 앞 단계 조건', () => {
  it('앞 단계를 최대로 찍지 않은 특성은 올릴 수 없고, 첫 단계 특성은 올릴 수 있다', () => {
    const traits = masteryTraits(tables.Mastery);
    const first = traits.find((trait) => !trait.ultimate && trait.step === 1)!;
    const second = traits.find((trait) => !trait.ultimate && trait.group === first.group && trait.step === 2)!;
    const changes: [string, string][] = [];
    renderWithProviders(
      <MasteryPanel
        values={{}}
        setValue={(key, value) => changes.push([key, value])}
        tables={tables}
        descriptions={{}}
      />,
    );
    const nameOf = (rNo: string, fallback: string) => i18n.t(`calc.mastery.names.${rNo}`, { defaultValue: fallback });
    fireEvent.click(
      screen.getByRole('button', {
        name: i18n.t('calc.mastery.fillMax', { name: nameOf(second.rNo, second.statName) }),
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: i18n.t('calc.mastery.fillMax', { name: nameOf(first.rNo, first.statName) }) }),
    );
    expect(changes).toEqual([
      [masteryLevelKey(second.rNo), '0'],
      [masteryLevelKey(first.rNo), String(first.maxLevel)],
    ]);
  });

  it('조건을 못 채운 채 찍혀 있으면 이름을 빨간 안내로 보인다', () => {
    const traits = masteryTraits(tables.Mastery);
    const second = traits.find((trait) => !trait.ultimate && trait.step === 2)!;
    renderWithProviders(
      <MasteryPanel
        values={{ [masteryLevelKey(second.rNo)]: '1' }}
        setValue={IGNORE_CHANGE}
        tables={tables}
        descriptions={{}}
      />,
    );
    expect(screen.getByText(/앞 단계 조건을 못 채운 특성/)).toBeTruthy();
  });
});
