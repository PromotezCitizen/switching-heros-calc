/** 전용 무기 초월 고유 효과 (WeaponTranscend statType 10001 이상) → 계산기 스탯. VALUE = 표의 값 칸 */
export type TranscendColumn = 'val1' | 'val2' | 'val3';
const ATTACK = '_per_attackDamage';
const NORMAL = '_per_NormalMonsterDamage';
const BOSS = '_per_BossMonsterDamage';
const HERO = '_per_HeroMonsterDamage';

/** 조건 없이 늘 켜진 효과. PER_STAR = 값 × 초월 단계 */
export const TRANSCEND_ALWAYS: Record<string, { STAT: string; VALUE: TranscendColumn; PER_STAR?: boolean }> = {
  '13006': { STAT: BOSS, VALUE: 'val1' },
  '14005': { STAT: NORMAL, VALUE: 'val2' },
  '15001': { STAT: '_multiply_BossMonsterDamage', VALUE: 'val1' },
  '19001': { STAT: '_multiply_BossMonsterDamage', VALUE: 'val1' },
  '20005': { STAT: HERO, VALUE: 'val1' },
  '25006': { STAT: NORMAL, VALUE: 'val3' },
  '27006': { STAT: NORMAL, VALUE: 'val2' },
  '28004': { STAT: BOSS, VALUE: 'val1' },
  '29003': { STAT: BOSS, VALUE: 'val1' },
  '31004': { STAT: NORMAL, VALUE: 'val1' },
  '31005': { STAT: ATTACK, VALUE: 'val1', PER_STAR: true },
  '33005': { STAT: BOSS, VALUE: 'val1' },
  '34005': { STAT: BOSS, VALUE: 'val1' },
  '34006': { STAT: ATTACK, VALUE: 'val1', PER_STAR: true },
  '35005': { STAT: HERO, VALUE: 'val1' },
  '36001': { STAT: ATTACK, VALUE: 'val1', PER_STAR: true },
  '36002': { STAT: NORMAL, VALUE: 'val1' },
  '37003': { STAT: ATTACK, VALUE: 'val1' },
  '38001': { STAT: ATTACK, VALUE: 'val1', PER_STAR: true },
  '38005': { STAT: HERO, VALUE: 'val1', PER_STAR: true },
  '38006': { STAT: ATTACK, VALUE: 'val1' },
  '39005': { STAT: HERO, VALUE: 'val1', PER_STAR: true },
  '39006': { STAT: ATTACK, VALUE: 'val1' },
  '40004': { STAT: NORMAL, VALUE: 'val1' },
};

const SPEED = 'attackSpeed';
const FINAL = '_multiply_AttackDamage';
const SWAP_SKILL = '_per_ChangeSkillDamage';
const CHAR_SKILL = '_per_CharSkillDamage';
const ACTIVE = '_per_ActiveSkillDamage';
const JOB_SKILL = '_per_buffAndActiveDmg';
const BUFF_SKILL = '_per_BuffSkillDamage';
const ALL_SKILL = '_per_allSkillDamage';
/** 대상이 받는 피해: 따로 곱해지는 항이라 대상 몬스터 피해 % 줄로 넣는다 */
const TAKEN = 'taken';

export const TRANSCEND_STAT_NAMES = { SPEED, TAKEN, MULTIPLY_PREFIX: '_multiply_' };

type Target = 'normal' | 'boss' | 'hero';
type RowValue = [statType: string, column: TranscendColumn];

