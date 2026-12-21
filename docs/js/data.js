/* 데이터 · 날짜별 묶기 · 지금 보는 달 상태 */
let DATA = {updated:"", members:[], events:[], assign:[]};
// 색은 행사 종류로만 구분합니다: 전시 = 파랑, 외부 = 주황, 그 외 = 초록
const TYPE_CLS = {"전시":"c-blue","외부":"c-orange"};
const TYPE_ORDER = ["전시","외부"];
// 근무 종류: 배정 배열의 번호 0=주간 1=야간 2=조기출근. 보여 줄 때는 조기 → 주간 → 야간 순서
const SH = ["주간","야간","조기"];
const shOrd = s => ({"조기":0,"주간":1,"야간":2})[s] ?? 1;
const clsFor = type => TYPE_CLS[String(type||"").trim()] || "c-green";
let evMap = new Map(), noCert = new Set(), byDate = new Map();
function setData(d){
  // 배정은 [날짜, 이름, 0=주간/1=야간/2=조기, 행사] 배열로 옵니다
  d.assign = (d.assign||[]).map(a => Array.isArray(a) ? {date:a[0], name:a[1], shift:SH[a[2]]||"주간", event:a[3]} : a);
  DATA = d;
  evMap = new Map(DATA.events.map((e,i)=>[e.name,{...e,idx:i,cls:clsFor(e.type)}]));
  noCert = new Set([...DATA.members, ...(DATA.formerMembers||[])].filter(m=>!m.cert).map(m=>m.name));
  byDate = new Map();
  DATA.assign.forEach(a=>{ if(!byDate.has(a.date)) byDate.set(a.date,[]); byDate.get(a.date).push(a); });
}

// 행사 기간 중 우리 팀이 안 들어가는 날: 날짜별 필요 인원이 주간 0 · 야간 0 으로 적힌 날 (배정이 없으면 달력에서 뺌)
const isOffDay = (key, name) => { const o = (DATA.needOv||{})[key+"|"+name]; return !!o && o[0]===0 && o[1]===0; };
function itemsFor(key){
  const names = new Set();
  DATA.events.forEach(e=>{ if(e.start<=key && key<=e.end && !isOffDay(key, e.name)) names.add(e.name); });
  (byDate.get(key)||[]).forEach(a=>names.add(a.event));
  const list = [...names].map(n=>{
    const ev = evMap.get(n) || {name:n,idx:999,cls:clsFor(""),type:""};
    const rows = (byDate.get(key)||[]).filter(a=>a.event===n);
    const of = s => rows.filter(a=>a.shift===s).map(a=>a.name);
    return {ev, early:of("조기"), day:of("주간"), night:of("야간")};
  });
  // 한 사람 보기: 그 사람의 주간과 야간을 따로 한 줄씩 (야간은 남색으로 구분)
  const out = [];
  if(person) list.forEach(it=>{
    // 조기출근은 같은 행사 막대에 붙여서 (조기+주간이면 한 줄, 조기만이면 '조기' 줄)
    const e = it.early.includes(person);
    if(e && !it.day.includes(person)) out.push({...it, mine:"조기"});
    if(it.day.includes(person)) out.push({...it, mine:"주간", alsoEarly:e});
    if(it.night.includes(person)) out.push({...it, mine:"야간", ev:{...it.ev, key:it.ev.name+"#야간", cls:"c-night"}});
  });
  else out.push(...list);
  return out.sort((a,b)=>a.ev.idx-b.ev.idx);
}
// 한 사람 보기: 그 사람이 들어간 행사만 보여 줍니다 ("" = 전체)
let person = "";
const myShift = it => it.mine ? (it.alsoEarly?"조기·":"")+it.mine : [it.early.includes(person)?"조기":"", it.day.includes(person)?"주간":"", it.night.includes(person)?"야간":""].filter(Boolean).join("·");
const kOf = it => it.ev.key || it.ev.name;   // 막대 줄 맞춤용: 같은 행사라도 야간은 따로
const others = it => ({early:it.early.filter(n=>n!==person), day:it.day.filter(n=>n!==person), night:it.night.filter(n=>n!==person)});
const who = arr => arr.map(n=> noCert.has(n) ? esc(n)+'<span class="miss">(미이수)</span>' : esc(n)).join(", ");
const hasMiss = items => items.some(it=>[...it.early,...it.day,...it.night].some(n=>noCert.has(n)));

let now = new Date();
let todayKey = iso(now);
let view = new Date(now.getFullYear(), now.getMonth(), 1);
let selected = todayKey;
// 화면을 켜 둔 채 자정이 지나면 '오늘'을 새 날짜로 (오늘을 보고 있었으면 고른 날도 같이). 바뀌었으면 true
function refreshToday(){
  const k = iso(new Date());
  if(k===todayKey) return false;
  if(selected===todayKey) selected = k;
  now = new Date(); todayKey = k;
  return true;
}

function firstEventDay(y,m){
  const last = new Date(y,m+1,0).getDate();
  for(let d=1; d<=last; d++){ const k=iso(new Date(y,m,d)); if(itemsFor(k).length) return k; }
  return iso(new Date(y,m,1));
}
function showUpdated(){ document.getElementById("updated").textContent = DATA.updated+" 기준"; }
// 다시 불러오기 (↻ 버튼, 5분마다 자동)
let lastLoad = Date.now();
function load(fresh){
  const up = document.getElementById("updated");
  if(fresh) up.textContent = "새로 불러오는 중…";
  refreshToday();
  api.getData().then(d=>{ lastLoad = Date.now(); if(ADM.admin) admApply(d); else { setData(d); fillPeople(); showUpdated(); render(); } },
    err=>{ up.textContent = "일정을 불러오지 못했어요. 새로고침해 주세요. ("+err.message+")"; });
}
document.getElementById("reload").onclick = ()=>load(true);
// 폰을 다시 켰을 때: 5분 넘게 지났으면 새로 불러오고, 날짜가 바뀌었으면 '오늘'을 다시 그림
document.addEventListener("visibilitychange", ()=>{
  if(document.hidden || !document.body.classList.contains("ready")) return;
  if(Date.now()-lastLoad > 5*60*1000) load(false);
  else if(refreshToday()) render();
});
