import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import type { StatTables } from '@/data/statTables';
import { startBatch, type BatchParts, type BatchProgress } from '@/masteryOptimizer/batchRecommend';
import { batchMinutes, batchTimeText } from '@/masteryOptimizer/batchTime';
import { loadTestTables } from '@/test/loadTestTables';

const { runFairyGear } = vi.hoisted(() => ({ runFairyGear: vi.fn() }));
vi.mock('@/fairyGear/fairyGearResult', async (original) => ({
  ...(await original<typeof import('@/fairyGear/fairyGearResult')>()),
  runFairyGearRecommendation: runFairyGear,
}));

const tables: StatTables = loadTestTables();
/** 작업자가 받은 요청 (순서대로): 종류, 대상, 낀 가호 */
let requests: string[] = [];
/** 특성 작업자가 받은 1번 카드 칸 (없으면 빈 글) */
let masteryCards: string[] = [];

/** 요청을 적고 바로 끝내는 작업자 */
class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror = null;
  postMessage(request: { mode?: string; inputs: { target: string }; values: Record<string, string> }) {
    requests.push(`${request.mode ?? 'mastery'} ${request.inputs.target} ${request.values.fairyGearEquipped}`);
    if (!request.mode) masteryCards.push(request.values.cardSlot1 ?? '');
    const result = request.mode ? { loadout: [], efficiency: 1 } : { allocation: {}, baseEfficiency: 1, efficiency: 1 };
    setTimeout(() => this.onmessage?.({ data: { type: 'done', result } }));
  }
  terminate() {}
}

async function run(parts: BatchParts): Promise<{ final: BatchProgress; phases: string[] }> {
  requests = [];
  masteryCards = [];
  const phases: string[] = [];
  vi.stubGlobal('Worker', FakeWorker);
  runFairyGear.mockImplementation((_values, _tables, target: string) => ({
    gearIds: target === 'stageBoss' ? ['1', '2'] : ['6'],
    before: 0,
    after: 1,
  }));
  const final = await startBatch({
    storeValues: { 'calc.fairyGearOwned': '1:0;2:0;6:0;26:0', 'calc.fairyGearEquipped': '26', 'calc.cardSlot1': '36' },
    tables,
    parts,
    masteryTargets: ['stageBoss'],
    cardTargets: ['stage', 'stageBoss'],
    save: () => undefined,
    onProgress: ({ phase }) => {
      if (phases.at(-1) !== phase) phases.push(phase);
    },
  }).done;
  return { final, phases };
}

afterEach(() => vi.unstubAllGlobals());

describe('일괄 계산 순서와 낀 가호', () => {
  it('전부: 가호 → 카드 → 특성, 카드와 특성은 그 대상에 추천된 가호를 낀 것으로 계산한다', async () => {
    const { final, phases } = await run('all');
    expect(final.failed).toEqual([]);
    expect(phases).toEqual(['fairyGear', 'cards', 'mastery', 'done']);
    expect(requests).toEqual([
      'cards stage 6',
      'marks stage 6',
      'cards stageBoss 1,2',
      'marks stageBoss 1,2',
      'mastery stageBoss 1,2',
    ]);
    // 특성은 추천된 카드 편성 (여기서는 빈 편성) 을 낀 것으로 계산한다
    expect(masteryCards).toEqual(['']);
  });

  it('특성만, 카드만: 지금 낀 가호 그대로 그쪽만 계산한다', async () => {
    const mastery = await run('mastery');
    expect(mastery.phases).toEqual(['mastery', 'done']);
    expect(requests).toEqual(['mastery stageBoss 26']);
    expect(masteryCards).toEqual(['36']);
    const cards = await run('cards');
    expect(cards.phases).toEqual(['cards', 'done']);
    expect(requests.every((request) => request.endsWith(' 26'))).toBe(true);
    expect(requests).toHaveLength(4);
  });
});

describe('예상 시간', () => {
  const all = { mastery: 3, cards: 5 };

  it('버튼마다 자기가 도는 대상만 센다', () => {
    expect(batchMinutes('mastery', all, false)).toBe(35);
    expect(batchMinutes('cards', all, false)).toBe(5);
    expect(batchMinutes('fairyGear', all, false)).toBe(0);
    expect(batchMinutes('all', all, false)).toBe(40);
  });

  it('유니크까지 켜면 특성 시간만 늘어난다', () => {
    expect(batchMinutes('mastery', all, true)).toBe(125);
    expect(batchMinutes('cards', all, true)).toBe(5);
    expect(batchMinutes('all', all, true)).toBe(130);
  });

  it('10분보다 짧으면 1분 단위', () => {
    expect(batchMinutes('cards', { mastery: 0, cards: 1 }, false)).toBe(1);
    expect(batchMinutes('mastery', { mastery: 1, cards: 0 }, false)).toBe(10);
  });

  it('몇 초, 분, 시간, 시간과 분', () => {
    expect([0, 25, 60, 100].map((minutes) => batchTimeText(minutes).key)).toEqual([
      'seconds',
      'minutes',
      'hours',
      'hoursMinutes',
    ]);
    expect(batchTimeText(100).values).toEqual({ hours: 1, minutes: 40 });
  });
});
