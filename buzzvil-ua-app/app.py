# -*- coding: utf-8 -*-
"""
게임 UA 코호트·LTV·미션 퍼널 분석 대시보드 (버즈빌 [Game UA] Product Specialist 지원용)
윤지욱 · 가상(시뮬레이션) 데이터 기반

설계 의도
- 공고의 핵심 업무/우대사항(직영 캠페인 운영·모니터링, 코호트·잔존율·ROAS·LTV 분석,
  미션 퍼널 병목 발굴, MMP 어트리뷰션, AI로 수치·해석 직접 검증)을 한 흐름으로 재현.
- 모든 수치는 재현 가능한 난수 시드로 생성한 '가상 데이터'이며 실제 운영 실적이 아님.
"""

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import plotly.express as px
import streamlit as st

# ─────────────────────────────────────────────────────────────────────────────
# 테마 / 공통 스타일
# ─────────────────────────────────────────────────────────────────────────────
st.set_page_config(page_title="Game UA Analytics · 윤지욱", layout="wide")

INK = "#0E1A24"
MUTE = "#6A7781"
LINE = "#E7ECEF"
ACCENT = "#0E8C82"
ACCENT_DK = "#0B6E66"
GOOD = "#117A5B"
WARN = "#9A6A12"
BAD = "#B23A3A"
SOFT = "#F3F6F7"
PLOT_FONT = dict(family="Pretendard, -apple-system, 'Apple SD Gothic Neo', sans-serif", color=INK, size=13)
PALETTE = ["#0E8C82", "#2F6FB0", "#C08A2E", "#7E6AC0", "#B23A3A", "#4A8C5A"]

st.markdown(
    f"""
    <style>
    @import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@latest/dist/web/static/pretendard.css');
    html, body, [class*="css"], .stMarkdown, .stDataFrame {{ font-family:'Pretendard',-apple-system,'Apple SD Gothic Neo',sans-serif; }}
    .block-container {{ padding-top:2.0rem; padding-bottom:3rem; max-width:1200px; }}
    #MainMenu, footer, header {{ visibility:hidden; }}
    h1,h2,h3,h4 {{ letter-spacing:-.02em; color:{INK}; }}
    /* 섹션 제목 */
    .sec {{ font-size:19px; font-weight:800; color:{INK}; margin:8px 0 2px; padding-left:12px; position:relative; }}
    .sec::before {{ content:''; position:absolute; left:0; top:3px; width:4px; height:17px; background:{ACCENT}; border-radius:2px; }}
    .sub {{ font-size:13px; color:{MUTE}; margin:0 0 14px; line-height:1.6; }}
    /* 탭 */
    .stTabs [data-baseweb="tab-list"] {{ gap:4px; border-bottom:1px solid {LINE}; }}
    .stTabs [data-baseweb="tab"] {{ font-size:14px; font-weight:600; color:{MUTE}; padding:10px 16px; }}
    .stTabs [aria-selected="true"] {{ color:{INK}; font-weight:800; }}
    .stTabs [data-baseweb="tab-highlight"] {{ background:{ACCENT}; }}
    /* KPI 카드 */
    .kgrid {{ display:grid; grid-template-columns:repeat(4,1fr); gap:12px; }}
    .kcard {{ border:1px solid {LINE}; border-radius:14px; padding:16px 18px; background:#fff; box-shadow:0 1px 2px rgba(16,26,36,.03); }}
    .kcard .kl {{ font-size:11px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:{MUTE}; }}
    .kcard .kv {{ font-size:26px; font-weight:800; color:{INK}; letter-spacing:-.02em; margin-top:4px; font-variant-numeric:tabular-nums; }}
    .kcard .ks {{ font-size:12px; color:{MUTE}; margin-top:3px; }}
    /* 표 */
    table.gt {{ width:100%; border-collapse:collapse; font-size:13px; }}
    table.gt th {{ text-align:right; font-size:11px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; color:{MUTE}; padding:9px 12px; border-bottom:1px solid {LINE}; }}
    table.gt th:first-child, table.gt td:first-child {{ text-align:left; }}
    table.gt td {{ text-align:right; padding:11px 12px; border-bottom:1px solid {SOFT}; color:{INK}; font-variant-numeric:tabular-nums; }}
    table.gt tr:hover td {{ background:{SOFT}; }}
    .pill {{ display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; padding:3px 10px; border-radius:999px; }}
    .pill .dot {{ width:7px; height:7px; border-radius:50%; }}
    /* 콜아웃 */
    .note {{ border:1px solid {LINE}; border-left:3px solid {ACCENT}; background:{SOFT}; border-radius:10px;
             padding:13px 16px; font-size:13px; color:{INK}; line-height:1.7; margin-top:14px; }}
    .note b {{ color:{ACCENT_DK}; }}
    .panel {{ border:1px solid {LINE}; border-radius:14px; padding:16px 18px; background:#fff; }}
    .panel .ph {{ font-size:13px; font-weight:800; color:{INK}; margin-bottom:8px; }}
    .panel ul {{ margin:0; padding-left:16px; }} .panel li {{ font-size:13px; color:{INK}; line-height:1.85; }}
    </style>
    """,
    unsafe_allow_html=True,
)

