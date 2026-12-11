import collections
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

material_file, tier_file, public_dir, private_dir = map(Path, sys.argv[1:])
material_book = load_workbook(material_file)
tier_book = load_workbook(tier_file)
vertical, horizontal = material_book["Sheet1"], material_book["Sheet2"]
version = "r1-2026-12-11"

def rgb(color):
    return color.rgb[-6:] if color and color.type == "rgb" else None

def has_gray(cell):
    fill = cell.fill
    fg = fill.fgColor
    return fill.patternType == "solid" and fg.type == "theme" and fg.theme == 0 and abs(fg.tint + .5) < .001

def ref(cell):
    return f"{cell.parent.title}!{cell.coordinate}"

def marked(cell):
    return rgb(cell.font.color) == "FF0000"

def record(legend_id, name, team, cells):
    materials = []
    for index, cell in enumerate(cells, 1):
        raw = cell.value
        parsed = re.fullmatch(r"(\d{2})[\s\W_]*(.+)", raw)
        year, label = parsed.groups() if parsed else ("", raw)
        suffix = label[-1] if index <= 6 and label[-1:] in ("S", "B", "C") else ""
        fill = rgb(cell.fill.fgColor) if cell.fill.patternType == "solid" else None
        materials.append(dict(
            id=f"{legend_id}-m{index}", kind="player" if index <= 6 else "coach",
            rawLabel=raw, year=year, name=label[:-1] if suffix else label,
            team=label if index > 6 else "", suffix=suffix, hist=True if fill == "FFE599" else None,
            mileage=True if fill == "B6D7A8" else None, sourceRefs=[ref(cell)],
        ))
    public = dict(id=legend_id, name=name.value, team=team, position="",
                  scout=rgb(name.font.color) == "0070C0", sourceRefs=[ref(name)], materials=materials)
    private = dict(acquired=has_gray(name), owned={item["id"]: marked(cell) for item, cell in zip(materials, cells)})
    return public, private

rows = []
for row in (7, 19, 31, 43, 55, 67, 79, 91, 103):
    for cell in vertical[row]:
        if cell.value is not None:
            team = vertical.cell(row - 2, 1).value
            rows.append(record(f"l-s1-{cell.coordinate}", cell, team, [
                vertical.cell(row + offset, cell.column) for offset in range(1, 9)
            ]))
assert len(rows) == 61
for row in horizontal.iter_rows(min_row=5, min_col=6, max_col=16):
    if row[0].value is not None:
        rows.append(record(f"l-s2-{row[2].coordinate}", row[2], row[1].value, row[3:]))
assert len(rows) == 72

by_key = collections.defaultdict(list)
for legend, state in rows:
    by_key[(legend["team"], "".join(legend["name"].split()))].append((legend, state))
duplicates = {key: items for key, items in by_key.items() if len(items) > 1}
assert list(duplicates) == [("삼성", "오승환")]
legends, states = [], {}
detail = []
normalize = lambda label: re.sub(r"[^\w]", "", label)

for key, entries in by_key.items():
    legend, state = entries[0]
    if len(entries) == 2:
        other, other_state = entries[1]
        assert legend["scout"] == other["scout"] and state["acquired"] == other_state["acquired"]
        legend["sourceRefs"] += other["sourceRefs"]
        for left, right in zip(legend["materials"], other["materials"], strict=True):
            assert normalize(left["rawLabel"]) == normalize(right["rawLabel"])
            detail.append((left["rawLabel"], left["sourceRefs"][0], state["owned"][left["id"]],
                           right["rawLabel"], right["sourceRefs"][0], other_state["owned"][right["id"]]))
            left["sourceRefs"] += right["sourceRefs"]
        state["owned"] = dict.fromkeys(state["owned"], False)
    legends.append(legend)
    if state["acquired"] or any(state["owned"].values()) or len(entries) == 2:
        states[legend["id"]] = state

assert len(legends) == 71 and all(len(x["materials"]) == 8 for x in legends)

batter_fields = "position name team contact power eye speed fielding core positionRank total overallRank".split()
batters = [
    dict(id=f"b-{row[0].row}", original=dict(zip(batter_fields, [c.value for c in row], strict=True)),
         sourceRef=f"타자!A{row[0].row}:L{row[0].row}")
    for row in tier_book["타자"].iter_rows(min_row=2, max_col=12) if row[0].value is not None
]
pitchers = [
    dict(id=f"p-{row[0].row}", original=dict(tier=row[0].value, relation=row[1].value, order=row[0].row - 1),
         sourceRef=f"투수!A{row[0].row}:B{row[0].row}")
    for row in tier_book["투수"].iter_rows(min_row=2, max_col=2) if row[0].value is not None
]
assert len(batters) == 46 and len(pitchers) == 7
gaps = []
for item in batters:
    original = item["original"]
    core = sum(original[k] for k in ("contact", "power", "eye"))
    assert core == original["core"]
    score = core + original["speed"] + original["fielding"]
    if score != original["total"]:
        gaps.append((original["name"], original["total"], score))
