import { describe, expect, it } from 'vitest';
import wiki from '@/i18n/wiki.ko.json';
import { wikiTableLayout, type TableText } from '@/reference/wikiTableLayout';

const term = wiki.terms.find((candidate) => candidate.term === '가호') as unknown as {
  tables: (TableText & { title: string })[];
  sections: { tables?: (TableText & { title: string })[] }[];
};
const tables = [...term.tables, ...term.sections.flatMap((section) => section.tables ?? [])];
const layoutOf = (title: string) =>
  wikiTableLayout(
    tables.find((table) => table.title.startsWith(title))!,
    tables,
  );

describe('위키 표 칸 너비', () => {
  it('숫자 표: 첫 칸은 표끼리 같고 나머지 칸은 똑같이 나눈다', () => {
    const layouts = ['등급별 세트', '장착 옵션', '소환 레벨별', '가호 컬렉션'].map((title) => layoutOf(title));
    expect(new Set(layouts.map((layout) => layout.widths[0])).size).toBe(1);
    expect(layouts[0].widths[0]).toMatch(/^[\d.]+%$/);
    for (const layout of layouts) {
      expect(layout.widths.slice(1).every((width) => width === undefined)).toBe(true);
      expect(layout.center).toBe(true);
    }
  });

  it('설명 표: 여섯 속성의 칸 너비가 모두 같고 효과 칸이 남는 폭을 받는다', () => {
    const layouts = ['불:', '물:', '땅:', '풀:', '바람:', '어둠:'].map((title) => layoutOf(title));
    expect(new Set(layouts.map((layout) => layout.widths.join())).size).toBe(1);
    expect(layouts[0].widths[2]).toBeUndefined();
    expect(layouts[0].center).toBe(false);
  });

  it('숫자 표: 첫 칸 이름이 짧으면 나머지 칸과 같은 비율이다', () => {
    const table: TableText = { columns: ['레벨', 'A', 'B', 'C', 'D'], rows: [['1', '1', '2', '3', '4']] };
    expect(wikiTableLayout(table, [table]).widths[0]).toBe('20.00%');
  });

  it('긴 글 칸이 여러 개면 똑같이 나눈다', () => {
    const long = '가'.repeat(30);
    const table: TableText = { columns: ['레벨', '보상', '효과'], rows: [['1', long, long + long]] };
    const { widths } = wikiTableLayout(table, [table]);
    expect(widths[0]).toBeDefined();
    expect(widths.slice(1)).toEqual([undefined, undefined]);
  });
});