# ─────────────────────────────────────────────────────────────────────────────
# 가상 데이터 모델
# ─────────────────────────────────────────────────────────────────────────────
DATE_START = pd.Timestamp("2026-10-01")
N_DAYS = 61

CAMPAIGNS = {
    "Google Ads UA":  dict(cpi=4200, inst=820,  d1=0.42, d7=0.19, d30=0.085, arpdau=95, funnel=[0.88, 0.72, 0.58, 0.44, 0.80, 0.41]),
    "Meta UA":        dict(cpi=3800, inst=1050, d1=0.40, d7=0.17, d30=0.072, arpdau=88, funnel=[0.86, 0.70, 0.55, 0.40, 0.78, 0.39]),
    "TikTok UA":      dict(cpi=3100, inst=1320, d1=0.37, d7=0.14, d30=0.055, arpdau=70, funnel=[0.83, 0.64, 0.47, 0.33, 0.74, 0.35]),
    "Unity Ads":      dict(cpi=2600, inst=980,  d1=0.34, d7=0.12, d30=0.045, arpdau=58, funnel=[0.80, 0.60, 0.44, 0.30, 0.70, 0.31]),
    "AppLovin":       dict(cpi=2400, inst=1100, d1=0.33, d7=0.11, d30=0.040, arpdau=54, funnel=[0.79, 0.58, 0.42, 0.28, 0.69, 0.30]),
    "Buzzvil Reward": dict(cpi=1500, inst=1850, d1=0.48, d7=0.15, d30=0.050, arpdau=62, funnel=[0.92, 0.78, 0.41, 0.22, 0.95, 0.44]),
}
FUNNEL_STEPS = ["설치", "튜토리얼 완료", "미션 1", "미션 2", "미션 3", "보상 수령", "D1 재방문"]


def _retention_curve(d1, d7, d30, max_day=30):
    """Day1/Day7/Day30 앵커를 지나는 2구간 멱법칙 보간 — 초반 급락·후반 완만을 반영."""
    days = np.arange(1, max_day + 1)
    k1 = np.log(d1 / d7) / np.log(7)
    k2 = np.log(d7 / d30) / np.log(30 / 7)
    ret = np.where(days <= 7, d1 * days ** (-k1), d7 * (days / 7) ** (-k2))
    return days, np.clip(ret, 0, 1)