export interface TranscendEffect {
  STATS: string[];
  VALUE: TranscendColumn;
  /** 값이 배수 (20 = 20배). % 스탯에는 (값 − 1) × 100 으로 넣는다 */
  TIMES?: boolean;
  /** 이 대상에게만 (없으면 모두) */
  TARGETS?: Target[];
  /** 최대 중첩 칸 (늘 최대 중첩으로 넣는다) */
  STACKS?: TranscendColumn;
  /** 중첩 수를 스킬 행에서 읽는다: 칸들의 합 × TIMES */
  SKILL_STACKS?: { SKILL: 'swap' | 'char'; COLUMNS: string[]; TIMES?: number };
  /** 값 × 초월 단계 */
  PER_STAR?: boolean;
  /** 그 행이 열렸으면: 값을 바꿈, 더함, 초월 단계만큼 더함, 곱함 */
  REPLACE?: RowValue;
  PLUS?: RowValue;
  PLUS_PER_STAR?: RowValue;
  MULTIPLY?: RowValue;
  /**
   * 교체 스킬이 켜는 효과의 지속 (초) = 열린 행의 칸 합 + 교체 스킬 행 칸 + 고정 초.
   * 교체 간격 중 켜진 비율만큼 넣고, 교체가 없으면 넣지 않는다
   */
  SWAP?: { ROWS?: RowValue[]; COLUMN?: string; SECONDS?: number };
}

/** 전용 스킬 행 value2 = 회전 가위, 토네이도의 최대 수 */
const CHAR_MAX_COUNT: TranscendEffect['SKILL_STACKS'] = { SKILL: 'char', COLUMNS: ['value2'] };
const FLAME_STORM: TranscendEffect['SWAP'] = { ROWS: [['31002', 'val1']], COLUMN: 'value1' };
const ARROW_RAIN: TranscendEffect['SWAP'] = { ROWS: [['22002', 'val1']], COLUMN: 'value1' };
const BLACK_HOLE: TranscendEffect['SWAP'] = { COLUMN: 'value1' };
const THUNDER_STORM: TranscendEffect['SWAP'] = { ROWS: [['34001', 'val1']], COLUMN: 'value1' };
const FROG_BLESSING: TranscendEffect['SWAP'] = {
  ROWS: [
    ['32001', 'val1'],
    ['32004', 'val1'],
  ],
};

