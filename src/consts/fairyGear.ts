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
  },
  /** 잔비의 기본 공격력 % (Option 표 fairy_set_earth_rain) */
  EARTH_RAIN_PERCENT: 30,
  /** 템페스트 치명타 (Option 표 fairy_set_wind_tempest): 기본 배수, 급소 포착과 처형 각인이 켜져 있을 때 각각 오르는 확률 % */
  TEMPEST: { BASE: 10, CHANCE_PER_BUFF: 25 },
} as const;
