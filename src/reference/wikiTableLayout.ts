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
/** 칸 좌우 여백: 표가 들어가는 자리의 너비 (cqw) 에 맞춰 5 ~ 12px */
export const CELL_PADDING = 'clamp(5px, 1.4cqw, 12px)';
/** 숫자 표의 첫 칸이 차지하는 최대 비율 */
const MAX_FIRST_SHARE = 0.26;
/** 숫자 표의 첫 칸 비율을 정하는 기준: 표 너비, 글자 크기, 칸 좌우 여백 (px) */
const BASE = { tableWidth: 886, fontSize: 12, padding: 25 };

const widthOf = (text: string) => [...text].reduce((sum, char) => sum + (char > 'ÿ' ? 2 : 1), 0);
const longestLine = (text: string) => Math.max(...text.split('\n').map(widthOf));
const longestWord = (text: string) => Math.max(...text.split(/\s+/).map(widthOf));

/** 칸 하나의 제목과 내용 */
const cellsOf = (table: TableText, index: number) => [table.columns[index], ...table.rows.map((row) => row[index])];
const maxOf = (texts: string[], measure: (text: string) => number) => Math.max(...texts.map(measure));

const contentWidth = (table: TableText, index: number) => maxOf(cellsOf(table, index).slice(1), longestLine);
const isTextTable = (table: TableText) => table.columns.some((_, index) => contentWidth(table, index) >= LONG_WIDTH);

/** 글 폭 width 가 줄바꿈 없이 들어가는 칸의 너비 (CSS) */
const cellCss = (width: number) => `(${(width * EM_PER_WIDTH).toFixed(2)}em + 2 * ${CELL_PADDING} + 1px)`;

/** 숫자 표: 모든 칸이 표 너비에 대한 비율. 첫 칸은 나머지와 같은 너비가 기본이고, 이름이 길면 MAX_FIRST_SHARE 까지 넓어진다 */
function numberLayout(table: TableText, siblings: readonly TableText[]): TableLayout {
  const group = [table, ...siblings].filter((other) => !isTextTable(other));
  const nameWidth = Math.max(...group.map((other) => maxOf(cellsOf(other, 0), longestLine)));
  const nameShare = (nameWidth * EM_PER_WIDTH * BASE.fontSize + BASE.padding) / BASE.tableWidth;
  const evenShare = 1 / Math.max(...group.map((other) => other.columns.length));
  const share = Math.min(MAX_FIRST_SHARE, Math.max(evenShare, nameShare));
  const rest = table.columns.slice(1).map((_, index) => maxOf(cellsOf(table, index + 1), longestWord));
  const firstMin = `${cellCss(maxOf(cellsOf(table, 0), longestWord))} * ${(1 / share).toFixed(3)}`;
  const restMin = `${cellCss(Math.max(...rest))} * ${(rest.length / (1 - share)).toFixed(3)}`;
  return {
    widths: [`${(share * 100).toFixed(2)}%`, ...rest.map(() => undefined)],
    minWidth: `max(${firstMin}, ${restMin})`,
    center: true,
  };
}

/** 설명 표: 짧은 칸은 내용 폭 (자리가 좁으면 낱말 폭까지 줄어듦), 긴 글 칸은 남는 폭을 똑같이 나눈다 */
function textLayout(table: TableText, siblings: readonly TableText[]): TableLayout {
  const group = [table, ...siblings].filter((other) => isTextTable(other) && contentWidth(other, 0) < LONG_WIDTH);
  const sizes = table.columns.map((_, index) => {
    if (contentWidth(table, index) > (index === 0 ? LONG_WIDTH - 1 : SHORT_WIDTH)) return undefined;
    const cells = index === 0 ? group.flatMap((other) => cellsOf(other, 0)) : cellsOf(table, index);
    return { line: maxOf(cells, longestLine), word: maxOf(cells, longestWord) };
  });
  const sharedMin = Math.max(
    MIN_TEXT_WIDTH,
    ...table.columns.flatMap((_, index) => (sizes[index] ? [] : [maxOf(cellsOf(table, index), longestWord)])),
  );
  return {
    widths: sizes.map((size) => size && `clamp(${cellCss(size.word)}, 40cqw - 140px, ${cellCss(size.line)})`),
    minWidth: `calc(${sizes.map((size) => cellCss(size?.word ?? sharedMin)).join(' + ')})`,
    center: table.center === true,
  };
}

/** siblings: 같은 용어의 표 전부. 같은 종류의 표끼리 첫 칸 너비를 맞춘다 */
export function wikiTableLayout(table: TableText, siblings: readonly TableText[]): TableLayout {
  return isTextTable(table) ? textLayout(table, siblings) : numberLayout(table, siblings);
}
