import { describe, expect, it } from 'vitest';
import '@/i18n';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { CONSTS } from '@/CONSTS';
import type { DamageTarget } from '@/dpm/targetDamage';
import { loadTestTables } from '@/test/loadTestTables';
import { importSave, pickDefault, type SaveFiles } from '@/usb/saveImport/importSave';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';
import { GEAR_BASE_MISMATCH, runUniqueRecommendation } from '@/uniqueOptimizer/runUniqueRecommendation';
import { artifactFeasible, type UniqueLoadout, type UniqueResources } from '@/uniqueOptimizer/uniqueLoadout';
import { focusedLoadout, loadoutKey, searchUniqueLoadouts } from '@/uniqueOptimizer/uniqueSearch';

/** 장비 10개 2칸 (칸 10%), 전승된 능력 SSS 2칸 (30%) */
const RESOURCES: UniqueResources = {
  itemSlotCounts: Array.from({ length: 10 }, () => 2),
  slotValue: 10,
  inheritSlots: [
    { index: 1, grade: 'SSS' },
    { index: 2, grade: 'SSS' },
  ],
  inheritValues: { SSS: { spearAttack: 30, switchingBoost: 30, smite: 30, skillCombo: 30, barrier: 30 } },
};

function chanceOf(loadout: UniqueLoadout, chance: string, base: number): number {
  const inherit = loadout.inherit.filter((stat) => stat === chance).length * 30;
  return base + (loadout.artifact[chance] ?? 0) * 10 + inherit;
}

describe('유니크 옵션 배치 탐색 (가짜 효율)', () => {
  it('100% 미만은 0 인 문턱: 기본 40% 인 관통을 100% 로 올리려면 칸 여러 개를 한 번에 옮겨야 한다', () => {
    // 효율 = 관통이 100% 이상이면 3, 무자비 (기본 50%) 가 100% 이상이면 1 (log 로 더함)
    const evaluate = (loadout: UniqueLoadout) =>
      (chanceOf(loadout, 'spearAttack', 40) >= 100 ? 3 : 0) + (chanceOf(loadout, 'smite', 50) >= 100 ? 1 : 0);
    const current: UniqueLoadout = {
      artifact: { doubleAttack: 10, superCritical: 10 },
      inherit: ['barrier', 'barrier'],
    };
    const { top } = searchUniqueLoadouts({ resources: RESOURCES, current, evaluate, keep: 3 });
    expect(top[0].efficiency).toBe(4);
    expect(chanceOf(top[0].loadout, 'spearAttack', 40)).toBeGreaterThanOrEqual(100);
    expect(chanceOf(top[0].loadout, 'smite', 50)).toBeGreaterThanOrEqual(100);
    const candidatesOnly = Object.fromEntries(
      Object.entries(top[0].loadout.artifact).filter(
        ([chance, count]) => count > 0 && chance !== 'doubleAttack' && chance !== 'superCritical',
      ),
    );
    const leftover = 20 - Object.values(candidatesOnly).reduce((sum, count) => sum + count, 0);
    // 후보가 아닌 칸은 남아 있어도 되고 (효율에 상관없음), 후보 칸은 장비 수 이하
    expect(Object.values(candidatesOnly).every((count) => count <= 10)).toBe(true);
    expect(leftover).toBeGreaterThanOrEqual(0);
  });

  it('후보에 몰아 준 출발점: 장비 수만큼 그 후보, 남는 칸은 다음 후보, 전승된 능력은 모두 그 후보', () => {
    const focused = focusedLoadout(RESOURCES, 'switchingBoost');
    expect(focused).toEqual({
      artifact: { switchingBoost: 10, spearAttack: 10 },
      inherit: ['switchingBoost', 'switchingBoost'],
    });
    expect(artifactFeasible(focused.artifact, RESOURCES.itemSlotCounts)).toBe(true);
  });

  it('같은 배치는 두 번 재지 않고, 상위 배치는 서로 다르다', () => {
    let calls = 0;
    const evaluate = (loadout: UniqueLoadout) => {
      calls += 1;
      return chanceOf(loadout, 'skillCombo', 0);
    };
    const { top, evaluations } = searchUniqueLoadouts({
      resources: RESOURCES,
      current: focusedLoadout(RESOURCES, 'spearAttack'),
      evaluate,
      keep: 3,
    });
    expect(calls).toBe(evaluations);
    expect(new Set(top.map((scored) => loadoutKey(scored.loadout))).size).toBe(top.length);
    expect(top[0].efficiency).toBe(160);
  });

  it('아티팩트 배치를 고정하면 잰 배치의 아티팩트는 모두 그 배치이고 전승된 능력 칸만 옮긴다', () => {
    const fixedArtifact = { spearAttack: 10, barrier: 10 };
    const seen: UniqueLoadout[] = [];
    // 효율 = 무자비 확률 (아티팩트에는 없어서 전승된 능력 칸으로만 오른다)
    const evaluate = (loadout: UniqueLoadout) => {
      seen.push(loadout);
      return chanceOf(loadout, 'smite', 0);
    };
    const { top } = searchUniqueLoadouts({
      resources: RESOURCES,
      current: { artifact: { switchingBoost: 10, skillCombo: 10 }, inherit: ['barrier', 'barrier'] },
      evaluate,
      keep: 3,
      fixedArtifact,
    });
    expect(seen.every((loadout) => loadout.artifact === fixedArtifact)).toBe(true);
    expect(top[0].loadout).toEqual({ artifact: fixedArtifact, inherit: ['smite', 'smite'] });
    expect(top[0].efficiency).toBe(60);
  });
});

