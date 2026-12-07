/* 카카오뱅크 인증 VOC Discovery — 정적 대시보드 로직 (vanilla JS + ECharts) */
'use strict';
const SEV_COLOR = {S1:'#C0392B',S2:'#E67E22',S3:'#E0A800',S4:'#5B9BD5',Unknown:'#9AA0A6',null:'#9AA0A6'};
const SEV_ORDER = ['S1','S2','S3','S4','Unknown'];
// 심각도 한글 명칭(기존 분류 기준 유지, 명칭만 병기)
const SEV_LABEL = {S1:'심각',S2:'높음',S3:'보통',S4:'낮음',Unknown:'미확인'};
const SEV_DESC = {S1:'자금 접근·필수 거래가 막힘',S2:'가입·인증·거래를 완료 못 함',S3:'반복·추가 절차로 결국 이용',S4:'이용 가능하나 불편',Unknown:'이용 영향 확인 안 됨'};
function sevName(s){return s?(s+' '+(SEV_LABEL[s]||'')).trim():'';}
let DATA=null, CHARTS=[], OVERRIDES={};
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>(s==null?'':String(s)).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const num=n=>(n==null?'—':Number(n).toLocaleString('ko-KR'));
function sevBadge(s){return s?`<span class="badge sev ${s}" title="${SEV_DESC[s]||''}">${s} ${SEV_LABEL[s]||''}</span>`:'';}
function disposeCharts(){CHARTS.forEach(c=>{try{c.dispose()}catch(e){}});CHARTS=[];}
function mkChart(elId,opt,h){const el=document.getElementById(elId);if(!el)return;const c=echarts.init(el);c.setOption(opt);CHARTS.push(c);return c;}
// 토글 재렌더용: 기존 인스턴스를 재사용(dispose된 인스턴스 참조로 인한 getDom 에러 방지)
function getChart(id){const el=document.getElementById(id);if(!el)return null;let c=echarts.getInstanceByDom(el);if(!c){c=echarts.init(el);CHARTS.push(c);}return c;}
const baseGrid={left:46,right:18,top:28,bottom:34};
const AX={axisLine:{lineStyle:{color:'#E6E8EB'}},axisLabel:{color:'#6B7075',fontSize:11},axisTick:{show:false},splitLine:{lineStyle:{color:'#F0F1F3'}}};

/* ---------- 부트 ---------- */
(async function(){
  try{OVERRIDES=JSON.parse(localStorage.getItem('voc_overrides')||'{}');}catch(e){OVERRIDES={};}
  try{
    const r=await fetch('dashboard_data.json',{cache:'no-store'});
    if(!r.ok) throw new Error('data '+r.status);
    DATA=await r.json();
  }catch(e){
    $('#content').innerHTML=`<div class="empty"><div class="big">⚠️</div>dashboard_data.json 을 불러오지 못했습니다.<br><span class="mini">로컬 서버로 열어주세요: <code>python3 -m http.server</code></span><br><span class="mini">${esc(e.message)}</span></div>`;
    return;
  }
  const m=DATA.meta, o=DATA.overview;
  $('#sideNote').innerHTML=`<b>${esc(m.project_note)}</b><br>분석기준일 ${m.base_period[1]}<br>분석버전 ${m.analysis_version}`;
  $('#topMeta').innerHTML=`<div>수집기간<br><b>${m.base_period[0]} ~ ${m.base_period[1]}</b></div>
    <div>수집시점<br><b>${(m.collected_at||'').replace('T',' ').slice(0,16)}</b></div>
    <div>유효리뷰<br><b>${num(o.total_valid)}건</b></div>`;
  $$('#nav button').forEach(b=>b.onclick=()=>route(b.dataset.s));
  $('#drawerBg').onclick=closeDrawer;
  window.addEventListener('resize',()=>CHARTS.forEach(c=>{try{c.resize()}catch(e){}}));
  route(location.hash.replace('#','')||'overview');
  setupRefresh();
})();

/* ---------- 실시간 최신화 ----------
   로컬 백엔드가 있으면 양 플랫폼 전체 수집(/api/refresh).
   없으면(정적 배포) App Store 공개 RSS를 브라우저에서 직접 수집(CORS 허용)해 실제 최신화.
   Google Play는 CORS 미허용이라 클라이언트에서 수집 불가 → 직전 수집분 유지(정직 표기). */
let BACKEND='';  // 비어있으면 same-origin. ?backend=URL 또는 localStorage.voc_backend 로 원격 백엔드(GP+AS 전체) 지정 가능
// 수집기간 입력값 읽기(없으면 기본값). 반환 {from,to}
function collectRange(){
  const f=$('#collectFrom'), t=$('#collectTo');
  const to=(t&&t.value)||new Date().toISOString().slice(0,10);
  const from=(f&&f.value)||DATA.meta.base_period[0];
  return from<=to?{from,to}:{from:to,to:from};
}
async function setupRefresh(){
  const btn=$('#refreshBtn'); if(!btn)return;
  // 수집기간 날짜 선택기 기본값/범위 세팅
  const today=new Date().toISOString().slice(0,10);
  const f=$('#collectFrom'), t=$('#collectTo');
  if(f){ f.min=DATA.meta.base_period[0]; f.max=today; if(!f.value)f.value=DATA.meta.base_period[0]; }
  if(t){ t.min=DATA.meta.base_period[0]; t.max=today; if(!t.value)t.value=today; }
  const q=new URLSearchParams(location.search).get('backend');
  if(q!=null){ if(q) localStorage.setItem('voc_backend',q); else localStorage.removeItem('voc_backend'); }
  BACKEND=(localStorage.getItem('voc_backend')||'').trim();
  if(BACKEND && !/\/$/.test(BACKEND)) BACKEND+='/';
  let live=false;
  try{const r=await fetch(BACKEND+'api/status',{cache:'no-store'});if(r.ok){const j=await r.json();live=j.ok;}}catch(e){live=false;}
  btn.classList.remove('snapshot');
  btn.querySelector('.tx').textContent='리뷰수집';
  btn.onclick=live?runRefresh:clientRefresh;
  btn.title=live?'설정한 기간의 Google Play+App Store 전체를 수집해 갱신(백엔드)':'설정한 기간의 App Store 공개 리뷰를 브라우저에서 직접 수집. Google Play는 교차출처 제한으로 직전 수집분 유지(백엔드 연결 시 전체 수집)';
}

/* ===== 클라이언트 실시간 최신화 (App Store RSS, 공개 URL에서 작동) ===== */
// Apple이 sortBy=mostRecent/page 형식을 빈 피드로 반환하도록 변경 → 정상 동작하는 구 형식 사용(최신 50건, CORS 허용)
const AS_RSS=p=>`https://itunes.apple.com/kr/rss/customerreviews/page=${p}/id=1258016944/sortby=mostrecent/json`;
const JS_PII=[[/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g,'[전화번호]'],[/\d{6}[-\s]?[1-4]\d{6}/g,'[주민번호]'],[/[\w.+-]+@[\w-]+\.[\w.-]+/g,'[이메일]'],[/\b\d{3,6}[-\s]\d{2,6}[-\s]\d{2,8}\b/g,'[계좌번호]'],[/https?:\/\/\S+/g,'[링크]'],[/\b\d{9,}\b/g,'[숫자]']];
function jsMask(t){if(!t)return t;let s=t;JS_PII.forEach(([rx,tag])=>s=s.replace(rx,tag));return s;}
// 키워드 분류(JS 포트 — 집계/추이/Explorer용. 심층 LLM 분석은 별도)
const JS_CATS={
 "인증 및 보안":["인증","로그인","본인확인","본인인증","비밀번호","비번","패턴","지문","페이스","안면","얼굴인식","셀카","생체","인증서","otp","간편인증","신분증","휴대폰인증","문자인증","명의","기기변경","보안카드","1원","계좌인증","모바일신분증","고객확인","악성앱","세션","자동로그인","재인증","또 인증","매번 인증"],
 "앱 성능 및 오류":["오류","에러","버그","먹통","튕김","튕겨","강제종료","느림","느려","렉","작동","안됨","안돼","로딩","멈춤","설치"],
 "송금 및 이체":["송금","이체","보내기","입금","출금","자동이체","오픈뱅킹","더치페이"],
 "대출":["대출","비상금","마이너스통장","마통","한도","대환","신용대출"],
 "카드 및 결제":["체크카드","신용카드","카드","결제","페이","삼성페이","애플페이"],
 "계좌 개설":["계좌개설","계좌 개설","통장","개설","가입"],
 "예적금":["예금","적금","저금통","26주","정기예금","금리","이자"],
 "고객센터":["고객센터","상담","상담원","문의","콜센터","연결이 안","답변"],
 "기타 금융 서비스":["주식","증권","펀드","보험","환전","외화","미니","마이데이터","신용점수"],
 "혜택 및 이벤트":["이벤트","혜택","쿠폰","리워드","캐시백","친구초대","경품"],
 "앱 UI/UX":["화면","디자인","메뉴","글씨","폰트","홈화면","개편","바뀐","예전","복잡","직관","가시성","보기 불편"],
 "서비스 개선 요청":["해주세요","추가해","개선","되돌려","제발","바라"],
 "긍정적 평가":["좋아요","최고","편해요","편리","만족","감사","잘쓰","유용","추천"]};
