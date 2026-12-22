#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
광고주·제휴점(입점업체) 관점의 '여기어때' 웹 VOC 수집기.

정적 사이트(GitHub Pages)에선 브라우저가 구글/네이버 검색을 직접 못 부른다(CORS·키 노출).
→ GitHub Actions(서버)에서 키워드로 '구글 뉴스 RSS'(키 불필요) + '네이버 검색 API'(키 있으면)를
  주기적으로 재검색해 am/ad_voc.json을 자동 갱신한다. 페이지는 그 결과를 출처 링크와 함께 보여준다.

환경변수(선택):
  NAVER_CLIENT_ID / NAVER_CLIENT_SECRET  → 있으면 네이버 블로그·뉴스·카페까지 수집
없어도 구글 뉴스만으로 동작한다.
"""
import sys, os, re, json, html, time, urllib.parse, urllib.request, datetime

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT  = os.path.join(ROOT, "ad_voc.json")

# 광고주/제휴점(입점업체) 관점에서 궁금할 키워드 — 광고상품·수수료·입점·갑질·규제
KEYWORDS = [
    "여기어때 광고", "여기어때 광고료", "여기어때 광고상품",
    "여기어때 제휴점", "여기어때 입점", "여기어때 입점업체",
    "여기어때 수수료", "여기어때 쿠폰 갑질", "여기어때 과징금",
    "여기어때 점주", "여기어때 모텔 갑질", "여기어때 불공정",
    # 경쟁 비교용(야놀자) — 제휴점 입장의 시장 맥락
    "야놀자 제휴점 수수료", "야놀자 입점업체 갑질",
]

# 고객센터성 '문의글' 키워드 — 네이버 지식인/카페에서 실제 이용자 문의를 수집(환불·취소·결제·예약)
INQUIRY_KEYWORDS = [
    "여기어때 환불", "여기어때 취소 수수료", "여기어때 예약 문의",
    "여기어때 결제 오류", "여기어때 고객센터", "여기어때 노쇼",
    "야놀자 환불", "야놀자 취소 수수료",
]

# 불만/부정 신호 (광고주·제휴점 피해 맥락)
NEG = ["갑질","과징금","기소","소송","공정위","담합","불공정","부담","폭리","횡포",
       "압박","피해","논란","민낯","불만","수수료","쿠폰","강매","떠넘","불이익",
       "과도","논란","벌금","제재","신고","분쟁","갈등","꼼수","수익사업"]
# 긍정 신호
POS = ["수상","금상","1위","성장","혁신","개선","상생","지원","확대","상생협약",
       "협력","투자","호평","신기록","흑자","최고"]

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"


def _get(url, headers=None, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def _clean(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    return html.unescape(s).strip()


def _sentiment(text):
    t = text or ""
    neg = sum(1 for k in NEG if k in t)
    pos = sum(1 for k in POS if k in t)
    if neg > pos and neg > 0:
        return "neg", neg
    if pos > neg and pos > 0:
        return "pos", pos
    return "neu", 0


def _issues(text):
    """불만 세부 카테고리 태깅 — 제휴점/광고주 관점."""
    t = text or ""
    cats = []
    rule = {
        "수수료·광고료 부담": ["수수료","광고료","광고비","부담","폭리","수익사업"],
        "쿠폰·갑질": ["쿠폰","갑질","강매","떠넘","강요"],
        "규제·법적 리스크": ["과징금","공정위","기소","소송","담합","제재","벌금","공정거래"],
        "불공정·계약": ["불공정","불이익","계약","횡포","압박","분쟁"],
        "노출·순위 광고상품": ["광고상품","노출","순위","상단","입찰"],
    }
    for name, kws in rule.items():
        if any(k in t for k in kws):
            cats.append(name)
    return cats


def _parse_date(s):
    if not s:
        return ""
    for fmt in ("%a, %d %b %Y %H:%M:%S %Z", "%a, %d %b %Y %H:%M:%S %z"):
        try:
            return datetime.datetime.strptime(s.strip(), fmt).strftime("%Y-%m-%d")
        except Exception:
            pass
    m = re.search(r"(\d{4})[-.](\d{2})[-.](\d{2})", s)
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else ""


def fetch_google(keyword, limit=15):
    enc = urllib.parse.quote(keyword)
    url = f"https://news.google.com/rss/search?q={enc}&hl=ko&gl=KR&ceid=KR:ko"
    out = []
    try:
        xml = _get(url)
    except Exception as e:
        print(f"  [google] '{keyword}' 실패: {e}")
        return out
    for item in re.findall(r"<item>(.*?)</item>", xml, re.S)[:limit]:
        title = _clean((re.search(r"<title>(.*?)</title>", item, re.S) or [None, ""])[1] if False else
                       (re.search(r"<title>(.*?)</title>", item, re.S).group(1) if re.search(r"<title>(.*?)</title>", item, re.S) else ""))
        link = (re.search(r"<link>(.*?)</link>", item, re.S).group(1).strip()
                if re.search(r"<link>(.*?)</link>", item, re.S) else "")
        src = (re.search(r"<source[^>]*>(.*?)</source>", item, re.S).group(1).strip()
               if re.search(r"<source[^>]*>(.*?)</source>", item, re.S) else "Google News")
        date = _parse_date((re.search(r"<pubDate>(.*?)</pubDate>", item, re.S).group(1)
                            if re.search(r"<pubDate>(.*?)</pubDate>", item, re.S) else ""))
        desc = _clean(re.search(r"<description>(.*?)</description>", item, re.S).group(1)
                      if re.search(r"<description>(.*?)</description>", item, re.S) else "")
        if not title:
            continue
        out.append({"title": title, "link": link, "source": html.unescape(src),
                    "date": date, "snippet": desc, "keyword": keyword, "channel": "구글뉴스"})
    return out


NAVER_LABEL = {"news": "네이버뉴스", "blog": "네이버블로그",
               "cafearticle": "네이버카페", "kin": "네이버지식인(고객문의)"}


def fetch_naver(keyword, cid, csec, limit=15):
    out = []
    # kin = 지식인 = 고객센터성 '문의글'(환불·취소·결제 질문)의 공개 프록시
    for kind in ("news", "blog", "cafearticle", "kin"):
        enc = urllib.parse.quote(keyword)
        sort = "sim" if kind == "kin" else "date"
        url = f"https://openapi.naver.com/v1/search/{kind}.json?query={enc}&display={limit}&sort={sort}"
        try:
            raw = _get(url, headers={"X-Naver-Client-Id": cid, "X-Naver-Client-Secret": csec})
            data = json.loads(raw)
        except Exception as e:
            print(f"  [naver/{kind}] '{keyword}' 실패: {e}")
            continue
        for it in data.get("items", []):
            title = _clean(it.get("title"))
            desc = _clean(it.get("description"))
            date = _parse_date(it.get("pubDate", "")) or (it.get("postdate", "") and
                   f"{it['postdate'][:4]}-{it['postdate'][4:6]}-{it['postdate'][6:]}")
            out.append({"title": title, "link": it.get("link", "") or it.get("originallink", ""),
                        "source": NAVER_LABEL[kind], "date": date or "", "snippet": desc,
                        "keyword": keyword, "channel": NAVER_LABEL[kind],
                        "is_inquiry": kind == "kin"})
    return out


def main():
    cid, csec = os.environ.get("NAVER_CLIENT_ID"), os.environ.get("NAVER_CLIENT_SECRET")
    rows, seen = [], set()
    # 1) 광고주·제휴점 관점(구글뉴스 + 네이버 전체)  2) 고객센터 문의글(네이버 지식인/카페만)
    plan = [(kw, True) for kw in KEYWORDS] + [(kw, False) for kw in INQUIRY_KEYWORDS]
    for kw, use_google in plan:
        print(f"검색: {kw}")
        got = fetch_google(kw) if use_google else []
        if cid and csec:
            got += fetch_naver(kw, cid, csec)
        for r in got:
            key = re.sub(r"\s+", "", r["title"])[:40]
            if key in seen:
                continue
            seen.add(key)
            text = r["title"] + " " + r.get("snippet", "")
            sent, score = _sentiment(text)
            r["sentiment"] = sent
            r["issues"] = _issues(text)
            rows.append(r)
        time.sleep(0.4)

    # 최신순 정렬
    rows.sort(key=lambda r: r.get("date", ""), reverse=True)

    # 기존 데이터 보존 병합(수집 0건이면 덮어쓰지 않음)
    if not rows and os.path.exists(OUT):
        print("수집 0건 — 기존 ad_voc.json 유지")
        return

    neg = [r for r in rows if r["sentiment"] == "neg"]
    issue_count = {}
    for r in neg:
        for c in r["issues"]:
            issue_count[c] = issue_count.get(c, 0) + 1

    payload = {
        "collected_at": os.environ.get("RUN_DATE", datetime.date.today().isoformat()),
        "keywords": KEYWORDS,
        "channels": sorted({r["channel"] for r in rows}),
        "total": len(rows),
        "neg": len(neg),
        "pos": len([r for r in rows if r["sentiment"] == "pos"]),
        "top_issues": sorted(issue_count.items(), key=lambda x: -x[1]),
        "rows": rows,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    print(f"저장: {OUT} — 총 {len(rows)}건 (불만 {len(neg)} / 긍정 {payload['pos']})")
    print("상위 불만 이슈:", payload["top_issues"][:5])


if __name__ == "__main__":
    main()
