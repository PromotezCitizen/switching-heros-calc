/**
 * 유니크 옵션 배치 탐색 (빠른 선별): 배치 → 효율 (밖에서 넘김, 지금 특성 배분으로 잰다) 이 오르는 동안 칸을 옮긴다.
 * 확률은 100% 미만이면 효과 0 이라 칸 하나씩 옮겨서는 안 오르는 경우가 있어, 이동마다 옮기는 칸 수 k 를 1 부터 끝까지 본다.
 * - 아티팩트: 확률 a 의 칸 k개를 후보 b 로 (b 의 칸 수가 칸 있는 장비 수를 넘지 않게)
 * - 전승된 능력: 옵션 a 인 칸 k개를 후보 b 로 (등급이 높은 칸부터)
 * 출발점: 지금 배치, 그리고 후보마다 "아티팩트를 그 후보부터 채우고 전승된 능력 칸을 모두 그 후보로" 한 배치.
 * 출발점마다 더 오르지 않을 때까지 옮기고 (오르는 이동이 보이면 바로 받는다), 잰 배치 중 효율 상위를 돌려준다.
 * 아티팩트 배치를 고정하면 (fixedArtifact) 모든 출발점의 아티팩트를 그 배치로 두고 전승된 능력 칸만 옮긴다
 */
import {
  UNIQUE_CANDIDATES,
  artifactFeasible,
  type UniqueLoadout,
  type UniqueResources,
} from '@/uniqueOptimizer/uniqueLoadout';

/** 전승된 능력 등급 (낮은 것부터) */
const GRADE_ORDER = ['C', 'B', 'A', 'S', 'SS', 'SSS'];
/** 이보다 작은 효율 증가는 오른 것으로 치지 않는다 (log10 기준) */
const IMPROVEMENT_EPSILON = 1e-9;
/** 기본 계산 횟수 상한 */
const DEFAULT_MAX_EVALUATIONS = 4000;

export interface ScoredLoadout {
  loadout: UniqueLoadout;
  efficiency: number;
}

export interface UniqueSearchProgress {
  evaluations: number;
  best: ScoredLoadout;
}

export interface UniqueSearchOptions {
  resources: UniqueResources;
  /** 지금 배치 (출발점 하나, 후보가 아닌 옵션은 옮길 수만 있다) */
  current: UniqueLoadout;
  evaluate: (loadout: UniqueLoadout) => number;
  /** 돌려줄 상위 배치 수 */
  keep: number;
  /** 고정할 아티팩트 배치 (확률 → 칸 수). 있으면 아티팩트 칸은 옮기지 않는다 */
  fixedArtifact?: Record<string, number>;
  maxEvaluations?: number;
  shouldStop?: () => boolean;
  onProgress?: (progress: UniqueSearchProgress) => void;
}

export interface UniqueSearchResult {
  /** 효율 높은 순 (서로 다른 배치) */
  top: ScoredLoadout[];
  evaluations: number;
}

/** 배치 글 키 (같은 배치를 두 번 재지 않는다) */
export function loadoutKey(loadout: UniqueLoadout): string {
  const artifact = Object.entries(loadout.artifact)
    .filter(([, count]) => count > 0)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([chance, count]) => `${chance}:${count}`)
    .join(',');
  return `${artifact}|${loadout.inherit.join(',')}`;
}

/** 칸 있는 장비 수 */
function itemsWithSlots(resources: UniqueResources): number {
  return resources.itemSlotCounts.filter((count) => count > 0).length;
}

/** 후보 하나에 몰아 준 출발점: 아티팩트는 그 후보부터 장비 수만큼, 남는 칸은 후보 순서대로. 전승된 능력은 모두 그 후보 */
export function focusedLoadout(resources: UniqueResources, focus: string): UniqueLoadout {
  const items = itemsWithSlots(resources);
  let left = resources.itemSlotCounts.reduce((sum, count) => sum + count, 0);
  const artifact: Record<string, number> = {};
  for (const chance of [focus, ...UNIQUE_CANDIDATES.filter((candidate) => candidate !== focus)]) {
    const count = Math.min(items, left);
    if (count > 0) artifact[chance] = count;
    left -= count;
  }
  return { artifact, inherit: resources.inheritSlots.map(() => focus) };
}

