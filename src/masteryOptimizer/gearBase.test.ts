import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { ACCOUNT_KEYS } from '@/account/accountKeys';
import { CONSTS } from '@/CONSTS';
import type { StatTables } from '@/data/statTables';
import type { DamageTarget } from '@/dpm/targetDamage';
import { startBatch, type BatchProgress } from '@/masteryOptimizer/batchRecommend';
import {
  GEAR_BASE_MISSING,
  GEAR_TARGETS,
  gearArtifactKey,
  gearBaseTarget,
  gearSignature,
  lowestStatsTarget,
  sameArtifact,
  storedGearArtifact,
  targetBattleStats,
} from '@/masteryOptimizer/gearBase';
import { masteryResultKey } from '@/masteryOptimizer/storedResult';
import { loadTestTables } from '@/test/loadTestTables';
import { importSave, pickDefault, type SaveFiles } from '@/usb/saveImport/importSave';
import saveSubset1018 from '@/usb/saveImport/saveSubset1018.json';
import { valuesForTarget } from '@/usb/saveImport/contentPresets';

const tables: StatTables = loadTestTables();
const BOSS_ARTIFACT = { spearAttack: 10, smite: 10 };
const HERO_ARTIFACT = { switchingBoost: 10, smite: 10 };

describe('값이 가장 낮은 대상 고르기', () => {
  const stats = (attackSpeed: number, criticalRate: number, smite: number) => ({ attackSpeed, criticalRate, smite });

  it('견주는 대상은 일반, 보스, 히어로 묶음의 앞 대상이다', () => {
    expect(GEAR_TARGETS).toEqual(['stage', 'stageBoss', 'attributeHero']);
  });

  it('가장 낮은 값을 가장 많이 가진 대상을 고르고, 값마다 가장 낮은 대상을 알려 준다', () => {
    const result = lowestStatsTarget(
      new Map<DamageTarget, Record<string, number>>([
        ['stage', stats(900, 300, 120)],
        ['stageBoss', stats(400, 450, 120)],
        ['attributeHero', stats(400, 300, 120)],
      ]),
    );
    expect(result.target).toBe('attributeHero');
    expect(result.lowestBy).toEqual({
      attackSpeed: ['stageBoss', 'attributeHero'],
      criticalRate: ['stage', 'attributeHero'],
      smite: ['stage', 'stageBoss', 'attributeHero'],
    });
  });

  it('가장 낮은 값의 수가 같으면 값의 합이 작은 대상, 그것도 같으면 앞 대상', () => {
    const bySum = lowestStatsTarget(
      new Map<DamageTarget, Record<string, number>>([
        ['stage', stats(900, 300, 120)],
        ['stageBoss', stats(400, 450, 120)],
      ]),
    );
    expect(bySum.target).toBe('stageBoss');
    const same = lowestStatsTarget(
      new Map<DamageTarget, Record<string, number>>([
        ['stage', stats(400, 300, 120)],
        ['stageBoss', stats(400, 300, 120)],
      ]),
    );
    expect(same.target).toBe('stage');
  });

  it('실제 세이브 (1018): 대상마다 공격속도, 치명타 확률, 확률 7종이 나오고 가장 낮은 대상이 하나 정해진다', () => {
    const raw = saveSubset1018 as unknown as Omit<SaveFiles, 'Default'> & {
      Default: Parameters<typeof pickDefault>[0];
    };
    const imported = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables);
    const values = { ...imported.values, [ACCOUNT_KEYS.vipLevel]: imported.accountValues[ACCOUNT_KEYS.vipLevel] };
    const damage = { targetsPerSkill: CONSTS.dpm.NORMAL_TARGETS, orbShardHits: {}, targetStatusCount: {}, swap: true };
    const one = targetBattleStats(valuesForTarget(values, 'stageBoss'), tables, 'stageBoss', damage);
    expect(Object.keys(one).sort()).toEqual(
      [
        'attackSpeed',
        'barrier',
        'criticalRate',
        'doubleAttack',
        'skillCombo',
        'smite',
        'spearAttack',
        'superCritical',
        'switchingBoost',
      ].sort(),
    );
    const lowest = gearBaseTarget((target) => valuesForTarget(values, target), tables, damage);
    expect(GEAR_TARGETS).toContain(lowest.target);
    expect(Object.values(lowest.lowestBy).every((targets) => targets.length >= 1)).toBe(true);
  });
});

