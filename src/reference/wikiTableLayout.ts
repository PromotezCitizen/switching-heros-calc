/** 위키 표의 칸 너비: 같은 종류의 칸은 글 길이와 상관없이 같은 너비로 */

/** 칸 너비를 정하는 데 쓰는 표 내용 */
export interface TableText {
  columns: string[];
  rows: string[][];
  center?: boolean;
}

export interface TableLayout {
  /** 칸마다의 너비 (CSS). undefined 인 칸들은 남는 폭을 똑같이 나눈다 */
  widths: (string | undefined)[];
  /** 이보다 좁은 화면에서는 가로로 넘겨 본다 */
  minWidth: string;
  center: boolean;
}

/** 글 폭은 한글 2, 영문과 숫자 1. 이만큼 긴 칸이 있으면 설명 표, 없으면 숫자 표 */
const LONG_WIDTH = 40;
/** 설명 표에서 내용 폭으로 두는 짧은 칸. 이보다 길면 남는 폭을 나눈다 */
const SHORT_WIDTH = 20;
/** 설명 표에서 남는 폭을 나누는 칸의 최소 글 폭 */
const MIN_TEXT_WIDTH = 16;
/** 글 폭 1 의 크기 (em) */
const EM_PER_WIDTH = 0.53;
/** 칸 좌우 여백 (px): 넓은 화면, 좁은 화면 */
export const CELL_PADDING = { wide: 12, compact: 6 };

const widthOf = (text: string) => [...text].reduce((sum, char) => sum + (char > 'ÿ' ? 2 : 1), 0);
const longestLine = (text: string) => Math.max(...text.split('\n').map(widthOf));
const longestWord = (text: string) => Math.max(...text.split(/\s+/).map(widthOf));

/** 칸 하나의 제목과 내용 */
const cellsOf = (table: TableText, index: number) => [table.columns[index], ...table.rows.map((row) => row[index])];
const maxOf = (texts: string[], measure: (text: string) => number) => Math.max(...texts.map(measure));

const contentWidth = (table: TableText, index: number) => maxOf(cellsOf(table, index).slice(1), longestLine);
const isTextTable = (table: TableText) => table.columns.some((_, index) => contentWidth(table, index) >= LONG_WIDTH);

/** siblings: 같은 용어의 표 전부. 같은 종류의 표끼리 첫 칸 너비를 맞춘다. compact: 낱말 단위로 줄을 바꾸는 좁은 화면 */
export function wikiTableLayout(table: TableText, siblings: readonly TableText[], compact: boolean): TableLayout {
  const padding = 2 * (compact ? CELL_PADDING.compact : CELL_PADDING.wide) + 1;
  const css = (width: number, count = 1) => `${(width * EM_PER_WIDTH).toFixed(2)}em + ${padding * count}px`;
  const measure = compact ? longestWord : longestLine;
  const text = isTextTable(table);
  const longFirst = contentWidth(table, 0) >= LONG_WIDTH;
  const first = Math.max(
    ...[table, ...siblings]
      .filter((other) => isTextTable(other) === text && contentWidth(other, 0) < LONG_WIDTH)
      .map((other) => maxOf(cellsOf(other, 0), measure)),
    0,
  );
  const fixed = table.columns.map((_, index) => {
    if (index === 0) return longFirst ? undefined : first;
    return text && contentWidth(table, index) <= SHORT_WIDTH ? maxOf(cellsOf(table, index), measure) : undefined;
  });
  const shared = table.columns.flatMap((_, index) =>
    fixed[index] === undefined ? [maxOf(cellsOf(table, index), longestWord)] : [],
  );
  const sharedMin = Math.max(...shared, text ? MIN_TEXT_WIDTH : 0);
  const total = fixed.reduce<number>((sum, width) => sum + (width ?? sharedMin), 0);
  return {
    widths: fixed.map((width) => (width === undefined ? undefined : `calc(${css(width)})`)),
    minWidth: `calc(${css(total, table.columns.length)})`,
    center: table.center === true || !text,
  };
}