/** 전투 중 효과: statType → 줄 (에이카 1021 은 CONSTS.masteryRuneBuff 의 EXCLUSIVE_* 가 맡는다) */
export const TRANSCEND_BATTLE: Record<string, TranscendEffect[]> = {
  // 1001 린
  '10001': [{ STATS: [CHAR_SKILL], VALUE: 'val1', TARGETS: ['hero'] }],
  '10003': [{ STATS: [TAKEN], VALUE: 'val2', STACKS: 'val3', SWAP: { ROWS: [['10003', 'val1']] } }],
  '10004': [{ STATS: [SPEED], VALUE: 'val2', STACKS: 'val3' }],
  '10005': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1002 카이토
  '11001': [{ STATS: [CHAR_SKILL], VALUE: 'val1', TARGETS: ['boss'] }],
  '11002': [{ STATS: [CHAR_SKILL], VALUE: 'val1' }],
  '11004': [{ STATS: [SWAP_SKILL], VALUE: 'val1', TIMES: true, TARGETS: ['boss', 'hero'] }],
  '11005': [{ STATS: [ACTIVE], VALUE: 'val3' }],
  '11006': [
    {
      STATS: [ATTACK],
      VALUE: 'val2',
      SKILL_STACKS: { SKILL: 'swap', COLUMNS: ['value1'], TIMES: 2 },
      SWAP: { ROWS: [['11006', 'val1']] },
    },
  ],
  // 1003 라스칼
  '12002': [{ STATS: [ATTACK], VALUE: 'val1', STACKS: 'val2', TARGETS: ['normal'], SWAP: { SECONDS: 20 } }],
  '12005': [{ STATS: [CHAR_SKILL], VALUE: 'val1', TIMES: true }],
  '12006': [{ STATS: [ATTACK], VALUE: 'val3', SWAP: { ROWS: [['12006', 'val2']] } }],
  // 1004 루나
  '13002': [{ STATS: [SWAP_SKILL, CHAR_SKILL], VALUE: 'val1', TARGETS: ['boss'] }],
  '13003': [{ STATS: [SWAP_SKILL, CHAR_SKILL], VALUE: 'val1', PER_STAR: true, TARGETS: ['boss'] }],
  '13004': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3', TARGETS: ['boss'] }],
  '13005': [{ STATS: [FINAL], VALUE: 'val2' }],
  // 1005 페니
  '14001': [{ STATS: [SPEED], VALUE: 'val1', SKILL_STACKS: CHAR_MAX_COUNT }],
  '14002': [{ STATS: [ATTACK], VALUE: 'val1', SKILL_STACKS: CHAR_MAX_COUNT }],
  '14006': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1006 파이크
  '15003': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3', TARGETS: ['boss'] }],
  '15004': [{ STATS: [SPEED], VALUE: 'val1', TARGETS: ['boss'] }],
  '15006': [{ STATS: [SWAP_SKILL, CHAR_SKILL], VALUE: 'val1', TIMES: true }],
  // 1007 레이
  '16002': [{ STATS: [ATTACK], VALUE: 'val1', SKILL_STACKS: CHAR_MAX_COUNT }],
  '16003': [{ STATS: [SWAP_SKILL, CHAR_SKILL], VALUE: 'val1' }],
  '16006': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1008 푸
  '17001': [{ STATS: [ATTACK], VALUE: 'val2', TARGETS: ['hero'] }],
  '17002': [{ STATS: [ACTIVE], VALUE: 'val2', STACKS: 'val3' }],
  '17004': [{ STATS: [SWAP_SKILL, CHAR_SKILL], VALUE: 'val1', TIMES: true, TARGETS: ['hero'] }],
  '17005': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1009 셴
  '18001': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3', TARGETS: ['hero'], SWAP: { ROWS: [['18001', 'val1']] } }],
  '18003': [{ STATS: [SPEED], VALUE: 'val2' }],
  '18005': [{ STATS: [ATTACK], VALUE: 'val2' }],
  '18006': [{ STATS: [FINAL], VALUE: 'val1', TARGETS: ['hero'], SWAP: { ROWS: [['18001', 'val1']] } }],
  // 1010 마리
  '19002': [{ STATS: [CHAR_SKILL], VALUE: 'val1', TIMES: true, TARGETS: ['boss'] }],
  '19004': [{ STATS: [SPEED], VALUE: 'val2', STACKS: 'val3' }],
  '19006': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1011 크로우
  '20001': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  '20004': [{ STATS: [SPEED], VALUE: 'val1' }],
  '20006': [{ STATS: [SWAP_SKILL, CHAR_SKILL], VALUE: 'val1', TIMES: true }],
  // 1012 보니
  '21001': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  '21006': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1013 바이슨
  '22002': [{ STATS: [ATTACK], VALUE: 'val2', SWAP: ARROW_RAIN }],
  '22003': [{ STATS: [SPEED], VALUE: 'val1' }],
  '22006': [{ STATS: [ATTACK, BUFF_SKILL], VALUE: 'val1', SWAP: ARROW_RAIN }],
  // 1014 아이작
  '23001': [{ STATS: [ATTACK], VALUE: 'val2', REPLACE: ['23005', 'val3'], STACKS: 'val3', TARGETS: ['boss'] }],
  '23003': [{ STATS: [FINAL], VALUE: 'val1', TARGETS: ['boss'] }],
  '23006': [{ STATS: [ATTACK, ACTIVE], VALUE: 'val2', SWAP: { ROWS: [['23006', 'val1']] } }],
  // 1015 리코
  '24001': [{ STATS: [SPEED], VALUE: 'val2', PLUS: ['24004', 'val1'] }],
  '24002': [{ STATS: [SWAP_SKILL], VALUE: 'val1', TIMES: true, TARGETS: ['boss', 'hero'] }],
  '24003': [{ STATS: ['_multiply_HeroMonsterDamage'], VALUE: 'val1', TARGETS: ['hero'] }],
  '24005': [{ STATS: [ATTACK], VALUE: 'val1' }],
  '24006': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  // 1016 릴리
  '25002': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3', TARGETS: ['normal'] }],
  '25003': [{ STATS: [SPEED], VALUE: 'val1', TARGETS: ['normal'] }],
  '25004': [{ STATS: [CHAR_SKILL], VALUE: 'val1', TIMES: true, SWAP: BLACK_HOLE }],
  '25005': [{ STATS: [ATTACK], VALUE: 'val1', SWAP: BLACK_HOLE }],
  // 1017 데이지
  '26001': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3', TARGETS: ['hero'] }],
  '26004': [{ STATS: [SPEED], VALUE: 'val1', TARGETS: ['hero'] }],
  '26006': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  // 1018 Dr.X (★1 은 값 val1, 지속 val2)
  '27001': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  '27002': [{ STATS: [CHAR_SKILL], VALUE: 'val1', TIMES: true }],
  '27004': [{ STATS: [FINAL], VALUE: 'val1' }],
  '27005': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  // 1019 셰나 (28002 는 액티브 쿨타임 회복 속도라 공격력 줄이 없다)
  '28003': [{ STATS: [ATTACK], VALUE: 'val1', TARGETS: ['boss'] }],
  '28005': [
    {
      STATS: [ACTIVE],
      VALUE: 'val2',
      SKILL_STACKS: { SKILL: 'swap', COLUMNS: ['value1', 'value2', 'value3'] },
      SWAP: { SECONDS: 4 },
    },
  ],
  '28006': [{ STATS: [FINAL], VALUE: 'val1', TARGETS: ['boss'] }],
  // 1020 제이드
  '29005': [{ STATS: [ACTIVE], VALUE: 'val2' }],
  '29006': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3', TARGETS: ['boss'], SWAP: { SECONDS: 5 } }],
  // 1022 리슈
  '31002': [{ STATS: [ATTACK], VALUE: 'val2', SWAP: FLAME_STORM }],
  '31006': [{ STATS: [FINAL], VALUE: 'val2', SWAP: FLAME_STORM }],
  // 1023 로차
  '32001': [{ STATS: [ATTACK], VALUE: 'val2', MULTIPLY: ['32006', 'val1'], SWAP: FROG_BLESSING }],
  '32002': [{ STATS: [TAKEN], VALUE: 'val3', TARGETS: ['hero'], SWAP: { ROWS: [['32002', 'val1']] } }],
  '32003': [{ STATS: [ATTACK], VALUE: 'val2' }],
  '32004': [{ STATS: [HERO], VALUE: 'val2', MULTIPLY: ['32006', 'val1'], TARGETS: ['hero'], SWAP: FROG_BLESSING }],
  '32005': [{ STATS: [ALL_SKILL], VALUE: 'val1', MULTIPLY: ['32006', 'val1'], SWAP: FROG_BLESSING }],
  // 1024 카엘
  '33001': [{ STATS: [ATTACK, ALL_SKILL], VALUE: 'val2', MULTIPLY: ['33006', 'val1'] }],
  '33003': [{ STATS: [TAKEN], VALUE: 'val2', TARGETS: ['boss'], SWAP: { ROWS: [['33003', 'val1']] } }],
  // 1025 썬더
  '34002': [{ STATS: [ATTACK], VALUE: 'val1', SWAP: THUNDER_STORM }],
  '34004': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  // 1026 루피아
  '35001': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  '35002': [{ STATS: [TAKEN], VALUE: 'val2', STACKS: 'val3', TARGETS: ['hero'] }],
  '35003': [{ STATS: [JOB_SKILL], VALUE: 'val2', STACKS: 'val3' }],
  '35004': [{ STATS: [CHAR_SKILL], VALUE: 'val2', STACKS: 'val3' }],
  '35006': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1027 모모리
  '36005': [{ STATS: [ATTACK], VALUE: 'val2', STACKS: 'val3' }],
  '36006': [{ STATS: [FINAL], VALUE: 'val1' }],
  // 1028 레비카
  '37001': [{ STATS: [ATTACK], VALUE: 'val1' }],
  '37004': [{ STATS: [ALL_SKILL], VALUE: 'val1', TARGETS: ['boss'] }],
  '37005': [{ STATS: [ATTACK], VALUE: 'val1', TARGETS: ['boss'] }],
  '37006': [{ STATS: [ATTACK], VALUE: 'val1', TARGETS: ['boss'] }],
  // 1029 라야
  '38002': [{ STATS: [TAKEN], VALUE: 'val1' }],
  '38004': [{ STATS: [ATTACK], VALUE: 'val1' }],
  '38007': [{ STATS: [CHAR_SKILL], VALUE: 'val1', TARGETS: ['hero'] }],
  // 1030 티르 (공격력은 흉터가 남은 동안 다시 걸려 흉터 지속 + 자기 지속)
  '39002': [{ STATS: [TAKEN], VALUE: 'val1', SWAP: { ROWS: [['39002', 'val2']] } }],
  '39004': [
    {
      STATS: [ATTACK],
      VALUE: 'val1',
      SWAP: {
        ROWS: [
          ['39002', 'val2'],
          ['39004', 'val2'],
        ],
      },
    },
  ],
  // 1031 미르
  '40001': [{ STATS: [ATTACK], VALUE: 'val1', PLUS_PER_STAR: ['40005', 'val1'], SWAP: { COLUMN: 'value1' } }],
  '40002': [{ STATS: [TAKEN], VALUE: 'val1', TARGETS: ['normal'] }],
  '40003': [{ STATS: [TAKEN], VALUE: 'val2', TARGETS: ['normal'] }],
};