const JS_PRIORITY=["인증 및 보안","앱 성능 및 오류","송금 및 이체","대출","카드 및 결제","계좌 개설","예적금","고객센터","기타 금융 서비스","혜택 및 이벤트","앱 UI/UX","서비스 개선 요청","긍정적 평가"];
function jsClassify(text){
  const hits={};for(const[c,ks]of Object.entries(JS_CATS)){const m=ks.filter(k=>text.includes(k));if(m.length)hits[c]=m.length;}
  const cats=Object.keys(hits);
  if(!cats.length)return{category:"분류 불가",auth:false};
  if(cats.length===1&&cats[0]==="긍정적 평가")return{category:"긍정적 평가",auth:false};
  const ranked=cats.sort((a,b)=>(hits[b]-hits[a])||(JS_PRIORITY.indexOf(a)-JS_PRIORITY.indexOf(b)));
  const primary=ranked.find(c=>c!=="긍정적 평가")||ranked[0];
  return{category:primary,auth:cats.includes("인증 및 보안")};
}
// App Store 공개 RSS에서 [from,to] 기간의 리뷰만 수집.
// RSS는 최신순 → 페이지의 가장 오래된 리뷰가 from 이전이면 더 과거이므로 조기 종료.
// reach: 수집 가능했던 가장 오래된 날짜(기간 커버리지 안내용)
async function fetchAppStoreRange(from,to){
  const out=[]; let oldest=null;
  for(let p=1;p<=10;p++){
    let d;try{const r=await fetch(AS_RSS(p),{cache:'no-store'});if(!r.ok)break;d=await r.json();}catch(e){break;}
    const ents=((d.feed&&d.feed.entry)||[]).filter(e=>e['im:rating']);
    if(!ents.length)break;
    let pageOldest='9999';
    for(const e of ents){
      const date=(e.updated&&e.updated.label||'').slice(0,10);
      if(date&&date<pageOldest)pageOldest=date;
      if(date<from||date>to)continue; // 기간 밖 스킵
      const content=jsMask((e.content&&e.content.label||'').trim());
      const title=(e.title&&e.title.label||'').trim();
      const cl=jsClassify((title+' '+content));
      out.push({review_id:'as_'+(e.id&&e.id.label||''),platform:'App Store',
        date,rating:+(e['im:rating'].label||0)||null,
        app_version:(e['im:version']&&e['im:version'].label)||null,title:title||null,content:content||null,
        developer_reply:null,source_url:'https://apps.apple.com/kr/app/id1258016944',helpful_count:null,
        category:cl.category,method:'keyword',auth:cl.auth,auth_confirmed:null,auth_subtype:null,
        severity:null,journey_stage:null,confidence:null,manual_review_required:null,
        problem_summary:null,evidence_excerpt:null,transaction_blocked:null,root_cause_status:null});
    }
    if(pageOldest!=='9999'&&(oldest===null||pageOldest<oldest))oldest=pageOldest;
    if(pageOldest<from)break; // 이 페이지가 이미 from 이전까지 내려감 → 더 과거 페이지 불필요
  }
  return {reviews:out,reach:oldest};
}
function recomputeFromExplorer(){
  const o=DATA.overview, ex=DATA.explorer;
  const byPlat={},cat={},rat={},daily={};
  let kwAuth=0;
  for(const r of ex){
    byPlat[r.platform]=(byPlat[r.platform]||0)+1;
    cat[r.category]=(cat[r.category]||0)+1;
    const rk=r.rating+'|'+r.platform;rat[rk]=(rat[rk]||0)+1;
    if(r.date){(daily[r.date]=daily[r.date]||{total:0,auth:0});daily[r.date].total++;if(r.auth)daily[r.date].auth++;}
    if(r.auth)kwAuth++;
  }
  o.by_platform=byPlat;o.total_valid=ex.length;
  o.category_distribution=Object.entries(cat).map(([category,count])=>({category,count})).sort((a,b)=>b.count-a.count);
  o.rating_distribution=Object.entries(rat).map(([k,count])=>({rating:+k.split('|')[0],platform:k.split('|')[1],count}));
  o.daily_trend=Object.entries(daily).map(([date,v])=>({date,...v})).sort((a,b)=>a.date<b.date?-1:1);
  o.kw_auth_candidates=kwAuth;
  const last=o.daily_trend.length?o.daily_trend[o.daily_trend.length-1].date:DATA.meta.base_period[1];
  if(last>DATA.meta.base_period[1])DATA.meta.base_period[1]=last;
}
async function clientRefresh(){
  const btn=$('#refreshBtn');
  const {from,to}=collectRange();
  btn.classList.add('busy');btn.querySelector('.tx').textContent='수집 중…';
  toast(`App Store 리뷰 수집 중 (${from} ~ ${to})`,'브라우저에서 Apple 공개 RSS 직접 조회',60000);
  try{
    const {reviews:fresh,reach}=await fetchAppStoreRange(from,to);
    // RSS 커버리지 밖(reach보다 과거)을 요청했는지 안내
    const coverNote=(reach&&from<reach)?` · App Store 공개 RSS는 ${reach}까지만 제공(이전 기간은 백엔드 필요)`:'';
    if(!fresh.length){
      const at=(DATA.meta.collected_at||'').replace('T',' ').slice(0,16);
      toast(`해당 기간 App Store 신규 리뷰 없음 (${from} ~ ${to})`,
        `App Store 공개 RSS 최신 약 500건 범위에서 선택 기간에 해당하는 신규 리뷰를 찾지 못했습니다${coverNote}. Google Play 포함 전체·장기 수집은 로컬/호스팅 백엔드(python3 -m src.server)에서 실행됩니다. (현재 스냅샷 기준 ${at})`,8000);
      btn.classList.remove('busy');btn.querySelector('.tx').textContent='리뷰수집';
      return;
    }
    const idx={};DATA.explorer.forEach(r=>idx[r.review_id]=r);
    let added=0,updated=0;
    const totalRawBefore=DATA.overview.total_raw;
    for(const r of fresh){ if(idx[r.review_id]){Object.assign(idx[r.review_id],r);updated++;} else {DATA.explorer.push(r);idx[r.review_id]=r;added++;} }
    DATA.overview.total_raw=totalRawBefore+added;
    recomputeFromExplorer();
    DATA.meta.collected_at=new Date().toISOString().slice(0,19);
    $('#topMeta').innerHTML=`<div>수집기간<br><b>${DATA.meta.base_period[0]} ~ ${DATA.meta.base_period[1]}</b></div>
      <div>수집시점<br><b>${DATA.meta.collected_at.replace('T',' ').slice(0,16)}</b></div>
      <div>유효리뷰<br><b>${num(DATA.overview.total_valid)}건</b></div>`;
    route(location.hash.replace('#','')||'overview');
    toast('수집 완료 ✓',`App Store ${from}~${to} 신규 ${added}건 반영(갱신 ${updated}) · 전체 ${num(DATA.overview.total_valid)}건 · ${DATA.meta.collected_at.replace('T',' ').slice(0,16)} · Google Play는 직전 수집분 유지${coverNote}`,7000);
  }catch(e){
    toast('수집 실패',esc(e.message),5000);
  }finally{
    btn.classList.remove('busy');btn.querySelector('.tx').textContent='리뷰수집';
  }
}
async function runRefresh(){
  const btn=$('#refreshBtn');
  const {from,to}=collectRange();
  btn.classList.add('busy');btn.querySelector('.tx').textContent='수집 중…';
  toast(`리뷰를 수집하고 있습니다 (${from} ~ ${to})`,'Google Play·App Store 실제 수집 → 재분류 → 집계 (수십 초 소요)',60000);
  try{
    const r=await fetch(BACKEND+`api/refresh?from=${from}&to=${to}`,{method:'POST'});
    const j=await r.json();
    if(!r.ok||j.error)throw new Error(j.error||('HTTP '+r.status));
    const nd=await (await fetch(BACKEND+'dashboard_data.json?t='+Date.now(),{cache:'no-store'})).json();
    DATA=nd;
    $('#topMeta').innerHTML=`<div>수집기간<br><b>${DATA.meta.base_period[0]} ~ ${DATA.meta.base_period[1]}</b></div>
      <div>수집시점<br><b>${(DATA.meta.collected_at||'').replace('T',' ').slice(0,16)}</b></div>
      <div>유효리뷰<br><b>${num(DATA.overview.total_valid)}건</b></div>`;
    route(location.hash.replace('#','')||'overview');
    const added=j.new_reviews!=null?j.new_reviews:0;
    toast('수집 완료 ✓',`${from}~${to} 신규 반영 ${added}건 · 전체 유효 ${num(j.total_valid)}건 · 수집 ${(j.collected_at||'').replace('T',' ').slice(0,16)}`,5000);
  }catch(e){
    toast('수집 실패',esc(e.message),5000);
  }finally{
    btn.classList.remove('busy');btn.querySelector('.tx').textContent='리뷰수집';
  }
}
let _toastT=null;
function toast(title,sub,ms){
  let t=$('#toast');
  if(!t){t=document.createElement('div');t.id='toast';t.className='toast';document.body.appendChild(t);}
  t.innerHTML=`<div>${esc(title)}</div>${sub?`<div class="sub">${esc(sub)}</div>`:''}`;
  t.classList.add('show');
  if(_toastT)clearTimeout(_toastT);
  _toastT=setTimeout(()=>t.classList.remove('show'),ms||3000);
}

const TITLES={overview:['전체 리뷰 현황','수집한 고객 리뷰 전체 요약'],
  final:['최종 분석 결과','불편 유형·세부 영역·기존 고객 접근 불편 심층'],
  auth:['인증 관련 불편','로그인·본인확인·보안 등 인증 문제 분석'],
  discovery:['주요 문제 발굴','비슷한 불편을 묶은 고객 문제 그룹'],
  matrix:['개선 우선순위','문제 그룹별 우선순위 비교'],
  explorer:['고객 리뷰 상세 조회','전체 리뷰와 AI 분석 결과 탐색'],
  report:['문제 발굴 보고서','최종 분석 결과 페이지로 통합됨'],
  data:['데이터 수집 및 분석 기준','수집·분석 방법과 집계 기준']};