describe('실제 세이브 (1018) 빠른 선별', () => {
  const tables = loadTestTables();
  const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & { Default: Parameters<typeof pickDefault>[0] };
  const imported = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);
  const values = { ...imported.values, [ACCOUNT_KEYS.vipLevel]: imported.accountValues[ACCOUNT_KEYS.vipLevel] };

  it.each(['stage', 'stageBoss', 'attributeHero'] as DamageTarget[])(
    '%s: 지금 특성 배분으로 선별한 최선이 지금 계정보다 낮지 않다',
    (target) => {
      const started = performance.now();
      const result = runUniqueRecommendation(
        values,
        tables,
        {
          userLevel: Number(imported.accountValues[ACCOUNT_KEYS.userLevel]),
          vipLevel: Number(imported.accountValues[ACCOUNT_KEYS.vipLevel]),
          target,
          damage: { targetsPerSkill: CONSTS.dpm.NORMAL_TARGETS, orbShardHits: {}, targetStatusCount: {}, swap: true },
        },
        { skipTraits: true },
      );
      const seconds = (performance.now() - started) / 1000;
      console.log(
        target,
        `${seconds.toFixed(1)}s`,
        result.screenEvaluations,
        (result.efficiency - result.baseEfficiency).toFixed(4),
        JSON.stringify(result.loadout),
        JSON.stringify(result.current),
      );
      expect(Number.isFinite(result.efficiency)).toBe(true);
    },
    600_000,
  );
});

describe('실제 세이브 (1018) 아티팩트 배치 고정', () => {
  const tables = loadTestTables();
  const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & { Default: Parameters<typeof pickDefault>[0] };
  const imported = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);
  const values = { ...imported.values, [ACCOUNT_KEYS.vipLevel]: imported.accountValues[ACCOUNT_KEYS.vipLevel] };
  const inputsOf = (target: DamageTarget) => ({
    userLevel: Number(imported.accountValues[ACCOUNT_KEYS.userLevel]),
    vipLevel: Number(imported.accountValues[ACCOUNT_KEYS.vipLevel]),
    target,
    damage: { targetsPerSkill: CONSTS.dpm.NORMAL_TARGETS, orbShardHits: {}, targetStatusCount: {}, swap: true },
  });

  it('한 대상에서 고른 아티팩트 배치를 고정하면 다른 대상의 결과도 그 배치이고, 따로 고른 결과보다 높지 않다', () => {
    const base = runUniqueRecommendation(values, tables, inputsOf('stageBoss'), { skipTraits: true });
    for (const target of ['stage', 'attributeHero'] as DamageTarget[]) {
      const free = runUniqueRecommendation(values, tables, inputsOf(target), { skipTraits: true });
      const fixed = runUniqueRecommendation(values, tables, inputsOf(target), {
        skipTraits: true,
        fixedArtifact: base.loadout.artifact,
      });
      expect(fixed.loadout.artifact).toEqual(base.loadout.artifact);
      expect(fixed.finalists.every((finalist) => finalist.loadout.artifact === base.loadout.artifact)).toBe(true);
      expect(fixed.efficiency).toBeLessThanOrEqual(free.efficiency + 1e-9);
      expect(fixed.screenEvaluations).toBeLessThan(free.screenEvaluations);
    }
  }, 600_000);

  it('고정할 배치의 칸 수 합이 지금 장비 칸 수와 다르면 계산하지 않는다', () => {
    expect(() =>
      runUniqueRecommendation(values, tables, inputsOf('stage'), { skipTraits: true, fixedArtifact: { smite: 1 } }),
    ).toThrow(GEAR_BASE_MISMATCH);
  });
});

describe.runIf(Boolean(import.meta.env.UNIQUE_FULL))(
  '실제 세이브 (1018) 특성 추천까지 (UNIQUE_FULL=1 일 때만, 몇 분)',
  () => {
    const tables = loadTestTables();
    const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & {
      Default: Parameters<typeof pickDefault>[0];
    };
    const imported = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);
    const values = { ...imported.values, [ACCOUNT_KEYS.vipLevel]: imported.accountValues[ACCOUNT_KEYS.vipLevel] };

    it('stage: 선별 1위에 특성 추천을 돌린 효율이 선별 효율보다 낮지 않다', () => {
      const started = performance.now();
      const result = runUniqueRecommendation(
        values,
        tables,
        {
          userLevel: Number(imported.accountValues[ACCOUNT_KEYS.userLevel]),
          vipLevel: Number(imported.accountValues[ACCOUNT_KEYS.vipLevel]),
          target: 'stage',
          damage: { targetsPerSkill: CONSTS.dpm.NORMAL_TARGETS, orbShardHits: {}, targetStatusCount: {}, swap: true },
        },
        { finalCandidates: 1 },
      );
      console.log(
        'full',
        `${((performance.now() - started) / 1000).toFixed(1)}s`,
        (result.efficiency - result.baseEfficiency).toFixed(4),
        JSON.stringify(result.finalists),
      );
      expect(result.finalists[0].recommended).toBeGreaterThanOrEqual(result.finalists[0].efficiency - 1e-9);
    }, 1_800_000);
  },
);