/** 교체 스킬 행의 칸을 바꾸는 효과 (횟수, 지속, 간격). MIN = 뺀 뒤 가장 작은 값 */
export const TRANSCEND_SWAP_ROWS: Record<
  string,
  { COLUMN: 'value1' | 'value2'; VALUE: TranscendColumn; OPERATION: 'add' | 'times' | 'subtract'; MIN?: number }
> = {
  '12004': { COLUMN: 'value1', VALUE: 'val1', OPERATION: 'times' },
  '14003': { COLUMN: 'value1', VALUE: 'val2', OPERATION: 'add' },
  '16001': { COLUMN: 'value2', VALUE: 'val1', OPERATION: 'add' },
  '20002': { COLUMN: 'value1', VALUE: 'val1', OPERATION: 'add' },
  '22002': { COLUMN: 'value1', VALUE: 'val1', OPERATION: 'add' },
  '31002': { COLUMN: 'value1', VALUE: 'val1', OPERATION: 'add' },
  '34001': { COLUMN: 'value1', VALUE: 'val1', OPERATION: 'add' },
  '36003': { COLUMN: 'value1', VALUE: 'val1', OPERATION: 'subtract', MIN: 0.1 },
};

/**
 * 교체 스킬 적중 수를 바꾸는 효과:
 * repeat = 타격마다 값 번 더, add = 적마다 값 번 더, arrow = 적마다 1번 (화살) 만 값 배, compound = 빔 한 줄기 안에서 맞을 때마다 값 % 씩 복리
 */
export const TRANSCEND_SWAP_HITS: Record<
  string,
  { VALUE: TranscendColumn; OPERATION: 'repeat' | 'add' | 'arrow' | 'compound' }
> = {
  '12003': { VALUE: 'val2', OPERATION: 'repeat' },
  '19003': { VALUE: 'val1', OPERATION: 'compound' },
  '21004': { VALUE: 'val1', OPERATION: 'arrow' },
  '26002': { VALUE: 'val1', OPERATION: 'add' },
  '26005': { VALUE: 'val1', OPERATION: 'add' },
};