/** 한 배치에서 갈 수 있는 이웃 배치 (옮기는 칸 수가 적은 것부터) */
function* neighbours(resources: UniqueResources, loadout: UniqueLoadout): Generator<UniqueLoadout> {
  const items = itemsWithSlots(resources);
  const sources = Object.entries(loadout.artifact).filter(([, count]) => count > 0);
  // 전승된 능력: 옵션 → 칸 위치 (등급 높은 칸부터)
  const inheritBySource = new Map<string, number[]>();
  loadout.inherit.forEach((stat, position) => {
    const positions = inheritBySource.get(stat) ?? [];
    positions.push(position);
    inheritBySource.set(stat, positions);
  });
  for (const positions of inheritBySource.values())
    positions.sort(
      (left, right) =>
        GRADE_ORDER.indexOf(resources.inheritSlots[right].grade) -
        GRADE_ORDER.indexOf(resources.inheritSlots[left].grade),
    );
  const maxK = Math.max(items, resources.inheritSlots.length);
  for (let k = 1; k <= maxK; k += 1) {
    for (const [source, count] of sources) {
      for (const target of UNIQUE_CANDIDATES) {
        if (target === source || k > count || (loadout.artifact[target] ?? 0) + k > items) continue;
        yield {
          artifact: { ...loadout.artifact, [source]: count - k, [target]: (loadout.artifact[target] ?? 0) + k },
          inherit: loadout.inherit,
        };
      }
    }
    for (const [source, positions] of inheritBySource) {
      if (k > positions.length) continue;
      for (const target of UNIQUE_CANDIDATES) {
        if (target === source) continue;
        const inherit = [...loadout.inherit];
        for (const position of positions.slice(0, k)) inherit[position] = target;
        yield { artifact: loadout.artifact, inherit };
      }
    }
  }
}

export function searchUniqueLoadouts({
  resources,
  current,
  evaluate,
  keep,
  fixedArtifact,
  maxEvaluations = DEFAULT_MAX_EVALUATIONS,
  shouldStop,
  onProgress,
}: UniqueSearchOptions): UniqueSearchResult {
  const scores = new Map<string, ScoredLoadout>();
  let best: ScoredLoadout | null = null;
  const exhausted = () => scores.size >= maxEvaluations || (shouldStop?.() ?? false);
  const score = (loadout: UniqueLoadout): number => {
    const key = loadoutKey(loadout);
    const known = scores.get(key);
    if (known) return known.efficiency;
    const efficiency = evaluate(loadout);
    const scored = { loadout, efficiency };
    scores.set(key, scored);
    if (!best || efficiency > best.efficiency) best = scored;
    onProgress?.({ evaluations: scores.size, best: best });
    return efficiency;
  };
  // 출발점: 지금 배치, 후보마다 몰아 준 배치
  const freeStarts = [current, ...UNIQUE_CANDIDATES.map((focus) => focusedLoadout(resources, focus))];
  const starts = fixedArtifact
    ? freeStarts.map((start) => ({ artifact: fixedArtifact, inherit: start.inherit }))
    : freeStarts;
  for (const start of starts) {
    if (exhausted()) break;
    let here = start;
    let hereScore = score(here);
    let improved = true;
    while (improved && !exhausted()) {
      improved = false;
      for (const next of neighbours(resources, here)) {
        if (exhausted()) break;
        // 고정이면 전승된 능력 칸 이동만 (아티팩트 이동은 새 객체를 만든다)
        if (fixedArtifact ? next.artifact !== here.artifact : !feasible(next, current, resources)) continue;
        const nextScore = score(next);
        if (nextScore > hereScore + IMPROVEMENT_EPSILON) {
          here = next;
          hereScore = nextScore;
          improved = true;
          break;
        }
      }
    }
  }
  const top = [...scores.values()]
    .filter((scored) => Number.isFinite(scored.efficiency))
    .sort((left, right) => right.efficiency - left.efficiency)
    .slice(0, keep);
  return { top, evaluations: scores.size };
}

/** 이동 뒤 아티팩트 배치가 가능한가: 지금 배치에 있는 후보가 아닌 확률은 남아 있어도 된다 (줄이기만 한다) */
function feasible(next: UniqueLoadout, current: UniqueLoadout, resources: UniqueResources): boolean {
  const candidatesOnly: Record<string, number> = {};
  let leftover = 0;
  for (const [chance, count] of Object.entries(next.artifact)) {
    if (UNIQUE_CANDIDATES.includes(chance)) candidatesOnly[chance] = count;
    else if (count > (current.artifact[chance] ?? 0)) return false;
    else leftover += count;
  }
  if (leftover === 0) return artifactFeasible(candidatesOnly, resources.itemSlotCounts);
  // 남은 비후보 칸만큼 전체 칸을 줄여 검사한다 (장비 수 조건은 후보끼리만)
  const items = itemsWithSlots(resources);
  const total = resources.itemSlotCounts.reduce((sum, count) => sum + count, 0);
  const sum = Object.values(candidatesOnly).reduce((acc, count) => acc + count, 0);
  return sum + leftover === total && Object.values(candidatesOnly).every((count) => count >= 0 && count <= items);
}
