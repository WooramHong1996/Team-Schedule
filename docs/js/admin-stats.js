/* 근무 일수: 달력에서 보고 있는 달의 사람별 근무 (급여 기능은 11/12 윗선 요청으로 삭제)
   표는 근무일 · 전시 · 외부만, 이름을 누르면 그 사람의 행사별 근무(종류별로 묶음)가 아래로 펼쳐짐 */
const STAT_TYPES = ["전시", "외부"];                 // 표에 칸으로 보여 줄 종류 (그 밖의 종류는 펼친 곳에만)
const typeOf = ev => (evMap.get(ev) || {}).type || "";
const typeLabel = t => t || "종류 없음";

function renderStats(){
  const y=view.getFullYear(), m=view.getMonth();
  const mStart = iso(new Date(y,m,1)), mEnd = iso(new Date(y,m+1,0));
  $("p-title").textContent = y+"년 "+(m+1)+"월 근무 일수";
  const blank = () => ({early:0, day:0, night:0, days:new Set(), type:{}, list:[]});
  const st = new Map(DATA.members.map(mb=>[mb.name, blank()]));
  DATA.assign.forEach(a=>{
    if(a.date<mStart || a.date>mEnd) return;
    if(!st.has(a.name)) st.set(a.name, blank());   // 퇴사자도 그 달 근무가 있으면 보여 줌
    const s = st.get(a.name), t = typeOf(a.event);
    a.shift==="야간" ? s.night++ : a.shift==="조기" ? s.early++ : s.day++;
    s.days.add(a.date);
    s.type[t] = (s.type[t]||0) + 1;
    s.list.push(a);
  });
  const rows = [...st.entries()].map(([n,s])=>({n, s, total:s.early+s.day+s.night}))
    .sort((a,b)=>b.s.days.size-a.s.days.size || b.total-a.total || a.n.localeCompare(b.n));
  const cnt = (r,t) => r.s.type[t]||0;
  const sum = {ppl:rows.filter(r=>r.total).length, type:{}};
  STAT_TYPES.forEach(t=>sum.type[t] = rows.reduce((x,r)=>x+cnt(r,t),0));
  const nightAll = rows.reduce((x,r)=>x+r.s.night,0);

  $("p-sum").innerHTML =
    '<div class="kpi"><span>근무 인원</span><b>'+sum.ppl+'<i>명</i></b></div>'+
    STAT_TYPES.map(t=>'<div class="kpi"><span>'+t+'</span><b>'+sum.type[t]+'<i>회</i></b></div>').join("")+
    '<div class="kpi"><span>야간</span><b>'+nightAll+'<i>회</i></b></div>';

  const open = ADM.statOpen;
  $("p-table").innerHTML = '<thead><tr><th>이름</th><th class="r">근무일</th>'+
      STAT_TYPES.map(t=>'<th class="r"><span class="sw '+clsFor(t)+'" aria-hidden="true"></span>'+t+'</th>').join("")+'</tr></thead><tbody>'+
    rows.map(r=>{
      const isOpen = r.total && open===r.n;
      return '<tr class="'+(r.total?'':'idle')+(isOpen?' open':'')+'"><td>'+
          (r.total ? '<button type="button" class="pname" data-pstat="'+esc(r.n)+'" aria-expanded="'+isOpen+'">'+esc(r.n)+icon('chev',14)+'</button>' : esc(r.n))+
          (noCert.has(r.n)?' <span class="miss">미이수</span>':'')+'</td>'+
        '<td class="r">'+r.s.days.size+'일</td>'+
        STAT_TYPES.map(t=>'<td class="r">'+cnt(r,t)+'회</td>').join("")+'</tr>'+
        (isOpen ? '<tr class="pdet"><td colspan="'+(2+STAT_TYPES.length)+'">'+statDetail(r.s)+'</td></tr>' : '');
    }).join("")+
    '</tbody><tfoot><tr><td>합계</td><td class="r"></td>'+STAT_TYPES.map(t=>'<td class="r">'+sum.type[t]+'회</td>').join("")+'</tr></tfoot>';
}

// 펼친 곳: 주간·야간·조기 횟수, 그리고 종류별 → 행사별 날짜와 근무
function statDetail(s){
  const shifts = [["조기",s.early],["주간",s.day],["야간",s.night]].filter(x=>x[1])
    .map(([k,n])=>'<span class="pd-sh">'+k+' <b>'+n+'</b>회</span>').join("");
  const byType = new Map();
  s.list.forEach(a=>{
    const t = typeOf(a.event);
    if(!byType.has(t)) byType.set(t, new Map());
    const evs = byType.get(t);
    if(!evs.has(a.event)) evs.set(a.event, new Map());
    const ds = evs.get(a.event);
    (ds.get(a.date) || ds.set(a.date, []).get(a.date)).push(a.shift);
  });
  const order = t => { const i = STAT_TYPES.indexOf(t); return i<0 ? 99 : i; };
  const groups = [...byType.entries()].sort((a,b)=>order(a[0])-order(b[0])).map(([t,evs])=>{
    const n = [...evs.values()].reduce((x,ds)=>x+[...ds.values()].reduce((y,sh)=>y+sh.length,0),0);
    return '<div class="pd-g"><div class="pd-h"><span class="sw '+clsFor(t)+'" aria-hidden="true"></span>'+esc(typeLabel(t))+' <b>'+n+'회</b></div>'+
      [...evs.entries()].map(([ev,ds])=>'<div class="pd-ev"><b>'+esc(ev)+'</b><span>'+
        [...ds.entries()].sort().map(([d,sh])=>'<i>'+mdShort(d)+' '+sh.sort((x,y)=>shOrd(x)-shOrd(y)).join("·")+'</i>').join("")+
      '</span></div>').join("")+'</div>';
  }).join("");
  return '<div class="pd">'+(shifts?'<div class="pd-shs">'+shifts+'</div>':'')+groups+'</div>';
}

document.addEventListener("click", e=>{
  const b = e.target.closest("[data-pstat]"); if(!b) return;
  ADM.statOpen = ADM.statOpen===b.dataset.pstat ? null : b.dataset.pstat;
  renderStats();
  const nb = document.querySelector('[data-pstat="'+CSS.escape(b.dataset.pstat)+'"]'); if(nb) nb.focus();
});
