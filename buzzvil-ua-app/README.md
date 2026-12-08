# 게임 UA 코호트·LTV·미션 퍼널 분석 대시보드

버즈빌 **[Game UA] Product Specialist** 지원용 분석 도구 — 윤지욱

직영 캠페인 운영·모니터링 → 코호트 잔존율 → LTV·회수(Payback) → 미션 퍼널 병목 발굴 → AI 수치·해석 검증까지
게임 UA 퍼포먼스 분석의 전 과정을 하나의 흐름으로 재현했습니다.

> **참고** — 모든 수치는 재현 가능한 난수(시드 고정)로 생성한 **가상(시뮬레이션) 데이터**입니다.
> 실제 게임·광고주 데이터가 아니며, 분석 방법과 의사결정 역량을 보여주기 위한 데모입니다.

## 탭 구성
1. **캠페인 모니터링** — 매체별 설치·CPI·D30 ROAS·잔존, 등급 자동 분류
2. **코호트 리텐션** — 설치일 코호트 × Day N 잔존 히트맵, 매체별 잔존 곡선 비교
3. **LTV · 회수** — 설치 1인당 누적 LTV vs CPI, 회수배수·회수일(Payback)
4. **미션 퍼널 병목** — 단계별 전환 퍼널, 최대 이탈 구간 자동 발굴 + 개선 가설
5. **AI 인사이트** — 수치를 ‘사실 / 가설’로 분리, 사람이 검증 체크리스트로 확인 (Anthropic API 키 연결 시 심화 해석)

## 로컬 실행
```bash
pip install -r requirements.txt
streamlit run app.py
```

## 배포 (Streamlit Community Cloud)
1. 이 저장소를 GitHub에 Public으로 올립니다.
2. https://share.streamlit.io → Create app → 저장소/branch(main)/`app.py` 선택 → Deploy.
3. (선택) AI 심화 해석 탭: App settings → Secrets에 `ANTHROPIC_API_KEY="..."` 등록.
