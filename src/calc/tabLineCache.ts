/**
 * 탭 줄 캐시: 같은 입력으로 탭 줄을 여러 번 만드는 계산 (특성 추천의 평가) 이 줄을 다시 쓰게 한다.
 * - 특성 레벨 칸을 읽지 않는 탭 (특성, 버프 탭을 뺀 모든 탭): 특성 레벨 칸을 뺀 입력값이 같으면 같은 줄
 * - 특성 탭: 입력값 전체가 같을 때만 같은 줄
 * - 버프 탭: 늘 다시 계산한다
 * 캐시는 createTabLineCache(...).run 안에서만 켜지고, 그 밖에서는 탭이 그대로 계산한다
 */
import { CONSTS } from '@/CONSTS';
import type { Line } from '@/calc/combine';
import type { CalcTab, CalcValues } from '@/calc/types';
import type { StatTables } from '@/data/statTables';

const { MASTERY_KEY_PREFIX } = CONSTS.masteryRuneBuff;
/** 다른 탭 줄과 특성 레벨을 함께 읽어 늘 다시 계산하는 탭 */
const BUFF_TAB_ID = 'buff';
/** 특성 레벨 칸을 읽는 탭 */
const MASTERY_TAB_ID = 'mastery';
/** 기억하는 입력값 (특성 레벨 칸을 뺀 내용) 가짓수. 넘으면 오래된 것부터 버린다 */
const BASE_VALUES_KEPT = 8;
/** 기억하는 특성 탭 줄 가짓수 */
const MASTERY_LINES_KEPT = 4;
const FIELD_SEPARATOR = '\u0001';
const ENTRY_SEPARATOR = '\u0002';

interface BaseEntry {
  id: number;
  /** 탭 id → 줄 */
  linesByTab: Map<string, Line[]>;
}

interface ValueKeys {
  base: BaseEntry;
  /** 특성 레벨 칸만 이어 붙인 글 */
  masteryText: string;
}

interface TabLineCache {
  tables: StatTables;
  nextBaseId: number;
  /** 특성 레벨 칸을 뺀 입력값 글 → 그 입력의 줄 */
  bases: Map<string, BaseEntry>;
  keysOfValues: WeakMap<CalcValues, ValueKeys>;
  /** 입력값 번호 + 특성 레벨 글 → 특성 탭 줄 */
  masteryLines: Map<string, Line[]>;
}

let activeCache: TabLineCache | null = null;

/** 가장 오래된 항목을 버려 개수를 limit 아래로 맞춘다 */
function trim<Value>(map: Map<string, Value>, limit: number): void {
  while (map.size >= limit) {
    const oldest = map.keys().next();
    if (oldest.done) return;
    map.delete(oldest.value);
  }
}

function valueKeys(cache: TabLineCache, values: CalcValues): ValueKeys {
  const known = cache.keysOfValues.get(values);
  if (known) return known;
  let baseText = '';
  let masteryText = '';
  for (const field in values) {
    const entry = field + FIELD_SEPARATOR + values[field] + ENTRY_SEPARATOR;
    if (field.startsWith(MASTERY_KEY_PREFIX)) masteryText += entry;
    else baseText += entry;
  }
  let base = cache.bases.get(baseText);
  if (base) {
    // 방금 쓴 입력을 맨 뒤로 옮긴다
    cache.bases.delete(baseText);
  } else {
    trim(cache.bases, BASE_VALUES_KEPT);
    base = { id: cache.nextBaseId, linesByTab: new Map() };
    cache.nextBaseId += 1;
  }
  cache.bases.set(baseText, base);
  const keys = { base, masteryText };
  cache.keysOfValues.set(values, keys);
  return keys;
}

/** 탭 하나의 줄. 캐시가 켜져 있으면 기억해 둔 줄을 다시 쓴다 (돌려받은 줄 배열은 바꾸지 않는다) */
export function tabLinesOf(tab: CalcTab, values: CalcValues, tables: StatTables): Line[] {
  const cache = activeCache;
  if (!cache || cache.tables !== tables || tab.id === BUFF_TAB_ID) return tab.lines(values, tables);
  const keys = valueKeys(cache, values);
  if (tab.id === MASTERY_TAB_ID) {
    const key = keys.base.id + ENTRY_SEPARATOR + keys.masteryText;
    let lines = cache.masteryLines.get(key);
    if (!lines) {
      lines = tab.lines(values, tables);
      trim(cache.masteryLines, MASTERY_LINES_KEPT);
      cache.masteryLines.set(key, lines);
    }
    return lines;
  }
  let lines = keys.base.linesByTab.get(tab.id);
  if (!lines) {
    lines = tab.lines(values, tables);
    keys.base.linesByTab.set(tab.id, lines);
  }
  return lines;
}

export interface TabLineCacheScope {
  /** work 안에서 만드는 탭 줄만 이 캐시를 거친다 */
  run: <Result>(work: () => Result) => Result;
}

/** 탭 줄 캐시 하나 (추천 한 번 동안 쓴다). 표가 다른 계산은 캐시를 거치지 않는다 */
export function createTabLineCache(tables: StatTables): TabLineCacheScope {
  const cache: TabLineCache = {
    tables,
    nextBaseId: 0,
    bases: new Map(),
    keysOfValues: new WeakMap(),
    masteryLines: new Map(),
  };
  return {
    run: (work) => {
      const previous = activeCache;
      activeCache = cache;
      try {
        return work();
      } finally {
        activeCache = previous;
      }
    },
  };
}
