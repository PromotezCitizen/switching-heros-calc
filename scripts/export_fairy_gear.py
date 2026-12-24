"""가호 표 (가호, 세트 효과) 를 계산기 표로 내보낸다.

사용: uv run python stat-calc/scripts/export_fairy_gear.py
입력: claude-docs/app_dump/new_6.10/specs/{FairyBlessing,FairySet}.txt (앱 6.10 표 원본, 행 목록 JSON)
출력: stat-calc/public/data/tables/{FairyBlessing,FairySet}.json   { columns: [...], rows: [[...]] }  (값은 전부 문자열, 원본 그대로)
"""
import json
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = PROJECT_ROOT / 'claude-docs' / 'app_dump' / 'new_6.10' / 'specs'
OUTPUT_DIR = PROJECT_ROOT / 'stat-calc' / 'public' / 'data' / 'tables'
COLUMNS = {
    'FairyBlessing': ['fairyBlessingId', 'attribute', 'grade', 'star', 'setPoint'],
    'FairySet': ['attribute', 'grade', 'condition', 'statType', 'val1', 'val2', 'val3'],
}


def main() -> None:
    for name, columns in COLUMNS.items():
        source = json.loads((SOURCE_DIR / f'{name}.txt').read_text(encoding='utf-8-sig'))
        rows = [[str(row[column]) for column in columns] for row in source]
        path = OUTPUT_DIR / f'{name}.json'
        text = json.dumps({'columns': columns, 'rows': rows}, ensure_ascii=False, separators=(',', ':'))
        path.write_text(text, encoding='utf-8')
        print(f'{name}: {len(rows)} rows, {path.stat().st_size:,} bytes')


if __name__ == '__main__':
    main()