@st.cache_data(show_spinner=False)
def build_data():
    rng = np.random.default_rng(42)
    dates = [DATE_START + pd.Timedelta(days=i) for i in range(N_DAYS)]
    daily_rows, cohort_rows, ltv_rows, funnel_rows = [], [], [], []

    for camp, p in CAMPAIGNS.items():
        days, ret = _retention_curve(p["d1"], p["d7"], p["d30"])
        cum_ltv = np.cumsum(ret * p["arpdau"])  # 설치 1인당 누적 LTV
        pb = int(np.argmax(cum_ltv >= p["cpi"]) + 1) if (cum_ltv >= p["cpi"]).any() else None
        for d in range(1, 31):
            ltv_rows.append(dict(campaign=camp, day=d, cum_ltv=round(float(cum_ltv[d - 1]), 1),
                                 cpi=p["cpi"], retention=round(float(ret[d - 1]), 4)))

        for dt in dates:
            season = 1.0 + 0.12 * np.sin(dt.dayofyear / 7.0)
            installs = max(50, int(p["inst"] * season * rng.normal(1.0, 0.06)))
            spend = installs * p["cpi"] * rng.normal(1.0, 0.02)
            cn = rng.normal(1.0, 0.05, size=30)
            retained = (installs * ret * cn).round().astype(int)
            daily_rows.append(dict(
                date=dt, campaign=camp, media=camp.split(" ")[0],
                installs=installs, spend=round(float(spend)), cpi=round(float(spend / installs)),
                d1_ret=round(float(retained[0] / installs), 4), d7_ret=round(float(retained[6] / installs), 4),
                d30_ret=round(float(retained[29] / installs), 4), ltv30=round(float(cum_ltv[29]), 1),
                roas30=round(float((retained * p["arpdau"]).sum() / spend), 3), payback_day=pb))
            for d in range(1, 31):
                cohort_rows.append(dict(campaign=camp, cohort=dt, day=d,
                                        retention=round(float(ret[d - 1] * cn[d - 1]), 4)))

        avg_inst = int(np.mean([r["installs"] for r in daily_rows if r["campaign"] == camp]) * N_DAYS)
        counts = [avg_inst]
        for rate in p["funnel"]:
            counts.append(int(counts[-1] * rate))
        for step, cnt in zip(FUNNEL_STEPS, counts):
            funnel_rows.append(dict(campaign=camp, step=step, users=cnt))

    return (pd.DataFrame(daily_rows), pd.DataFrame(cohort_rows),
            pd.DataFrame(ltv_rows), pd.DataFrame(funnel_rows))


daily, cohort, ltv, funnel = build_data()


# ─────────────────────────────────────────────────────────────────────────────
# 렌더 헬퍼
# ─────────────────────────────────────────────────────────────────────────────
def style_fig(fig, height=360, legend=False):
    fig.update_layout(font=PLOT_FONT, height=height, plot_bgcolor="#fff", paper_bgcolor="#fff",
                      margin=dict(l=6, r=10, t=46, b=6),
                      title=dict(font=dict(size=14, color=INK)),
                      legend=dict(orientation="h", y=1.14, x=0, font=dict(size=12)) if legend else dict())
    fig.update_xaxes(showgrid=False, linecolor=LINE, tickfont=dict(size=11, color=MUTE), title_font=dict(size=12, color=MUTE))
    fig.update_yaxes(showgrid=True, gridcolor=SOFT, zeroline=False, tickfont=dict(size=11, color=MUTE), title_font=dict(size=12, color=MUTE))
    return fig


def kpis(items):
    cards = "".join(
        f"<div class='kcard'><div class='kl'>{l}</div><div class='kv' style='color:{c}'>{v}</div><div class='ks'>{s}</div></div>"
        for l, v, s, c in items)
    st.markdown(f"<div class='kgrid'>{cards}</div>", unsafe_allow_html=True)


def sec(title, sub=""):
    st.markdown(f"<div class='sec'>{title}</div>" + (f"<div class='sub'>{sub}</div>" if sub else ""), unsafe_allow_html=True)


# ─────────────────────────────────────────────────────────────────────────────
# 헤더
# ─────────────────────────────────────────────────────────────────────────────
st.markdown(
    f"""
    <div style="border-bottom:1px solid {LINE};padding-bottom:18px;margin-bottom:4px;">
      <div style="font-size:11.5px;font-weight:800;letter-spacing:.14em;color:{ACCENT};text-transform:uppercase;">
        Buzzvil · Game UA Product Specialist 지원 — 윤지욱</div>
      <div style="font-size:27px;font-weight:800;color:{INK};margin-top:6px;letter-spacing:-.03em;">
        게임 UA 코호트 · LTV · 미션 퍼널 분석 대시보드</div>
      <div style="font-size:13.5px;color:{MUTE};margin-top:8px;line-height:1.6;max-width:70ch;">
        직영 캠페인 운영·모니터링 · 코호트 잔존율 · LTV와 회수 · 미션 퍼널 병목 발굴 · AI 수치·해석 검증을
        하나의 흐름으로 재현한 분석 도구입니다.</div>
      <div style="font-size:12px;color:{MUTE};margin-top:10px;">
        참고 — 모든 수치는 재현 가능한 난수로 생성한 <b style="color:{INK}">가상(시뮬레이션) 데이터</b>이며, 분석 방법과 의사결정 역량을 보여주기 위한 데모입니다.</div>
    </div>
    """,
    unsafe_allow_html=True,
)

