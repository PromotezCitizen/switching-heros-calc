/**
 * 일괄 계산 (순서 "가호, 카드, 특성"):
 * 가호 추천은 가벼워 작업자 없이 먼저 하나씩 돌리고, 전부 계산이면 대상마다 추천된 가호를 낀 것으로 보고 카드와 특성을 계산한다 (특성만, 카드만은 지금 낀 가호 그대로).
 * 카드 추천 묶음 (TARGET_BUNDLES 앞 대상) 을 BATCH.CARD_LANES 개씩 돌리고, 다 끝나면 특성 추천 묶음 (MASTERY_BUNDLES 앞 대상) 을
 * BATCH.MASTERY_LANES 개씩 (지금 1개씩 차례로) 돌린다. 특성은 그 대상 묶음에 추천된 카드를 낀 것으로 계산한다. 대상 하나가 끝날 때마다 그 대상의 저장 칸에 결과를 넣는다 (화면의 개별 추천과 같은 칸 · 같은 모양).
 * 유니크까지가 켜져 있으면 특성 단계 앞에서 공통 장비 배치를 정하고 (값이 가장 낮은 대상에서, gearBase.ts), 나머지 대상은 그 아티팩트 배치를 고정해 돌린다.
 * 멈추면 돌던 작업자를 끝내고, 끝나지 않은 대상의 결과는 버린다 (멈추면 중간 결과 버림)
 */
import { CONSTS } from '@/CONSTS';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import type { DamageTarget } from '@/dpm/targetDamage';
import type { CardRecommendMessage, CardRecommendRequest } from '@/cardOptimizer/cardWorkerTypes';
import type { CardRecommendation } from '@/cardOptimizer/recommendCards';
import { CARD_FIXED_KEY, cardResultKey, fixedCardIdsOf, storedCardResult } from '@/cardOptimizer/cardResult';
import { valuesWithLoadout, type Loadout } from '@/cardOptimizer/loadout';
import { fairyGearResultKey, runFairyGearRecommendation } from '@/fairyGear/fairyGearResult';
import {
  GEAR_BASE_MISSING,
  gearArtifactKey,
  gearBaseTarget,
  gearSignature,
  storedGearArtifact,
} from '@/masteryOptimizer/gearBase';
import {
  jobTraitSlotOf,
  optimizerInputsFor,
  optimizerValuesFor,
  withUniqueOn,
} from '@/masteryOptimizer/optimizerInputs';
import type { RecommendMessage, RecommendRequest, RecommendResult } from '@/masteryOptimizer/recommendWorkerTypes';
import { masteryResultKey, resultSlot, type StoredMasteryResult } from '@/masteryOptimizer/storedResult';
import { bundleTarget, masteryBundleTarget, OPTIMIZER_TARGETS } from '@/masteryOptimizer/targetBundles';
import { EQUIPPED_FAIRY_GEAR_FIELD, OWNED_FAIRY_GEAR_FIELD } from '@/usb/saveImport/fairyGearValues';
import { OWNED_CARDS_KEY } from '@/usb/saveImport/ownedCards';

const { BATCH } = CONSTS.dpm;

/** 묶음마다 앞 대상 하나 (대상 순서대로) */
function representatives(pick: (target: DamageTarget) => DamageTarget): DamageTarget[] {
  return [...new Set(OPTIMIZER_TARGETS.map(pick))];
}
export const BATCH_MASTERY_TARGETS = representatives(masteryBundleTarget);
export const BATCH_CARD_TARGETS = representatives(bundleTarget);
export const BATCH_FAIRY_GEAR_TARGETS = BATCH_CARD_TARGETS;

/** 일괄 계산 범위: 전부 (가호 → 카드 → 특성) / 특성만 / 몬스터 카드만 / 가호만 */
export type BatchParts = 'all' | 'mastery' | 'cards' | 'fairyGear';

export interface BatchProgress {
  parts: BatchParts;
  phase: 'mastery' | 'cards' | 'fairyGear' | 'done';
  masteryDone: number;
  cardsDone: number;
  fairyGearDone: number;
  /** 이번에 계산하는 대상 수 (고른 대상만) */
  masteryTotal: number;
  cardsTotal: number;
  fairyGearTotal: number;
  /** 지금 계산 중인 대상 */
  running: DamageTarget[];
  failed: string[];
}

