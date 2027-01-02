import { beforeAll, describe, expect, it } from 'vitest';
import type { CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';
import { traitPolicyFor } from '@/masteryOptimizer/traitPolicy';

describe('특성 추천 고정 · 무시 규칙', () => {
  it('광폭화 7 · 이성 유지 8 · 마나 체인 23 · 흐름 유지 36 은 고정, 무시 목록은 찍지 않음', () => {
    const policy = traitPolicyFor('stage');
    expect([...policy.fixed]).toEqual(['7', '8', '23', '36']);
    for (const rNo of ['2', '4', '24', '26', '32', '37', '40', '41', '42', '46', '62', '64', '214'])
      expect(policy.ignored.has(rNo)).toBe(true);
  });

  it('방어 특성은 대상과 관계없이 곡예 48 만 남긴다 (전투 4단계를 여는 칸, 2 는 모두 뺌)', () => {
    const allowed = (target: Parameters<typeof traitPolicyFor>[0]) =>
      ['48', '302', '49', '303', '50', '304'].filter((rNo) => !traitPolicyFor(target).ignored.has(rNo));
    for (const target of ['stage', 'stageBoss', 'attributeHero'] as const) expect(allowed(target)).toEqual(['48']);
  });
});

describe('체력은 전부 빼고 계산: 체력을 올리는 얼티밋은 무시', () => {
  it('statName 에 hp 마디가 있는 얼티밋 16개 (1000 1001 1002 1004 1009 1011 1012 1013 1014 1019 1021 1023 1024 1025 1026 3020)', async () => {
    const { loadTestTables } = await import('@/test/loadTestTables');
    const { masteryTraits } = await import('@/calc/sources/masteryRuneBuff/mastery');
    const traits = masteryTraits(loadTestTables().Mastery);
    const policy = traitPolicyFor('stage', traits);
    const hpUltimates = traits
      .filter((trait) => trait.ultimate && policy.ignored.has(trait.rNo) && /(^|_)hp(_|$)/i.test(trait.statName))
      .map((trait) => trait.rNo);
    expect([...hpUltimates].sort()).toEqual(
      [
        '1000',
        '1001',
        '1002',
        '1004',
        '1009',
        '1011',
        '1012',
        '1013',
        '1014',
        '1019',
        '1021',
        '1023',
        '1024',
        '1025',
        '1026',
        '3020',
      ].sort(),
    );
  });
});

describe('대상별로 더 빼는 특성', () => {
  it('야성 강화 9 · 끓어오르는 분노 10 은 늘 무시, 전장의 열기 53 · 사냥꾼의 본능 54 는 보스 · 히어로에서만, 연환 타격 20 은 PvP 가 아니면', () => {
    const stage = traitPolicyFor('stage');
    const boss = traitPolicyFor('awaken');
    const pvp = traitPolicyFor('pvp');
    for (const rNo of ['9', '10']) expect(stage.ignored.has(rNo)).toBe(true);
    expect(stage.ignored.has('53')).toBe(false);
    expect(boss.ignored.has('53') && boss.ignored.has('54')).toBe(true);
    expect(pvp.ignored.has('54')).toBe(true);
    expect(stage.ignored.has('20')).toBe(true);
    expect(pvp.ignored.has('20')).toBe(false);
  });
});

describe('편성 짝과 대상 종류 피해 얼티밋', () => {
  it('두 히어로 속성이 같으면 다른 속성 쪽 (209 · 2007) 을, 성별이 다르면 같은 성별 쪽 (2008) 을 뺀다', () => {
    const policy = traitPolicyFor('stage', [], { attributes: ['Water', 'Water'], genders: ['1', '2'] });
    for (const rNo of ['209', '2007', '2008']) expect(policy.ignored.has(rNo), rNo).toBe(true);
    for (const rNo of ['208', '2006', '2009']) expect(policy.ignored.has(rNo), rNo).toBe(false);
  });

  it('히어로가 한 명이면 짝 특성을 모두 뺀다', () => {
    const policy = traitPolicyFor('stage', [], { attributes: ['Fire'], genders: ['1'] });
    for (const rNo of ['208', '209', '2006', '2007', '2008', '2009']) expect(policy.ignored.has(rNo), rNo).toBe(true);
  });

  it('대상 종류 피해 얼티밋은 그 종류만 남긴다', () => {
    const boss = traitPolicyFor('awaken');
    for (const rNo of ['3003', '3034', '3005', '3036']) expect(boss.ignored.has(rNo), rNo).toBe(true);
    for (const rNo of ['3004', '3035']) expect(boss.ignored.has(rNo), rNo).toBe(false);
  });
});

describe('전투 특화 히어로 공격력 얼티밋', () => {
  it('두 히어로 특화가 같으면 그 특화 것만, 다르면 모두 후보', () => {
    const same = traitPolicyFor('stage', [], { attributes: [], genders: [], targetUnits: ['Boss', 'Boss'] });
    for (const rNo of ['1016', '1017', '1034', '1035']) expect(same.ignored.has(rNo), rNo).toBe(true);
    for (const rNo of ['1015', '1033']) expect(same.ignored.has(rNo), rNo).toBe(false);
    const mixed = traitPolicyFor('stage', [], { attributes: [], genders: [], targetUnits: ['Boss', 'Hero'] });
    for (const rNo of ['1015', '1016', '1017', '1033', '1034', '1035']) expect(mixed.ignored.has(rNo), rNo).toBe(false);
  });
});

describe('펫 속성 지배자', () => {
  it('장착 펫이 가장 많은 속성 것만 남기고, 같은 수면 모두, 펫이 없으면 모두 뺀다', () => {
    const water = traitPolicyFor('stage', [], {
      attributes: [],
      genders: [],
      petCounts: { Water: 3, Fire: 2, Earth: 1 },
    });
    for (const rNo of ['1005', '1007', '1030', '1032']) expect(water.ignored.has(rNo), rNo).toBe(true);
    for (const rNo of ['1006', '1031']) expect(water.ignored.has(rNo), rNo).toBe(false);
    const tie = traitPolicyFor('stage', [], { attributes: [], genders: [], petCounts: { Water: 2, Fire: 2 } });
    expect(tie.ignored.has('1005') || tie.ignored.has('1006')).toBe(false);
    const none = traitPolicyFor('stage', [], { attributes: [], genders: [], petCounts: {} });
    for (const rNo of ['1005', '1006', '1007']) expect(none.ignored.has(rNo), rNo).toBe(true);
  });
});

describe('직업 특성은 기준 슬롯 히어로의 직업 것만', () => {
  const formation = { attributes: [], genders: [] };
  const realTraits = async () => {
    const { loadTestTables } = await import('@/test/loadTestTables');
    const { masteryTraits } = await import('@/calc/sources/masteryRuneBuff/mastery');
    return masteryTraits(loadTestTables().Mastery);
  };
  /** 직업마다의 직업 특성 (공격속도, 공격력, 스킬 데미지, 체력) */
  const JOB_TRAITS: Record<string, string[]> = {
    Swordsman: ['111', '116', '216', '316'],
    Fighter: ['112', '117', '217', '317'],
    Archer: ['113', '118', '218', '318'],
    Mage: ['114', '119', '219', '319'],
  };
  const othersOf = (job: string) =>
    Object.entries(JOB_TRAITS)
      .filter(([name]) => name !== job)
      .flatMap(([, rNos]) => rNos)
      .sort();

  it('기준 직업이 궁수면 검사, 격투가, 마법사의 공격속도, 공격력, 스킬 데미지, 체력 특성 12개를 더 뺀다 (얼티밋은 그대로)', async () => {
    const traits = await realTraits();
    const before = traitPolicyFor('stage', traits, formation).ignored;
    const after = traitPolicyFor('stage', traits, { ...formation, jobTraitJob: 'Archer' }).ignored;
    const added = [...after].filter((rNo) => !before.has(rNo)).sort();
    expect(added).toEqual(othersOf('Archer'));
    for (const rNo of JOB_TRAITS.Archer) expect(after.has(rNo), rNo).toBe(false);
  });

  it('기준 직업을 모르면 (슬롯이 비었거나 표에 없는 직업) 직업 특성을 빼지 않는다', async () => {
    const traits = await realTraits();
    const before = [...traitPolicyFor('stage', traits, formation).ignored].sort();
    for (const jobTraitJob of [undefined, '', 'Unknown'])
      expect([...traitPolicyFor('stage', traits, { ...formation, jobTraitJob }).ignored].sort()).toEqual(before);
  });

  it('출발 배분은 값이 더 높은 다른 직업 특성이 있어도 기준 직업 것을 찍는다', async () => {
    const { buildStartAllocation } = await import('@/masteryOptimizer/startAllocation');
    const jobTrait = (rNo: string, job: string) => ({
      rNo,
      group: 'Stat',
      ultimate: false,
      step: 1,
      unlockLevel: 1,
      maxLevel: 10,
      needPoint: 1,
      statName: `_per_${job}_AttackDamage`,
      statValue: 1,
      statUpValue: 1,
      desc: '',
    });
    const traits = [jobTrait('116', 'Swordsman'), jobTrait('117', 'Fighter'), jobTrait('118', 'Archer')];
    const evaluate = (allocation: Record<string, number>) =>
      (allocation['116'] ?? 0) * 3 + (allocation['117'] ?? 0) + (allocation['118'] ?? 0) * 2;
    const start = (jobTraitJob?: string) =>
      buildStartAllocation(traits, {
        evaluate,
        userLevel: 100,
        totalPoints: 100,
        policy: traitPolicyFor('stage', traits, { ...formation, jobTraitJob }),
      }).allocation;
    expect(start('Fighter')).toEqual({ '117': 10 });
    expect(start()).toEqual({ '116': 10 });
  });

  describe('편성에서 기준 슬롯 고르기 (1슬롯 궁수, 2슬롯 검사)', () => {
    /** 저장 파일과 표를 읽는 준비의 제한 시간 (ms) */
    const SETUP_MS = 60000;
    let tables: StatTables;
    let values: CalcValues;
    let jobOf: (slot: number) => string | undefined;
    let jobIgnored: (slot?: number, from?: CalcValues) => string[];
    beforeAll(async () => {
      const { loadTestTables } = await import('@/test/loadTestTables');
      const { masteryTraits } = await import('@/calc/sources/masteryRuneBuff/mastery');
      const { formationHeroJob } = await import('@/calc/sources/masteryRuneBuff/ultimate');
      const { formationPolicyFor } = await import('@/masteryOptimizer/runRecommendation');
      const { importSave, pickDefault } = await import('@/usb/saveImport/importSave');
      const { default: save } = await import('@/usb/saveImport/saveSubset1018.json');
      tables = loadTestTables();
      const raw = save as unknown as Parameters<typeof importSave>[0] & { Default: Parameters<typeof pickDefault>[0] };
      values = importSave({ ...raw, Default: pickDefault(raw.Default) }, tables).values;
      const traits = masteryTraits(tables.Mastery);
      jobOf = (slot) => formationHeroJob(values, tables, slot);
      jobIgnored = (slot, from = values) => {
        const ignored = formationPolicyFor(from, traits, tables, 'stage', slot).ignored;
        return Object.values(JOB_TRAITS)
          .flat()
          .filter((rNo) => ignored.has(rNo))
          .sort();
      };
    }, SETUP_MS);

    it('슬롯마다 그 슬롯 히어로의 직업을 읽고, 없는 슬롯은 직업이 없다', () => {
      expect(jobOf(1)).toBe('Archer');
      expect(jobOf(2)).toBe('Swordsman');
      expect(jobOf(3)).toBeUndefined();
    });

    it('1슬롯 기준이면 1슬롯 직업 (궁수) 것만, 2슬롯 기준이면 2슬롯 직업 (검사) 것만 남긴다', () => {
      expect(jobIgnored(1)).toEqual(othersOf('Archer'));
      expect(jobIgnored(2)).toEqual(othersOf('Swordsman'));
    });

    it('슬롯을 주지 않으면 기본값 (2슬롯) 기준이다', () => {
      expect(jobIgnored()).toEqual(jobIgnored(2));
    });

    it('기준 슬롯이 비어 있으면 직업 특성을 빼지 않는다 (다른 슬롯 기준은 그대로)', () => {
      const secondEmpty = { ...values, charName2: '' };
      expect(jobIgnored(2, secondEmpty)).toEqual([]);
      expect(jobIgnored(1, secondEmpty)).toEqual(othersOf('Archer'));
    });
  });
});