describe('공통 장비 배치 저장', () => {
  it('입력 표시가 같을 때만 읽는다 (다르면 낡은 배치)', () => {
    const text = JSON.stringify({ artifact: BOSS_ARTIFACT, base: 'stageBoss', signature: 'A' });
    expect(storedGearArtifact(text, 'A')).toEqual({ artifact: BOSS_ARTIFACT, base: 'stageBoss', signature: 'A' });
    expect(storedGearArtifact(text, 'B')).toBeNull();
    expect(storedGearArtifact(text, null)).toBeNull();
    expect(storedGearArtifact(undefined, 'A')).toBeNull();
    expect(storedGearArtifact('{', 'A')).toBeNull();
    expect(
      storedGearArtifact(JSON.stringify({ artifact: BOSS_ARTIFACT, base: 'awaken', signature: 'A' }), 'A'),
    ).toBeNull();
  });

  it('장비 정보가 없으면 입력 표시가 없다', () => {
    expect(gearSignature({}, tables, 100)).toBeNull();
  });

  it('배치 비교는 칸 수 0 과 순서를 무시한다', () => {
    expect(sameArtifact({ spearAttack: 10, smite: 10, barrier: 0 }, { smite: 10, spearAttack: 10 })).toBe(true);
    expect(sameArtifact(BOSS_ARTIFACT, HERO_ARTIFACT)).toBe(false);
  });
});

/** 특성 작업자가 받은 요청 (순서대로): 대상과 고정 배치 */
let requests: { target: string; fixedArtifact?: Record<string, number> }[] = [];
/** 특성 작업자가 받은 요청의 직업 특성 기준 슬롯 (순서대로) */
let requestSlots: (number | undefined)[] = [];

/** 요청을 적고, 대상마다 다른 아티팩트 배치를 고른 것으로 바로 끝내는 작업자 */
class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror = null;
  postMessage(request: {
    inputs: { target: string; jobTraitSlot?: number };
    withUnique?: boolean;
    fixedArtifact?: Record<string, number>;
  }) {
    requests.push({ target: request.inputs.target, fixedArtifact: request.fixedArtifact });
    requestSlots.push(request.inputs.jobTraitSlot);
    const artifact =
      request.fixedArtifact ?? (request.inputs.target === 'attributeHero' ? HERO_ARTIFACT : BOSS_ARTIFACT);
    const loadout = { artifact, inherit: [request.inputs.target] };
    const result = {
      allocation: {},
      baseEfficiency: 1,
      efficiency: 2,
      ...(request.withUnique ? { unique: { loadout, current: loadout } } : {}),
    };
    setTimeout(() => this.onmessage?.({ data: { type: 'done', result } }));
  }
  terminate() {}
}

async function runMasteryBatch(
  storeValues: Record<string, string>,
  gearBase: DamageTarget,
  masteryTargets?: DamageTarget[],
): Promise<{ final: BatchProgress; saved: Record<string, string> }> {
  requests = [];
  requestSlots = [];
  const saved: Record<string, string> = {};
  vi.stubGlobal('Worker', FakeWorker);
  const final = await startBatch({
    storeValues,
    tables,
    parts: 'mastery',
    masteryTargets,
    save: (key, value) => {
      saved[key] = value;
    },
    onProgress: () => undefined,
    gearBaseOf: () => gearBase,
  }).done;
  return { final, saved };
}

afterEach(() => vi.unstubAllGlobals());