with st.sidebar:
    st.markdown(f"<div style='font-size:13px;font-weight:800;color:{INK};margin-bottom:8px;'>필터</div>", unsafe_allow_html=True)
    sel_camps = st.multiselect("캠페인 (매체)", list(CAMPAIGNS), default=list(CAMPAIGNS))
    dmin, dmax = daily["date"].min().date(), daily["date"].max().date()
    dr = st.date_input("기간", (dmin, dmax), min_value=dmin, max_value=dmax)
    st.markdown(
        f"<hr style='border:none;border-top:1px solid {LINE};margin:14px 0;'>"
        f"<div style='font-size:12px;color:{MUTE};line-height:1.7;'>"
        "6개 매체 · 61일 · 설치일 코호트 30일 추적<br>멱법칙 잔존 · 누적 LTV · 단계별 미션 퍼널<br>시드 고정(42) — 매 실행 동일 결과</div>",
        unsafe_allow_html=True)

if not sel_camps:
    st.warning("캠페인을 하나 이상 선택하세요.")
    st.stop()
d0, d1_ = (pd.Timestamp(dr[0]), pd.Timestamp(dr[1])) if isinstance(dr, (list, tuple)) and len(dr) == 2 else (daily.date.min(), daily.date.max())

f_daily = daily[(daily.campaign.isin(sel_camps)) & (daily.date.between(d0, d1_))].copy()
f_ltv = ltv[ltv.campaign.isin(sel_camps)].copy()

tab1, tab2, tab3, tab4, tab5 = st.tabs(
    ["01  캠페인 모니터링", "02  코호트 리텐션", "03  LTV · 회수", "04  미션 퍼널 병목", "05  AI 인사이트"])


