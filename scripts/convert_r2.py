import argparse
import base64
import json
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit

PATHS = {
    "/api/legend-stats": "legends", "/api/teams": "teams",
    "/api/legend-stats/pitch-types": "pitch_types", "/api/history-rounds": "history",
    "/api/mileage/sniper-targets": "mileage",
}
TEAMS = {"DOO":"두산","SAM":"삼성","HAN":"한화","LOT":"롯데","KIA":"KIA","KIW":"키움","SSG":"SSG","LG":"LG","NC":"NC","KT":"KT"}
HISTORIC = {"OB":"OB","MBC":"MBC","SK":"SK","해태":"HAE","빙그레":"BIN"}
POSITIONS = {"포수":{"C"}, "1루수":{"1B"}, "2루수":{"2B"}, "3루수":{"3B"}, "유격수":{"SS"}, "외야수":{"LF","CF","RF"}}
ALIASES = {"l-s1-G19":"임기효", "l-s1-A7":"김동주B", "l-s1-H31":"박찬호B", "l-s1-A103":"이호준B"}
NEW = [
    ("nasungbum","나성범","NC","RF",[("이재학",2013),("나성용",2015),("하준영",2022),("박석민",2014),("이호준B",2012),("김경문",1989)],[("NC",2021),("KIA",2022)]),
    ("hwangjaegyun","황재균","롯데","3B",[("이정후",2023),("손아섭",2021),("강민호",2010),("박재홍",1997),("박용택",2013),("박상원",2024)],[("롯데",2016),("KT",2025)]),
    ("sonminhan","손민한","롯데","SP",[("문동환",1997),("진갑용",1997),("강민호",2005),("신윤호",2002),("이호준B",2013),("윤형배",1998)],[("롯데",2005),("NC",2015)]),
]

def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

def norm(value):
    return "".join(value.split()).casefold()

def load_har(path):
    datasets = {}
    for entry in read(path)["log"]["entries"]:
        url = urlsplit(entry["request"]["url"])
        response = entry["response"]
        if url.hostname != "api.compyafun.com" or url.path not in PATHS or response["status"] != 200:
            continue
        payload = response["content"].get("text")
        if not payload:
            continue
        if response["content"].get("encoding") == "base64":
            payload = base64.b64decode(payload)
        record = json.loads(payload)
        rows = record["data"]
        assert record["success"] and isinstance(rows, list)
        key = PATHS[url.path]
        if key in datasets and datasets[key] != rows:
            raise ValueError(f"같은 HAR 응답의 데이터가 일치하지 않습니다: {key}")
        datasets[key] = rows
    assert set(datasets) == set(PATHS.values()), "HAR에 필요한 응답이 없습니다."
    return datasets

def add_screenshots(game):
    game["seedVersion"] = "r2-2026-12-12"
    for slug, name, team, pos, players, coaches in NEW:
        legend_id = "l-r2-" + slug
        if any(row["id"] == legend_id for row in game["legends"]):
            continue
        materials = []
        for index, (label, year) in enumerate(players + coaches, 1):
            kind = "player" if index <= 6 else "coach"
            suffix = "B" if kind == "player" and label.endswith("B") else ""
            materials.append(dict(id=f"{legend_id}-m{index}", name=label.removesuffix(suffix) if suffix else label,
                                  kind=kind, team=label if kind == "coach" else "", suffix=suffix,
                                  year=str(year), rawLabel=f"{label} {year}", hist=None, mileage=None,
                                  sourceRefs=["사용자 게임 캡처 · " + name], grade="플래티넘"))
        game["legends"].append(dict(id=legend_id, name=name, team=team, position=pos,
                                    scout=False, sourceRefs=["사용자 게임 캡처 · " + name], materials=materials))
    assert len(game["legends"]) == 74
    assert len({row["id"] for row in game["legends"]}) == 74
    assert all(Counter(m["kind"] for m in row["materials"]) == {"player":6,"coach":2} for row in game["legends"])
    return game

