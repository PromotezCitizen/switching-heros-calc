/** 추천 배분 계산 작업자: 오래 걸리는 계산을 화면과 따로 돌린다. 진행 상황을 메시지로 보내고, 끝나면 결과를 보낸다 */
import '@/masteryOptimizer/workerShim';
import '@/i18n';
import type { RecommendMessage, RecommendRequest } from '@/masteryOptimizer/recommendWorkerTypes';
import { runMasteryRecommendation } from '@/masteryOptimizer/runRecommendation';
import { runUniqueRecommendation } from '@/uniqueOptimizer/runUniqueRecommendation';

/** 작업자 전역 (프로젝트 타입 설정에 작업자용 타입이 없어 필요한 부분만 적는다) */
interface WorkerScope {
  onmessage: ((event: MessageEvent<RecommendRequest>) => void) | null;
  postMessage: (message: RecommendMessage) => void;
}
const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { values, tables, inputs, withUnique, fixedArtifact } = event.data;
  try {
    if (withUnique) {
      // 유니크까지: 지금 특성으로 유니크 배치를 고른 뒤, 상위 배치마다 특성 추천
      const unique = runUniqueRecommendation(values, tables, inputs, {
        fixedArtifact,
        onProgress: (progress) =>
          scope.postMessage({
            type: 'progress',
            progress:
              progress.phase === 'screen'
                ? {
                    block: 0,
                    pass: 0,
                    efficiency: progress.efficiency,
                    evaluations: progress.evaluations,
                    allocation: {},
                    phase: 'unique',
                  }
                : progress.progress,
          }),
      });
      scope.postMessage({
        type: 'done',
        result: {
          allocation: unique.allocation,
          baseEfficiency: unique.baseEfficiency,
          efficiency: unique.efficiency,
          evaluations: unique.screenEvaluations,
          stopped: false,
          unique: { loadout: unique.loadout, current: unique.current },
        },
      });
      return;
    }
    const result = runMasteryRecommendation(values, tables, inputs, {
      onBase: (efficiency) => scope.postMessage({ type: 'base', efficiency }),
      onProgress: (progress) => scope.postMessage({ type: 'progress', progress }),
    });
    scope.postMessage({ type: 'done', result });
  } catch (error) {
    scope.postMessage({ type: 'failed', message: String(error) });
  }
};
