#!/usr/bin/env python3
"""여기어때 + 경쟁사 리뷰를 App Store(iOS) + Google Play(Android)에서 수집해
am/voc_data.json 스냅샷으로 저장. GitHub Actions(voc-refresh.yml)에서 주기 실행.
- Apple RSS / Google Play 모두 브라우저 직접 호출이 CORS로 막히므로 서버(러너)에서 수집.
- 각 리뷰에 플랫폼 태그 "s"(ios/and)를 부착. 실패한 소스는 기존 스냅샷을 보존.
"""
import subprocess, json, datetime, time, os, sys

# (이름, App Store ID, 자사여부, iOS 페이지수, Google Play 패키지명, Play 수집수)
APPS = [
    ("여기어때", 884043462, True, 10, "kr.goodchoice.abouthere", 400),
    ("야놀자(NOL)", 436731843, False, 6, "com.cultsotry.yanolja.nativeapp", 300),
    ("아고다", 440676901, False, 5, "com.agoda.mobile.consumer", 250),
    ("에어비앤비", 401626263, False, 5, "com.airbnb.android", 250),
    ("트립닷컴", 681752345, False, 5, "ctrip.english", 250),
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

def fetch_play(pkg, count):
    """Google Play 리뷰 수집 (google-play-scraper, 키 불필요). 미설치/실패 시 빈 리스트."""
    try:
        from google_play_scraper import reviews as gp_reviews, Sort
    except Exception:
        print("  (google-play-scraper 미설치 — Play 생략)")
        return []
    out = []
    try:
        rs, _ = gp_reviews(pkg, lang="ko", country="kr", sort=Sort.NEWEST, count=count)
    except Exception as e:
        print(f"  [play] {pkg} 실패: {e}")
        return []
    for r in rs:
        at = r.get("at")
        out.append({
            "r": int(r.get("score") or 0),
            "t": "",  # Play 리뷰는 제목 없음
            "c": r.get("content", "") or "",
            "v": r.get("reviewCreatedVersion", "") or "",
            "d": at.strftime("%Y-%m-%d") if at else "",
            "vo": int(r.get("thumbsUpCount") or 0),
            "s": "and",
        })
    return out

def collect():
    out = {"collected_at": datetime.date.today().isoformat(), "apps": []}
    for name, app_id, us, pages, pkg, pcount in APPS:
        revs, seen = [], set()
        # 1) App Store (iOS)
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
                    "s": "ios",
                })
            time.sleep(1.5)
        ios_n = len(revs)
        # 2) Google Play (Android)
        play = fetch_play(pkg, pcount)
        pseen = set()
        for r in play:
            key = (r["c"][:60], r["d"])
            if not r["c"] or key in pseen:
                continue
            pseen.add(key)
            revs.append(r)
        out["apps"].append({"name": name, "id": app_id, "us": us, "reviews": revs})
        print(f"{name}: iOS {ios_n} + Android {len(revs)-ios_n} = {len(revs)}")
    return out

def src_of(r):
    return r.get("s", "ios")

def main():
    path = os.path.join(os.path.dirname(__file__), "..", "voc_data.json")
    new = collect()
    me = next(a for a in new["apps"] if a["us"])
    old = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {"apps": []}
    oldby = {a["name"]: a for a in old.get("apps", [])}

    # 소스별(iOS/Android) 보존 병합:
    #  이번 수집에서 특정 소스가 0건이면(레이트리밋 등) 기존 스냅샷의 그 소스 리뷰를 유지하고,
    #  새로 받은 다른 소스는 추가한다. → 한 소스가 실패해도 데이터가 사라지지 않음.
    for a in new["apps"]:
        oldrevs = oldby.get(a["name"], {}).get("reviews", [])
        for src in ("ios", "and"):
            has_new = any(src_of(r) == src for r in a["reviews"])
            if not has_new:
                keep = [r for r in oldrevs if src_of(r) == src]
                a["reviews"].extend(keep)

    # 메인 앱이 완전히 0건이면 갱신 생략
    if len(me["reviews"]) == 0:
        print("여기어때 0건 — 갱신 생략(기존 스냅샷 유지)")
        return
    json.dump(new, open(path, "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    tot = sum(len(a["reviews"]) for a in new["apps"])
    ios = sum(1 for a in new["apps"] for r in a["reviews"] if src_of(r) == "ios")
    print(f"written: {tot} (iOS {ios} / Android {tot-ios})")

if __name__ == "__main__":
    main()
