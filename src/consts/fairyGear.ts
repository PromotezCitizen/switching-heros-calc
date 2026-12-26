/** 가호 (앱 6.10) 추천에 쓰는 값. 세트 효과 식은 claude-docs/react-port/fairy-blessing-code-2026-12-24.md */
export const FAIRY_GEAR_CONSTS = {
  TABLES: { GEAR: 'FairyBlessing', SET: 'FairySet' },
  /** 표의 속성 이름, 화면에 보이는 순서 */
  ATTRIBUTES: ['Fire', 'Water', 'Earth', 'Grass', 'Wind', 'Dark'],
  /** 광폭으로 내 체력을 70% 아래로 깎는 세트의 속성 */
  HP_CAP_ATTRIBUTE: 'Fire',
  /** 가호 그림 (public/icons): 뒤에 가호 번호가 붙는다 */
  ICON_PREFIX: 'Atlas_Fairy/ICON_fairy_blessing_',
  /** 속성마다 가호 수. 가호 번호는 속성마다 이어진다 (1~5 불, 6~10 물 …) */
  GEARS_PER_ATTRIBUTE: 5,
  /** 장착 칸 수 (Option 표 fairy_blessing_slot_cnt) */
  SLOT_COUNT: 10,
  /** 세트 효과 이름 앞부분: 뒤에 속성과 효과 이름이 붙는다 (예: fairyFireBerserk) */
  EFFECT_PREFIX: 'fairy',
  /** 세트 효과 이름이 아니라 스탯 이름으로 적힌 효과 */
  STATS: {
    ALL_SKILL: '_per_allSkillDamage',
    NORMAL_MONSTER: '_per_NormalMonsterDamage',
    SUPER_CHANCE: 'superCritical',
    SUPREME_CHANCE: 'supremeCritical',
    SUPREME_DAMAGE: '_per_supremeCriticalDmgUp',
    COOL_REDUCTION: 'skillCoolReduction',
  },
  /** 잔비의 기본 공격력 % (Option 표 fairy_set_earth_rain) */
  EARTH_RAIN_PERCENT: 30,
  /** 템페스트 치명타 (Option 표 fairy_set_wind_tempest): 기본 배수, 급소 포착과 처형 각인이 켜져 있을 때 각각 오르는 확률 % */
  TEMPEST: { BASE: 10, CHANCE_PER_BUFF: 25 },
  /** 세트 효과가 켜져 있는 시간 계산 (fairyBattle.ts). 초는 게임초, 체력은 최대 체력의 % */
  BATTLE: {
    /** 교체해서 나온 뒤 필드에 있는 시간. 이 중 교체 스킬 시전 시간은 빼고 잰다 */
    FIELD_SECONDS: 20,
    /** 히어로 (charId) 마다 교체 스킬 시전 시간: 애니메이션 길이 / 재생 배속. 배속을 모르는 히어로는 default */
    SWAP_CAST_SECONDS: {
      default: 1.55,
      '1': 1.2,
      '5': 1,
      '6': 1.6,
      '100': 2.64,
      '101': 2.07,
      '103': 1.2,
      '201': 1.03,
      '202': 2.7,
      '203': 2.09,
      '205': 1.55,
      '206': 1.55,
      '300': 1.87,
      '301': 1.88,
      '302': 3.75,
      '305': 1.5,
      '306': 1.07,
    } as Record<string, number>,
    /** 평균을 내려고 되풀이하는 횟수 */
    FIELD_COUNT: 200,
    SEED: 610,
    /** 피의 대가로 줄어드는 체력의 하한 (Option 표 fairy_set_fire_blood), 광란이 끝나면 회복하는 체력 (fairy_set_fire_frenzy) */
    FIRE: { FULL_HP: 100, MIN_HP: 1, FRENZY_HEAL: 20 },
    /** 성화의 기본 지속 시간 (Option 표 fairy_set_water_bless) */
    WATER_BLESS_SECONDS: 4,
    /** 자연 재해 종류 수, 잔비의 기본 지속 시간 (Option 표 fairy_set_earth_rain) */
    EARTH: { DISASTERS: 3, RAIN_SECONDS: 3 },
    /** 저주의 기본 지속 시간 (Option 표 fairy_set_dark_curse) */
    DARK_CURSE_SECONDS: 6,
  },
} as const;
