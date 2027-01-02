/** 추천 계산 작업자 (recommend.worker.ts) 와 화면이 주고받는 메시지 */
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import type { Recommendation, RecommendProgress } from '@/masteryOptimizer/recommend';
import type { OptimizerInputs } from '@/masteryOptimizer/snapshot';
import type { UniquePick } from '@/uniqueOptimizer/runUniqueRecommendation';

export interface RecommendRequest {
  /** 계산식 확인기 칸 (접두사 뗀 것) + VIP 레벨 — 화면의 `calcValues` 와 같은 것 */
  values: CalcValues;
  tables: StatTables;
  inputs: OptimizerInputs;
  /** 유니크까지: 아티팩트 유니크 칸, 전승된 능력 칸도 함께 고른다 */
  withUnique?: boolean;
  /** 유니크까지에서 고정할 아티팩트 배치 (장비 기준 대상의 배치). 없으면 아티팩트 배치도 고른다 */
  fixedArtifact?: Record<string, number>;
}

/** 작업자가 돌려주는 결과 (유니크까지면 고른 유니크 배치가 붙는다) */
export type RecommendResult = Recommendation & { unique?: UniquePick };

export type RecommendMessage =
  /** 비교 기준: 지금 프리셋의 효율 (탐색이 끝나기 전에 멈춰도 보여 주려고 먼저 보낸다) */
  | { type: 'base'; efficiency: number }
  | { type: 'progress'; progress: RecommendProgress }
  | { type: 'done'; result: RecommendResult }
  | { type: 'failed'; message: string };
