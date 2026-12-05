import { CALC_KEY_PREFIX, storedCalcValuesOf } from '@/calc/storeKeys';
import type { CalcValues } from '@/calc/types';
import { useCalcStore } from '@/store/useCalcStore';

/**
 * 계산기 칸 여러 개를 한 번에 바꾼다. changesOf 는 지금 저장된 칸 값 (계정 공통 값을 붙이지 않은 값) 을 받아
 * 바꿀 칸 목록 (칸 이름에 접두사 없음) 을 돌려준다
 */
export function applyCalcChanges(changesOf: (values: CalcValues) => Record<string, string>): void {
  const store = useCalcStore.getState();
  const changes = changesOf(storedCalcValuesOf(store.values));
  store.setValues(Object.fromEntries(Object.entries(changes).map(([key, value]) => [CALC_KEY_PREFIX + key, value])));
}
