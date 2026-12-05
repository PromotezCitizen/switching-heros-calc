/**
 * 배지 시뮬레이션: 카드 배지 (스티커) 24칸을 모양별로 어떻게 나눠 다는지에 따른 세트 효과와 얼티밋 (모양 컬렉션) 배율 비교.
 * 모든 배지는 SSS (점수 100), 배지 얼티밋은 모두 찍은 것으로 본다. 배지 낱개 옵션은 배치와 상관없이 같아서 넣지 않는다
 */
export const BADGE_SIM_CONSTS = {
  /** 배지 칸 수: 카드 6장 × 4칸 */
  SLOT_COUNT: 24,
  /** SSS 배지 1개의 세트 점수 (세트 값 = val1 + valUp1 × 장착 배지 점수 합) */
  POINT_PER_BADGE: 100,
  /** 묶음과 모양 (CardStickerSet stickerId). 화면 순서 */
  BUNDLES: [
    { key: 'monster', shapes: ['2', '1', '3'] },
    { key: 'attribute', shapes: ['4', '5', '6'] },
    { key: 'specialty', shapes: ['7', '8', '9'] },
    { key: 'skill', shapes: ['10', '11', '12'] },
  ] as readonly { key: string; shapes: readonly string[] }[],
  /** 조건이 있는 모양 → 조건 종류와 값. 고른 조건과 값이 같을 때만 효과가 붙는다 (전용, 교체, 직업 스킬 모양은 조건 없음) */
  SHAPE_CONDITIONS: {
    '1': { kind: 'monster', value: 'Boss' },
    '2': { kind: 'monster', value: 'Normal' },
    '3': { kind: 'monster', value: 'Hero' },
    '4': { kind: 'attribute', value: 'Fire' },
    '5': { kind: 'attribute', value: 'Water' },
    '6': { kind: 'attribute', value: 'Earth' },
    '7': { kind: 'specialty', value: 'Normal' },
    '8': { kind: 'specialty', value: 'Boss' },
    '9': { kind: 'specialty', value: 'Hero' },
  } as Record<string, { kind: 'monster' | 'attribute' | 'specialty'; value: string }>,
  /** 조건 선택지 (화면 순서) 와 기본값 */
  CONDITION_CHOICES: {
    monster: ['Normal', 'Boss', 'Hero'],
    attribute: ['Fire', 'Water', 'Earth'],
    specialty: ['Normal', 'Boss', 'Hero'],
  } as Record<'monster' | 'attribute' | 'specialty', readonly string[]>,
  DEFAULT_CONDITIONS: { monster: 'Boss', attribute: 'Fire', specialty: 'Boss' },
  /**
   * 스탯 이름 (소문자) → 배율 묶음. 앞에서부터 처음 맞는 것. 조건 (몬스터, 속성, 특화) 은 모양에서 따로 걸러서 이름의 조건 부분은 보지 않는다.
   * skillAll = 모든 스킬 공격에 붙는 스킬 데미지 (consts/dpm.ts 공격 종류별 스탯: 전용, 교체, 직업 스킬 모두 `_per_skillDamage` 를 곱함)
   */
  STAT_BUCKETS: [
    ['char', /charskilldamage/],
    ['change', /changeskilldamage/],
    ['job', /buffandactivedmg/],
    ['skillAll', /skilldamage/],
    ['monster', /monsterdamage/],
    ['crit', /criticaldmg/],
    ['hp', /_hp$/],
    ['attack', /attackdamage/],
  ] as readonly (readonly [string, RegExp])[],
  /** 결과 표의 배율 줄 순서 (대미지에 붙는 것만. 체력은 계산하지 않는다) */
  BUCKETS: ['attack', 'monster', 'crit', 'skillAll', 'char', 'change', 'job'] as readonly string[],
  /** 공격 종류 → 곱하는 배율 묶음 (조건이 맞고 치명타가 늘 터진다고 봄) */
  KIND_BUCKETS: {
    char: ['attack', 'monster', 'crit', 'skillAll', 'char'],
    change: ['attack', 'monster', 'crit', 'skillAll', 'change'],
  } as Record<string, readonly string[]>,
  /** 비중을 넣는 공격 종류와 기본 비중 */
  WEIGHT_KINDS: ['char', 'change'] as readonly string[],
  DEFAULT_WEIGHT: 50,
  /** 처음 보여 줄 배치 (모양 → 배지 수): 8 8 8 과 6 6 6 6 (보스, 불 속성, 보스 특화, 전용 스킬 기준) */
  DEFAULT_LAYOUTS: [
    { name: '8 8 8', counts: { '1': 8, '4': 8, '8': 8 } },
    { name: '6 6 6 6', counts: { '1': 6, '4': 6, '8': 6, '12': 6 } },
  ] as readonly { name: string; counts: Record<string, number> }[],
  MAX_LAYOUTS: 4,
  /** 두 배율의 log10 차이가 이보다 작으면 같다고 표시 */
  SAME_LOG_TOLERANCE: 1e-9,
  /** 화면 상태 저장 이름 (이 기기에 기억) */
  STATE_KEY: 'badgeSim.state',
  /** 화면 폭 (px) */
  /** 배지 수 칸: 이름 "직업 스킬(기어)", "히어로(초승달)" 이 한 줄에 들어가는 폭 */
  COUNT_INPUT_WIDTH: 108,
  WEIGHT_INPUT_WIDTH: 90,
  NAME_INPUT_WIDTH: 160,
  /** 배지 세트 옵션 접는 칸: 좌우와 내용 여백, 머리 줄 위아래 여백 (px) */
  EFFECTS_PADDING: 8,
  EFFECTS_LABEL_PADDING: 4,
  /** 배치 카드: 배지 수 칸 3개 (108 × 3 + 간격 12) + 안쪽 여백 */
  LAYOUT_CARD_MIN_WIDTH: 364,
  TABLE_MIN_WIDTH: 520,
} as const;
