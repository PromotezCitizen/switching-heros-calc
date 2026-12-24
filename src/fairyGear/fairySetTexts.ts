/** 위키 "가호 세트 효과" 의 속성별 표 (제목 = `속성: 직업`, 줄 = 단계, 세트 포인트, 효과) */
import wiki from '@/i18n/wiki.ko.json';

const SECTION_TITLE = '가호 세트 효과';
const TITLE_SEPARATOR = ':';

export interface FairySetText {
  title: string;
  rows: string[][];
}

const SET_TEXTS: FairySetText[] =
  (wiki.terms as { sections?: { title: string; tables?: FairySetText[] }[] }[])
    .flatMap((term) => term.sections ?? [])
    .find((section) => section.title === SECTION_TITLE)?.tables ?? [];

/** 화면에 쓰는 속성 이름 (불, 물 …) → 그 속성의 세트 효과 글 */
export function fairySetText(attributeName: string): FairySetText | undefined {
  return SET_TEXTS.find((text) => text.title.startsWith(attributeName + TITLE_SEPARATOR));
}
