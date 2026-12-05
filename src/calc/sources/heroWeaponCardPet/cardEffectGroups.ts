/**
 * 카드 고유 효과 문장을 공통 부분 (조건, 대상) 으로 묶는다.
 * 예: "보스 몬스터에게 주는 데미지 1,000% 증가", "보스 몬스터 공격시, 5초간 치명타 확률 +7.5%"
 *   → 머리 "보스 몬스터 대상", 줄 "데미지 1,000% 증가", "공격 시 5초간 치명타 확률 +7.5%"
 */

export interface EffectGroup {
  /** 묶음 머리 (공통 부분). null = 묶지 않은 줄 (조건이 없거나 그 머리의 줄이 하나뿐) */
  head: string | null;
  lines: string[];
}

/** 머리 문구를 만드는 글 (번역 파일에서 받음) */
export interface EffectGroupLabels {
  /** 몬스터 종류 이름 ("보스 몬스터") → "보스 몬스터 대상" */
  target: (monster: string) => string;
  /** "… 등급 이상 몬스터 카드 장착 개수 x N% 만큼 공격력 증가" 묶음의 머리 */
  cardCount: string;
  /** 그 묶음의 줄: 등급 ("SSS"), 값 ("10%") */
  cardCountLine: (grade: string, value: string) => string;
  /** 몬스터 대상 묶음에서 "공격시 …" 줄의 앞말 ("공격 시") */
  onAttack: string;
}

const MONSTER_DAMAGE = /^(\S+ 몬스터)에게 주는 (.+)$/;
const MONSTER_ATTACK = /^(\S+ 몬스터) 공격시,? (.+)$/;
const CARD_COUNT = /^(\S+) 등급 이상 몬스터 카드 장착 개수 x (\S+) 만큼 공격력 증가$/;
/** 쉼표 없이 조건이 붙은 문장의 조건 부분 */
const PLAIN_CONDITIONS = ['주위에 히어로 몬스터가 있을 경우', '주위의 히어로 몬스터'];
/** 효과를 받는 히어로 ("불 속성 히어로의 …", "보스 몬스터 전투 특화 히어로의 …") */
const HERO_OWNER = /^(.+ 히어로)의 (.+)$/;
const CONDITION_SEPARATOR = ', ';
/** 줄 앞의 지속 시간 ("20초간 …") 과 줄 끝의 중첩 설명 ("… (최대 5회 중첩)") */
const LEADING_DURATION = /^(\d+초간) (.+)$/;
const TRAILING_NOTE = /^(.+) (\(최대 [^)]*\))$/;

/** 묶음의 모든 줄이 같은 부분 (정규식 part 번째 묶음) 을 가지면 그 부분을 머리로 옮긴다 */
function hoistShared(group: EffectGroup, pattern: RegExp, part: 1 | 2): void {
  const matches = group.lines.map((line) => pattern.exec(line));
  const shared = matches[0]?.[part];
  if (!shared || matches.some((match) => match?.[part] !== shared)) return;
  group.head = `${group.head} ${shared}`;
  group.lines = matches.map((match) => match![part === 1 ? 2 : 1]);
}

/** 문장 하나 → [머리, 남은 글]. 조건이 없으면 머리 null */
function splitLine(text: string, labels: EffectGroupLabels): [string | null, string] {
  const damage = MONSTER_DAMAGE.exec(text);
  if (damage) return [labels.target(damage[1]), damage[2]];
  const attack = MONSTER_ATTACK.exec(text);
  if (attack) return [labels.target(attack[1]), `${labels.onAttack} ${attack[2]}`];
  const count = CARD_COUNT.exec(text);
  if (count) return [labels.cardCount, labels.cardCountLine(count[1], count[2])];
  const owner = HERO_OWNER.exec(text);
  if (owner) return [owner[1], owner[2]];
  const plain = PLAIN_CONDITIONS.find((condition) => text.startsWith(`${condition} `));
  if (plain) return [plain, text.slice(plain.length + 1)];
  const at = text.indexOf(CONDITION_SEPARATOR);
  return at > 0 ? [text.slice(0, at), text.slice(at + CONDITION_SEPARATOR.length)] : [null, text];
}

/**
 * 효과 문장 목록 → 묶음 목록 (머리가 처음 나온 순서). 머리가 같은 줄이 둘 이상일 때만 묶고,
 * 하나뿐이면 원래 문장 그대로 둔다. 묶음의 줄이 모두 같은 지속 시간, 중첩 설명을 가지면 그것도 머리로 옮긴다
 */
export function groupEffectLines(texts: readonly string[], labels: EffectGroupLabels): EffectGroup[] {
  const split = texts.map((text) => splitLine(text, labels));
  const counts = new Map<string, number>();
  for (const [head] of split) if (head !== null) counts.set(head, (counts.get(head) ?? 0) + 1);
  const groups: EffectGroup[] = [];
  split.forEach(([head, rest], index) => {
    if (head === null || counts.get(head) === 1) {
      groups.push({ head: null, lines: [texts[index]] });
      return;
    }
    const group = groups.find((candidate) => candidate.head === head);
    if (group) group.lines.push(rest);
    else groups.push({ head, lines: [rest] });
  });
  for (const group of groups) {
    if (group.head === null) continue;
    hoistShared(group, LEADING_DURATION, 1);
    hoistShared(group, TRAILING_NOTE, 2);
  }
  return groups;
}
