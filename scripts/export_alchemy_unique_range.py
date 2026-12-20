"""연성 장비 유니크 옵션 범위 표 (AlchemyStatMinMax) 에서 장비 레벨별 유니크 옵션 범위 (그 레벨에서 나오는 모든 등급) 만 JSON 으로 내보낸다.

사용: uv run python -I stat-calc/scripts/export_alchemy_unique_range.py
입력: claude-docs/app_dump/new_<버전>/specs/AlchemyStatMinMax.txt 중 버전이 가장 높은 것 (게임 표, JSON 목록, 장비 레벨 전부).
  서버 표 덤프 (claude-docs/server_tables) 는 일부 레벨만 있어 쓰지 않는다
출력: stat-calc/public/data/tables/AlchemyUniqueRange.json  { label, columns: [itemLv, statMin, statMax], rows: [[...]] }
  statMin = 그 레벨 Random 행 중 가장 작은 statMin, statMax = 가장 큰 statMax (값은 원본 글 그대로)
근거: claude-docs/react-port/alchemy-item-stats-2026-12-06.md 5번 (kind Random = 유니크 옵션 확률, 장비 레벨 11 부터)
"""
import json
import re
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
INPUT_DIR = PROJECT_ROOT / 'claude-docs' / 'app_dump'
OUTPUT_PATH = PROJECT_ROOT / 'stat-calc' / 'public' / 'data' / 'tables' / 'AlchemyUniqueRange.json'
VERSION_PATTERN = re.compile(r'^new_(\d+)\.(\d+)$')
SPEC_PATH = Path('specs') / 'AlchemyStatMinMax.txt'
COLUMNS = ['itemLv', 'statMin', 'statMax']
UNIQUE_KIND = 'Random'


def latest_input() -> Path:
    candidates = [
        ((int(match.group(1)), int(match.group(2))), path / SPEC_PATH)
        for path in INPUT_DIR.iterdir()
        if (match := VERSION_PATTERN.match(path.name)) and (path / SPEC_PATH).exists()
    ]
    assert candidates, 'AlchemyStatMinMax 게임 표가 없음'
    return max(candidates)[1]


def main() -> None:
    source = latest_input()
    records = json.loads(source.read_text(encoding='utf-8'))
    ranges: dict[int, list[str]] = {}
    for record in records:
        if record['kind'] != UNIQUE_KIND:
            continue
        level = int(record['itemLv'])
        current = ranges.get(level)
        if current is None:
            ranges[level] = [record['statMin'], record['statMax']]
            continue
        if float(record['statMin']) < float(current[0]):
            current[0] = record['statMin']
        if float(record['statMax']) > float(current[1]):
            current[1] = record['statMax']
    rows = [[str(level), low, high] for level, (low, high) in sorted(ranges.items())]
    table = {'label': '연성 장비 유니크 옵션 범위', 'columns': COLUMNS, 'unresolved': False, 'levelFormat': None, 'rows': rows}
    OUTPUT_PATH.write_text(json.dumps(table, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{source}: {len(rows)} rows -> {OUTPUT_PATH} ({OUTPUT_PATH.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