describe('일괄 계산의 공통 장비 배치 (유니크까지)', () => {
  const UNIQUE_ON = { 'optimizer.withUnique': 'true' };

  it('값이 가장 낮은 대상을 먼저 돌려 배치를 정하고, 나머지는 그 배치를 고정해 돌린다', async () => {
    const { final, saved } = await runMasteryBatch(UNIQUE_ON, 'stageBoss');
    expect(final.failed).toEqual([]);
    expect(final.masteryDone).toBe(3);
    expect(requests).toEqual([
      { target: 'stageBoss', fixedArtifact: undefined },
      { target: 'stage', fixedArtifact: BOSS_ARTIFACT },
      { target: 'attributeHero', fixedArtifact: BOSS_ARTIFACT },
    ]);
    // 저장된 결과: 아티팩트 배치는 모두 같고 전승된 능력은 대상마다 다르다
    const stage = JSON.parse(saved[masteryResultKey('stage', true, true)]);
    const hero = JSON.parse(saved[masteryResultKey('attributeHero', true, true)]);
    expect(stage.unique.loadout.artifact).toEqual(BOSS_ARTIFACT);
    expect(hero.unique.loadout.artifact).toEqual(BOSS_ARTIFACT);
    expect(stage.unique.loadout.inherit).not.toEqual(hero.unique.loadout.inherit);
  });

  it('가장 낮은 대상이 히어로면 히어로를 먼저 돌린다', async () => {
    await runMasteryBatch(UNIQUE_ON, 'attributeHero');
    expect(requests.map((request) => request.target)).toEqual(['attributeHero', 'stage', 'stageBoss']);
    expect(requests[1].fixedArtifact).toEqual(HERO_ARTIFACT);
    expect(requests[2].fixedArtifact).toEqual(HERO_ARTIFACT);
  });

  it('가장 낮은 대상이 이번 대상에 없어도 그 대상부터 돌려 배치를 정하고 결과를 저장한다', async () => {
    const { final, saved } = await runMasteryBatch(UNIQUE_ON, 'stageBoss', ['stage']);
    expect(final.failed).toEqual([]);
    expect(requests).toEqual([
      { target: 'stageBoss', fixedArtifact: undefined },
      { target: 'stage', fixedArtifact: BOSS_ARTIFACT },
    ]);
    expect(final.masteryDone).toBe(1);
    expect(saved[masteryResultKey('stageBoss', true, true)]).toBeDefined();
    // 장비 정보가 없는 입력이라 공통 배치 칸은 저장하지 않는다
    expect(saved[gearArtifactKey(true)]).toBeUndefined();
  });

  it('유니크까지를 끄면 고정 없이 목록 순서대로 돌린다', async () => {
    await runMasteryBatch({}, 'stageBoss');
    expect(requests).toEqual([
      { target: 'stage', fixedArtifact: undefined },
      { target: 'stageBoss', fixedArtifact: undefined },
      { target: 'attributeHero', fixedArtifact: undefined },
    ]);
  });

  it('배치를 정하는 대상이 유니크 결과를 내지 못하면 나머지는 건너뛰고 이유를 남긴다', async () => {
    class NoUniqueWorker extends FakeWorker {
      postMessage(request: { inputs: { target: string } }) {
        super.postMessage({ ...request, withUnique: false });
      }
    }
    requests = [];
    vi.stubGlobal('Worker', NoUniqueWorker);
    const final = await startBatch({
      storeValues: UNIQUE_ON,
      tables,
      parts: 'mastery',
      save: () => undefined,
      onProgress: () => undefined,
      gearBaseOf: () => 'stageBoss',
    }).done;
    expect(requests.map((request) => request.target)).toEqual(['stageBoss']);
    expect(final.failed).toEqual([`stage: ${GEAR_BASE_MISSING}`, `attributeHero: ${GEAR_BASE_MISSING}`]);
  });
});

describe('직업 특성 기준 슬롯 (일괄 계산, 저장 칸)', () => {
  const SLOT_KEY = 'optimizer.jobTraitSlot';

  it('저장된 값이 없거나 없는 슬롯이면 기본값 (2슬롯) 을 특성 작업자에 넘기고, 기본 칸에 저장한다', async () => {
    const cases: Record<string, string>[] = [{}, { [SLOT_KEY]: '3' }, { [SLOT_KEY]: 'x' }];
    for (const storeValues of cases) {
      const { saved } = await runMasteryBatch(storeValues, 'stageBoss');
      expect(requestSlots).toEqual([2, 2, 2]);
      expect(saved[masteryResultKey('stage', true)]).toBeDefined();
    }
  });

  it('1슬롯 기준이면 1 을 넘기고, 결과와 공통 배치를 1슬롯 칸에 따로 저장한다', async () => {
    const { saved } = await runMasteryBatch({ [SLOT_KEY]: '1' }, 'stageBoss');
    expect(requestSlots).toEqual([1, 1, 1]);
    expect(saved[masteryResultKey('stage', true, false, 1)]).toBeDefined();
    expect(saved[masteryResultKey('stage', true)]).toBeUndefined();
  });

  it('칸 이름: 기본값 (2슬롯) 은 그대로, 1슬롯은 끝에 슬롯이 붙는다', () => {
    expect(masteryResultKey('stage', true, true, 2)).toBe(masteryResultKey('stage', true, true));
    expect(masteryResultKey('stage', true, true, 1)).toBe(`${masteryResultKey('stage', true, true)}.job1`);
    expect(gearArtifactKey(true, 2)).toBe(gearArtifactKey(true));
    expect(gearArtifactKey(true, 1)).toBe(`${gearArtifactKey(true)}.job1`);
  });
});