# ── 01 캠페인 모니터링 ───────────────────────────────────────────────────────
with tab1:
    sec("직영 캠페인 성과 모니터링", "설치·CPI·D30 ROAS·잔존을 매체별로 비교하고, 단일 일자 노이즈 대신 추세로 판단합니다.")
    tot_inst, tot_spend = int(f_daily.installs.sum()), int(f_daily.spend.sum())
    bcpi = tot_spend / max(tot_inst, 1)
    broas = (f_daily.spend * f_daily.roas30).sum() / max(tot_spend, 1)
    kpis([
        ("총 설치", f"{tot_inst:,}", "선택 기간 합계", INK),
        ("총 광고비", f"₩{tot_spend:,}", "선택 기간 합계", INK),
        ("Blended CPI", f"₩{bcpi:,.0f}", "설치당 비용", INK),
        ("Blended ROAS · D30", f"{broas*100:,.0f}%", "손익분기 100%", GOOD if broas >= 1 else WARN),
    ])
    st.write("")

    g = (f_daily.groupby("campaign").agg(
        inst=("installs", "sum"), spend=("spend", "sum"), cpi=("cpi", "mean"),
        roas=("roas30", "mean"), d1=("d1_ret", "mean"), d7=("d7_ret", "mean"),
        d30=("d30_ret", "mean"), pb=("payback_day", "first")).reset_index())

    def grade(r):
        if r.roas >= 1.0 and r.d7 >= 0.15: return ("우수", GOOD)
        if r.roas < 0.7: return ("ROAS 저조", BAD)
        if r.d7 < 0.13: return ("조기 이탈", WARN)
        return ("보통", MUTE)

    rows = ""
    for _, r in g.sort_values("roas", ascending=False).iterrows():
        label, col = grade(r)
        pb = f"D+{int(r.pb)}" if pd.notna(r.pb) else "미회수"
        rows += (f"<tr><td><b>{r.campaign}</b></td><td>{int(r.inst):,}</td><td>₩{r.spend:,.0f}</td>"
                 f"<td>₩{r.cpi:,.0f}</td><td style='color:{GOOD if r.roas>=1 else INK}'>{r.roas*100:.0f}%</td>"
                 f"<td>{r.d1*100:.1f}%</td><td>{r.d7*100:.1f}%</td><td>{r.d30*100:.1f}%</td><td>{pb}</td>"
                 f"<td><span class='pill' style='background:{col}14;color:{col};'><span class='dot' style='background:{col}'></span>{label}</span></td></tr>")
    st.markdown(
        "<table class='gt'><tr><th>캠페인</th><th>설치</th><th>광고비</th><th>CPI</th><th>ROAS D30</th>"
        "<th>D1</th><th>D7</th><th>D30</th><th>회수일</th><th>등급</th></tr>" + rows + "</table>",
        unsafe_allow_html=True)
    st.write("")

    cc = st.columns(2)
    with cc[0]:
        gs = g.sort_values("roas")
        fig = go.Figure(go.Bar(x=gs.roas, y=gs.campaign, orientation="h", marker_color=ACCENT,
                               text=[f"{v*100:.0f}%" for v in gs.roas], textposition="outside"))
        fig.add_vline(x=1.0, line_dash="dash", line_color=MUTE, annotation_text="손익분기")
        fig.update_layout(title="캠페인별 D30 ROAS")
        fig.update_xaxes(tickformat=".0%")
        st.plotly_chart(style_fig(fig), use_container_width=True)
    with cc[1]:
        t = f_daily.groupby("date").agg(installs=("installs", "sum"), spend=("spend", "sum")).reset_index()
        t["cpi"] = t.spend / t.installs
        fig = go.Figure()
        fig.add_bar(x=t.date, y=t.installs, name="설치", marker_color="rgba(14,140,130,0.22)")
        fig.add_trace(go.Scatter(x=t.date, y=t.cpi, name="CPI", yaxis="y2", line=dict(color=BAD, width=2)))
        fig.update_layout(title="일자별 설치 · CPI 추이",
                          yaxis=dict(title="설치"), yaxis2=dict(title="CPI", overlaying="y", side="right", showgrid=False))
        st.plotly_chart(style_fig(fig, legend=True), use_container_width=True)
    st.markdown("<div class='note'><b>읽는 법</b> — ROAS는 D30 기준입니다. 단일 일자 급등락은 노이즈로 보고 7일 추세로 판단합니다. "
                "리워드 매체는 CPI가 가장 싸지만 ROAS·깊은 단계 전환은 따로 봐야 합니다 (→ 04 미션 퍼널).</div>", unsafe_allow_html=True)


# ── 02 코호트 리텐션 ─────────────────────────────────────────────────────────
with tab2:
    sec("설치일 코호트 × Day N 잔존율", "같은 날 설치한 유저 집단이 시간이 지나며 얼마나 남는지를 봅니다.")
    camp = st.selectbox("캠페인", sel_camps, key="coh")
    cdf = cohort[(cohort.campaign == camp) & (cohort.cohort.between(d0, d1_))].copy()
    cdf["주차"] = cdf["cohort"].dt.strftime("%m/%d~")
    show = [1, 2, 3, 7, 14, 21, 30]
    piv = cdf[cdf.day.isin(show)].pivot_table(index="주차", columns="day", values="retention", aggfunc="mean")
    piv = piv.reindex(sorted(piv.index))
    z = piv.values * 100
    fig = go.Figure(go.Heatmap(
        z=z, x=[f"D{d}" for d in piv.columns], y=piv.index,
        colorscale=[[0, "#FFFFFF"], [0.4, "#CFE8E5"], [1, ACCENT]],
        text=[[f"{v:.1f}" for v in row] for row in z], texttemplate="%{text}%",
        textfont=dict(size=11, color=INK), colorbar=dict(title="잔존%", thickness=12)))
    fig.update_layout(title=f"{camp} · 코호트 잔존 히트맵")
    st.plotly_chart(style_fig(fig, height=430), use_container_width=True)

    curve = ltv[ltv.campaign.isin(sel_camps)][["campaign", "day", "retention"]]
    fig2 = go.Figure()
    for i, c in enumerate(sel_camps):
        s = curve[curve.campaign == c]
        fig2.add_trace(go.Scatter(x=s.day, y=s.retention, name=c, line=dict(color=PALETTE[i % len(PALETTE)], width=2)))
    fig2.update_layout(title="캠페인별 잔존 곡선 (Day 1–30)", yaxis=dict(title="잔존율"), xaxis=dict(title="Day"))
    fig2.update_yaxes(tickformat=".0%")
    st.plotly_chart(style_fig(fig2, legend=True), use_container_width=True)
    st.markdown(f"<div class='note'><b>해석</b> — Buzzvil Reward는 <b>D1 잔존이 가장 높지만</b>(보상 동기) 감쇠가 빨라 "
                "D30에서는 순위가 역전됩니다. 초기 잔존만으로 매체를 평가하면 오판 — 곡선 전체와 03 LTV를 함께 봅니다.</div>", unsafe_allow_html=True)