assert gaps == [("최정", 432, 433), ("박민자", 425, 428)]
assert [p["original"]["relation"] for p in (pitchers[0], pitchers[-1])] == ["구대성: 구대성", "김원형: 김원형"]

def write_json(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

public_dir.mkdir(parents=True, exist_ok=True)
private_dir.mkdir(parents=True, exist_ok=True)
write_json(public_dir / "game-data.json", dict(seedVersion=version, legends=legends, batters=batters, pitchers=pitchers))
write_json(private_dir / "legend-manager.personal-seed.json",
           dict(format="legend-manager-personal-seed", schemaVersion=1, seedVersion=version, states=states))

report = [
    "# 레전드 매니저 R1 데이터 변환 보고서 (개인용)",
    "", "원본 두 Excel을 읽기 전용으로 대조했다. 이 문서의 보유 기록은 개인 자료다.",
    "", "## 변환 결과", "",
    "- Sheet1 61건(9개 구단), Sheet2 11건. 삼성 오승환 1건 통합 후 71건 및 재료 568개.",
    "- 레전드마다 선수 6개, 코치 2개. 재료 공란 없음.",
    "- 공개 JSON에는 기본 선수·재료·저격·스카우트·티어 정보를 포함했다. 획득과 보유 여부는 개인 초기 JSON에 기록했다. 개인 초기 JSON을 가져오기 전에는 획득 및 보유가 모두 미표시 상태다.",
    "- 빨간 글씨만 보유로 가져왔다. 회색 완료 배경과 재료 보유는 독립이다. Sheet1의 글꼴 색 지시가 없는 재료 50개는 기본색으로 처리했다.",
    "- 저격은 노랑이면 히스 가능, 녹색이면 마일 가능으로 가져왔다. 다른 저격 속성과 무표기 저격 정보는 미확인으로 남겼다.",
    "- 타자 46행과 원본 12개 열, 투수 7행 및 표현을 보존했다. 타자 정파선은 46행 모두 산출값과 동일했다.",
    "", "## 삼성 오승환", "",
    "레전드 셀은 Sheet1!H19와 Sheet2!H8이다. 연도 구분 기호를 제외하면 재료 8개가 슬롯별로 일치한다. Sheet1 원문과 양쪽 셀 주소를 공개 기본 데이터에 기록했고, 두 시트의 재료 원문과 상태는 아래에 보존했다. 앱 초기 보유는 모두 미보유다.",
    "", "| Sheet1 원문 | 원본 셀 | 보유 | Sheet2 원문 | 원본 셀 | 보유 |",
    "|---|---|---|---|---|---|",
]
report += [f"| {a} | {b} | {'보유' if c else '미보유'} | {d} | {e} | {'보유' if f else '미보유'} |"
           for a, b, c, d, e, f in detail]
report += ["", "## 완료 상태 확인", "", "| 레전드 | 이름 셀 | 재료 범위 | 보유 수 |", "|---|---|---|---:|"]
for legend in legends:
    status = states.get(legend["id"])
    if status and status["acquired"]:
        first, last = [material["sourceRefs"][0].split("!")[1]
                       for material in (legend["materials"][0], legend["materials"][-1])]
        report.append(f"| {legend['name']} | {legend['sourceRefs'][0]} | {first}:{last} | {sum(status['owned'].values())} |")
report += ["", "## 보존한 티어 차이", "",
           "| 선수 | 원본 전체 | 전체 계산값 |", "|---|---:|---:|",
           *[f"| {name} | {raw} | {calc} |" for name, raw, calc in gaps],
           "", "원본 순위와 선수 표기는 그대로 가져왔다. 최근 보유 상태 및 게임 내 카드 동일성은 엑셀 밖에서 확인하지 않았다."]
(private_dir / "Legend_Manager_Conversion_Report.md").write_text("\n".join(report) + "\n", encoding="utf-8")
print(f"Validated {len(rows)} source rows → {len(legends)} legends, {len(batters)} batters, {len(pitchers)} pitcher rows.")