function route(s){
  if(!TITLES[s])s='overview';
  location.hash=s;
  $$('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.s===s));
  $('#pageTitle').textContent=TITLES[s][0]; $('#pageSub').textContent=TITLES[s][1];
  disposeCharts();
  ({overview:renderOverview,auth:renderAuth,discovery:renderDiscovery,matrix:renderMatrix,
    explorer:renderExplorer,report:renderReport,data:renderData,final:renderFinal}[s])();
  $('#content').scrollIntoView();
}

function disclaimer(){return `<div class="disclaimer">ℹ️ ${esc(DATA.meta.project_note)} 모든 수치는 <b>공개 리뷰 표본 내 관측값</b>이며 실제 서비스 발생률이 아닙니다.</div>`;}

/* ================= OVERVIEW ================= */
function renderOverview(){
  const o=DATA.overview, a=DATA.auth.aggregates;
  const c=$('#content');
  c.innerHTML=disclaimer()+`
  <div class="kpis">
    <div class="kpi"><div class="l">전체 유효 리뷰</div><div class="v">${num(o.total_valid)}</div><div class="d">수집 ${num(o.total_raw)} · 스팸 ${o.spam}·중복 ${o.dup} 제외</div></div>
    <div class="kpi accent"><div class="l">🔐 인증 관련 리뷰</div><div class="v">${num(o.llm_auth)}</div><div class="d">판단 애매(검토 필요) ${o.auth_uncertain}건 별도</div></div>
    <div class="kpi"><div class="l">전체 대비 인증 비중</div><div class="v">${o.auth_ratio_analyzed}<small>%</small></div><div class="d">인증 ${num(o.llm_auth)} ÷ 전체 ${num(o.llm_analyzed)}건</div></div>
    <div class="kpi"><div class="l">최근 30일 인증 리뷰</div><div class="v">${num(o.auth_30d)}</div><div class="d">${DATA.meta.base_period[1]} 기준</div></div>
    <div class="kpi"><div class="l">거래·가입 막힌 사례</div><div class="v">${num(a.transaction_blocked)}</div><div class="d">리뷰에 거래 차단 언급</div></div>
    <div class="kpi"><div class="l">발견한 문제 그룹</div><div class="v">${num(o.cluster_count)}</div><div class="d">비슷한 인증 불편 묶음</div></div>
  </div>
  <div class="grid g2">
    <div class="card"><div class="row-between"><div><h3>리뷰 발생 추이</h3><div class="cap" id="trCap"></div></div>
      <div class="seg" id="trSeg"><button data-g="day" class="active">일별</button><button data-g="week">주별</button><button data-g="month">월별</button></div></div>
      <div class="tr-period">
        <span class="mini" style="font-weight:700">조회 기간</span>
        <input type="date" id="trFrom" value="${DATA.meta.base_period[0]}" min="${DATA.meta.base_period[0]}" max="${DATA.meta.base_period[1]}">
        <span class="mini">~</span>
        <input type="date" id="trTo" value="${DATA.meta.base_period[1]}" min="${DATA.meta.base_period[0]}" max="${DATA.meta.base_period[1]}">
        <div class="seg sm" id="trPreset"><button data-p="all" class="active">전체</button><button data-p="90">최근 90일</button><button data-p="30">최근 30일</button></div>
      </div>
      <div class="chart" id="chTrend"></div></div>
    <div class="card"><h3>서비스 영역별 리뷰 분포</h3><div class="cap">키워드 1차 분류 · 전체 유효 ${num(o.total_valid)}건 · 다중태그 중 대표영역 기준</div><div class="chart" id="chCat"></div></div>
  </div>
  <div class="grid g3" style="margin-top:16px">
    <div class="card"><h3>별점 분포</h3><div class="cap">플랫폼별 · 유효 ${num(o.total_valid)}건</div><div class="chart sm" id="chRating"></div></div>
    <div class="card"><h3>플랫폼별 리뷰</h3><div class="cap">수집 표본 기준</div><div class="chart sm" id="chPlat"></div></div>
    <div class="card"><h3>인증 VOC 심각도 분포</h3><div class="cap">전수 인증 ${num(o.llm_auth)}건 · 금융이용 영향 기준</div><div class="chart sm" id="chSev"></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>v1.0 → v2.0 분석 비교</h3><div class="cap">v1=인증후보+표본 202건만 LLM / v2=전수 ${num(o.total_valid)}건 LLM</div>
      <div id="v1v2"></div></div>
    <div class="card"><h3>플랫폼 기간겹침 비교</h3><div class="cap">양 플랫폼 공통 수집구간 ${DATA.meta.overlap_period[0]}~${DATA.meta.overlap_period[1]} 기준(수집범위 차이 보정)</div>
      <div id="overlap"></div></div>
  </div>`;
  drawTrend('day');
  $$('#trSeg button').forEach(b=>b.onclick=()=>{$$('#trSeg button').forEach(x=>x.classList.remove('active'));b.classList.add('active');drawTrend(b.dataset.g);});
  // 조회 기간 선택 (표시 구간 필터 — 수집 데이터·집계 로직 불변)
  const redrawPeriod=()=>drawTrend(TR_G);
  $('#trFrom').onchange=()=>{$$('#trPreset button').forEach(x=>x.classList.remove('active'));redrawPeriod();};
  $('#trTo').onchange=()=>{$$('#trPreset button').forEach(x=>x.classList.remove('active'));redrawPeriod();};
  $$('#trPreset button').forEach(b=>b.onclick=()=>{
    $$('#trPreset button').forEach(x=>x.classList.remove('active'));b.classList.add('active');
    const p=b.dataset.p, end=DATA.meta.base_period[1];
    if(p==='all'){$('#trFrom').value=DATA.meta.base_period[0];$('#trTo').value=end;}
    else{const d=new Date(end);d.setDate(d.getDate()-(+p-1));$('#trFrom').value=d.toISOString().slice(0,10);$('#trTo').value=end;}
    redrawPeriod();});
  // 카테고리
  const cat=o.category_distribution;
  mkChart('chCat',{grid:{...baseGrid,left:92},xAxis:{type:'value',...AX},yAxis:{type:'category',inverse:true,data:cat.map(d=>d.category),...AX},
    tooltip:{trigger:'axis'},series:[{type:'bar',data:cat.map(d=>d.count),itemStyle:{color:'#FEE500',borderRadius:[0,4,4,0]},label:{show:true,position:'right',color:'#6B7075',fontSize:11}}]});
  // 별점 stacked by platform
  const plats=[...new Set(o.rating_distribution.map(d=>d.platform))];
  const ratings=[1,2,3,4,5];
  mkChart('chRating',{grid:{left:40,right:14,top:16,bottom:54},legend:{bottom:0,textStyle:{fontSize:10},itemHeight:8,itemWidth:12},tooltip:{trigger:'axis'},
    xAxis:{type:'category',data:ratings.map(r=>r+'점'),...AX,axisLabel:{...AX.axisLabel,margin:10}},yAxis:{type:'value',...AX},
    series:plats.map((p,i)=>({name:p,type:'bar',stack:'r',data:ratings.map(r=>{const f=o.rating_distribution.find(d=>d.rating===r&&d.platform===p);return f?f.count:0}),itemStyle:{color:i?'#111':'#FEE500'}}))});
  // 플랫폼
  const bp=Object.entries(o.by_platform);
  mkChart('chPlat',{tooltip:{trigger:'item'},series:[{type:'pie',radius:['45%','72%'],data:bp.map(([k,v],i)=>({name:k,value:v,itemStyle:{color:i?'#111':'#FEE500'}})),label:{formatter:'{b}\n{c}건',fontSize:11}}]});
  // 심각도
  const sd=o.severity_distribution;
  mkChart('chSev',{tooltip:{trigger:'item'},series:[{type:'pie',roseType:'radius',radius:['30%','72%'],data:SEV_ORDER.filter(s=>sd[s]).map(s=>({name:sevName(s),value:sd[s],itemStyle:{color:SEV_COLOR[s]}})),label:{formatter:'{b} {c}',fontSize:11}}]});
  // v1 vs v2 비교
  const c2=DATA.v1_vs_v2||{}; const kv=c2.keyword_vs_full_llm||{}; const vv=c2.v1_vs_v2||{};
  $('#v1v2').innerHTML=`
    <div class="kv"><span class="k">v1 확정 인증</span>${vv.v1_auth_confirmed||'—'}건 (표본 202건 분석)</div>
    <div class="kv"><span class="k">v2 인증(yes)</span><b>${vv.v2_auth_yes||'—'}건</b> (전수 ${num(o.total_valid)}건 분석)</div>
    <div class="kv"><span class="k">검토 필요(uncertain)</span>${o.auth_uncertain}건 신설</div>
    <div class="kv"><span class="k">미분석 영역 신규발견</span>${vv.newly_found_in_unanalyzed||0}건 (${Object.keys(vv.newly_found_subtypes||{}).join(', ')||'—'})</div>
    <div class="kv"><span class="k">키워드 vs 전수-LLM</span>P ${kv.precision!=null?(kv.precision*100).toFixed(0):'—'}% / R ${kv.recall!=null?(kv.recall*100).toFixed(0):'—'}% / F1 ${kv.f1!=null?kv.f1.toFixed(2):'—'}</div>
    <div class="mini" style="margin-top:6px">※ 표본기반 리콜(v1 추정 93%)보다 전수 리콜이 ${kv.recall!=null?(kv.recall*100).toFixed(0):'—'}%로 낮게 확인 — 키워드가 전수에서 인증 ${kv.confusion?kv.confusion.fn:'—'}건 누락.</div>`;
  // 플랫폼 겹침
  const ov=DATA.platform_overlap||{};
  $('#overlap').innerHTML=Object.entries(ov).map(([k,v])=>`
    <div class="kv"><span class="k">${k}</span>리뷰 ${num(v.reviews)} · 인증 ${v.auth_yes}건(${v.auth_ratio}%) · 평균 ★${v.avg_rating}</div>`).join('')+
    `<div class="mini" style="margin-top:6px">※ 동일 구간 비교. 전 구간은 App Store 500건 상한으로 6~8월 미수집 → 단순 건수 비교 주의.</div>`;
}
let TR_G='day';
function drawTrend(g){
  TR_G=g;
  let dt=DATA.overview.daily_trend;
  const tf=$('#trFrom'), tt=$('#trTo');
  const from=tf&&tf.value, to=tt&&tt.value;
  if(from) dt=dt.filter(d=>d.date>=from);
  if(to) dt=dt.filter(d=>d.date<=to);
  let labels=[],tot=[],auth=[],capRange='';
  if(g==='day'){
    labels=dt.map(d=>d.date.slice(5)); tot=dt.map(d=>d.total); auth=dt.map(d=>d.auth);
    capRange=`${(dt[0]||{}).date||''} ~ ${(dt[dt.length-1]||{}).date||''}`;
  }else{
    const m={};
    dt.forEach(d=>{const k=g==='week'?isoWeek(d.date):d.date.slice(0,7);
      (m[k]=m[k]||{t:0,a:0,first:d.date}); m[k].t+=d.total; m[k].a+=d.auth; if(d.date<m[k].first)m[k].first=d.date;});
    const keys=Object.keys(m).sort();
    labels=keys.map(k=>g==='week'?monthWeekLabel(m[k].first):monthLabel(k));
    tot=keys.map(k=>m[k].t); auth=keys.map(k=>m[k].a);
    capRange=`${labels[0]||''} ~ ${labels[labels.length-1]||''}`;
  }
  $('#trCap').textContent=`전체 리뷰 vs 인증 VOC(전수 분석) · ${g==='day'?'일별':g==='week'?'주별':'월별'} · ${capRange}`;
  const ch=getChart('chTrend'); if(!ch)return;
  const rot=g==='day'?45:(g==='week'?40:0);
  const botGap=g==='month'?56:92;   // 라벨↔범례 겹침 방지 여백
  ch.setOption({grid:{left:46,right:20,top:22,bottom:botGap},
    legend:{bottom:0,textStyle:{fontSize:11},itemHeight:8,itemWidth:14},tooltip:{trigger:'axis'},
    xAxis:{type:'category',data:labels,...AX,axisLabel:{...AX.axisLabel,hideOverlap:true,margin:10,rotate:rot,interval:g==='day'?'auto':0}},
    yAxis:{type:'value',...AX},
    series:[{name:'전체 리뷰',type:'line',smooth:true,data:tot,showSymbol:false,lineStyle:{color:'#C9CDD2'},areaStyle:{color:'rgba(201,205,210,.18)'}},
      {name:'인증 VOC(전수)',type:'line',smooth:true,data:auth,showSymbol:false,lineStyle:{color:'#E6A700',width:2.5},areaStyle:{color:'rgba(254,229,0,.22)'}}]},true);
}
function isoWeek(ds){const d=new Date(ds);const o=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const dn=o.getUTCDay()||7;o.setUTCDate(o.getUTCDate()+4-dn);const ys=new Date(Date.UTC(o.getUTCFullYear(),0,1));const wn=Math.ceil(((o-ys)/86400000+1)/7);return o.getUTCFullYear()+'-W'+String(wn).padStart(2,'0');}
// "2026-11-24" → "11월 4주차" (월 내 주차)
function monthWeekLabel(ds){const d=new Date(ds);const m=d.getMonth()+1;const w=Math.ceil(d.getDate()/7);return `${m}월 ${w}주차`;}
// "2026-06" → "6월"
function monthLabel(ym){return `${+ym.slice(5,7)}월`;}

/* ================= AUTH VOC ================= */
function renderAuth(){
  const au=DATA.auth, agg=au.aggregates;
  const c=$('#content');
  c.innerHTML=disclaimer()+`
  <div class="kpis">
    <div class="kpi"><div class="l">인증 VOC 총계</div><div class="v">${num(agg.total_auth)}</div><div class="d">LLM 확정</div></div>
    <div class="kpi"><div class="l">거래 차단 명시</div><div class="v">${num(agg.transaction_blocked)}</div></div>
    <div class="kpi"><div class="l">재시도 언급</div><div class="v">${num(agg.retry)}</div></div>
    <div class="kpi"><div class="l">고객센터 문의</div><div class="v">${num(agg.support_contacted)}</div></div>
    <div class="kpi"><div class="l">이용중단 언급</div><div class="v">${num(agg.abandonment)}</div></div>
    <div class="kpi"><div class="l">개발자 답변</div><div class="v">${num(agg.developer_reply)}</div><div class="d">원인확인 ${agg.root_cause_confirmed}건</div></div>
  </div>
  <div class="grid g2">
    <div class="card"><div class="row-between"><div><h3>인증 세부 유형별 발생 건수</h3><div class="cap">LLM 2차 분류 · 막대 클릭 시 해당 리뷰 목록</div></div>
      <div class="seg" id="subSeg"><button data-k="total" class="active">전체</button><button data-k="d90">최근90일</button><button data-k="d30">최근30일</button></div></div>
      <div class="chart lg" id="chSub"></div></div>
    <div class="card"><h3>고객 여정 단계별 문제</h3><div class="cap">인증 VOC ${num(agg.total_auth)}건</div><div class="chart" id="chJourney"></div>
      <h3 style="margin-top:20px">오류 코드별 집계</h3><div class="cap">본문에 명시된 오류코드만</div><div id="errList"></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>🧭 집중 분석 3대 그룹 — 작성일순 전체 열람</h3>
      <div class="cap">고객 언급·확인된 사실·미확인 원인·추가 조사를 구분. 카드 클릭 시 작성일순 전체 리뷰</div>
      <div id="focusCards"></div></div>
    <div class="card"><h3>⚠️ 검토 필요 그룹 (uncertain ${num(agg.uncertain)}건)</h3>
      <div class="cap">인증 관련 여부를 단정하기 어려운 리뷰 — 사람 검토 대상. 클릭 시 원문</div>
      <div class="tbl-wrap" style="max-height:360px"><table id="uncTbl"></table></div></div>
  </div>`;
  drawSub('total');
  $$('#subSeg button').forEach(b=>b.onclick=()=>{$$('#subSeg button').forEach(x=>x.classList.remove('active'));b.classList.add('active');drawSub(b.dataset.k);});
  const j=au.journey_stages;
  mkChart('chJourney',{grid:{...baseGrid,left:92},tooltip:{trigger:'axis'},xAxis:{type:'value',...AX},
    yAxis:{type:'category',inverse:true,data:j.map(d=>d.stage),...AX},
    series:[{type:'bar',data:j.map(d=>d.count),itemStyle:{color:'#111',borderRadius:[0,4,4,0]},label:{show:true,position:'right',color:'#6B7075',fontSize:11}}]});
  const el=au.error_codes;
  $('#errList').innerHTML=el.length?el.map(e=>`<div class="kv"><span class="k"><code>${esc(e.code)}</code></span><span><b>${e.count}건</b></span></div>`).join(''):'<div class="empty" style="padding:20px"><div class="mini">본문에 명시된 오류코드 없음</div></div>';
  // 집중 3대 그룹 카드
  const fg=DATA.focus_groups||[];
  $('#focusCards').innerHTML=fg.map(g=>`<div class="pcard" style="margin-bottom:10px" data-fk="${g.key}">
    <div class="cid">${g.cluster_id} · 작성일순 ${g.review_count}건</div><h4 style="font-size:15px">${esc(g.name)}</h4>
    <div class="stats"><span>확인된 사실 <b>${(g.confirmed_facts||[]).length}</b></span><span>미확인 원인 <b>${(g.unconfirmed_causes||[]).length}</b></span><span>추가조사 <b>${(g.additional_investigation||[]).length}</b></span></div></div>`).join('');
  $$('#focusCards .pcard').forEach(el=>el.onclick=()=>openFocus(el.dataset.fk));
  // 검토 필요 테이블
  const unc=DATA.auth.uncertain_reviews||[];
  $('#uncTbl').innerHTML=`<thead><tr><th>작성일</th><th>플랫폼</th><th>추정유형</th><th>리뷰</th></tr></thead><tbody>${
    unc.map(r=>`<tr style="cursor:pointer" data-id="${r.review_id}"><td class="mini">${r.date||'—'}</td><td><span class="badge tag">${r.platform}</span></td>
    <td>${r.auth_subtype?`<span class="badge tag auth">${esc(r.auth_subtype)}</span>`:'—'}</td>
    <td>${esc((r.content||'').slice(0,54))}…</td></tr>`).join('')}</tbody>`;
  $$('#uncTbl tbody tr').forEach(tr=>tr.onclick=()=>openReview(tr.dataset.id));
}
function openFocus(fk){
  const g=(DATA.focus_groups||[]).find(x=>x.key===fk); if(!g)return;
  const body=`
    <div class="sec"><span class="badge tag">${g.cluster_id}</span> <span class="mini">관련 ${g.review_count}건 · 작성일순</span>
      <p style="margin:8px 0 0;font-size:13.5px">${esc(g.definition)}</p></div>
    <div class="sec"><div class="lbl">✅ 고객이 실제로 언급한 사실</div>${(g.confirmed_facts||[]).map(f=>`<div class="fact">${esc(f)}</div>`).join('')||'<div class="mini">—</div>'}</div>
    <div class="sec"><div class="lbl">❓ 미확인 원인 (고객 주장, 사실 아님)</div>${(g.unconfirmed_causes||[]).map(f=>`<div class="hypo">${esc(f)}</div>`).join('')||'<div class="mini">—</div>'}</div>
    <div class="sec"><div class="lbl">🔎 추가 조사 필요</div>${(g.additional_investigation||[]).map(f=>`<div class="hypo">${esc(f)}</div>`).join('')||'<div class="mini">—</div>'}</div>
    <div class="sec"><div class="lbl">📅 작성일순 전체 리뷰 (${g.reviews_by_date.length}건)</div>${g.reviews_by_date.map(r=>reviewQuote(r,false)).join('')}</div>`;
  openDrawer(g.name, `${g.cluster_id} · 작성일순 전체 열람`, body);
}
function drawSub(k){
  const subs=DATA.auth.subtypes.slice().sort((a,b)=>b[k]-a[k]).filter(s=>s[k]>0);
  const c=getChart('chSub'); if(!c)return;
  const opt={grid:{...baseGrid,left:92},tooltip:{trigger:'axis',formatter:p=>{const s=subs[p[0].dataIndex];return `${s.subtype}<br>${k==='total'?'전체':k==='d90'?'90일':'30일'}: <b>${s[k]}건</b><br>S1 ${s.severity.S1||0}/S2 ${s.severity.S2||0}/S3 ${s.severity.S3||0}/S4 ${s.severity.S4||0}`;}},
    xAxis:{type:'value',...AX},yAxis:{type:'category',inverse:true,data:subs.map(s=>s.subtype),...AX},
    series: k==='total'
      ? SEV_ORDER.map(sv=>({name:sevName(sv),type:'bar',stack:'s',data:subs.map(s=>s.severity[sv]||0),itemStyle:{color:SEV_COLOR[sv]}}))
      : [{type:'bar',data:subs.map(s=>s[k]),itemStyle:{color:'#E6A700',borderRadius:[0,4,4,0]},label:{show:true,position:'right',fontSize:11,color:'#6B7075'}}]};
  c.setOption(opt,true);
  c.off('click');
  c.on('click',p=>{const s=subs[p.dataIndex];if(s)openReviewList(r=>r.auth_subtype===s.subtype,`인증 세부유형: ${s.subtype}`);});
}

/* ================= PROBLEM DISCOVERY ================= */
function renderDiscovery(){
  const cl=DATA.clusters.clusters;
  const c=$('#content');
  c.innerHTML=disclaimer()+`<div class="row-between"><div class="mini">우선순위 점수 내림차순 · 카드 클릭 시 원본 리뷰·근거·가설 상세</div>
    <div class="mini">문제 그룹 ${cl.length}개 · 인증 VOC ${DATA.auth.aggregates.total_auth}건</div></div>
    <div class="pcards" id="pcards"></div>`;
  $('#pcards').innerHTML=cl.map((p,i)=>{
    const sev=p.severity_dist, topSev=SEV_ORDER.find(s=>sev[s])||'Unknown';
    return `<div class="pcard" data-i="${i}"><div class="rank">#${i+1}</div>
      <div class="cid">${p.cluster_id} · ${sevBadge(topSev)}</div>
      <h4>${esc(p.name)}</h4>
      <div class="def">${esc(p.definition)}</div>
      <div class="stats">
        <span>관련 리뷰 <b>${p.review_count}</b></span>
        <span>최근30일 <b>${p.cnt_30d}</b></span>
        <span>최근 발생 <b>${p.last_seen||'—'}</b></span>
        <span>거래차단 <b>${p.transaction_blocked}</b></span>
      </div>
      <div class="pscore"><span class="mini">우선순위</span><div class="bar"><i style="width:${p.priority_score}%"></i></div><span class="n">${p.priority_score}</span></div>
    </div>`;}).join('');
  $$('#pcards .pcard').forEach(el=>el.onclick=()=>openCluster(+el.dataset.i));
}
function openCluster(i){
  const p=DATA.clusters.clusters[i];
  const members=DATA.explorer.filter(r=>p.review_ids.includes(r.review_id))
    .sort((a,b)=>(a.date||'')<(b.date||'')?-1:1);
  const rep=p.rep_review_id;
  const sevChips=SEV_ORDER.filter(s=>p.severity_dist[s]).map(s=>`${sevBadge(s)}<span class="mini">${p.severity_dist[s]}</span>`).join(' ');
  const body=`
    <div class="sec"><span class="badge tag">${p.cluster_id}</span> <span class="mini">우선순위 ${p.priority_score} · A빈도 ${p.scores.A_frequency} / B영향 ${p.scores.B_impact} / C최근성 ${p.scores.C_recency} / E근거 ${p.scores.E_evidence}</span></div>
    <div class="sec"><div class="lbl">문제 정의</div><p style="margin:0;font-size:13.5px">${esc(p.definition)}</p></div>
    <div class="sec"><div class="lbl">고객이 하려던 행동</div><p style="margin:0;font-size:13.5px">${esc(p.customer_goal||'—')}</p></div>
    <div class="grid g2">
      <div><div class="kv"><span class="k">관련 리뷰</span><b>${p.review_count}건</b></div>
        <div class="kv"><span class="k">최초 / 최근</span>${p.first_seen} ~ ${p.last_seen}</div>
        <div class="kv"><span class="k">최근 30 / 90일</span>${p.cnt_30d} / ${p.cnt_90d}건</div>
        <div class="kv"><span class="k">관측 지속</span>${p.span_days}일 · ${p.distinct_days}개 날짜</div></div>
      <div><div class="kv"><span class="k">심각도 분포</span><span>${sevChips}</span></div>
        <div class="kv"><span class="k">거래차단 / 이탈</span>${p.transaction_blocked} / ${p.abandonment}건</div>
        <div class="kv"><span class="k">고객센터 / 재시도</span>${p.support_contacted} / ${p.retry}건</div>
        <div class="kv"><span class="k">오류코드</span>${p.error_codes.length?p.error_codes.map(e=>`<code>${esc(e)}</code>`).join(' '):'—'}</div>
        <div class="kv"><span class="k">플랫폼</span>${Object.entries(p.platforms).map(([k,v])=>`${k} ${v}`).join(' · ')}</div></div>
    </div>
    <div class="sec"><div class="lbl">✅ 고객이 실제로 언급한 사실 (리뷰 근거)</div>${(p.confirmed_facts||[]).map(f=>`<div class="fact">${esc(f)}</div>`).join('')||'<div class="mini">—</div>'}</div>
    <div class="sec"><div class="lbl">❓ 미확인 원인 (고객 주장, 사실 아님)</div>${(p.unconfirmed_causes||p.hypotheses||[]).map(h=>`<div class="hypo">${esc(h)}</div>`).join('')||'<div class="mini">—</div>'}</div>
    <div class="sec"><div class="lbl">🔎 추가 조사 필요</div>${(p.additional_investigation||[]).map(h=>`<div class="hypo">${esc(h)}</div>`).join('')||'<div class="mini">—</div>'}</div>
    ${p.differences&&p.differences.length?`<div class="sec"><div class="lbl">⚠️ 그룹 내 차이점</div>${p.differences.map(d=>`<div class="hypo">${esc(d)}</div>`).join('')}</div>`:''}
    <div class="sec"><div class="lbl">원본 리뷰 (${members.length}건) — 개인정보 제거</div>${members.map(r=>reviewQuote(r,r.review_id===rep)).join('')}</div>`;
  openDrawer(`${p.name}`,`${p.cluster_id} · 관련 리뷰 ${p.review_count}건`,body);
}
function reviewQuote(r,isRep){
  return `<div class="quote">
    <div class="qmeta">${isRep?'<span class="badge tag" style="background:#111;color:#fff">대표</span>':''}
      <span class="badge tag">${r.platform}</span><span>${r.date||'—'}</span><span>★${r.rating||'—'}</span>
      ${r.app_version?`<span>v${esc(r.app_version)}</span>`:''}${sevBadge(r.severity)}
      ${r.auth_subtype?`<span class="badge tag auth">${esc(r.auth_subtype)}</span>`:''}
      ${r.transaction_blocked?'<span class="badge tag blocked">거래차단</span>':''}
      ${r.root_cause_status?`<span class="mini">원인 ${esc(r.root_cause_status)}</span>`:''}</div>
    <div class="qtext">${esc(r.content)}</div>
    ${r.evidence_excerpt?`<div class="mini" style="margin-top:6px">근거: "${esc(r.evidence_excerpt)}"</div>`:''}
    ${r.developer_reply?`<div class="qreply"><b>개발자 답변</b> ${esc(r.developer_reply)}</div>`:''}
    ${r.source_url?`<div class="mini" style="margin-top:6px"><a href="${esc(r.source_url)}" target="_blank" rel="noopener">출처 ↗</a> · ${esc(r.review_id)}</div>`:''}</div>`;
}

/* ================= PRIORITY MATRIX ================= */
const MAT_KEYS=[['A_frequency','발생 빈도'],['B_impact','고객 영향도'],['C_recency','최근 발생 및 지속성'],['E_evidence','근거 신뢰도']];
const MAT_DEFW={A_frequency:30,B_impact:35,C_recency:20,E_evidence:15};
function renderMatrix(){
  const c=$('#content');
  c.innerHTML=disclaimer()+`
  <div class="card"><div class="row-between" style="align-items:flex-start"><div><h3>개선 우선순위 매트릭스</h3>
    <div class="cap">가로축 = 발생 건수 · 세로축 = 고객 영향도 · 원 크기 = 최근 30일 발생 · 원 색 = 심각도. 아래 가중치를 바꾸면 순위표가 함께 바뀝니다.</div></div>
    <div class="sev-legend" id="sevLegend"></div></div>
    <div class="weights" id="weights"></div>
    <div style="display:flex;justify-content:flex-end;margin:-2px 0 10px"><button class="btn ghost" id="wReset">기본 가중치로 초기화</button></div>
    <div class="chart lg" id="chMatrix"></div>
    <div class="mini" style="margin-top:8px">※ 정량 우선순위는 참고 지표입니다. <b>최종 기획 주제 선정은 별개</b>로, 원본 리뷰·근거·내부 정책을 함께 검토해 결정합니다.</div>
  </div>
  <div class="card" style="margin-top:16px"><h3>개선 우선순위 순위표</h3>
    <div class="cap">가중치 변경 시 자동 갱신 · 행 클릭 시 상세. 기획 개선 가능성·규제 검토는 내부 정책 미확인으로 자동 점수화하지 않음.</div>
    <div class="tbl-wrap"><table id="matTbl"></table></div></div>
  <div class="card" style="margin-top:16px"><h3>평가 기준 · 가중치 안내</h3>
    <div id="critGuide"></div>
    <details style="margin-top:10px"><summary class="mini" style="cursor:pointer;font-weight:700">세부 산정 공식 보기</summary><div id="methodology" style="margin-top:8px"></div></details>
  </div>`;
  $('#sevLegend').innerHTML=`<span class="sev-dot" style="font-weight:700;color:var(--ink-3)">심각도</span>`+SEV_ORDER.map(s=>`<span class="sev-dot"><i style="background:${SEV_COLOR[s]}"></i>${sevName(s)}</span>`).join('');
  const CRIT=[['발생 빈도','같은 불편이 얼마나 자주·여러 날에 걸쳐 나왔는지','30%'],
    ['고객 영향도','자금·거래가 막히는 등 실제 피해가 큰지(심각도 가중)','35%'],
    ['최근 발생 및 지속성','최근에도 계속 나오고 오래 지속되는 문제인지','20%'],
    ['근거 신뢰도','서로 다른 리뷰·오류코드·개발자 답변 등 근거가 탄탄한지','15%']];
  $('#critGuide').innerHTML=CRIT.map(([k,d,w])=>`<div class="kv"><span class="k">${k} <b>(${w})</b></span>${d}</div>`).join('')+
    `<div class="mini" style="margin-top:8px">기본 가중치는 <b>실제 피해(영향도)</b>와 <b>반복성(빈도)</b>을 가장 높게 둔 설정입니다. 보는 관점에 따라 슬라이더로 조정해 보세요.</div>`;
  const M=(DATA.clusters&&DATA.clusters.methodology)||{};
  const ML={normalization:'정규화 방식',A_frequency:'발생 빈도',B_impact:'고객 영향도',C_recency:'최근 발생·지속성',E_evidence:'근거 신뢰도',priority_score:'종합 점수',D_feasibility:'기획 개선 가능성',caveat:'유의'};
  $('#methodology').innerHTML=Object.entries(M).map(([k,v])=>`<div class="kv"><span class="k">${esc(ML[k]||k)}</span><code style="white-space:normal">${esc(v)}</code></div>`).join('');
  $('#weights').innerHTML=MAT_KEYS.map(([k,l])=>`<div class="w"><label>${l} <span class="wv" id="wv_${k}">${MAT_DEFW[k]}%</span></label>
    <input type="range" min="0" max="100" value="${MAT_DEFW[k]}" data-k="${k}"></div>`).join('');
  const recompute=()=>{
    const raw={};$$('#weights input').forEach(i=>raw[i.dataset.k]=+i.value);
    const sum=Object.values(raw).reduce((a,b)=>a+b,0)||1;
    const w={};Object.keys(raw).forEach(k=>{w[k]=raw[k]/sum;$('#wv_'+k).textContent=Math.round(raw[k]/sum*100)+'%';});
    const rows=DATA.clusters.clusters.map(p=>({p,score:MAT_KEYS.reduce((a,[k])=>a+p.scores[k]*w[k],0)})).sort((a,b)=>b.score-a.score);
    drawMatrix(rows);
    $('#matTbl').innerHTML=`<thead><tr><th>#</th><th>고객 불편 유형</th><th>건수</th><th>30일</th><th>빈도</th><th>영향</th><th>최근</th><th>근거</th><th>종합</th></tr></thead><tbody>${
      rows.map((r,i)=>`<tr style="cursor:pointer" data-cid="${r.p.cluster_id}"><td><b>${i+1}</b></td><td><b>${esc(r.p.name)}</b></td>
      <td>${r.p.review_count}</td><td>${r.p.cnt_30d}</td><td>${r.p.scores.A_frequency}</td><td>${r.p.scores.B_impact}</td>
      <td>${r.p.scores.C_recency}</td><td>${r.p.scores.E_evidence}</td><td><b>${r.score.toFixed(1)}</b></td></tr>`).join('')}</tbody>`;
    $$('#matTbl tbody tr').forEach(tr=>tr.onclick=()=>openCluster(DATA.clusters.clusters.findIndex(x=>x.cluster_id===tr.dataset.cid)));
  };
  $$('#weights input').forEach(i=>i.oninput=recompute);
  $('#wReset').onclick=()=>{$$('#weights input').forEach(i=>i.value=MAT_DEFW[i.dataset.k]);recompute();};
  recompute();
}
function drawMatrix(rows){
  const c=getChart('chMatrix'); if(!c)return;
  const maxN=Math.max(...rows.map(r=>r.p.cnt_30d),1);
  const short=n=>n&&n.length>12?n.slice(0,12)+'…':n;
  c.setOption({grid:{left:66,right:124,top:18,bottom:54},
    tooltip:{formatter:o=>{const p=o.data.p;return `<b>${p.name}</b><br>발생 건수 ${p.review_count}건 · 고객 영향도 ${p.scores.B_impact}<br>최근 30일 ${p.cnt_30d}건 · 우선순위 ${(o.data.value[2]||0).toFixed(1)}`;}},
    xAxis:{name:'발생 건수 →',nameLocation:'middle',nameGap:32,nameTextStyle:{color:'#1A1C1E',fontSize:12.5,fontWeight:700},type:'value',...AX,axisLabel:{...AX.axisLabel,color:'#44474B'}},
    yAxis:{name:'고객 영향도 →',nameLocation:'middle',nameGap:40,nameTextStyle:{color:'#1A1C1E',fontSize:12.5,fontWeight:700},type:'value',min:0,max:100,...AX,axisLabel:{...AX.axisLabel,color:'#44474B'}},
    series:[{type:'scatter',symbolSize:d=>15+((d[3]||0)/maxN)*42,
      data:rows.map(r=>{const sv=SEV_ORDER.find(s=>r.p.severity_dist[s])||'Unknown';return {value:[r.p.review_count,r.p.scores.B_impact,r.score,r.p.cnt_30d],p:r.p,itemStyle:{color:SEV_COLOR[sv],opacity:.85,borderColor:'#fff',borderWidth:1.5}};}),
      label:{show:true,formatter:o=>short(o.data.p.name),position:'right',fontSize:11,color:'#1A1C1E',fontWeight:600,distance:6},
      labelLayout:{hideOverlap:true,moveOverlap:'shiftY'},emphasis:{focus:'self',label:{fontWeight:800}}}]},true);
  c.off('click');
  c.on('click',o=>{if(o.data&&o.data.p)openCluster(DATA.clusters.clusters.findIndex(x=>x.cluster_id===o.data.p.cluster_id));});
}

/* ================= VOC EXPLORER ================= */
let EXP_STATE={sortKey:'date',sortDir:-1};
function renderExplorer(){
  const rows=DATA.explorer;
  const cats=[...new Set(rows.map(r=>r.category))].filter(Boolean).sort();
  const subs=[...new Set(rows.map(r=>r.auth_subtype))].filter(Boolean).sort();
  const vers=[...new Set(rows.map(r=>r.app_version))].filter(Boolean).sort().reverse();
  const c=$('#content');
  const base=DATA.meta.base_period;
  c.innerHTML=disclaimer()+`
  <div class="card">
    <div class="row-between" style="margin-bottom:12px;align-items:flex-start;gap:14px">
      <div><h3 style="margin:0 0 2px">상세 조건으로 리뷰 검색</h3><div class="cap">조건을 고른 뒤 <b>검색하기</b>를 누르면 결과가 갱신됩니다</div></div>
      <div class="exp-period">
        <span class="mini" style="font-weight:700">수집기간</span>
        <input type="date" id="f_from" value="${base[0]}" min="${base[0]}" max="${base[1]}">
        <span class="mini">~</span>
        <input type="date" id="f_to" value="${base[1]}" min="${base[0]}" max="${base[1]}">
        <div class="seg sm" id="expPreset"><button data-p="all" class="active">전체</button><button data-p="90">최근 90일</button><button data-p="30">최근 30일</button></div>
      </div>
    </div>
    <div class="filters">
    <div><span class="ftag">검색어</span><input id="f_q" placeholder="리뷰 본문·요약 검색 (엔터)"></div>
    <div><span class="ftag">플랫폼</span><select id="f_plat"><option value="">전체</option><option>Google Play</option><option>App Store</option></select></div>
    <div><span class="ftag">별점</span><select id="f_rating"><option value="">전체</option>${[1,2,3,4,5].map(r=>`<option value="${r}">${r}점</option>`).join('')}</select></div>
    <div><span class="ftag">서비스 영역</span><select id="f_cat"><option value="">전체</option>${cats.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div>
    <div><span class="ftag">인증 세부 유형</span><select id="f_sub"><option value="">전체</option>${subs.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div>
    <div><span class="ftag">심각도</span><select id="f_sev"><option value="">전체</option>${SEV_ORDER.map(x=>`<option value="${x}">${sevName(x)}</option>`).join('')}</select></div>
    <div><span class="ftag">앱 버전</span><select id="f_ver"><option value="">전체</option>${vers.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div>
    <div><span class="ftag">분석 방법</span><select id="f_method"><option value="">전체</option><option value="llm">AI 분석</option><option value="keyword">키워드</option></select></div>
  </div>
  <div class="cond-area">
    <span class="cond-title">상세 검색 조건</span>
    <div class="cond-chips">
      <label class="chk-inline"><input type="checkbox" id="f_auth"><span>인증 관련 리뷰만</span></label>
      <label class="chk-inline"><input type="checkbox" id="f_block"><span>거래 차단 사례</span></label>
      <label class="chk-inline"><input type="checkbox" id="f_mrq"><span>수동 검토 필요</span></label>
      <label class="chk-inline"><input type="checkbox" id="f_reply"><span>개발자 답변 있음</span></label>
    </div>
  </div>
  <div class="row-between"><div class="mini" id="expCount"></div>
    <div style="display:flex;gap:8px">
      <button class="btn ghost" id="expReset">초기화</button>
      <button class="btn ghost" id="expCsv">검색 결과 내려받기(CSV)</button>
      <button class="btn" id="expSearch">검색하기</button>
    </div></div>
  <div class="tbl-wrap"><table id="expTbl"></table></div></div>`;
  // 검색은 '검색하기' 클릭 시에만 적용 (라이브 필터 제거)
  $('#expSearch').onclick=applyExp;
  $('#f_q').onkeydown=e=>{if(e.key==='Enter')applyExp();};
  $('#expReset').onclick=()=>{['f_q','f_plat','f_rating','f_cat','f_sub','f_sev','f_ver','f_method'].forEach(id=>$('#'+id).value='');
    $('#f_from').value=base[0];$('#f_to').value=base[1];$$('#expPreset button').forEach(x=>x.classList.remove('active'));$('#expPreset button[data-p="all"]').classList.add('active');
    ['f_auth','f_block','f_mrq','f_reply'].forEach(id=>$('#'+id).checked=false);applyExp();};
  $$('#expPreset button').forEach(b=>b.onclick=()=>{
    $$('#expPreset button').forEach(x=>x.classList.remove('active'));b.classList.add('active');
    const p=b.dataset.p,end=base[1];
    if(p==='all'){$('#f_from').value=base[0];$('#f_to').value=end;}
    else{const d=new Date(end);d.setDate(d.getDate()-(+p-1));$('#f_from').value=d.toISOString().slice(0,10);$('#f_to').value=end;}
    applyExp();});
  applyExp();
}
function expFiltered(){
  const g=id=>$('#'+id).value, ck=id=>$('#'+id).checked;
  const q=g('f_q').trim().toLowerCase();
  return DATA.explorer.filter(r=>{
    if(q&&!((r.content||'').toLowerCase().includes(q)||(r.problem_summary||'').toLowerCase().includes(q)))return false;
    if(g('f_plat')&&r.platform!==g('f_plat'))return false;
    if(g('f_rating')&&String(r.rating)!==g('f_rating'))return false;
    if(g('f_cat')&&r.category!==g('f_cat'))return false;
    if(g('f_sub')&&r.auth_subtype!==g('f_sub'))return false;
    if(g('f_sev')&&r.severity!==g('f_sev'))return false;
    if(g('f_ver')&&r.app_version!==g('f_ver'))return false;
    if(g('f_method')&&r.method!==g('f_method'))return false;
    if(g('f_from')&&(r.date||'')<g('f_from'))return false;
    if(g('f_to')&&(r.date||'')>g('f_to'))return false;
    if(ck('f_auth')&&!r.auth)return false;
    if(ck('f_block')&&!r.transaction_blocked)return false;
    if(ck('f_mrq')&&!r.manual_review_required)return false;
    if(ck('f_reply')&&!r.developer_reply)return false;
    return true;
  });
}
function applyExp(){
  let rows=expFiltered();
  const {sortKey,sortDir}=EXP_STATE;
  rows.sort((a,b)=>{let x=a[sortKey],y=b[sortKey];x=x==null?'':x;y=y==null?'':y;return (x>y?1:x<y?-1:0)*sortDir;});
  $('#expCount').innerHTML=`검색 결과 <b>${num(rows.length)}</b>건 / 전체 ${num(DATA.explorer.length)}건 · AI 분석 ${num(rows.filter(r=>r.method==='llm').length)}건`;
  const head=[['date','작성일'],['platform','플랫폼'],['rating','별점'],['category','서비스 영역'],['auth_subtype','인증 유형'],['severity','심각도'],['method','분석 방법'],['content','리뷰 요약']];
  $('#expTbl').innerHTML=`<thead><tr>${head.map(([k,l])=>`<th data-k="${k}">${l}${EXP_STATE.sortKey===k?(sortDir>0?' ▲':' ▼'):''}</th>`).join('')}</tr></thead>
    <tbody>${rows.slice(0,2000).map((r,i)=>{const ov=OVERRIDES[r.review_id];const cat=ov?.category||r.category;const sev=ov?.severity||r.severity;
      return `<tr style="cursor:pointer" data-id="${r.review_id}">
      <td class="mini">${r.date||'—'}</td><td><span class="badge tag">${r.platform}</span></td><td>★${r.rating||'—'}</td>
      <td>${esc(cat)}${ov?' <span class="mini">(수정)</span>':''}</td><td>${r.auth_subtype?`<span class="badge tag auth">${esc(r.auth_subtype)}</span>`:'—'}</td>
      <td>${sevBadge(sev)||'—'}</td><td><span class="badge tag ${r.method}">${r.method==='llm'?'AI':'키워드'}</span></td>
      <td>${esc((r.content||'').slice(0,70))}${(r.content||'').length>70?'…':''}</td></tr>`;}).join('')}</tbody>`;
  $('#expCount').innerHTML+=` <span class="mini">(전체 표시, 스크롤)</span>`;
  if(rows.length>2000)$('#expCount').innerHTML+=` <span class="mini">(상위 2000행)</span>`;
  $$('#expTbl thead th').forEach(th=>th.onclick=()=>{const k=th.dataset.k;EXP_STATE.sortDir=(EXP_STATE.sortKey===k?-EXP_STATE.sortDir:-1);EXP_STATE.sortKey=k;applyExp();});
  $$('#expTbl tbody tr').forEach(tr=>tr.onclick=()=>openReview(tr.dataset.id));
  $('#expCsv').onclick=()=>downloadCsv(rows);
  if(!rows.length)$('#expTbl').innerHTML=`<tbody><tr><td><div class="empty"><div class="big">🔍</div>조건에 맞는 리뷰가 없습니다</div></td></tr></tbody>`;
}
function openReviewList(pred,title){
  const rows=DATA.explorer.filter(pred).sort((a,b)=>SEV_ORDER.indexOf(a.severity)-SEV_ORDER.indexOf(b.severity));
  openDrawer(title,`${rows.length}건`,`<div class="sec">${rows.map(r=>reviewQuote(r,false)).join('')||'<div class="mini">—</div>'}</div>`);
}
function openReview(id){
  const r=DATA.explorer.find(x=>x.review_id===id); if(!r)return;
  const ov=OVERRIDES[id]||{};
  const body=`
    <div class="sec">${reviewQuote(r,false)}</div>
    <div class="sec"><div class="lbl">AI 분류 결과 <span class="badge tag ${r.method}">${r.method==='llm'?'AI 분석':'키워드'}</span></div>
      <div class="kv"><span class="k">서비스 영역</span>${esc(r.category)}</div>
      <div class="kv"><span class="k">인증 관련</span>${r.auth?'예':'아니오'}${r.auth_subtype?' · '+esc(r.auth_subtype):''}</div>
      <div class="kv"><span class="k">심각도</span>${sevBadge(r.severity)||'—'}</div>
      <div class="kv"><span class="k">여정 단계</span>${esc(r.journey_stage||'—')}</div>
      <div class="kv"><span class="k">문제 요약</span>${esc(r.problem_summary||'—')}</div>
      <div class="kv"><span class="k">원인 상태</span>${esc(r.root_cause_status||'—')}</div>
      <div class="kv"><span class="k">AI 확신도</span>${r.confidence!=null?Math.round(r.confidence*100)+'%':'—'} ${r.manual_review_required?'<span class="badge tag" style="background:#FDECEA;color:#B23A2E">수동검토 필요</span>':''}</div>
      <div class="kv"><span class="k">판단 근거</span>${r.evidence_excerpt?'"'+esc(r.evidence_excerpt)+'"':'—'}</div></div>
    <div class="sec"><div class="lbl">✏️ 수동 분류 수정 (로컬 저장)</div>
      <div class="filters" style="margin:0">
        <div><span class="ftag">서비스 영역</span><select id="ov_cat">${['','인증 및 보안','계좌 개설','송금 및 이체','예적금','대출','카드 및 결제','앱 UI/UX','앱 성능 및 오류','고객센터','혜택 및 이벤트','기타 금융 서비스','서비스 개선 요청','긍정적 평가','분류 불가'].map(x=>`<option ${((ov.category||r.category)===x)?'selected':''}>${x}</option>`).join('')}</select></div>
        <div><span class="ftag">심각도</span><select id="ov_sev"><option value=""></option>${SEV_ORDER.map(x=>`<option ${((ov.severity||r.severity)===x)?'selected':''}>${x}</option>`).join('')}</select></div>
      </div>
      <div style="margin-top:10px;display:flex;gap:8px"><button class="btn yellow" id="ovSave">수정 저장</button>
        ${OVERRIDES[id]?'<button class="btn ghost" id="ovClear">수정 취소</button>':''}</div>
      <div class="mini" style="margin-top:8px">※ 정적 데모 환경에서는 브라우저 localStorage에만 저장됩니다. 재분석 반영은 CLI <code>reclassify</code>에서.</div></div>`;
  openDrawer('리뷰 상세',`${r.platform} · ${r.date} · ${r.review_id}`,body);
  $('#ovSave').onclick=()=>{OVERRIDES[id]={category:$('#ov_cat').value,severity:$('#ov_sev').value,edited_at:new Date().toISOString()};localStorage.setItem('voc_overrides',JSON.stringify(OVERRIDES));closeDrawer();applyExp&&applyExp();};
  if($('#ovClear'))$('#ovClear').onclick=()=>{delete OVERRIDES[id];localStorage.setItem('voc_overrides',JSON.stringify(OVERRIDES));closeDrawer();applyExp&&applyExp();};
}

/* ================= DISCOVERY REPORT ================= */
/* ================= FINAL ANALYSIS ================= */
const AREAS12=["로그인 및 계정 복구","신분증 및 안면인증","반복적인 본인확인","인증서 및 모바일 신분증","보안 검사 및 이용 제한","고객정보 재확인","송금 및 결제","상품 및 혜택","UI·UX","앱 성능 및 시스템 오류","고객지원","기타"];
const SUBITEMS13=["로그인 패턴 분실","계좌 비밀번호 분실","인증 비밀번호 분실","인증정보 간 혼동","복수 인증정보 분실","반복적인 인증 및 재시도","신분증 인증 실패","타행 계좌 인증 오류","영상통화 인증 및 관련 불편","복구 절차 중단","복구 완료 이후 이용 불가","고객센터 문의 이후 미해결","기타 계정 접근 실패"];
const PROBLEMS9=["인증정보 혼동","인증정보 분실","반복 인증 요구","인증 시도 실패","복구 절차 중단","복구 완료 이후 이용 불가","준비사항 및 절차 안내 부족","고객지원 이후 미해결","기타"];
function renderFinal(){
  const F=DATA.final_analysis; const c=$('#content');
  if(!F||!F.account_recovery_strict){c.innerHTML='<div class="empty"><div class="big">—</div>final_analysis 데이터가 없습니다. python3 -m src.final_report 실행 후 갱신하세요.</div>';return;}
  const ar=F.account_recovery_strict;
  c.innerHTML=disclaimer()+`
  <div class="disclaimer" style="background:#EEF6FF;border-color:#BBD6F5;color:#2A5A8A">✔ 데이터 검증: 기간 통일 <b>${F.period[0]}~${F.period[1]}</b> · 유효 <b>${num(F.total_valid)}건</b>(중복0·누락0) · 5월 리뷰 33건 혼입(수집기 페이지 오버슈트) 제외로 1,490→1,457 확정</div>
  <div class="kpis">
    <div class="kpi"><div class="l">전체 불편 리뷰</div><div class="v">${num(F.discomfort_reviews)}</div><div class="d">${F.discomfort_ratio}% (표본 불만편향)</div></div>
    <div class="kpi"><div class="l">인증 접근 불편</div><div class="v">${num(F.auth_access_discomfort)}</div><div class="d">불편 중 ${(F.auth_access_discomfort/F.discomfort_reviews*100).toFixed(1)}% (${num(F.auth_access_discomfort)} ÷ 불편 ${num(F.discomfort_reviews)})</div></div>
    <div class="kpi accent"><div class="l">🔑 기존 고객 인증·금융서비스 접근 불편</div><div class="v">${num(ar.existing_account_recovery)}</div><div class="d">핵심 접근·복구 <b>${ar.core_19}</b> + 금융서비스 ${ar.core_other_14} · 인증접근의 ${ar.ratio_recovery_of_auth}%</div></div>
    <div class="kpi"><div class="l">접근 차단 / 복구 실패 관측</div><div class="v">${num(ar.access_blocked)}<small>/${ar.recovery_failed}</small></div><div class="d">관측 건수(실패율 아님)</div></div>
    <div class="kpi"><div class="l">최근 30 / 90일</div><div class="v">${num(ar.recent_30d)}<small>/${ar.recent_90d}</small></div><div class="d">기존 계정 복구</div></div>
    <div class="kpi"><div class="l">별도·검토</div><div class="v">${num((ar.buckets['목적 미상 인증 실패']||0)+(ar.buckets['신규 가입 실패']||0)+(ar.buckets['보안검사 차단']||0))}</div><div class="d">별도 집합 + 검토 ${ar.review_needed}</div></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>리뷰 불편 성격 (6버킷)</h3><div class="cap">별점 아닌 원문 기준 · 전체 ${num(F.total_valid)}건 · 규칙 하단 공개</div><div class="chart sm" id="chNature"></div></div>
    <div class="card"><h3>불편 세부 영역 (12, 다중분류)</h3><div class="cap">불편 ${num(F.discomfort_reviews)}건 · 영역 태그 총 ${F.total_area_tags}개 (리뷰수≠태그수) · 막대 클릭 시 리뷰</div><div class="chart" id="chArea"></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>🔑 기존 고객 접근 불편 — C.고객 불편 유형 (다중)</h3><div class="cap">엄격 ${ar.existing_account_recovery}건(핵심 ${ar.core_19}+금융 ${ar.core_other_14}) · 고객언급 ${ar.customer_stated}/추론 ${ar.with_inferred_cause} 분리 · 막대 클릭 시 대표 VOC</div><div class="chart" id="chProb"></div></div>
    <div class="card"><h3>계정 접근 bucket 분해 (엄격 분리)</h3><div class="cap">92 vs 94 검산: ${ar.reconcile_92_94.formula} · bucket·is_account_access 독립 축</div><div class="chart" id="chBucket"></div>
      <div style="margin-top:10px" class="mini"><b>A.목적</b> ${GOALS_TOP(ar.axis_goal)} · <b>B.수단</b> ${GOALS_TOP(ar.axis_method)}</div></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>⚖️ 있는 그대로의 결론 (기획 방향에 맞춰 왜곡 안 함)</h3>
    <div class="kv"><span class="k">핵심</span>기존 고객 인증·금융서비스 접근 불편은 <b>인증 접근 불편의 ${ar.ratio_recovery_of_auth}%</b>, <b>전체 불편의 ${ar.ratio_recovery_of_discomfort}%</b>. 엄격 적용 시 72→<b>${ar.existing_account_recovery}건</b>(핵심 ${ar.core_19}+금융 ${ar.core_other_14})으로 축소.</div>
    <div class="kv"><span class="k">함의</span>데이터는 '계정 복구가 전체 1순위'를 뒷받침하지 않음. 단 <b>복구 실패 관측 ${ar.recovery_failed}건·접근 차단 ${ar.access_blocked}건</b>(관측 건수이며 서비스 복구 실패율 아님), 세부는 복구 절차 중단·반복 인증 요구·인증 시도 실패가 핵심.</div>
    <div class="kv"><span class="k">기준 통일</span>인증 auth=yes는 기간필터 후 <b>103</b>(과거 106은 1,490 기준·폐기). 최종 단일 기준 = <b>인증 접근 불편 ${F.auth_access_discomfort}건</b>(is_account_access∩불편). problem_clusters_v1.csv는 v1.0(혼용 금지).</div>
    <div class="kv"><span class="k">별도 제공</span>목적 미상 인증 실패·보안검사 차단·신규 가입 → auth_access_other.csv · 수동검수 ${num(F.manual_review_count)}건 → manual_review_list.csv</div>
  </div>
  <div class="card" style="margin-top:16px"><h3>개선 주제 선정 근거</h3>
    <div class="cap">정량 점수가 아니라, 아래 3가지 기준으로 <b>기획자가 실제 데이터를 보고 판단</b>해 선정했습니다.</div>
    <div class="grid g3" style="gap:10px;margin:12px 0 14px">
      <div class="crit-card"><b>고객 영향</b><span>금융 서비스 이용(로그인·이체·자금 접근)에 미치는 영향</span></div>
      <div class="crit-card"><b>검증 가능성</b><span>실제 고객 VOC와 직접 테스트로 문제를 확인·재현할 수 있는지</span></div>
      <div class="crit-card"><b>개선 가능성</b><span>기존 금융 보안 정책을 유지하면서 기획으로 개선할 수 있는지</span></div>
    </div>
    <div class="tbl-wrap"><table class="sel-table" id="selTable"></table></div>
    <div class="sel-conclusion" id="selConcl"></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>불편 성격 분류 규칙(공개)</h3><div id="natRules"></div></div>
  <div class="card" style="margin-top:16px"><h3>최종 산출물 다운로드</h3>
    <div class="dl-grid">
      <a class="dl" href="exports/reviews_final_classified.csv" download><span class="fi">📄</span>reviews_final_classified.csv</a>
      <a class="dl" href="exports/login_recovery_voc.csv" download><span class="fi">🔑</span>login_recovery_voc.csv</a>
      <a class="dl" href="exports/auth_access_other.csv" download><span class="fi">📂</span>auth_access_other.csv</a>
      <a class="dl" href="exports/manual_review_list.csv" download><span class="fi">🔍</span>manual_review_list.csv</a>
      <a class="dl" href="exports/discovery_report_final.md" download><span class="fi">📝</span>최종 분석 보고서(.md)</a>
      <a class="dl" href="exports/discovery_report_v2.md" download><span class="fi">📝</span>인증 VOC 전수 분석 보고서(.md)</a>
    </div></div>`;
  const nd=F.nature_distribution;
  mkChart('chNature',{tooltip:{trigger:'item'},series:[{type:'pie',radius:['40%','72%'],data:Object.entries(nd).sort((a,b)=>b[1]-a[1]).map(([k,v],i)=>({name:k,value:v,itemStyle:{color:['#E6A700','#5B9BD5','#9AA0A6','#C0C4C9','#2E9E5B','#D98BA0'][i]||'#ccc'}})),label:{formatter:'{b} {c}',fontSize:11}}]});
  const aa=AREAS12.map(a=>({a,n:F.area_review_counts[a]||0})).sort((x,y)=>y.n-x.n);
  mkChart('chArea',{grid:{...baseGrid,left:130},tooltip:{trigger:'axis'},xAxis:{type:'value',...AX},yAxis:{type:'category',inverse:true,data:aa.map(x=>x.a),...AX,axisLabel:{...AX.axisLabel,width:120,overflow:'truncate'}},
    series:[{type:'bar',data:aa.map(x=>x.n),itemStyle:{color:'#FEE500',borderRadius:[0,4,4,0]},label:{show:true,position:'right',fontSize:11,color:'#6B7075'}}]}).on('click',p=>{const a=aa[p.dataIndex];if(a)openReviewList(r=>r.nature==='불편'&&(r.areas||[]).includes(a.a),`불편 영역: ${a.a}`);});
  const pd=ar.axis_problem;
  const si=PROBLEMS9.map(s=>({s,n:pd[s]||0})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n);
  mkChart('chProb',{grid:{...baseGrid,left:150},tooltip:{trigger:'axis'},xAxis:{type:'value',...AX},yAxis:{type:'category',inverse:true,data:si.map(x=>x.s),...AX,axisLabel:{...AX.axisLabel,width:140,overflow:'truncate'}},
    series:[{type:'bar',data:si.map(x=>x.n),itemStyle:{color:'#E6A700',borderRadius:[0,4,4,0]},label:{show:true,position:'right',fontSize:11,color:'#6B7075'}}]}).on('click',p=>{const s=si[p.dataIndex];if(s)openRecovSample(s.s);});
  const bk=Object.entries(ar.buckets).sort((a,b)=>b[1]-a[1]);
  const bkLabel=k=>k==='기존 계정 복구'?'기존 고객 접근 불편':k;
  mkChart('chBucket',{grid:{...baseGrid,left:120},tooltip:{trigger:'axis'},xAxis:{type:'value',...AX},yAxis:{type:'category',inverse:true,data:bk.map(x=>bkLabel(x[0])),...AX,axisLabel:{...AX.axisLabel,width:110,overflow:'truncate'}},
    series:[{type:'bar',data:bk.map(x=>x[1]),itemStyle:{color:(p)=>bk[p.dataIndex][0]==='기존 계정 복구'?'#E6A700':'#C9CDD2',borderRadius:[0,4,4,0]},label:{show:true,position:'right',fontSize:11,color:'#6B7075'}}]});
  $('#natRules').innerHTML=Object.entries(F.nature_rules).map(([k,v])=>`<div class="kv"><span class="k">${esc(k)}</span>${esc(v)}</div>`).join('');
  renderSelection();
}
const RATE={hi:['높음','hi'],mid:['중간','mid'],lo:['낮음','lo']};
function rateCell(r){const[t,cls]=RATE[r];return `<td><span class="rate ${cls}">${t}</span></td>`;}
function renderSelection(){
  const PICK={sel:['✅ 선정','sel'],hold:['⏸ 보류','hold'],excl:['✕ 제외','excl']};
  // 정량 점수 아님 — 실제 데이터 기반 기획자 판단(고객영향/검증가능성/개선가능성)
  const CAND=[
    {name:'인증 실패 후 복구 경험<br><span class="mini">반복 인증·복구 절차 중단·인증 시도 실패</span>',i:'hi',v:'hi',f:'hi',p:'sel',
     why:'자금·거래 접근을 막고 복구 실패가 다수 관측됨. 보안 정책을 유지한 채 상태 기반 복구·명확한 안내로 개선 가능하고, 복구 플로우를 직접 테스트로 재현할 수 있음.'},
    {name:'고객확인(KYC) 재확인 차단',i:'hi',v:'mid',f:'lo',p:'hold',
     why:'영향은 크지만 규제·외부 확인 절차 의존이 커 기획 단독으로 개선하기 어려움.'},
    {name:'인증서·모바일 신분증 갱신 오류',i:'mid',v:'mid',f:'lo',p:'hold',
     why:'외부 인증기관·단말 환경 의존으로 재현·개선 범위가 제한됨.'},
    {name:'정상 앱 보안검사 오탐 차단',i:'mid',v:'lo',f:'lo',p:'excl',
     why:'보안 탐지 정책 변경 리스크가 크고, 오탐 판단에 내부 로그가 필요해 기획 범위 밖.'},
    {name:'신규 가입·계좌개설 실패',i:'mid',v:'mid',f:'mid',p:'excl',
     why:"'기존 고객 복구'와 성격이 다른 신규 가입 플로우 문제라 이번 주제에서 제외."},
    {name:'앱 UI/UX 개편 불만',i:'lo',v:'hi',f:'mid',p:'excl',
     why:'건수는 가장 많지만 인증 주제가 아니고 디자인 의사결정 영역이라 제외.'},
  ];
  $('#selTable').innerHTML=`<thead><tr><th>개선 후보</th><th>고객 영향</th><th>검증 가능성</th><th>개선 가능성</th><th>판단</th><th>사유</th></tr></thead>
    <tbody>${CAND.map(c=>{const[pt,pc]=PICK[c.p];return `<tr${c.p==='sel'?' style="background:#FCFDF5"':''}>
      <td><b>${c.name}</b></td>${rateCell(c.i)}${rateCell(c.v)}${rateCell(c.f)}
      <td><span class="pick ${pc}">${pt}</span></td><td style="font-size:12px;color:var(--ink-2)">${c.why}</td></tr>`;}).join('')}</tbody>`;
  $('#selConcl').innerHTML=`<b>최종 선정: 인증 실패 후 복구 경험(안전한 계정 복구)</b> — 세 기준(고객 영향·검증 가능성·개선 가능성)을 모두 충족하는 유일한 주제입니다. `+
    `건수만 보면 UI 불만이 가장 많지만, <b>실제 자금·거래 접근을 막는 문제</b>이면서 <b>기존 보안 정책을 유지한 채 UX·안내·복구 상태 설계로 개선 가능</b>하다는 점이 선정 이유입니다. ※ 우선순위 점수가 아니라 실제 VOC와 기획자의 판단으로 선정했습니다.`;
}
function GOALS_TOP(dist){return Object.entries(dist).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,n])=>`${k} ${n}`).join(', ')||'—';}
function openRecovSample(sub){
  const s=(DATA.final_analysis.recov_samples||{})[sub];
  if(!s){openReviewList(r=>r.is_recovery,sub);return;}
  const body=`<div class="sec"><div class="lbl">불편 유형(C)</div><p style="margin:0;font-weight:700">${esc(sub)}</p></div>
    <div class="sec"><div class="lbl">고객이 실제 언급(사실)</div><div class="fact">${esc(s.customer_stated||'—')}</div></div>
    <div class="sec"><div class="lbl">분석가 추론 원인(사실 아님)</div><div class="hypo">${esc(s.inferred_cause||'— (추론 없음)')}</div></div>
    <div class="sec"><div class="lbl">복구 결과</div><p style="margin:0">${esc(s.recovery_outcome||'미상')}</p></div>
    <div class="sec"><div class="lbl">근거(원문 구절)</div><div class="quote"><div class="qtext">"${esc(s.evidence||'')}"</div>
      <div class="mini" style="margin-top:6px">${esc(s.platform||'')} · ${esc(s.date||'')} · ★${esc(s.rating||'')} · ID ${esc(s.review_id||'')} ${s.source_url?`· <a href="${esc(s.source_url)}" target="_blank" rel="noopener">출처 ↗</a>`:''}</div></div></div>
    <div class="mini">※ 불편유형별 대표 1건. 전체는 login_recovery_voc.csv</div>`;
  openDrawer(`기존 고객 접근 불편: ${sub}`,'대표 VOC · 고객언급 vs 추론 분리',body);
}

