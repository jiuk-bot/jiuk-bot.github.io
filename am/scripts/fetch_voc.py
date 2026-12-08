#!/usr/bin/env python3
"""여기어때 + 경쟁사 App Store 리뷰를 수집해 am/voc_data.json 스냅샷으로 저장.
GitHub Actions(voc-refresh.yml)에서 주기적으로 실행되어 데이터를 자동 갱신한다.
- Apple RSS는 브라우저 직접 호출이 CORS로 막히므로, 서버(러너)에서 수집해 커밋한다.
- 실패한 앱은 기존 스냅샷 데이터를 보존해 데이터가 사라지지 않게 한다.
"""
import subprocess, json, datetime, time, os, sys

APPS = [
    ("여기어때", 884043462, True, 10),
    ("야놀자(NOL)", 436731843, False, 6),
    ("아고다", 440676901, False, 5),
    ("에어비앤비", 401626263, False, 5),
    ("트립닷컴", 681752345, False, 5),
]

def fetch_page(app_id, p):
    url = f"https://itunes.apple.com/kr/rss/customerreviews/page={p}/id={app_id}/sortby=mostrecent/json"
    for _ in range(4):
        try:
            out = subprocess.run(
                ["curl", "-s", "--compressed", "--max-time", "25",
                 "-A", "Mozilla/5.0 (compatible; voc-bot/1.0)", url],
                capture_output=True, text=True).stdout
            ents = json.loads(out).get("feed", {}).get("entry")
            if ents:
                return ents if isinstance(ents, list) else [ents]
        except Exception:
            pass
        time.sleep(3)
    return []

def collect():
    out = {"collected_at": datetime.date.today().isoformat(), "apps": []}
    for name, app_id, us, pages in APPS:
        revs, seen = [], set()
        for p in range(1, pages + 1):
            ents = fetch_page(app_id, p)
            if not ents and p > 1:
                break
            for e in ents:
                if "author" not in e or "im:rating" not in e:
                    continue
                rid = e.get("id", {}).get("label", "")
                if rid in seen:
                    continue
                seen.add(rid)
                revs.append({
                    "r": int(e["im:rating"]["label"]),
                    "t": e.get("title", {}).get("label", ""),
                    "c": e.get("content", {}).get("label", ""),
                    "v": e.get("im:version", {}).get("label", ""),
                    "d": e.get("updated", {}).get("label", "")[:10],
                    "vo": int(e.get("im:voteCount", {}).get("label", "0") or 0),
                })
            time.sleep(1.5)
        out["apps"].append({"name": name, "id": app_id, "us": us, "reviews": revs})
        print(f"{name}: {len(revs)}")
    return out

def main():
    path = os.path.join(os.path.dirname(__file__), "..", "voc_data.json")
    new = collect()
    me = next(a for a in new["apps"] if a["us"])
    # 메인 앱이 0건이면(일시적 차단) 기존 스냅샷을 그대로 둔다 — 덮어쓰지 않음
    if len(me["reviews"]) == 0:
        print("여기어때 0건 — 갱신 생략(기존 스냅샷 유지)")
        return
    # 실패한(0건) 경쟁사는 기존 데이터 보존
    if os.path.exists(path):
        old = json.load(open(path, encoding="utf-8"))
        oldby = {a["name"]: a for a in old.get("apps", [])}
        for a in new["apps"]:
            if len(a["reviews"]) == 0 and oldby.get(a["name"], {}).get("reviews"):
                a["reviews"] = oldby[a["name"]]["reviews"]
    json.dump(new, open(path, "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    print("written:", sum(len(a["reviews"]) for a in new["apps"]))

if __name__ == "__main__":
    main()
