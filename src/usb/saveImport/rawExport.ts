/**
 * 분석용 원본 데이터 내려받기: 폰에서 읽은 게임 저장 파일을 JSON 하나로 묶는다. 결제, 우편, 계정 식별, 랭킹 키만 빼고 나머지는 모두 담는다
 * (빼는 방식이라 게임 업데이트로 생긴 새 콘텐츠 키도 따라 들어간다. 새 민감 키가 생기면 RAW_EXPORT_DROP_KEYS 에 더해야 한다).
 * 입력값 백업 (load/inputBackup.ts, 계산기 칸 값) 과는 다른 것으로, 계산기 저장소는 읽지도 바꾸지도 않는다
 */
import { CONSTS } from '@/CONSTS';
import { SAVE_FILE_KINDS, type SaveFileKind } from '@/usb/saveImport/importSave';

const { RAW_EXPORT } = CONSTS.usb;

/** 빼는 최상위 키: 결제, 구매 / 우편 / 계정, 식별 / 랭킹, 서버 (광고 제거는 _newNotInvenDic 에 있어서 남는다) */
const RAW_EXPORT_DROP_KEYS: Record<SaveFileKind, readonly string[]> = {
  Char: ['mailLog'],
  Equip: [],
  Reinforce: [],
  Relic: [],
  Card: [],
  Skill: [],
  Dispatch: [
    'buyProductDic',
    'buyExchangeDic',
    'iapGrantStateList',
    'worldBossRankData',
    'rankPostBestRwdDic',
    'serverMergeRwdCntDic',
  ],
  Progress: ['eventPaymentData', 'eventPiggyBankData', 'passDataDic'],
  Alchemy: [],
  Default: [
    'buyProductDic',
    '_paySucc',
    'eventFirstPurchaseData',
    '_localPost',
    'localMailKeyList',
    '_uid',
    'h',
    'countryCode',
    '_preGrName',
    '_newRankUser',
    'rank30Indate',
    'rank30DbGroupId',
    'rank30DbStart',
    'rank30DbRewardDay',
    'rank30RewardDay',
    'isRank30DbRemoved',
    '_isRemoveRank30Table',
    // 월드 보스 참여 주 (항목마다 국가 코드가 있다)
    'worldBossPlayedWeekList',
  ],
};

/** 길드 데이터에서 담는 것: 길드 스킬 레벨과 음식 먹은 기록 (음식 버프) 만 (길드 이름, 멤버 등은 담지 않는다) */
function guildCalcPart(guild: unknown): unknown {
  const source = guild as { skill?: { _lvById?: unknown }; _foodUseList?: unknown } | undefined;
  if (!source) return undefined;
  const picked: Record<string, unknown> = {};
  if (source.skill?._lvById !== undefined) picked.skill = { _lvById: source.skill._lvById };
  if (source._foodUseList !== undefined) picked._foodUseList = source._foodUseList;
  return Object.keys(picked).length > 0 ? picked : undefined;
}

/** 이 키를 빼는가 */
export function rawExportDrops(kind: SaveFileKind, key: string): boolean {
  return RAW_EXPORT_DROP_KEYS[kind].includes(key);
}
export interface RawExport {
  format: string;
  formatVersion: number;
  /** 내려받은 시각 (ISO) */
  exportedAt: string;
  /** 게임 저장 시각 (Default.st) */
  saveTime?: string;
  /** 게임 앱 버전 (Default._version) */
  gameVersion?: string;
  /** 저장 파일 종류 → 고른 키만 남긴 내용 */
  files: Partial<Record<SaveFileKind, Record<string, unknown>>>;
}

/** 파싱한 저장 파일들 → 내려받을 묶음 (빼는 키는 빼고, 길드는 스킬 레벨과 음식 기록만) */
export function rawExportOf(parsed: Partial<Record<SaveFileKind, Record<string, unknown>>>, now: Date): RawExport {
  const files: RawExport['files'] = {};
  for (const kind of SAVE_FILE_KINDS) {
    const source = parsed[kind];
    if (!source) continue;
    const picked: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
      if (!rawExportDrops(kind, key)) picked[key] = value;
    }
    if (kind === 'Dispatch') {
      const guild = guildCalcPart(source[RAW_EXPORT.GUILD_KEY]);
      if (guild !== undefined) picked[RAW_EXPORT.GUILD_KEY] = guild;
    }
    files[kind] = picked;
  }
  const defaults = parsed.Default;
  const version = defaults?._version;
  return {
    format: RAW_EXPORT.FORMAT,
    formatVersion: RAW_EXPORT.FORMAT_VERSION,
    exportedAt: now.toISOString(),
    saveTime: typeof defaults?.st === 'string' ? defaults.st : undefined,
    gameVersion: typeof version === 'number' ? version.toFixed(CONSTS.load.GAME_VERSION_DECIMALS) : undefined,
    files,
  };
}

/** 내려받는 파일 이름: <앞부분>-YYYYMMDD-HHmm-<무작위 UUID>.json (여러 사람이 같은 분에 받아도 이름이 겹치지 않게) */
export function rawExportFileName(now: Date, id: string = crypto.randomUUID()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `${RAW_EXPORT.FILE_PREFIX}-${date}-${pad(now.getHours())}${pad(now.getMinutes())}-${id}.json`;
}

/** 묶음을 JSON 파일로 내려받는다 */
export function downloadRawExport(data: RawExport, fileName: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