# ── 03 LTV · 회수 ────────────────────────────────────────────────────────────
with tab3:
    sec("누적 LTV vs CPI — 회수(Payback) 분석", "설치 1인당 누적 수익이 설치 단가를 언제 넘어서는지로 매체의 질을 판단합니다.")
    fig = go.Figure()
    for i, camp in enumerate(sel_camps):
        s = f_ltv[f_ltv.campaign == camp]
        col = PALETTE[i % len(PALETTE)]
        fig.add_trace(go.Scatter(x=s.day, y=s.cum_ltv, name=camp, line=dict(color=col, width=2)))
        fig.add_hline(y=CAMPAIGNS[camp]["cpi"], line_dash="dot", line_color=col, opacity=0.35)
    fig.update_layout(title="누적 LTV 곡선 · 점선 = 각 매체 CPI(회수 목표선)",
                      xaxis=dict(title="설치 후 경과일"), yaxis=dict(title="누적 LTV (₩)"))
    st.plotly_chart(style_fig(fig, height=430, legend=True), use_container_width=True)

    rows = []
    for camp in sel_camps:
        p = CAMPAIGNS[camp]
        s = f_ltv[f_ltv.campaign == camp].sort_values("day")
        l30 = s.cum_ltv.iloc[-1]
        pb = s[s.cum_ltv >= p["cpi"]]
        rows.append(dict(campaign=camp, cpi=p["cpi"], l30=l30, mult=l30 / p["cpi"],
                         pb=f"D+{int(pb.day.iloc[0])}" if len(pb) else "30일 내 미회수"))
    rdf = pd.DataFrame(rows).sort_values("mult", ascending=False)
    c = st.columns([1.35, 1])
    with c[0]:
        tr = ""
        for _, r in rdf.iterrows():
            col = GOOD if r.mult >= 1 else BAD
            tr += (f"<tr><td><b>{r.campaign}</b></td><td>₩{r.cpi:,.0f}</td><td>₩{r.l30:,.0f}</td>"
                   f"<td style='color:{col}'>{r.mult:.2f}x</td><td>{r.pb}</td></tr>")
        st.markdown("<table class='gt'><tr><th>캠페인</th><th>CPI</th><th>LTV D30</th><th>회수배수</th><th>회수일</th></tr>"
                    + tr + "</table>", unsafe_allow_html=True)
    with c[1]:
        b, w = rdf.iloc[0], rdf.iloc[-1]
        kpis([("최고 회수 효율", b.campaign, f"LTV30/CPI {b.mult:.2f}x", GOOD)])
        st.write("")
        kpis([("회수 취약", w.campaign, f"LTV30/CPI {w.mult:.2f}x", BAD)])
    st.markdown("<div class='note'><b>액션 관점</b> — 회수배수(LTV30/CPI) 1.0x 미만은 30일 내 미회수입니다. CPI가 싸도 회수가 느리면 "
                "현금 흐름·확장 속도에 불리합니다. 예산은 <b>회수배수와 회수일</b>을 함께 보고 재배분합니다.</div>", unsafe_allow_html=True)