def make_pack(game, datasets):
    pitch_types = {row["pitchCode"]: row["pitchName"] for row in datasets["pitch_types"]}
    team_names = {row["teamCode"]: row["teamName"] for row in datasets["teams"]}
    teams_by_id = {row["id"]: row for row in datasets["teams"]}
    source_teams = {"기아":"KIA"}
    for team in datasets["teams"]:
        current = teams_by_id.get(team["latestTeamId"])
        if current and current["teamCode"] in TEAMS:
            for alias, code in HISTORIC.items():
                if code == team["teamCode"]:
                    source_teams[alias] = TEAMS[current["teamCode"]]
    by_external = {(norm(row["legendName"]), TEAMS.get(row["teamCode"])): row for row in datasets["legends"]}
    legends, unresolved, match_issues = {}, [], []
    matched_ids = {}
    for legend in game["legends"]:
        key = (norm(ALIASES.get(legend["id"], legend["name"])), legend["team"])
        external = by_external.get(key)
        if not external:
            unresolved.append(f'{legend["team"]} {legend["name"]}')
            continue
        assert len(external["stats"]) == 5 and external["playerRole"] in ("HITTER", "PITCHER")
        matched_ids[legend["id"]] = external["id"]
    stat_by_id = {r["id"]: r for r in datasets["legends"]}
    history = defaultdict(list)
    mileage = defaultdict(list)
    for row in datasets["history"]:
        for card in row["roster"]:
            history[norm(card["legendName"] or "")].append((row, card))
    for row in datasets["mileage"]:
        mileage[norm(row["legendName"] or "")].append(row)

    for legend in game["legends"]:
        ext_id = matched_ids.get(legend["id"])
        if not ext_id:
            continue
        row = stat_by_id[ext_id]
        ext_names = {norm(row["legendName"]), norm(legend["name"])}
        snipers = {}
        for material in legend["materials"]:
            if material["kind"] != "player" or not material["year"].isdigit():
                continue
            found = []
            for ext_name in ext_names:
                for schedule, card in history[ext_name]:
                    if same_material(material, card):
                        found.append(dict(kind="history", status="candidate", player=card["playerName"],
                            year=card["seasonYear"], team=None, teamKey=None, condition=None, weekday=schedule["dayOfWeek"],
                            round=schedule["roundLabel"], target=legend["name"]))
                for card in mileage[ext_name]:
                    if not same_material(material, card):
                        continue
                    card_team = TEAMS.get(card["teamCode"], card["teamCode"])
                    known_team = material["team"].strip()
                    if known_team and norm(known_team) != norm(card_team):
                        match_issues.append(f'{legend["name"]} / {material["rawLabel"]}: 구단 {known_team} ↔ {card_team}')
                        continue
                    status = "confirmed" if known_team else "candidate"
                    found.append(dict(kind="mileage", status=status, player=card["playerName"], year=card["seasonYear"],
                        team=team_names.get(card["teamCode"]), teamKey=card_team, condition=mileage_condition(card), weekday=None,
                        round=None, target=legend["name"]))
            if found:
                snipers[material["id"]] = {"materialKey": material_key(material), "entries": found}
        legends[legend["id"]] = dict(alias=row["legendName"] if row["legendName"] != legend["name"] else "",
          team=team_names[row["teamCode"]], role=row["playerRole"], positions=row["positions"],
          base=row["stats"], rating=row["rating"], ratingDate=row["ratingRev"],
          pitches=[dict(name=pitch_types.get(p["pitchCode"], p["pitchCode"]), grade=p["pitchGrade"]) for p in (row["pitches"] or [])],
          snipers=snipers)

    links = {}
    batter_gaps = []
    for batter in game["batters"]:
        original = batter["original"]
        possible = [l for l in game["legends"] if norm(l["name"]) == norm(original["name"])
            and l["team"] == source_teams.get(original["team"], original["team"]) and l["id"] in legends
            and legends[l["id"]]["role"] == "HITTER"
            and POSITIONS.get(original["position"], set()).intersection(legends[l["id"]]["positions"])]
        if len(possible) == 1:
            links[batter["id"]] = possible[0]["id"]
        else:
            batter_gaps.append(f'{batter["id"]} {original["name"]} {original["team"]} {original["position"]}')

    return dict(format="legend-manager-external", schemaVersion=2, source="컴프야펀", legends=legends,
                batterLinks=links), unresolved, batter_gaps, match_issues

def material_key(material):
    return "|".join(norm(str(material[field])) for field in ("kind","name","suffix","year"))

def same_material(material, card):
    if not card.get("playerName") or not card.get("seasonYear"):
        return False
    year = int(material["year"])
    return norm(material["name"] + material["suffix"]) == norm(card["playerName"]) and (
        year == card["seasonYear"] if year >= 100 else year == card["seasonYear"] % 100
    )

