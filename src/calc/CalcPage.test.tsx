import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import CalcPage from '@/calc/CalcPage';
import { PANEL_UI_KEY } from '@/calc/CalcSideNavLayout';
import { useUiStore } from '@/store/useUiStore';
import { renderWithProviders } from '@/test/renderWithProviders';

/** 시험 환경은 좁은 화면 (matchMedia 가 늘 거짓): 묶음 탭이 그려진다 */
describe('계정 페이지의 묶음 탭 (좁은 화면)', () => {
  beforeEach(() => useUiStore.setState({ values: {} }));

  it('넓은 화면에서 보던 칸의 묶음이 골라져 있다', () => {
    useUiStore.getState().setValue(PANEL_UI_KEY, 'card');
    renderWithProviders(<CalcPage />);
    expect(screen.getByRole('tab', { name: '몬스터 카드' }).getAttribute('aria-selected')).toBe('true');
  });

  it('보던 칸이 없으면 기본 정보', () => {
    renderWithProviders(<CalcPage />);
    expect(screen.getByRole('tab', { name: '기본 정보' }).getAttribute('aria-selected')).toBe('true');
  });
});