# ── 04 미션 퍼널 병목 ────────────────────────────────────────────────────────
with tab4:
    sec("미션 퍼널 — 병목 단계 자동 발굴", "설치 이후 단계별 전환을 보고, 가장 많이 이탈하는 구간을 찾아 개선 가설을 세웁니다.")
    camp = st.selectbox("캠페인", sel_camps, key="fn")
    fdf = funnel[funnel.campaign == camp].set_index("step").reindex(FUNNEL_STEPS).reset_index()
    fdf["cvr"] = fdf.users / fdf.users.shift(1)
    bott = fdf.iloc[1:].loc[fdf.iloc[1:].cvr.idxmin()]
    prev = FUNNEL_STEPS[FUNNEL_STEPS.index(bott.step) - 1]

    c = st.columns([1.45, 1])
    with c[0]:
        fig = go.Figure(go.Funnel(y=fdf.step, x=fdf.users, textposition="inside",
                                  texttemplate="%{label} · %{value:,} (%{percentInitial})",
                                  marker=dict(color=[BAD if s == bott.step else ACCENT for s in fdf.step])))
        fig.update_layout(title=f"{camp} · 미션 퍼널")
        st.plotly_chart(style_fig(fig, height=450), use_container_width=True)
    with c[1]:
        st.markdown(
            f"""<div class='panel' style='border-left:3px solid {BAD};'>
            <div class='ph'>병목 구간 · {bott.step}</div>
            <div style='font-size:13px;color:{INK};line-height:1.7;'>
            <b>{prev} → {bott.step}</b> 전환율이 <b style='color:{BAD}'>{bott.cvr*100:.0f}%</b>로 가장 낮습니다.
            이 구간에서 가장 많은 유저가 이탈합니다.</div></div>""", unsafe_allow_html=True)
        hints = {
            "미션 2": ["난이도 급상승 의심 → 튜토리얼–미션2 난이도 커브 점검", "보상 체감가치 부족 → 미션2 보상 상향 A/B", "리워드 유저의 목적 이탈(보상만 받고 종료) 세분화"],
            "미션 3": ["콘텐츠 피로도 → 세이브포인트·휴지 구간 추가", "난이도 벽 → 단계 분할 또는 힌트 제공"],
            "미션 1": ["온보딩–미션1 연결 끊김 → 첫 미션 진입 동선·가이드 보강"],
            "튜토리얼 완료": ["튜토리얼 이탈 → 길이 단축·스킵 허용·핵심 재미 조기 노출"],
            "보상 수령": ["수령 플로우 마찰 → 단계 단순화"],
            "D1 재방문": ["복귀 훅 부재 → D1 푸시·복귀 보상·일일 미션 설계"],
        }.get(bott.step, ["단계 전후 이벤트 로그를 세분화해 이탈 원인 분해"])
        st.markdown(f"<div class='panel' style='margin-top:12px;'><div class='ph'>개선 가설 (검증 대상)</div><ul>"
                    + "".join(f"<li>{h}</li>" for h in hints) + "</ul></div>", unsafe_allow_html=True)
        st.caption("가설이며, 실제로는 A/B·세그먼트 분석으로 검증해야 합니다.")
    st.markdown("<div class='note'><b>직무 연결</b> — 이 화면이 ‘게임을 직접 플레이하며 참여·진행·결제 단계의 병목을 발굴’하는 업무의 "
                "<b>정량 버전</b>입니다. 리워드 매체는 보상 수령률은 높지만 미션 2에서 급락 — 보상만 노린 유저와 진성 유저를 분리해 봐야 한다는 신호입니다.</div>",
                unsafe_allow_html=True)