def mileage_condition(card):
    return " / ".join(label for key, label in (("mainUnique","주 포지션 유일"),("subUnique","부 포지션 유일")) if card[key]) or None

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("har", type=Path)
    parser.add_argument("r1", type=Path)
    parser.add_argument("public", type=Path)
    parser.add_argument("local", type=Path)
    args = parser.parse_args()
    game = add_screenshots(read(args.r1))
    datasets = load_har(args.har)
    pack, unresolved, batter_gaps, conflicts = make_pack(game, datasets)
    args.local.mkdir(parents=True, exist_ok=True)
    write(args.public, game)
    write(args.local / "legend-manager-r2.external.json", pack)
    counts = [len(datasets[key]) for key in ("legends","teams","pitch_types","history","mileage")]
    entries = Counter((e["kind"], e["status"]) for row in pack["legends"].values()
                      for value in row["snipers"].values() for e in value["entries"])
    report = ["# R2 데이터 매핑 및 확인 목록", "",
      f"- HAR 허용 응답만 추출했다. 레전드/구단/구종/히스토리 회차/마일리지 대상 수는 {counts}다.",
      f"- 공개 레전드 74개와 재료 592개. HAR 연결 {len(pack['legends'])}개, 미연결 {len(unresolved)}개.",
      "- 히스토리 70회 × 25명. HAR 히스토리 자료에는 카드 구단이 없다. 엑셀 일반 선수 재료에도 팀이 기재되지 않아 선수명·접미사·연도·대상 레전드·재료 종류까지 일치한 후보를 별도로 제공한다. 코치 및 특수 카드는 연결하지 않았다.",
      f"- 저격 후보/확정 건수: {dict(entries)}. 동일 재료에 여러 히스토리 회차가 있을 수 있다. 누락은 불가를 의미하지 않는다.",
      "- 원본 색상은 별도로 유지한다. 재료 이름·연도·종류가 편집되면 기존 외부 후보를 해당 재료에 표시하지 않는다. 마일리지 후보는 사용자 입력 구단과 일치하면 확인, 다르면 구단 충돌로 표시한다.",
      "- 신규 최고등급 능력치는 미확인이다. HAR에서 황재균·손민한 평점은 null이다.",
      "", "## 레전드 미연결", "", *([f"- {name}" for name in unresolved] or ["- 없음. 임창용·김동주·박찬호·이호준은 사용자 승인 별칭으로 연결했다."]),
      "", "## 타자 최고등급 행과 기본 능력치 연결", "",
      f"- 포지션·구단·이름이 함께 성립하는 {len(pack['batterLinks'])}/46행을 연결했다. 원본 이름과 순위는 보존한다.",
      "", "| 행 | 선수 | 기본 5합 | 최고등급 계산 5합 | 차이 |", "|---|---|---:|---:|---:|"]
    differences = []
    for batter in game["batters"]:
        original = batter["original"]
        legend_id = pack["batterLinks"].get(batter["id"])
        base = sum(pack["legends"][legend_id]["base"]) if legend_id else None
        total = sum(original[key] for key in ("contact","power","eye","speed","fielding"))
        if base is not None:
            differences.append(total - base)
        report.append(f'| {batter["id"]} | {original["name"]} · {original["position"]} | {base if base is not None else "미확인"} | {total} | {total-base if base is not None else "—"} |')
    report += ["", f"연결 {len(differences)}행의 차이는 최소 {min(differences)}, 최대 {max(differences)}다. +65~70 범위는 {sum(65 <= value <= 70 for value in differences)}행이다.", "", "미연결은 자동 추정을 적용하지 않았다. 5합 차이는 계산값이며 등급 상승 공식으로 쓰지 않는다.",
               "", *[f"- {row}" for row in batter_gaps], "", "## 팀 충돌", "",
               *([f"- {row}" for row in conflicts] or ["- 팀 양쪽이 명시되어 있고 서로 다른 자동 연결은 없었다."])]
    (args.local / "Legend_Manager_R2_Mapping.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    print(f"74 legends; {len(pack['legends'])} HAR matches; {len(pack['batterLinks'])} batter links; {dict(entries)}")

if __name__ == "__main__":
    main()