function renderReport(){
  const o=DATA.overview,au=DATA.auth,cl=DATA.clusters.clusters,v=DATA.validation;
  const vv=(DATA.v1_vs_v2||{}).v1_vs_v2||{}; const ov=DATA.platform_overlap||{};
  const top5=cl.slice(0,5);
  const repOf=id=>DATA.rep_reviews[id]||{};
  const c=$('#content');
  c.innerHTML=disclaimer()+`<div class="row-between"><div class="mini">PRD 작성 전 활용하는 문제 발굴 보고서 · 전수(v2.0) · 데이터 출처·집계기준 포함</div>
    <div style="display:flex;gap:8px"><button class="btn ghost" id="repPrint">PDF로 저장(인쇄)</button></div></div>
  <div class="report" id="reportBody">
    <h2>카카오뱅크 인증 서비스 — 고객 문제 발굴 리서치 (v2.0 전수)</h2>
    <p class="srcnote"><b>데이터 출처</b> Google Play·Apple App Store 공개 리뷰 | <b>수집기간</b> ${o_period()} | <b>수집시점</b> ${(DATA.meta.collected_at||'').slice(0,10)} | <b>분석버전</b> ${DATA.meta.analysis_version} · ${DATA.meta.taxonomy_version} | ${esc(DATA.meta.project_note)}</p>
    <h3>1. 조사 배경</h3><p>특정 개선안을 먼저 정하지 않고, 실제 고객 리뷰를 수집·분석해 반복 발생하는 인증 관련 고객 문제를 발굴하고 개선 우선순위를 도출하기 위한 리서치입니다. v2.0은 유효 리뷰 전체를 LLM으로 전수 분석했습니다.</p>
    <h3>2. 수집 기간 및 데이터 범위</h3><ul>
      <li>전체 수집 ${num(o.total_raw)}건(유효 ${num(o.total_valid)}건) — Google Play ${num(o.by_platform['Google Play'])}, App Store ${num(o.by_platform['App Store'])}</li>
      <li>Google Play: 기본기간 전체 수집 / App Store: 공개 RSS 최신 500건 상한(${DATA.meta.overlap_period[0]}~${DATA.meta.overlap_period[1]})</li>
      <li>플랫폼 기간겹침 비교(${DATA.meta.overlap_period[0]}~${DATA.meta.overlap_period[1]}): ${Object.entries(ov).map(([k,x])=>`${k} ${x.reviews}건(인증 ${x.auth_yes}, ${x.auth_ratio}%, 평균 ★${x.avg_rating})`).join(' / ')}</li></ul>
    <h3>3. 데이터 수집·분석 방법</h3><p>공개 리뷰 수집 → 정제(중복·PII 마스킹) → 키워드 1차 분류 → <b>전수 LLM(Claude Code 배치) 분석(${num(o.total_valid)}건)</b> → 유사 문제 클러스터링 → 우선순위 평가(공식 공개). 인증 관련 판단이 애매한 ${au.aggregates.uncertain}건은 '검토 필요' 그룹으로 분리.</p>
    <p class="srcnote"><b>키워드 vs 전수-LLM 성능</b> Precision ${(v.precision*100).toFixed(0)}% · Recall ${(v.recall*100).toFixed(0)}% · F1 ${(v.f1).toFixed(2)} (전수 기준, 혼동행렬 TP${v.confusion.tp}/FP${v.confusion.fp}/FN${v.confusion.fn}/TN${v.confusion.tn}). ※ 이는 LLM 기준 '키워드 분류'의 성능이며 AI 자체 정확도가 아님. 사람 검토 전까지 AI P/R/F1은 미산출.</p>
    <h3>4. v1.0 → v2.0 분석 차이</h3><ul>
      <li>v1.0: 인증 후보+표본 202건만 LLM 분석 → 인증 확정 ${vv.v1_auth_confirmed}건</li>
      <li>v2.0: 유효 ${num(o.total_valid)}건 <b>전수 LLM</b> → 인증 <b>${vv.v2_auth_yes}건</b> + 검토 필요 ${au.aggregates.uncertain}건</li>
      <li>v1 미분석 영역에서 신규 발견 ${vv.newly_found_in_unanalyzed}건 (${Object.entries(vv.newly_found_subtypes||{}).map(([k,n])=>k+' '+n).join(', ')})</li></ul>
    <h3>5. 전체 리뷰 및 인증 VOC 분석 결과</h3><ul>
      <li>전수 인증 VOC ${num(o.llm_auth)}건 (유효 ${num(o.total_valid)}건 중 ${o.auth_ratio_analyzed}%) · 검토 필요 ${au.aggregates.uncertain}건</li>
      <li>거래·가입 차단 명시 ${au.aggregates.transaction_blocked}건 · 고객센터 문의 ${au.aggregates.support_contacted}건 · 이용중단 언급 ${au.aggregates.abandonment}건</li>
      <li>상위 인증 세부유형: ${au.subtypes.slice(0,6).map(s=>`${s.subtype}(${s.total})`).join(', ')}</li>
      ${au.error_codes.length?`<li>주요 오류코드: ${au.error_codes.map(e=>`${e.code}(${e.count})`).join(', ')}</li>`:''}</ul>
    <h3>6. 반복 발생 고객 문제 — 전체 ${cl.length}개 그룹</h3>
    <table style="font-size:12.5px"><thead><tr><th>#</th><th>문제 그룹</th><th>건수</th><th>30일</th><th>심각도</th><th>우선순위</th></tr></thead><tbody>
    ${cl.map((p,i)=>`<tr><td>${i+1}</td><td>${esc(p.name)} <span class="mini">${p.cluster_id}</span></td><td>${p.review_count}</td><td>${p.cnt_30d}</td><td class="mini">${SEV_ORDER.filter(s=>p.severity_dist[s]).map(s=>s+' '+p.severity_dist[s]).join('/')}</td><td><b>${p.priority_score}</b></td></tr>`).join('')}
    </tbody></table>
    <h3>7. 우선 검토 고객 문제 TOP 5 · 대표 VOC</h3>
    ${top5.map((p,i)=>{const r=repOf(p.rep_review_id);return `<div class="srcnote" style="margin-bottom:10px"><b>#${i+1} ${esc(p.name)}</b> (${p.cluster_id}, 우선순위 ${p.priority_score}) — 관련 ${p.review_count}건·최근30일 ${p.cnt_30d}건·${SEV_ORDER.filter(s=>p.severity_dist[s]).map(s=>s+' '+p.severity_dist[s]).join('/')}<br>
      ${esc(p.definition)}<br><span class="mini">대표 VOC: "${esc((r.content_masked||'').slice(0,90))}…" — 출처: ${r.platform||''} · ${r.d||''} · ID ${p.rep_review_id} · <a href="${esc(r.source_url||'')}" target="_blank" rel="noopener">스토어 ↗</a></span></div>`}).join('')}
    <h3>8. 개선 우선순위 산정 방식(공개)</h3><p>가중치=빈도 30%·영향도 35%·최근성 20%·근거신뢰 15%. 세부 공식은 Priority Matrix 화면 하단 '우선순위 산정 공식'에 전체 공개. 기획 개선 가능성(D)·규제는 내부 정책 미확인으로 자동 점수화 안 함.</p>
    <h3>9. 추가 검증이 필요한 항목</h3><ul>${top5.flatMap(p=>(p.additional_investigation||[]).slice(0,1).map(h=>`<li>${esc(p.name)}: ${esc(h)}</li>`)).join('')}</ul>
    <h3>10. 우선 검토할 기획 후보</h3><p>TOP 5 문제 그룹을 PRD 후보로 제안하되, 최종 주제는 사용자가 원본 리뷰·근거를 검토 후 결정합니다(프로그램이 자동 확정하지 않음).</p>
    <h3>11. 분석의 한계</h3><ul>${DATA.limitations.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>
  </div>`;
  $('#repPrint').onclick=()=>window.print();
}
function o_period(){return DATA.meta.base_period[0]+' ~ '+DATA.meta.base_period[1];}