# ── 05 AI 인사이트 ───────────────────────────────────────────────────────────
with tab5:
    sec("AI 인사이트 — 수치와 해석을 ‘사실 / 가설’로 분리해 검증",
        "공고 우대사항: AI를 분석에 활용하여 수치와 해석을 직접 검증. 데이터로 확인된 사실과 해석(가설)을 먼저 분리하고, 사람이 체크리스트로 확인합니다.")
    g = (f_daily.groupby("campaign").agg(cpi=("cpi", "mean"), roas=("roas30", "mean"),
                                         d7=("d7_ret", "mean")).reset_index().sort_values("roas", ascending=False))
    best, worst, cheap = g.iloc[0], g.iloc[-1], g.sort_values("cpi").iloc[0]
    bott_all = []
    for camp in sel_camps:
        fdf = funnel[funnel.campaign == camp].set_index("step").reindex(FUNNEL_STEPS).reset_index()
        fdf["cvr"] = fdf.users / fdf.users.shift(1)
        bott_all.append(fdf.iloc[1:].loc[fdf.iloc[1:].cvr.idxmin(), "step"])
    common = pd.Series(bott_all).mode().iloc[0]

    c = st.columns(2)
    with c[0]:
        st.markdown(
            f"""<div class='panel' style='border-left:3px solid {GOOD};'>
            <div class='ph' style='color:{GOOD}'>확인된 사실 (데이터)</div><ul>
            <li>D30 ROAS 최고 <b>{best.campaign} {best.roas*100:.0f}%</b> · 최저 <b>{worst.campaign} {worst.roas*100:.0f}%</b></li>
            <li>CPI 최저 <b>{cheap.campaign} ₩{cheap.cpi:,.0f}</b></li>
            <li>가장 흔한 미션 병목 <b>{common}</b></li>
            <li>Buzzvil Reward D1 {CAMPAIGNS['Buzzvil Reward']['d1']*100:.0f}%(최고) → D30 {CAMPAIGNS['Buzzvil Reward']['d30']*100:.1f}%(중위권)</li>
            </ul></div>""", unsafe_allow_html=True)
    with c[1]:
        st.markdown(
            f"""<div class='panel' style='border-left:3px solid {WARN};'>
            <div class='ph' style='color:{WARN}'>해석 · 가설 (검증 필요)</div><ul>
            <li>리워드 매체는 보상 동기 설치라 초기 잔존↑·깊은 미션 이탈↑ (목적성 유저 혼입)</li>
            <li>{worst.campaign} 저ROAS는 소재 피로보다 <b>LTV 낮은 유저 유입</b> 가능성</li>
            <li>{common} 병목은 난이도·보상 체감 문제 가설 → A/B로 분리 검증</li>
            <li>CPI 최저 매체가 회수배수까지 최고인지 03 LTV로 교차 확인</li>
            </ul></div>""", unsafe_allow_html=True)

    sec("검증 체크리스트 (사람이 확인)")
    st.checkbox("단일 일자 급등락이 아니라 7일 추세인지 확인")
    st.checkbox("ROAS 저조가 CPC·CTR·CVR 중 무엇에서 비롯됐는지 분해")
    st.checkbox("미션 병목을 세그먼트(매체·소재·국가)별로 쪼개 재확인")
    st.checkbox("리워드 유저를 보상 수령 후 재방문 여부로 분리해 LTV 재계산")

    with st.expander("AI 심화 해석 — Anthropic API 키 연결 시 활성화"):
        st.caption("Streamlit Secrets에 ANTHROPIC_API_KEY를 등록하면 위 ‘사실’을 근거로 Claude가 추가 해석·액션을 생성합니다. "
                   "키가 없으면 위 규칙 기반 분석만 표시됩니다(데모 기본값).")
        key = st.secrets.get("ANTHROPIC_API_KEY", None) if hasattr(st, "secrets") else None
        if st.button("AI 해석 생성", disabled=not key):
            try:
                import anthropic
                facts = (f"ROAS 최고 {best.campaign} {best.roas*100:.0f}%, 최저 {worst.campaign} {worst.roas*100:.0f}%, "
                         f"CPI 최저 {cheap.campaign} ₩{cheap.cpi:,.0f}, 공통 미션 병목 {common}.")
                m = anthropic.Anthropic(api_key=key).messages.create(
                    model="claude-haiku-4-5-20251001", max_tokens=600,
                    messages=[{"role": "user", "content":
                               f"너는 게임 UA 퍼포먼스 분석가다. 다음 사실만 근거로 액션 3가지를 "
                               f"사실/가설을 구분해 한국어로 제안해라. 사실: {facts}"}])
                st.write(m.content[0].text)
            except Exception as e:
                st.error(f"AI 호출 실패: {e}")

st.markdown(f"<div style='text-align:center;color:{MUTE};font-size:12px;margin-top:30px;padding-top:16px;border-top:1px solid {LINE};'>"
            "윤지욱 · 가상 데이터 기반 데모 · Buzzvil Game UA Product Specialist 지원</div>", unsafe_allow_html=True)