export interface BatchOptions {
  /** 시작 때의 저장소 값 (입력 · 고정 카드 · 보유 카드 · 보유 가호) */
  storeValues: Record<string, string>;
  tables: StatTables;
  /** 계산 범위 (기본 전부) */
  parts?: BatchParts;
  /** 계산할 특성, 카드 대상 (기본 묶음 앞 대상 전부) */
  masteryTargets?: readonly DamageTarget[];
  cardTargets?: readonly DamageTarget[];
  save: (key: string, value: string) => void;
  onProgress: (progress: BatchProgress) => void;
  /** 공통 장비 배치를 정할 대상을 고르는 함수 (시험용, 기본은 값이 가장 낮은 대상) */
  gearBaseOf?: (valuesFor: (target: DamageTarget) => CalcValues) => DamageTarget;
}

/** 일을 limit 개씩 동시에 돌린다 */
async function runPool<Item>(items: Item[], limit: number, task: (item: Item) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await task(item);
    }
  });
  await Promise.all(lanes);
}

export interface BatchHandle {
  done: Promise<BatchProgress>;
  stop: () => void;
}

export function startBatch({
  storeValues,
  tables,
  parts = 'all',
  masteryTargets = BATCH_MASTERY_TARGETS,
  cardTargets = BATCH_CARD_TARGETS,
  save,
  onProgress,
  gearBaseOf,
}: BatchOptions): BatchHandle {
  const workers = new Set<Worker>();
  let stopped = false;
  const runsMastery = parts === 'all' || parts === 'mastery';
  const runsCards = parts === 'all' || parts === 'cards';
  // 보유 가호 정보가 없으면 가호 단계는 건너뛴다
  const runsFairyGear =
    (parts === 'all' || parts === 'fairyGear') &&
    !!optimizerValuesFor(storeValues, BATCH_FAIRY_GEAR_TARGETS[0])[OWNED_FAIRY_GEAR_FIELD];
  const progress: BatchProgress = {
    parts,
    phase: parts === 'all' ? 'fairyGear' : parts,
    masteryDone: 0,
    cardsDone: 0,
    fairyGearDone: 0,
    masteryTotal: runsMastery ? masteryTargets.length : 0,
    cardsTotal: runsCards ? cardTargets.length : 0,
    fairyGearTotal: runsFairyGear ? BATCH_FAIRY_GEAR_TARGETS.length : 0,
    running: [],
    failed: [],
  };
  const report = () => onProgress({ ...progress, running: [...progress.running], failed: [...progress.failed] });

  /** 작업자 하나를 돌려 끝 메시지의 결과를 받는다 (멈추면 끝내고 null) */
  function runWorker<Request, Result>(
    createWorker: () => Worker,
    request: Request,
    isDone: (message: unknown) => Result | undefined,
  ): Promise<Result | null> {
    return new Promise((resolve, reject) => {
      if (stopped) return resolve(null);
      const worker = createWorker();
      workers.add(worker);
      const finish = () => {
        worker.terminate();
        workers.delete(worker);
      };
      worker.onmessage = (event: MessageEvent<{ type: string; message?: string }>) => {
        const result = isDone(event.data);
        if (result !== undefined) {
          finish();
          resolve(result);
        } else if (event.data.type === 'failed') {
          finish();
          reject(new Error(event.data.message ?? '계산 중 오류가 났어요'));
        }
      };
      worker.onerror = (event) => {
        finish();
        reject(new Error(event.message || '계산 중 오류가 났어요'));
      };
      worker.postMessage(request);
    });
  }

  // new Worker(new URL(...)) 를 한 식으로 써야 빌드가 작업자 파일을 js 로 묶는다 (URL 만 따로 만들면 .ts 그대로 복사됨)
  const masteryWorker = () => new Worker(new URL('./recommend.worker.ts', import.meta.url), { type: 'module' });
  const cardWorker = () =>
    new Worker(new URL('/src/cardOptimizer/cardRecommend.worker.ts', import.meta.url), { type: 'module' });
  const swap = optimizerInputsFor(storeValues, BATCH_MASTERY_TARGETS[0]).damage.swap === true;
  // 유니크까지: 특성 추천이 유니크 칸도 함께 고르고, 결과는 따로 저장한다
  const withUnique = withUniqueOn(storeValues);
  // 직업 특성 기준 슬롯: 특성 추천의 입력에 넣고, 결과와 공통 배치는 슬롯별로 따로 저장한다
  const jobTraitSlot = jobTraitSlotOf(storeValues);
  const masteryInputsFor = (target: DamageTarget) => ({ ...optimizerInputsFor(storeValues, target), jobTraitSlot });
  const ownedText = storeValues[OWNED_CARDS_KEY] ?? '';
  const fixedCardIds = fixedCardIdsOf(storeValues[CARD_FIXED_KEY]);

  const withRunning = async (target: DamageTarget, work: () => Promise<void>) => {
    progress.running.push(target);
    report();
    try {
      await work();
    } catch (error) {
      if (!stopped) progress.failed.push(`${target}: ${String(error)}`);
    } finally {
      progress.running = progress.running.filter((name) => name !== target);
      report();
    }
  };

  /** 이번에 추천된 가호 (대상마다). 특성만, 카드만이면 비어 있다 */
  const recommendedGearIds = new Map<DamageTarget, string[]>();
  /** 특성, 카드 계산의 입력값: 추천된 가호가 있으면 그것을 낀 것으로 본다 */
  const valuesFor = (target: DamageTarget): CalcValues => {
    const values = optimizerValuesFor(storeValues, target);
    const gearIds = recommendedGearIds.get(target);
    return gearIds ? { ...values, [EQUIPPED_FAIRY_GEAR_FIELD]: gearIds.join(',') } : values;
  };

  /** 이번에 추천된 카드 편성 (카드 추천 대상마다). 특성만이면 비어 있다 */
  const recommendedLoadouts = new Map<DamageTarget, Loadout>();
  /** 특성 계산의 입력값: 그 대상 묶음에 추천된 카드가 있으면 그것을 낀 것으로 본다 */
  const masteryValuesFor = (target: DamageTarget): CalcValues => {
    const loadout = recommendedLoadouts.get(bundleTarget(target));
    return loadout ? valuesWithLoadout(valuesFor(target), tables, loadout) : valuesFor(target);
  };

  const takeMasteryDone = (message: unknown) =>
    (message as RecommendMessage).type === 'done'
      ? (message as Extract<RecommendMessage, { type: 'done' }>).result
      : undefined;
  const saveMastery = (target: DamageTarget, result: RecommendResult) => {
    const stored: StoredMasteryResult = {
      allocation: result.allocation,
      baseEfficiency: result.baseEfficiency,
      efficiency: result.efficiency,
      ...(result.unique ? { unique: result.unique } : {}),
    };
    save(masteryResultKey(target, swap, withUnique, jobTraitSlot), JSON.stringify(stored));
  };

  const done = (async (): Promise<BatchProgress> => {
    report();
    await runPool(runsFairyGear ? [...BATCH_FAIRY_GEAR_TARGETS] : [], 1, (target) =>
      withRunning(target, async () => {
        // 대상 사이에 화면이 진행을 그리고 멈추기를 받을 틈을 준다
        await new Promise((resolve) => setTimeout(resolve));
        if (stopped) return;
        const result = runFairyGearRecommendation(
          optimizerValuesFor(storeValues, target),
          tables,
          target,
          optimizerInputsFor(storeValues, target).damage,
        );
        if (!result) return;
        save(fairyGearResultKey(target), JSON.stringify(result));
        recommendedGearIds.set(target, result.gearIds);
        progress.fairyGearDone += 1;
      }),
    );
    if (stopped) return progress;
    if (parts === 'all') progress.phase = 'cards';
    report();
    await runPool(runsCards ? [...cardTargets] : [], BATCH.CARD_LANES, (target) =>
      withRunning(target, async () => {
        const base: CardRecommendRequest = {
          values: valuesFor(target),
          tables,
          inputs: optimizerInputsFor(storeValues, target),
          ownedText,
          mode: 'cards',
        };
        const takeDone = (message: unknown) =>
          (message as CardRecommendMessage).type === 'done'
            ? (message as Extract<CardRecommendMessage, { type: 'done' }>).result
            : undefined;
        const cards = await runWorker<CardRecommendRequest, CardRecommendation>(
          cardWorker,
          { ...base, fixedCardIds },
          takeDone,
        );
        if (!cards || stopped) return;
        const cardIds = cards.loadout.map((entry) => entry.card.cardId);
        const marks = await runWorker<CardRecommendRequest, CardRecommendation>(
          cardWorker,
          { ...base, mode: 'marks', cardIds },
          takeDone,
        );
        if (!marks || stopped) return;
        const stored = storedCardResult(
          marks.loadout,
          marks.baseEfficiency ?? marks.efficiency,
          marks.efficiency,
          marks.lockedGroups,
        );
        save(cardResultKey(resultSlot(target, swap)), JSON.stringify(stored));
        recommendedLoadouts.set(target, marks.loadout);
        progress.cardsDone += 1;
      }),
    );
    if (stopped) return progress;
    if (runsMastery) progress.phase = 'mastery';
    report();
    const targets = runsMastery ? [...masteryTargets] : [];
    // 유니크까지: 공통 장비 배치를 먼저 정한다 (gearBase.ts). 값이 가장 낮은 대상을 찾아, 저장된 배치가 그 대상에서 정한 것이고
    // 낡지 않았으면 그대로 쓰고, 아니면 그 대상부터 돌려 배치를 정한다 (이번 대상에 없어도 돌리고 결과를 저장한다)
    let gearArtifact: Record<string, number> | null = null;
    let gearBase: DamageTarget | null = null;
    if (withUnique && targets.length > 0) {
      const damage = optimizerInputsFor(storeValues, targets[0]).damage;
      gearBase = (gearBaseOf ?? ((valuesOf) => gearBaseTarget(valuesOf, tables, damage).target))(masteryValuesFor);
      const signature = gearSignature(
        masteryValuesFor(gearBase),
        tables,
        optimizerInputsFor(storeValues, gearBase).userLevel,
      );
      const stored = storedGearArtifact(storeValues[gearArtifactKey(swap, jobTraitSlot)], signature);
      if (stored && stored.base === gearBase && !targets.includes(gearBase)) gearArtifact = stored.artifact;
      else {
        const base = gearBase;
        await withRunning(base, async () => {
          const result = await runWorker<RecommendRequest, RecommendResult>(
            masteryWorker,
            { values: masteryValuesFor(base), tables, inputs: masteryInputsFor(base), withUnique },
            takeMasteryDone,
          );
          if (!result || stopped || !result.unique) return;
          saveMastery(base, result);
          gearArtifact = result.unique.loadout.artifact;
          if (signature)
            save(gearArtifactKey(swap, jobTraitSlot), JSON.stringify({ artifact: gearArtifact, base, signature }));
          if (targets.includes(base)) progress.masteryDone += 1;
        });
      }
    }
    const rest = targets.filter((target) => target !== gearBase);
    if (withUnique && !gearArtifact && !stopped) {
      // 공통 배치를 못 정했으면 나머지 대상은 건너뛴다
      for (const target of rest) progress.failed.push(`${target}: ${GEAR_BASE_MISSING}`);
      report();
    }
    const fixedArtifact: Record<string, number> | null = gearArtifact;
    await runPool(withUnique && !fixedArtifact ? [] : rest, BATCH.MASTERY_LANES, (target) =>
      withRunning(target, async () => {
        const request: RecommendRequest = {
          values: masteryValuesFor(target),
          tables,
          inputs: masteryInputsFor(target),
          withUnique,
          ...(fixedArtifact ? { fixedArtifact } : {}),
        };
        const result = await runWorker<RecommendRequest, RecommendResult>(masteryWorker, request, takeMasteryDone);
        if (!result || stopped) return;
        saveMastery(target, result);
        progress.masteryDone += 1;
      }),
    );
    if (!stopped) progress.phase = 'done';
    report();
    return progress;
  })();

  return {
    done,
    stop: () => {
      stopped = true;
      for (const worker of workers) worker.terminate();
      workers.clear();
    },
  };
}
