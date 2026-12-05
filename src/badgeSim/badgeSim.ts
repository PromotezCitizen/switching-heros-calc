/**
 * 배지 배치 (모양별 배지 수) → 세트 효과와 얼티밋 모양 컬렉션의 배율 (log10).
 * - 세트: CardStickerSet 의 setCnt 이하 단계마다 (1 + (val1 + valUp1 × 배지 점수 합) / 100) 을 곱한다 (줄마다 곱, 카드 탭 계산과 같은 식)
 * - 얼티밋: Mastery 의 `_pow_…_EqStickerCnt<모양>` 행 값을 그 모양 배지 수만큼 거듭 곱한다
 * - 조건이 있는 모양 (몹별, 속성, 특화) 은 고른 조건과 맞을 때만 센다
 */
import { CONSTS } from '@/CONSTS';
import { tableRows, type StatTables } from '@/data/statTables';
import { logSum } from '@/dpm/targetDamage';

const SIM = CONSTS.badgeSim;
const { ULTIMATE_STICKER_COUNT_PATTERN, ULTIMATE_STICKER_TARGETS } = CONSTS.masteryRuneBuff;

export type BadgeCounts = Record<string, number>;
export type BadgeConditions = Record<'monster' | 'attribute' | 'specialty', string>;
/** 배율 묶음 이름 → 배율의 log10 */
export type BucketLogs = Record<string, number>;

/** 스탯 이름 → 배율 묶음 (모르는 이름이면 null) */
export function statBucket(statName: string): string | null {
  const lower = statName.toLowerCase();
  return SIM.STAT_BUCKETS.find(([, pattern]) => pattern.test(lower))?.[0] ?? null;
}

/** 이 모양의 효과가 고른 조건에서 붙는가 */
export function shapeActive(shape: string, conditions: BadgeConditions): boolean {
  const condition = SIM.SHAPE_CONDITIONS[shape];
  return !condition || conditions[condition.kind] === condition.value;
}

/** 배치의 배지 수 합 */
export function badgeTotal(counts: BadgeCounts): number {
  return Object.values(counts).reduce((sum, count) => sum + (count > 0 ? count : 0), 0);
}

export interface ShapeEffects {
  shape: string;
  count: number;
  /** 고른 조건에서 효과가 붙는가 */
  active: boolean;
  /** 세트 단계 전부: 스탯 이름, 값 % (= base + perPoint × points), 열렸는지 (배지 수가 setCnt 이상) */
  tiers: {
    setCount: number;
    statName: string;
    percent: number;
    base: number;
    perPoint: number;
    points: number;
    unlocked: boolean;
  }[];
  /** 얼티밋 모양 컬렉션: 배지 1개마다 곱하는 값, 대상 스탯, 배지 수만큼 거듭 곱한 배율 (log10). 표에 없으면 null */
  ultimate: { value: number; targetStat: string; log: number } | null;
}

/** 배치에서 배지가 1개 이상인 모양마다 세트 단계 (안 열린 단계 포함) 와 얼티밋 (화면 묶음 순서) */
export function layoutShapeEffects(
  tables: StatTables,
  counts: BadgeCounts,
  conditions: BadgeConditions,
): ShapeEffects[] {
  const points = badgeTotal(counts) * SIM.POINT_PER_BADGE;
  const setRows = tableRows(tables.CardStickerSet);
  const masteryRows = tableRows(tables.Mastery);
  return SIM.BUNDLES.flatMap((bundle) => bundle.shapes)
    .filter((shape) => (counts[shape] ?? 0) > 0)
    .map((shape) => {
      const count = counts[shape];
      const ultimateRow = masteryRows.find((row) => ULTIMATE_STICKER_COUNT_PATTERN.exec(row.statName)?.[1] === shape);
      const target = ULTIMATE_STICKER_TARGETS[shape];
      return {
        shape,
        count,
        active: shapeActive(shape, conditions),
        tiers: setRows
          .filter((row) => row.stickerId === shape)
          .map((row) => ({
            setCount: Number(row.setCnt),
            statName: row.statName,
            percent: Number(row.val1) + Number(row.valUp1) * points,
            base: Number(row.val1),
            perPoint: Number(row.valUp1),
            points,
            unlocked: Number(row.setCnt) <= count,
          })),
        ultimate:
          ultimateRow && target
            ? {
                value: Number(ultimateRow.statValue),
                targetStat: target.stat,
                log: count * Math.log10(Number(ultimateRow.statValue)),
              }
            : null,
      };
    });
}

/** 배치 하나의 묶음별 배율 (log10). 효과가 없는 묶음은 0. 조건이 안 맞는 모양은 세지 않는다 */
export function layoutBucketLogs(tables: StatTables, counts: BadgeCounts, conditions: BadgeConditions): BucketLogs {
  const logs: BucketLogs = Object.fromEntries(SIM.BUCKETS.map((bucket) => [bucket, 0]));
  const add = (statName: string, multiplierLog: number) => {
    const bucket = statBucket(statName);
    // 결과에 없는 묶음 (체력) 은 버린다
    if (bucket !== null && bucket in logs) logs[bucket] += multiplierLog;
  };
  for (const effects of layoutShapeEffects(tables, counts, conditions)) {
    if (!effects.active) continue;
    for (const tier of effects.tiers)
      if (tier.unlocked) add(tier.statName, Math.log10(1 + tier.percent / CONSTS.common.PERCENT_DIVISOR));
    if (effects.ultimate) add(effects.ultimate.targetStat, effects.ultimate.log);
  }
  return logs;
}

/** 공격 종류 (전용, 교체) 하나의 최종 배율 (log10): 그 종류에 붙는 묶음을 모두 곱함 */
export function kindLog(logs: BucketLogs, kind: string): number {
  return SIM.KIND_BUCKETS[kind].reduce((sum, bucket) => sum + logs[bucket], 0);
}

/** 비중 (배지 효과가 없을 때의 대미지 비율) 으로 합친 최종 배율 (log10). 비중 합이 0 이면 null */
export function combinedLog(logs: BucketLogs, weights: Record<string, number>): number | null {
  const kinds = SIM.WEIGHT_KINDS.filter((kind) => weights[kind] > 0);
  const total = kinds.reduce((sum, kind) => sum + weights[kind], 0);
  if (total <= 0) return null;
  return logSum(kinds.map((kind) => Math.log10(weights[kind]) + kindLog(logs, kind))) - Math.log10(total);
}