/* ================= DATA MANAGEMENT ================= */
function renderData(){
  const o=DATA.overview,m=DATA.meta,v=DATA.validation;
  const files=['reviews_final_classified.csv','login_recovery_voc.csv','auth_access_other.csv','authentication_voc_v2.csv','manual_review_list.csv','problem_clusters_v1.csv','voc_summary.csv'];
  const c=$('#content');
  c.innerHTML=disclaimer()+`
  <div class="grid g2">
    <div class="card"><h3>수집 현황</h3><div class="cap">collection_log.json 기준</div>
      <div class="kv"><span class="k">전체 수집</span><b>${num(o.total_raw)}건</b></div>
      <div class="kv"><span class="k">Google Play</span>${num(o.by_platform['Google Play'])}건 · 기본기간 전체</div>
      <div class="kv"><span class="k">App Store</span>${num(o.by_platform['App Store'])}건 · RSS 500 상한(${m.platform_spans['App Store'][0]}~${m.platform_spans['App Store'][1]})</div>
      <div class="kv"><span class="k">스팸/중복 제외</span>${o.spam} / ${o.dup}건</div>
      <div class="kv"><span class="k">유효 리뷰</span><b>${num(o.total_valid)}건</b></div>
      <div class="kv"><span class="k">수집 시점</span>${(m.collected_at||'').replace('T',' ')}</div></div>
    <div class="card"><h3>분석 현황</h3><div class="cap">키워드 1차 + LLM 세분화</div>
      <div class="kv"><span class="k">키워드 분류</span>전체 ${num(o.total_valid)}건</div>
      <div class="kv"><span class="k">인증 후보(키워드)</span>${o.kw_auth_candidates}건</div>
      <div class="kv"><span class="k">LLM 분석</span>${o.llm_analyzed}건(후보+리콜표본)</div>
      <div class="kv"><span class="k">LLM 확정 인증 VOC</span><b>${o.llm_auth}건</b></div>
      <div class="kv"><span class="k">문제 그룹</span>${o.cluster_count}개</div>
      <div class="kv"><span class="k">검증 지표</span>P ${(v.precision*100).toFixed(0)}% / R ${(v.recall*100).toFixed(0)}% / F1 ${v.f1.toFixed(2)}</div></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>결과물 다운로드</h3><div class="cap">UTF-8 BOM (엑셀 호환) · data/exports/</div>
    <div class="dl-grid">${files.map(f=>`<a class="dl" href="exports/${f}" download><span class="fi">📄</span>${f}</a>`).join('')}
      <a class="dl" href="dashboard_data.json" download><span class="fi">🗂</span>dashboard_data.json</a>
      <a class="dl" href="exports/discovery_report.md" download><span class="fi">📝</span>discovery_report.md</a>
      <a class="dl" href="exports/problem_brief.md" download><span class="fi">📝</span>problem_brief.md</a></div></div>
  <div class="card" style="margin-top:16px"><h3>데이터 수집·재분석 (CLI)</h3>
    <div class="cap">정적 대시보드에서는 브라우저가 수집을 직접 실행하지 않습니다. 아래 명령으로 갱신 후 대시보드를 새로고침하세요.</div>
    <div class="kv"><span class="k">1. 신규 수집</span><code>GRPC_DNS_RESOLVER=native python3 -m src.collector</code></div>
    <div class="kv"><span class="k">기간 확장(최대 12개월)</span><code>python3 -m src.collector --extend</code></div>
    <div class="kv"><span class="k">2. 정제</span><code>python3 -m src.preprocess</code></div>
    <div class="kv"><span class="k">3. 키워드 분류</span><code>python3 -m src.classify_keyword</code></div>
    <div class="kv"><span class="k">4. LLM 분석</span><code>python3 -m src.export_for_llm</code> → Claude Code 배치 → <code>python3 -m src.load_llm</code></div>
    <div class="kv"><span class="k">5. 클러스터·점수</span><code>python3 -m src.build_clusters</code></div>
    <div class="kv"><span class="k">6. 내보내기</span><code>python3 -m src.export</code></div>
    <div class="kv"><span class="k">전체 파이프라인</span><code>python3 -m src.pipeline</code></div></div>
  <div class="card" style="margin-top:16px"><h3>사람 검토 표본 (AI 자체 정확도 검증용)</h3>
    <div class="cap">${esc((DATA.human_review||{}).status||'')}</div>
    <div class="kv"><span class="k">무작위 표본</span>${((DATA.human_review||{}).random_sample_100||[]).length}건 추출(결정론적)</div>
    <div class="kv"><span class="k">그룹별 대표</span>${((DATA.human_review||{}).per_cluster_representatives||[]).length}건</div>
    <div class="kv"><span class="k">AI 정확도(P/R/F1)</span>미산출 — ${esc(((DATA.human_review||{}).metrics||{}).note||'사람 검토 전')}</div>
    <div class="kv"><span class="k">키워드 분류 성능</span>P ${(DATA.validation.precision*100).toFixed(0)}% / R ${(DATA.validation.recall*100).toFixed(0)}% / F1 ${DATA.validation.f1.toFixed(2)} <span class="mini">(LLM 기준 '키워드'의 성능 — AI 자체 정확도 아님)</span></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>수동 분류 수정 내역 (로컬)</h3>
    <div id="ovList"></div></div>`;
  const ks=Object.keys(OVERRIDES);
  $('#ovList').innerHTML=ks.length?`<div class="cap">${ks.length}건 수정됨 (localStorage)</div>`+ks.map(id=>`<div class="kv"><span class="k">${esc(id)}</span>${esc(OVERRIDES[id].category||'')} / ${esc(OVERRIDES[id].severity||'')}</div>`).join(''):'<div class="mini">수정 내역 없음</div>';
}

/* ================= 공통: Drawer / CSV ================= */
function openDrawer(title,sub,bodyHtml){
  $('#drawer').innerHTML=`<div class="dhead"><div><div style="font-size:17px;font-weight:800">${esc(title)}</div><div class="mini" style="margin-top:3px">${esc(sub)}</div></div><button class="x" onclick="closeDrawer()">✕</button></div><div class="dbody">${bodyHtml}</div>`;
  $('#drawer').classList.add('open');$('#drawerBg').classList.add('open');
}
function closeDrawer(){$('#drawer').classList.remove('open');$('#drawerBg').classList.remove('open');}
window.closeDrawer=closeDrawer;
function downloadCsv(rows){
  const cols=['review_id','platform','date','rating','app_version','category','method','auth','auth_subtype','severity','journey_stage','transaction_blocked','root_cause_status','confidence','problem_summary','content','source_url'];
  const esc2=v=>{v=v==null?'':String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const csv='﻿'+cols.join(',')+'\n'+rows.map(r=>cols.map(c=>esc2(r[c])).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
  a.download='voc_explorer_filtered.csv';a.click();
}
