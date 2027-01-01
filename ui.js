const $ = id => document.getElementById(id);
const historyItems = [];
$('deskJumps').onclick=event=>{
  const key=event.target.dataset.jump;
  if(!key)return;
  const target=key==='evidenceTop'&&$('hit')?$('viewer'):$(key);
  target.focus({preventScroll:true});
  if(key==='day')window.scrollTo(0,0);
  else target.scrollIntoView({block:'start'});
};
let confirmedSpeech=null;
let note = '', answers = {}, revision = 0, timer, current = -1;
function add(parent, tag, text, cls='') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  parent.append(node);
  return node;
}
function button(parent, text, action) {
  const node = add(parent,'button',text);
  node.onclick = action; node.setAttribute('aria-label',text);
  return node;
}
function snapshot() {
  return {note,speech:confirmedSpeech,text:$('memo').value,day:$('day').value,scope:$('scope').value,answers:{...answers}};
}
function log() {
  $('log').replaceChildren();
  $('count').textContent = historyItems.length+'건';
  historyItems.forEach((item,i)=>{
    const node = button($('log'), item.text, ()=>{
      clearGuided();cancelVoice();current=i;confirmedSpeech=item.speech;
      for(const [id,key] of [['memo','text'],['scope','scope'],['day','day']]) $(id).value=item[key];
      updateGuided();
      note=item.note; answers={...item.answers};
      log(); refresh();
    });
    if(i===current) node.classList.add('active');
    if(item.speech)add(node,'div','확정 전사 · '+item.speech.start+'~'+item.speech.end+'초 · 인식 원문 '+item.speech.text,'muted');
    add(node,'div',[item.day,'기본 '+item.scope,...Object.values(item.answers),item.note].filter(Boolean).join(' · '),'muted');
  });
}
function record(){
  if(!$('memo').value.trim() || !$('day').value) return;
  if(current<0){historyItems.unshift(snapshot());current=0;}
  else historyItems[current]=snapshot();
  log();
}
$('save').onclick=record;
let guidedBackup=null;
function clearGuided(){
  guidedBackup=null;
  $('undoGuided').hidden=true;
}
for(let q=3;q>=1;q--)add($('guidedQuarter'),'option','2026Q'+q);
for(let year=2025;year>=2021;year--){
  for(let q=4;q>=1;q--)add($('guidedQuarter'),'option',year+'Q'+q);
}
for(const metric of ['매출','영업이익','매출원가','판관비']){
  for(const period of ['3개월','누적'])add($('guidedMetric'),'option',metric+' '+period);
}
add($('guidedMetric'),'option','자사 재고 금액');
for(const period of ['3개월','누적'])add($('guidedMetric'),'option','유형자산 취득 지급액 '+period);
const preliminaryOptions=['잠정 매출','잠정 영업이익'].map(name=>add($('guidedMetric'),'option',name));
function updateGuided(){
  const allowed=/^2026Q[123]$/.test($('guidedQuarter').value);
  for(const option of preliminaryOptions){
    if(!allowed&&option.selected)$('guidedMetric').value='';
    option.hidden=option.disabled=!allowed;
  }
  const day=$('day').value;
  $('applyGuided').disabled=!($('guidedQuarter').value&&$('guidedMetric').value&&day);
  if(!$('forecastGuide'))return;
  $('exampleSales').disabled=$('exampleProfit').disabled=!day;
  if($('exampleMargin'))$('exampleMargin').disabled=!day;
  const status=!day?'조회 기준일을 선택하세요.':
    day<'2024-10-24'?'실적 발표 전 · 당시 공개된 전망만 조회합니다.':
    day<'2024-11-14'?'회사 발표 기준 · 억 원 단위로 반올림한 실적입니다.':
    '분기보고서 기준 · 3개월 실적을 대조합니다.';
  $('forecastCutoff').textContent=(day?day+' 기준 · ':'')+status;
}
for(const id of ['guidedQuarter','guidedMetric','day'])$(id).addEventListener('input',updateGuided);
updateGuided();
function runGuided(text,forecast=false){
  const previous=guidedBackup?.forecast?guidedBackup:{...snapshot(),entry:historyItems[current],forecast};
  $('memo').value=text;
  if(forecast)$('scope').value='연결';
  changed();
  guidedBackup=previous;
  $('undoGuided').textContent=previous.forecast?'원래 발언·답변·기준일 복원':'이전 발언과 답변 복원';
  $('undoGuided').hidden=false;
  $('guidedQuery').open=false;
  $('memo').focus();
}
$('applyGuided').onclick=()=>runGuided('SK하이닉스 '+$('guidedQuarter').value+' 연결 '+$('guidedMetric').value);
for(const [id,metric] of [['exampleSales','매출'],['exampleProfit','영업이익'],['exampleMargin','영업이익률']]){
  if($(id))$(id).onclick=()=>runGuided('SK하이닉스 2024년 3분기 연결 '+metric+' 전망 대비 실제 차이',true);
}
$('undoGuided').onclick=()=>{
  const previous=guidedBackup;
  if(!previous)return;
  clearGuided();cancelVoice();
  $('memo').value=previous.text;
  $('day').value=previous.day;
  $('scope').value=previous.scope;
  updateGuided();
  current=historyItems.indexOf(previous.entry);
  confirmedSpeech=previous.speech;
  note=previous.note;answers=previous.answers;
  log();refresh();$('memo').focus();
};
function changed(event){
  if(!(guidedBackup?.forecast&&event?.target===$('day')))clearGuided();
  cancelVoice();confirmedSpeech=null;current=-1; answers={}; note=''; log(); refresh();
}
for(const id of ['memo','day','scope']) $(id).oninput=changed;
for(const sample of ['이번 3분기 매출 수준','내년 매출은 전년 수준','재고가 정상화됐습니다','3분기 영업이익','3분기 매출원가','3분기 판관비','2분기 매출','주문이 늘었습니다','내년 물량은 대부분 확보됐습니다','양산은 예정대로입니다','장비 납기가 바뀌었습니다','3분기 D램 출하량']) {
  button($('samples'),sample,()=>{$('memo').value=sample;changed();});
}
function alignEvidence(){
  const hit=$('viewer').querySelector('#hit');
  if(!hit||!hit.offsetWidth)return;
  const paper=hit.closest('.paper');
  const a=hit.getBoundingClientRect(),b=paper.getBoundingClientRect();
  const limit=Math.min(b.bottom,window.innerHeight-18);
  const heading=paper.querySelector('thead')?.offsetHeight||0;
  if(a.bottom>limit||a.top<b.top+heading+5)
    paper.scrollTop+=a.top-b.top-Math.max(heading+8,(limit-b.top)/2);
  if(a.right>b.right-15)paper.scrollLeft+=a.right-b.right+15;
  else if(a.left<b.left)paper.scrollLeft+=a.left-b.left-15;
}
$('closeSource').onclick=()=>$('sourceDialog').close();
$('sourceDialog').onclose=()=>$('detailBody').replaceChildren();
window.addEventListener('resize',alignEvidence);
function checkedCell(root,f){
  const text=node=>node?.textContent.trim().replace(/\s+/g,' ');
  const tables=root.querySelectorAll('table'), hits=root.querySelectorAll('#hit');
  if(tables.length!==2||hits.length!==1||f.unit!=='백만원')return false;
  const [head,data]=tables, row=data.rows[f.r], hit=hits[0];
  if(!row||row.cells[f.c]!==hit||text(row.cells[0])!==f.row_name||text(hit)!==f.raw)return false;
  const last=head.rows[head.rows.length-1];
  if(!last||text(last.cells[last.cells.length-1])!=='(단위 : 백만원)')return false;
  const amount=Number(f.raw.replaceAll(',',''));
  if(!Number.isSafeInteger(amount)||(amount/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})!==f.eok)return false;
  // Only these two reviewed filings supply inline DART tables.
  const half=f.kind==='반기보고서';
  if(!half&&f.kind!=='분기보고서')return false;
  if(f.receipt!==(half?'20240814001887':'20241114001712')||
     f.published!==(half?'2024-08-14':'2024-11-14')||
     f.version!==(half?'10066642':'10183643')||
     !f.url?.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+f.receipt+'&dcmNo='+f.version+'&eleId='+f.sid+'&'))return false;
  const periodEnd=f.period==='전기말'?'2023-12-31':half?'2024-06-30':'2024-09-30';
  if(f.end!==periodEnd||f.published>$('day').value)return false;
  if(f.scope!==({'21':'연결','32':'연결','60':'별도','70':'별도'})[f.sid])return false;
  if(['21','60'].includes(f.sid)){
    const period=text(data.rows[1]?.cells[f.c-1]);
    const heading=text(data.rows[0]?.cells[1]);
    return f.tbl===1&&[1,2].includes(f.c)&&period===f.period&&
      heading+' · '+period===f.col_name&&text(head).includes(f.end.replaceAll('-','.'))&&
      f.start===(period==='누적'?f.end.slice(0,4)+'-01-01':f.end.slice(0,4)+(half?'-04-01':'-07-01'));
  }
  return ['32','70'].includes(f.sid)&&f.tbl===(f.period==='전기말'?5:2)&&f.c===3&&
    text(last.cells[0])===f.period&&f.period+' · '+text(data.rows[0]?.cells[f.c])===f.col_name;
}
function rejectCell(){
  for(const key of ['viewer','timeline','announcement','panel','answers','facts','detailBody'])$(key).replaceChildren();
  $('state').textContent='검증 실패';
  add($('facts'),'p','원문 위치와 표시 정보 불일치 · 금액 표시 보류');
}
function enlargeFact(f){
  const d=$('sourceDialog'),body=$('detailBody');
  body.replaceChildren();
  $('detailHeading').textContent=f.title+' · '+f.scope;
  const caption=add(body,'div','','cellCaption');
  caption.id='cellCaption';
  add(caption,'strong',f.scope+' · '+f.row_name+' / '+f.col_name);
  add(caption,'div',f.start?f.start+' ~ '+f.end:f.end+' 기준 잔액');
  add(caption,'div',f.raw+' '+f.unit+' = '+f.eok+'억 원');
  add(caption,'small','표 '+(f.tbl+1)+' / '+(f.r+1)+'행 / '+(f.c+1)+'열 · '+f.published+' 공개');
  const paper=add(body,'div','','paper');
  const clone=$('viewer').querySelector('.paper').cloneNode(true);
  const hit=clone.querySelector('#hit');
  if(!checkedCell(clone,f)){rejectCell();return;}
  hit.removeAttribute('id');hit.classList.add('verifiedCell');
  hit.setAttribute('aria-describedby','cellCaption');
  paper.replaceChildren(...clone.childNodes);
  link(body,f.issuer+' · DART 접수 '+f.receipt,factHref(f));
  add(body,'p','본문 '+f.version+' · SHA-256 '+f.sha256,'muted');
  d.showModal();
  const rect=hit.getBoundingClientRect(),view=paper.getBoundingClientRect();
  if(rect.bottom>view.bottom-12)paper.scrollTop=rect.top-view.top-view.height/2;
  if(rect.right>view.right-12)paper.scrollLeft=rect.right-view.right+12;
}
function factHref(f){
  return f.url+'#:~:text='+encodeURIComponent(f.raw);
}
function openFact(f,index){
  [...$('facts').children].forEach((b,i)=>b.classList.toggle('active',i===index));
  const v=$('viewer');v.replaceChildren();
  const line=add(v,'div','','line');
  add(line,'strong',f.title);
  const tools=add(line,'div','','sourceTools');
  button(tools,'원문 확대',()=>enlargeFact(f));
  const link=add(tools,'a','DART 원문 ↗');
  link.href=factHref(f);link.target='_blank';link.rel='noreferrer';
  add(v,'div',f.issuer+' · '+f.kind+' · '+f.published+' 공개 · '+f.scope,'muted');
  add(v,'p',f.row_name+'  /  '+f.col_name+'  /  '+f.unit);
  const paper=add(v,'div','','paper');
  paper.innerHTML=f.html;
  if(!checkedCell(paper,f)){rejectCell();return;}
  alignEvidence();
  add(v,'p','표 '+(f.tbl+1)+' · '+(f.r+1)+'행 '+(f.c+1)+'열 (머리글 포함)　|　백만원 ÷ 100 = 억 원','muted');
  const details=add(v,'details','','muted');
  add(details,'summary','접수번호 '+f.receipt+' · 원본 정보');
  add(details,'div','본문 '+f.version+' · 수집 '+f.collected+' · SHA-256 '+f.sha256);
}
function showQuarter(row){
  const derived=row.method==='annual_less_q3_ytd', gap=row.gap_check;
  const v=$('viewer'), fmt=n=>n.toLocaleString('ko-KR');
  $('state').textContent=derived?'4분기 계산 · 공시 2건':'실제 공시 · 직접 기재';
  const box=add($('facts'),'div','','quarterAmount');
  add(box,'small',[row.issuer,row.scope,row.q,row.period,row.metric].join(' · '));
  add(box,'b',fmt(row.value)+' '+row.unit);
  add(box,'small',row.published+' 공개 기준 · '+(derived?'연간 − 3분기 누적':'원문 금액'));
  if(row.basis==='published'){
    add(box,'small','공시일 기준 사후 재구성 · 원문 확보 '+collectionStamp(row.collected));
  }
  const refs=quarterRefs(row);
  const anchors=add(box,'div','','line quarterLinks');
  for(const {ref,role,url} of refs){
    const label=refs.length===1?'DART 원문 금액':role+' · '+ref.q+' '+ref.cell.span;
    link(anchors,label,url);
  }
  const equation=(refs,n)=>refs.map(x=>'('+fmt(x.cell.value)+')').join(' − ')+' = '+fmt(n)+' '+row.unit;
  if(derived)add(v,'p',equation(row.sources,row.value));
  if(gap){
    add(v,'strong','3개월 공시액과 누적 차감값이 다릅니다.');
    add(v,'p',equation(gap.sources,gap.value)+' · 공시액과의 차이 '+fmt(gap.gap)+' '+row.unit+' · 원인 미확인, 공시액 유지');
  }
  for(const {ref:r,role,url:target} of refs){
    const cell=r.cell, section=r.section;
    const block=add(v,'details','','quarterRef');
    add(block,'summary',role+' · '+r.q+' '+cell.span+' · '+cell.raw+' '+row.unit);
    add(block,'p',section.section+' · '+cell.label+' · 표 '+cell.table+' · '+cell.row+'행 '+cell.col+'열');
    for(const [name,url] of [['DART 원문 금액 ↗',target],[r.published+' 접수 '+r.receipt+' ↗',r.main]]){
      const link=add(block,'a',name);
      link.href=url;link.target='_blank';link.rel='noreferrer';
    }
    add(block,'small','수집 '+section.collected+' · SHA-256 '+section.sha256);
  }
}

function quarterRefs(row){
  if(!row)return [];
  const roles=row.method==='annual_less_q3_ytd'?['연간','차감']:['공시','대조 누적','대조 차감'];
  return row.sources.concat(row.gap_check?.sources||[]).map((ref,i)=>({
    ref,role:roles[i],url:quarterCellUrl(ref.q,ref.section,ref.cell)
  }));
}
function quarterCellUrl(q,section,cell){
  // In reviewed Q1 income tables the adjacent three-month and YTD amounts coincide.
  const raw=encodeURIComponent(cell.raw);
  const second=q.endsWith('Q1')&&cell.span==='누적'&&cell.col===3;
  return section.url+'#:~:text='+(second?raw+'-,':'')+raw;
}
function paymentMatches(result,history,day){
  try{
    const {q,period,sources,paid}=result;
    if(!/^20\d\dQ[1-4]$/.test(q)||!['3개월','누적'].includes(period)||
       result.scope!=='연결'||result.issuer!=='SK하이닉스'||result.unit!=='백만원'||
       !Number.isSafeInteger(paid)||paid<0||result.published!==sources[0].published)return false;
    const derived=period==='3개월'&&!q.endsWith('1');
    if(result.method!==(derived?'ytd_difference':'reported')||
       sources.length!==(derived?2:1)||sources.length!==history.length)return false;
    for(const [i,r] of sources.entries()){
      const cell=r.cell;
      const raw='('+(-cell.value).toLocaleString('ko-KR')+')';
      const year=q.slice(0,4);
      const end=['03.31','06.30','09.30','12.31'][Number(r.q.at(-1))-1];
      if(!cell.period.includes(year+'.01.01')||!cell.period.includes(year+'.'+end))return false;
      const target='%28'+encodeURIComponent(raw.slice(1,-1))+'%29';
      if(r.q!==(i?q.slice(0,-1)+(Number(q.at(-1))-1):q)||r.published>day||
         (i&&r.published>=result.published)||!/^\d{14}$/.test(r.receipt)||
         r.receipt.slice(0,8)!==r.published.replaceAll('-','')||
         !Number.isSafeInteger(cell.value)||cell.value>=0||cell.raw!==raw||
         cell.label!=='유형자산의 취득'||cell.unit!=='백만원'||cell.col!==2||
         !r.section.url.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+r.receipt+'&')||
         r.link!==r.section.url+'#:~:text='+target||r.link!==history[i].url||
         history[i].published!==r.published)return false;
    }
    return paid===-sources[0].cell.value+(derived?sources[1].cell.value:0);
  }catch{return false;}
}
function showPayment(result){
  const box=add($('facts'),'div','','quarterAmount paymentAmount');
  $('state').textContent=result.method==='reported'?'실제 공시 · 누적 유출':'당분기 지급액 · 공시 2건';
  add(box,'small',result.issuer+' · 연결 · '+result.q+' '+result.period+' 유형자산 취득 지급액');
  add(box,'b',result.paid.toLocaleString('ko-KR')+' 백만원');
  add(box,'small',result.published+' 공시일 기준 사후 재구성 · 지급 규모는 양수로 표시');
  const anchors=add(box,'div','','line quarterLinks');
  const viewer=$('viewer');
  const operands=result.sources.map(r=>(-r.cell.value).toLocaleString('ko-KR'));
  const formula=add(viewer,'p',operands.length===2?'당분기 지급액　':'누적 지급액　','paymentFormula');
  for(const [i,r] of result.sources.entries()){
    if(i)formula.append(' − ');
    link(formula,operands[i],r.link).setAttribute('aria-label',r.q+' 누적 유출 규모 '+operands[i]+' 백만원 원문');
  }
  if(operands.length===2)formula.append(' = '+result.paid.toLocaleString('ko-KR'));
  formula.append(' 백만원');
  add(viewer,'p','현금흐름표 괄호는 유출입니다. '+(operands.length===2?'당기 누적 유출에서 직전 누적 유출을 뺍니다. ':'누적 유출 규모를 사용합니다. ')+'개별 계약 지급액이나 투자 계획과 구분합니다.');
  for(const r of result.sources){
    link(anchors,r.q+' 누적 원문',r.link);
    const proof=add(viewer,'details','','quarterRef');
    add(proof,'summary',r.q+' · '+r.cell.label+' '+r.cell.raw+' 백만원');
    add(proof,'div',r.section.section+' · 표 '+r.cell.table+' · '+r.cell.row+'행 '+r.cell.col+'열');
    link(proof,r.published+' 접수 '+r.receipt,r.link);
    add(proof,'small','원문 확보 '+collectionStamp(r.section.collected)+' · SHA-256 '+r.section.sha256);
  }
}
function showPreliminary(result,q,history,reason){
  const r=result.source;
  if(result.state!=='verified'){
    const labels={before:'잠정 공시 전',ambiguous:'질문 확인 필요',unreviewed:'검수 범위 밖',error:'검증 실패'};
    if(r||history.length||!Object.hasOwn(labels,result.state))throw Error();
    $('state').textContent=labels[result.state];
    add($('facts'),'p',reason,'muted');
    return;
  }
  const c=r.cell,metric={매출:'매출액',영업이익:'영업이익'}[q.metric];
  const expected='https://dart.fss.or.kr/report/viewer.do?rcpNo='+r.receipt+'&dcmNo='+r.version+
    '&eleId=0&offset=0&length=0&dtd=HTML#:~:text='+encodeURIComponent(c.raw);
  if(!/^\d{14}$/.test(r.receipt)||!/^\d+$/.test(r.version)||c.link!==expected||
     history[0]?.source!==r.issuer||history[0].kind!=='DART 연결 잠정 실적'||
     history[0].detail!==r.q+' '+metric+' · 표 '+c.table+' 행 '+c.row+' 열 '+c.col||
     q.scope!=='연결'||q.preferred!=='3개월'||q.unsupported||q.forecast_only)throw Error();
  if(!metric||c.label!==metric||r.issuer!=='SK하이닉스'||r.scope!=='연결'||r.unit!=='백만원'||
     r.basis!=='published'||r.published>$('day').value||history.length!==1||
     history[0].url!==c.link||history[0].published!==r.published||
     !/^2026Q[123]$/.test(r.q)||q.end!==['2026-03-31','2026-06-30','2026-09-30'][+r.q.at(-1)-1]||
     r.receipt.slice(0,8)!==r.published.replaceAll('-','')||c.table!==2||
     c.row!==(metric==='매출액'?5:7)||c.col!==3)throw Error();
  $('state').textContent='잠정 실적 · DART';
  const box=add($('facts'),'div','','quarterAmount preliminaryAmount');
  add(box,'small',r.issuer+' · 연결 · '+r.q+' 잠정 '+metric);
  const amount=add(box,'b','');
  filingAmountLink(amount,{receipt:r.receipt,cells:{value:c}},'value');
  amount.append(' 백만원');
  add(box,'small',r.published+' 공시일 기준 사후 재구성 · 정기보고서와 다를 수 있습니다.');
  add(box,'small','원문 확보 '+collectionStamp(r.ready));
}

function questionSources(panel,g,history,expected){
  if(!g||!history.length)return;
  const lines=[...$('timeline').querySelectorAll('.entry')];
  const forecasts=g.forecasts||[];
  const all=[...g.direct,...forecasts,...g.related];
  if(lines.length!==history.length||new Set(all).size!==history.length||all.length!==history.length||
     all.some(i=>!Number.isInteger(i)||!history[i]||history[i].published>$('day').value)||
     expected.length!==g.direct.length||g.direct.some((i,j)=>lines[i].querySelector('a')?.getAttribute('href')!==expected[j])){
    add(panel,'p','질문 근거 위치 재확인 필요','muted');return;
  }
  function anchors(parent,indices){
    for(const i of indices){
      const line=lines[i], item=history[i];
      for(const a of line.querySelectorAll('a')){
        const href=a.getAttribute('href');
        if(!href.includes('#:~:text=')&&!href.includes('inputs.html#'))continue;
        const label=line.dataset.reference||a.textContent.replace(/ ↗$/,'');
        const ref=link(parent,label,href);
        ref.title=item.published+' · '+item.source+' · '+item.kind;
      }
    }
  }
  if(g.direct.length){
    const main=add(panel,'div','','questionAmounts');
    add(main,'strong','금액 근거');
    anchors(main,g.direct);
  }
  if(forecasts.length){
    const comparison=$('timeline').querySelector('.inlineForecast');
    const group=add(panel,'div','','questionAmounts forecastRefs');
    group.textContent='전망 근거 대조 중';
    if(!comparison||forecasts.length!==2){group.textContent='전망 근거 확인 필요';return;}
    comparison.addEventListener('reviewed',({detail})=>{
      group.replaceChildren();
      if(!detail||forecasts.some((i,j)=>i!==detail[j])){
        group.textContent='전망 근거 확인 필요';return;
      }
      for(const item of panel.querySelectorAll('[data-needs-review]'))item.hidden=false;
      add(group,'strong','발표 전 증권사 전망 · 원인 미확인');
      anchors(group,forecasts);
    });
  }
  if(g.related.length){
    const extra=document.createElement('div');
    extra.className='questionContext';
    extra.id='questionContext';
    extra.hidden=true;
    anchors(extra,g.related);
    if(!extra.children.length)return;
    const toggle=button(panel,'참고 자료 '+extra.children.length+'개 · 직접 근거와 구분',()=>{
      extra.hidden=!extra.hidden;
      toggle.setAttribute('aria-expanded',String(!extra.hidden));
    });
    toggle.className='contextToggle';
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-controls',extra.id);
    panel.append(extra);
  }
}
function inlineForecast(timeline,q,facts,announcement,history){
  const key=({'매출':'sales','영업이익':'profit'})[q.metric];
  const day=$('day').value;
  if(!key||q.unsupported||q.ambiguous||q.forecast_only||q.scope!=='연결'||q.product||
     q.end!=='2024-09-30'||q.preferred!=='3개월'||day<'2024-10-24')return;
  const filed=day>='2024-11-14',fact=facts.find(f=>f.period==='3개월');
  if(filed?!fact:!announcement)return;
  const panel=add(timeline,'details','','inlineForecast');
  add(panel,'summary','2024년 3분기 '+q.metric+' · 전망과 실제 차이');
  const body=add(panel,'div','');
  body.setAttribute('role','status');
  if(q.compare_forecast)panel.open=true;
  let busy=false;
  panel.ontoggle=async()=>{
    if(!panel.open||busy)return;
    busy=true;
    body.textContent='전망 원문과 실적 대조 중';
    let loaded=false;
    try{
      const data=await fetchData('/reports/review?day='+day);
      loaded=true;
      if(!panel.isConnected||day!==$('day').value)return;
      if(!data.available||data.day!==day||data.q!=='2024Q3'||data.scope!=='연결'||data.unit!=='십억원'||
         data.state!==(filed?'filed':'announced')||data.reviews.length!==2)throw Error();
      const source=data.sources[key];
      const actual=filed?Number(fact.raw.replaceAll(',','')):announcement.amount*100;
      const million=x=>{
        if(!/^-?\d+(?:\.\d{1,3})?$/.test(String(x)))throw Error();
        const value=Math.round(Number(x)*1000);
        if(!Number.isSafeInteger(value))throw Error();
        return value;
      };
      if(!Number.isSafeInteger(actual)||million(data.actual[key])!==actual)throw Error();
      if(filed){
        if(source.receipt!==fact.receipt||source.section.sha256!==fact.sha256||source.section.url!==fact.url||
           source.cell.raw!==fact.raw||source.cell.span!==fact.period||source.cell.label!==fact.row_name||
           source.cell.table!==fact.tbl+1||source.cell.row!==fact.r+1||source.cell.col!==fact.c+1||
           fact.metric!==q.metric||fact.scope!==q.scope||source.published!==fact.published)throw Error();
      }else if(source.url!==announcement.url||source.excerpt_sha256!==announcement.excerpt_sha256||
               source.published!==announcement.published||source.amount!==announcement.amount)throw Error();
      const result=document.createDocumentFragment();
      const fmt=x=>(x/100).toLocaleString('ko-KR',{minimumFractionDigits:filed?2:0,maximumFractionDigits:2});
      const target=filed?factHref(fact):$('announcement').querySelector('a').href;
      link(result,(filed?'분기보고서 3개월':'회사 발표 · 반올림')+' '+fmt(actual)+'억 원',target);
      add(result,'p','차이 = 실제 − 증권사 전망 · 연결 기준','muted');
      const verified=[];
      for(const [i,item] of data.reviews.entries()){
        const r=item.forecast,f=r.values[q.metric],gap=item.gaps[key];
        const [id,broker]=[['kyobo','교보증권'],['ds','DS투자증권']][i];
        if(!gap)throw Error();
        const estimate=million(gap.published),delta=actual-estimate;
        if(item.id!==id||r.id!==id||r.broker!==broker||r.published>='2024-10-24'||
           f.period!=='3Q24E'||f.unit!=='십억원'||!Number.isSafeInteger(estimate)||
           million(f.raw.replaceAll(',',''))!==estimate||million(gap.actual_minus_published)!==delta)throw Error();
        const position=history.findIndex(h=>h.source===broker&&h.kind==='증권사 추정'&&h.published===r.published&&
             h.detail===q.metric+' '+f.raw+' 십억원 · 3Q24E · '+f.page+'쪽');
        if(position<0)throw Error();
        verified.push(position);
        const line=add(result,'p','');
        link(line,broker+' '+fmt(estimate)+'억 원',inputHref(id,q.metric));
        add(line,'span',' · 차이 '+(delta>0?'+':'')+fmt(delta)+'억 원');
        add(line,'small',' · '+r.published+' 작성');
      }
      if(key==='profit'){
        button(result,'매출과 이익률로 차이 분해',()=>{
          if(panel.isConnected&&day===$('day').value)navigate('verify',day);
        });
      }
      body.replaceChildren(result);
      panel.dispatchEvent(new CustomEvent('reviewed',{detail:verified}));
    }catch{
      panel.dispatchEvent(new CustomEvent('reviewed'));
      body.textContent=loaded?'전망과 실적 근거가 일치하지 않아 대조를 보류합니다.':
        '대조 자료를 불러오지 못했습니다. 계산 엔진 연결 상태를 확인해 주세요.';
      busy=false;
    }
  };
}
function render({intent:q,preliminary_evidence:pre,payment_evidence:payment,facts,suggestion:s,announcement,history,quarter_evidence:quarter,quarter_error:error,inventory_comparison:comparison}){
  if(payment?.state==='verified'&&!paymentMatches(payment,history,$('day').value)){rejectCell();return;}
  for(const fact of facts){
    const template=document.createElement('template');
    template.innerHTML=fact.html;
    if(!checkedCell(template.content,fact)){rejectCell();return;}
  }
  if(announcement){
    const a=$('announcement');
    const link=add(a,'a','회사 발표 ↗');
    link.href=announcement.url+'#:~:text='+encodeURIComponent(announcement.excerpt);link.target='_blank';link.rel='noreferrer';
    add(a,'strong',announcement.published+' · '+q.metric+' '+announcement.amount.toLocaleString('ko-KR')+'억 원');
    const d=add(a,'details','');
    add(d,'summary','회사 발표 원문 · 억 원 단위 · 별도 수치로 사용하지 않음');
    add(d,'div','회사 발표 첫 문단 · '+announcement.locator,'muted');
  }
  $('state').textContent=facts.length?'실제 공시 · '+facts.length+'셀':announcement?'회사 발표 · DART 미확인':'미확인';
  $('intent').textContent=q.unsupported?'지원 범위 밖':(q.product?q.product+' ':'')+q.metric+' · '+q.label+' · '+q.scope;
  if(q.metric==='재고' && !q.unsupported){
    add($('intent'),'div',q.inventory_unmatched?'요청한 대상·단위 미확인 · 자사 금액 표시 제외':'자사 장부금액 이력 · 고객사 및 수량은 미확인','muted');
  }
  if(pre){
    try{
      if(facts.length||announcement||quarter||payment)throw Error();
      showPreliminary(pre,q,history,s.reason);
    }catch{rejectCell();return;}
  }
  else if(payment?.state==='verified')showPayment(payment);
  else if(quarter) showQuarter(quarter);
  else if(error){
    $('state').textContent='검증 실패';
    add($('facts'),'p',error+' · 금액 표시 보류');
  }
  else if(!facts.length) add($('facts'),'p',q.ambiguous?'비교 기준 확인 전 · 가이던스 미저장':'조회 가능한 DART 검수 셀이 없습니다.','muted');
  if(!pre&&!facts.length&&!quarter&&!announcement&&!error&&(q.unsupported||s.rule==='S0'||q.metric==='미등록')){
    const help=add($('facts'),'div','','guidedHelp');
    add(help,'p','한 분기와 항목 하나를 지정하세요. 예시 · 2024Q3 연결 매출. 기준일에 공개된 자료만 표시됩니다.');
    button(help,'분기와 항목 선택하기',()=>{
      $('guidedQuery').open=true;
      $('guidedQuarter').focus();
    });
  }
  facts.forEach((f,i)=>{
    const b=button($('facts'),f.period+' · '+(f.start?f.start+' ~ ':'')+f.end,()=>openFact(f,i));
    add(b,'b',f.eok+'억 원');add(b,'small',f.raw+' '+f.unit+' ↗');
  });
  if(facts.length) openFact(facts[0],0);
  if(comparison){
    const ref=comparison.sources[0], cell=ref.cell;
    const box=add($('viewer'),'div','','quarterRef');
    add(box,'strong','연말 재무상태표와 후속 주석 일치');
    add(box,'div',facts[0].end+' 잔액 · '+cell.raw+' 백만원 · 두 공시의 동일 잔액');
    const link=add(box,'a',ref.published+' 사업보고서 원문 · 표 '+cell.table+' · '+cell.row+'행 '+cell.col+'열 ↗');
    link.href=quarterCellUrl(ref.q,ref.section,cell);link.target='_blank';link.rel='noreferrer';
    add(box,'small','접수 '+ref.receipt+' · SHA-256 '+ref.section.sha256);
  }
  if(q.compare_forecast&&!error&&$('day').value<'2024-10-24')
    add($('facts'),'p','기준일에 실제 실적이 공개되지 않아 전망과의 차이를 계산할 수 없습니다.','muted');
  const brokerIds={'DS투자증권':'ds','교보증권':'kyobo'};
  const label=q.metric==='출하'?q.product+' 출하':q.metric;
  if(q.forecast_held){
    const message=q.metric==='출하'?label+' 추정 검토 보류 · 해당 추정을 근거에서 제외했습니다.':
      '전망 원문 재확인 필요 · 해당 추정과 두 증권사 대조를 보류합니다.';
    const notice=add($('timeline'),'p',message,'forecastHold');
    for(const name of q.held_sources||[]){
      if(Object.hasOwn(brokerIds,name)&&inputAnchors.ds[label])
        link(notice,' · '+name+' '+label+' 원문 재검토',inputHref(brokerIds[name],label));
    }
  }
  if(history.length){
    const timeline=$('timeline');
    add(timeline,'h3','공개 이력 · '+history.length+'개 근거');
    if(!error&&!pre&&!payment&&!q.forecast_held)inlineForecast(timeline,q,facts,announcement,history);
    if(!pre&&!facts.length&&!announcement&&!quarter&&!error&&!payment)$('state').textContent=history.every(x=>x.kind==='증권사 추정')?'실적 미확인 · 증권사 추정만 있음':q.metric==='장비'?'관련 근거 · 동일 건 미확인':'발언 인용 · 실적 미확인';
    if(!pre&&q.forecast_only)$('state').textContent='증권사 추정 · 실제값 제외';
    const refs=quarterRefs(quarter||comparison);
    for(const item of history){
      const line=add(timeline,'div','','entry');
      if(contractLinks(line,item,item.detail,item.published+' · '+item.source+' · '+item.kind))continue;
      const a=add(line,'a',item.published+' · '+item.source+' · '+item.kind+' ↗');
      const call=item.url==='https://www.fnnews.com/news/202407250919210691'&&
        ['DRAM','NAND'].includes(item.product)&&item.target&&item.detail.endsWith('“'+item.target+'”');
      const broker=item.kind==='증권사 추정'&&brokerIds[item.source];
      const fact=facts.find(f=>f.url===item.url&&item.detail===f.end+' · '+f.row_name+' / '+f.col_name+' / '+f.raw+' '+f.unit);
      const original=refs.find(({ref,role})=>item.kind==='DART 연결 · '+role&&
        item.url===ref.section.url&&item.published===ref.published);
      if(original)a.href=original.url;
      else if(fact)a.href=factHref(fact);
      else if(broker&&inputAnchors.ds[label])a.href=inputHref(broker,label);
      else if(announcement&&item.url===announcement.url)a.href=$('announcement').querySelector('a').href;
      else if(call)a.href=item.url+'#:~:text='+encodeURIComponent(item.target);
      else a.href=item.url;
      if(original)line.dataset.reference=original.role+' · '+original.ref.q+' '+original.ref.cell.span;
      else if(fact)line.dataset.reference='DART · '+fact.end+' '+fact.period;
      else if(payment?.state==='verified')line.dataset.reference=payment.sources.find(r=>r.link===item.url)?.q+' 누적 유출';
      else if(broker)line.dataset.reference=item.source+' · '+label+' 추정';
      a.target='_blank';a.rel='noreferrer';
      add(line,'div',call?'2024년 3분기 '+item.product+' 출하 계획 · 보도 원문 첫 문단':item.detail,'muted');
    }
  }
  const panel=$('panel');
  add(panel,'h3','현재 가설');add(panel,'div',s.hypothesis);
  const card=add(panel,'article','');
  add(card,'small','추천 질문　/　'+s.rule);add(card,'div',s.question);
  add(panel,'h3','추천 이유');add(panel,'div',s.reason);
  add(panel,'p',s.basis,'questionBasis');
  const needsReview=['GAP_S','GAP_P'].includes(s.rule);
  if(needsReview)for(const node of panel.children){
    node.dataset.needsReview='';node.hidden=true;
  }
  const operands=payment?.state==='verified'?payment.sources.map(r=>r.link):
    pre?.source?[pre.source.cell.link]:facts.length?[factHref(facts[0])]:
    announcement?[$('announcement').querySelector('a').href]:
    quarter?quarter.sources.map(r=>quarterCellUrl(r.q,r.section,r.cell)):[];
  questionSources(panel,s.grounding,history,operands);
  const audit=add(panel,'details','');
  if(needsReview){audit.dataset.needsReview='';audit.hidden=true;}
  add(audit,'summary','질문 우선순위 '+s.score+'/6 · 선정 내역');
  add(audit,'p','영향도 + 가설 구분력 + 답변 가능성. 각 0~2점의 규칙 평가이며 확률이 아닙니다. 동점은 공개 근거를 우선합니다.','muted');
  for(const item of s.audit){
    const reason=item.excluded?'제외 · '+item.excluded:(item.rule===s.rule?'선정':'후순위');
    add(audit,'div',item.rule+' · '+item.hypothesis+' · '+item.points.join('+')+' · '+reason+' · '+item.basis,'muted');
  }
  const groups={...s.choices,...s.controls};
  if(q.metric==='재고'&&!q.unsupported){
    if(!q.owner||answers.owner) groups.owner=['자사','고객사'];
    if(!q.unit||answers.unit) groups.unit=['금액','수량'];
    if(answers.cause&&q.inventory_trend) groups.cause=q.rising?
      (q.unit==='수량'?['생산 확대','출하 둔화']:['수량 증가','단가 상승']):
      (q.unit==='수량'?['출하 증가','감산']:['수량 감소','평가 변동']);
  }
  if(answers.base)groups.base=['올해 추정치','전년 확정치'];
  const labels={demand:'주문 증가 원인',commitment:'물량 확보 단계',shipment:'출하량의 성격',stage:'진행 단계',delay:'영향 단계',driver:'매출 변화 요인',owner:'대상',unit:'기준',cause:q.rising?'증가 원인':'감소 가정',base:'비교 기준'};
  if(Object.keys(groups).length) add($('answers'),'h3','모의 답변 · 선택 시 기록');
  for(const key of Object.keys(labels)){
    if(!groups[key])continue;
    add($('answers'),'div',labels[key],'muted');
    for(const val of groups[key]){
      const b=button($('answers'),val,()=>{
        if(answers[key]===val)delete answers[key];else answers[key]=val;
        if(['owner','unit'].includes(key))delete answers.cause;
        record();refresh();
      });
      b.classList.toggle('active',answers[key]===val);
    }
  }
}
function answerNote(){
  const area=$('answers');
  add(area,'h3','답변 메모 · 모의 IR');
  const field=add(area,'textarea',note);
  field.placeholder='추가 답변은 기록용이며 질문 계산에는 선택지만 반영합니다.';
  field.setAttribute('aria-label','답변 메모');
  field.maxLength=1000;
  field.oninput=()=>{note=field.value;};
  button(area,'답변 기록',record);
}
function refresh(){
  const id=++revision;clearTimeout(timer);
  if($('sourceDialog').open)$('sourceDialog').close();
  for(const key of ['facts','viewer','panel','answers','intent','state','announcement','timeline'])$(key).replaceChildren();
  if(!$('memo').value.trim()||!$('day').value)return;
  timer=setTimeout(async()=>{
    const topic=productMemoTopic($('memo').value,$('scope').value);
    if(topic){
      await showProductMemo($('day').value,id,topic);
      return;
    }
    if(marginComparison($('memo').value,$('scope').value)){
      await showMarginMemo($('day').value,id);
      return;
    }
    try{
      const res=await deskFetch('/query',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...snapshot(),note:undefined,speech:undefined})});
      if(!res.ok)throw Error();
      const result=await res.json();
      if(id===revision){render(result);answerNote();}
    }catch{if(id===revision)$('state').textContent='조회 실패 · 계산 엔진 상태 확인';}
  },130);
}
log();refresh();


;
const view = document.querySelector('#research');
const desk = document.querySelector('main');
let generation = 0;
// One active screen. The two monitor modes share a container.
function navigate(target,profitDay=null){
  const pages=[
    ['desk','desk',desk],['reports','compare',view,loadReports],
    ['model','model',$('simulation'),setupModel],['coverage','coverage',$('graph'),loadRelations],
    ['monitor','watch',watchView,loadWatch],['replay','replay',watchView,loadWatch],
    ['verify','verify',$('verification'),()=>showVerification(profitDay?'kyobo-영업이익':undefined,profitDay)],
    ['industry','industry',$('industryView'),loadIndustry],
    ['brief','brief',$('briefView'),loadBrief],
    ['prediction','prediction',$('predictionView'),()=>loadPrediction()],
    ['market','market',$('marketView'),loadMarket],
    ['investment','investment',$('investmentView'),loadInvestment],
    ['sectors','sectors',$('sectorsView'),loadSectors]
  ];
  const chosen=pages.find(([name])=>name===target);
  if(!chosen)return;
  if(target!=='desk')cancelVoice();
  for(const [name,id,box] of pages){
    box.hidden=box!==chosen[2];
    $(id).classList.toggle('active',name===target);
    if(name===target)$(id).setAttribute('aria-current','page');
    else $(id).removeAttribute('aria-current');
  }
  $('sectorTitle').hidden=target!=='sectors';
  $('realIssuer').hidden=['replay','sectors'].includes(target);
  $('dataTags').hidden=target==='replay';
  $('fiction').hidden=target!=='replay';
  const tools=document.querySelector('nav');
  if(tools.scrollWidth>tools.clientWidth){
    const active=$(chosen[1]).getBoundingClientRect(), bounds=tools.getBoundingClientRect();
    if(active.left<bounds.left||active.right>bounds.right)
      tools.scrollLeft+=active.left-bounds.left-(bounds.width-active.width)/2;
  }
  window.scrollTo(0,0);
  if(target==='desk')alignEvidence();
  else chosen[3](target);
}
$('compare').onclick=()=>navigate('reports');
$('desk').onclick=()=>navigate('desk');
$('day').addEventListener('input',()=>{if(!view.hidden)loadReports();});
function showSource(report,label,day,box=$('source')){
  const f=report.values[label];
  box.replaceChildren();
  add(box,'strong',report.broker+' · '+label+' · '+f.raw.replace(/,$/,'')+' ('+f.unit+')');
  const href=inputHref(report.id,label);
  link(box,'원문 위치 새 탭에서 열기',href);
  add(box,'p',f.period+' · '+f.page+'쪽 · 좌표 '+f.bbox.join(', ')+' pt','muted');
  const frame=add(box,'iframe','');
  frame.title=report.broker+' '+label+' 원문 위치';
  frame.referrerPolicy='no-referrer';
  frame.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');
  frame.src=href;
  add(box,'p','SHA-256 '+report.sha256,'muted');
  
}
async function loadReports(){
  const ticket=++generation, day=$('day').value;
  view.replaceChildren();
  if(!day)return;
  const wrap=add(view,'section','');
  add(wrap,'h2','2024년 3분기 사전 전망');
  add(wrap,'p','증권사 추정 · 원문 수치를 선택하면 근거를 확인할 수 있습니다.','muted');
  try{
    const res=await deskFetch('/reports?day='+day);
    if(!res.ok)throw Error();
    const {reports,differences}=await res.json();
    if(ticket!==generation)return;
    if(!reports.length){add(wrap,'p','기준일까지 공개된 사전 리포트가 없습니다.');return;}
    const table=add(wrap,'table','');
    const head=add(table,'tr','');
    add(head,'th','지표');
    for(const r of reports)add(head,'th',r.broker+'\n'+r.published);
    if(reports.length===2)add(head,'th','DS − 교보');
    for(const label of ['매출','영업이익','DRAM 출하','DRAM ASP','NAND 출하','NAND ASP']){
      const tr=add(table,'tr','');
      const col=add(tr,'td',label);
      add(col,'div',reports[0].values[label].unit,'muted');
      for(const r of reports){
        const f=r.values[label];
        const b=button(add(tr,'td',''),f.raw.replace(/,$/,''),event=>{
          for(const other of table.querySelectorAll('button'))other.classList.remove('active');
          b.classList.add('active');showSource(r,label,day);
          if(event?.isTrusted)$('source').querySelector('iframe').scrollIntoView({block:'center'});
        });
        b.setAttribute('aria-label',r.broker+' '+label);
      }
      if(reports.length===2)add(tr,'td',differences[label]??'검토 보류').dataset.delta=label;
    }
    add(wrap,'p','출하는 비트 출하량, ASP는 평균판매가격의 전분기 대비 변화율입니다. 두 전망의 작성일이 달라 정보 차이도 포함됩니다.');
    for(const r of reports)if(r.warning)add(wrap,'aside',r.broker+' · '+r.warning);
    const source=add(view,'section','');
    add(source,'h2','원문 근거');
    add(source,'div','').id='source';
    table.querySelector('button').click();
    if(reports.length===2){showBrokerBridge(day,ticket);showBrokerReview(day,ticket);}
  }catch{add(wrap,'p','리포트 조회에 실패했습니다.');}
}

async function showBrokerBridge(day,ticket){
  const panel=add(view,'section','','brokerBridge');
  add(panel,'h2','가격과 출하 가정으로 설명되는 차이');
  const body=add(panel,'div','공통 모형 계산 중…');
  try{
    const data=await fetchData('/reports/bridge?day='+day);
    if(ticket!==generation||!panel.isConnected)return;
    if(data.model_held&&data.day===day){
      body.textContent='공통 모형 입력 검토 보류 · 발표 전망은 원문에서 확인하세요.';
      return;
    }
    if(!data.available||data.day!==day||data.mode!=='common_basis_simulation')throw Error();
    body.replaceChildren();
    add(body,'p','모의 분석 · 교보증권에서 DS투자증권으로 가격과 출하 가정만 바꿨습니다. 두 보고서의 발행일이 달라 차이의 원인을 확정할 수 없습니다.');
    const table=predTable(body,['십억원','발표 전망 차이\nDS − 교보','공통 모형 효과','미설명분']);
    for(const [name,r] of Object.entries(data.totals)){
      predRow(table,[name,...[r.published_change,r.modeled_change,r.unexplained].map(x=>x===null?'검토 보류':amount(x))]);
    }
    add(body,'p','미설명분 = 발표 전망 차이 − 공통 모형 효과. 실제 실적과의 오차는 포함하지 않습니다.','muted');
    const detail=add(body,'details','');
    add(detail,'summary','제품별 가격·출하 효과와 공통 입력 원문');
    const factors=predTable(detail,['항목','교보 → DS\n전분기 대비','매출 증감','영업이익 증감']);
    for(const effect of data.effects){
      const a=data.assumptions.find(x=>x.key===effect.key);
      const name=a?a.label:effect.key.split('_')[0].toUpperCase()+' 가격 × 출하';
      predRow(factors,[name,a?a.before+'% → '+a.after+'%':'교차 효과',amount(effect.sales),amount(effect.profit)]);
    }
    add(detail,'p','제품별 전기 매출에 가격과 출하 배수를 곱합니다. 두 변화율을 함께 바꿀 때 추가로 발생한 매출은 교차 효과로 분리합니다. 영업이익 증감은 매출 증감에 2분기 매출총이익률을 곱한 값입니다.');
    for(const [kind,labels] of [['ds',['DRAM 전기매출','NAND 전기매출','기타 매출']],['dart',['매출','매출원가','판관비']]]){
      const row=add(detail,'div','','cashLine');
      add(row,'strong',kind==='ds'?'DS 공통 입력 · 십억원':'DART 2분기 · 백만원');
      for(const label of labels){
        const f=kind==='ds'?data.reports[1].values[label]:data.previous[label];
        link(row,label+' '+f.raw,inputHref(kind,label));
      }
    }
    add(detail,'p','공통 모형은 2분기 연결 매출원가율과 판관비를 고정합니다. 위 전망표의 숫자를 선택하면 각 보고서의 원문 위치가 열립니다.','muted');
  }catch{
    body.textContent='공통 모형 계산을 확인할 수 없습니다. 위 표에서 발표 전망과 원문을 확인하세요.';
  }
}

async function verifyQ3Sources(data,day){
  const state=day<'2024-10-24'?'pending':day<'2024-11-14'?'announced':'filed';
  const pins={
    announced:'2729ec8e35acd2ca5c944b971766ca516e25e3ac96e92fe7668be87828009d8a',
    filed:'70d3dd57fe8f288c9af1d9d38c8ba03ad89f58ccb3fba602b99064f0f7430c9b'
  };
  if(state!==data.state||!Object.hasOwn(pins,state))throw Error();
  if(await reviewFingerprint([data.actual,data.sources])!==pins[state])throw Error();
}
async function reviewFingerprint(values){
  const raw=JSON.stringify(values,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
function checkedAmount(value,expected){
  if(typeof value!=='string'||!/^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(value)||
     !Number.isFinite(Number(value))||!Number.isFinite(expected)||Math.abs(Number(value)-expected)>1e-7)throw Error();
}
function checkProfitEffects(bridge,actual,values){
  const sales=Number(values['매출']),cost=Number(values['매출원가']),sga=Number(values['판관비']);
  const revenue=Number(actual.sales);
  if(sales<=0||revenue<=0){
    if(bridge.available!==false)throw Error();
    return;
  }
  if(!bridge.available||bridge.formula!=='sales-first-v1'||bridge.price_effect!==null||bridge.volume_effect!==null)throw Error();
  const effects=bridge.effects;
  checkedAmount(effects.sales,(revenue-sales)*(1-cost/sales));
  checkedAmount(effects.cost_rate,revenue*cost/sales-Number(actual.cost));
  checkedAmount(effects.sga,sga-Number(actual.sga));
  checkedAmount(bridge.total,Number(actual.profit)-Number(values['영업이익']));
  checkedAmount(bridge.total,Number(effects.sales)+Number(effects.cost_rate)+Number(effects.sga));
}
async function checkBrokerOutcomes(data){
  if(data.q!=='2024Q3'||data.scope!=='연결'||data.unit!=='십억원'||data.model_formula!=='kyobo-to-ds-pq-v1'||
     data.reviews.map(r=>r.id).join()!=='kyobo,ds')throw Error();
  const reports=data.reviews.map(r=>r.forecast);
  if(await reviewFingerprint([data.previous,reports])!=='b90341eeb45746c4e219d25124ffc54d7a0b5ec32e90cdbc20fb936a7692623b')throw Error();
  const prior=key=>Number(data.previous[key].raw.replaceAll(',',''))/1000;
  const ds=key=>Number(reports[1].values[key].value);
  for(const item of data.reviews){
    if(item.id!==item.forecast.id||item.forecast.published>data.day)throw Error();
    const value=key=>Number(item.forecast.values[key].value);
    const held=item.model_held===true;
    const model={};
    if(!held){
      model['매출']=ds('기타 매출');
      for(const name of ['DRAM','NAND']){
        model['매출']+=ds(name+' 전기매출')*(1+value(name+' ASP')/100)*(1+value(name+' 출하')/100);
      }
      model['매출원가']=model['매출']*prior('매출원가')/prior('매출');
      model['판관비']=prior('판관비');
      model['영업이익']=model['매출']-model['매출원가']-model['판관비'];
    }
    for(const [key,label] of [['sales','매출'],['profit','영업이익']]){
      const g=item.gaps[key];
      if(g===null)continue;
      checkedAmount(g.published,value(label));
      checkedAmount(g.actual_minus_published,Number(data.actual[key])-value(label));
      if(held){
        if(g.modeled!==null||g.actual_minus_model!==null||g.model_minus_published!==null)throw Error();
      }else{
        checkedAmount(g.modeled,model[label]);
        checkedAmount(g.actual_minus_model,Number(data.actual[key])-model[label]);
        checkedAmount(g.model_minus_published,model[label]-value(label));
      }
    }
    if(!held&&data.state==='filed')checkProfitEffects(item.model_profit_bridge,data.actual,model);
    else if(item.model_profit_bridge!==null)throw Error();
  }
}
function renderQ3Sources(body,data){
  const filed=data.state==='filed';
  const refs=add(body,'div','','cashLine');
  if(filed){
    add(refs,'strong','DART 연결 3개월 · '+data.sources.sales.published+' · 백만원');
    for(const [key,label] of Object.entries({sales:'매출',cost:'매출원가',sga:'판관비',profit:'영업이익'})){
      const r=data.sources[key],c=r.cell;
      const a=link(refs,label+' '+c.raw,quarterCellUrl(r.q,r.section,c));
      a.title='표 '+c.table+' · '+c.row+'행 '+c.col+'열';
    }
  }else{
    const r=data.sources.sales;
    link(refs,r.published+' 회사 실적 발표 첫 문단',r.url+'#:~:text='+encodeURIComponent(r.excerpt));
    add(body,'p','억원 단위로 반올림된 발표값입니다. 원가율과 판관비 효과는 분기보고서가 확인되면 표시합니다.');
  }
}
async function showBrokerReview(day,ticket){
  const panel=add(view,'section','','brokerReview');
  add(panel,'h2','2024년 3분기 · 실제 실적과 전망 오차');
  const body=add(panel,'div','공개된 실적 확인 중…');
  try{
    const data=await fetchData('/reports/review?day='+day);
    if(ticket!==generation||!panel.isConnected)return;
    if(!data.available||data.day!==day)throw Error();
    if(data.state==='pending'){
      body.textContent='기준일까지 확인된 회사 실적 발표가 없습니다.';
      return;
    }
    if(!['announced','filed'].includes(data.state))throw Error();
    body.replaceChildren();
    const filed=data.state==='filed';
    const fmt=x=>x===null?'검토 보류':Number(x).toLocaleString('ko-KR',{minimumFractionDigits:3,maximumFractionDigits:3});
    await Promise.all([verifyQ3Sources(data,day),checkBrokerOutcomes(data)]);
    if(ticket!==generation||!body.isConnected)return;
    renderQ3Sources(body,data);
    add(body,'p','실제 − 전망이 양수이면 실적이 전망보다 높았습니다. 아래 금액은 십억원 단위입니다.');
    const gaps=predTable(body,['증권사 · 항목','실제','발표 전망','공통 모형','실제 − 전망','실제 − 모형','모형 − 전망']);
    for(const item of data.reviews){
      for(const [key,label] of [['sales','매출'],['profit','영업이익']]){
        const g=item.gaps[key];
        if(g===null){
          predRow(gaps,[item.forecast.broker+' · '+label,fmt(data.actual[key]),'검토 보류','—','—','—','—']);
          continue;
        }
        const row=predRow(gaps,[item.forecast.broker+' · '+label,fmt(data.actual[key]),'',fmt(g.modeled),
          fmt(g.actual_minus_published),fmt(g.actual_minus_model),fmt(g.model_minus_published)]);
        link(row.cells[2],fmt(g.published),inputHref(item.id,label));
      }
    }
    add(body,'p','실제 − 전망 = (실제 − 모형) + (모형 − 전망). 각 항목을 반올림해 표시하므로 끝자리에 차이가 날 수 있습니다.','muted');
    if(!filed)return;
    const detail=add(body,'details','');
    add(detail,'summary','공통 모형의 영업이익 오차 분해 · 십억원');
    const effects=predTable(detail,['가격·출하 가정','매출 효과','원가율 효과','판관비 효과','실제 − 모형']);
    for(const item of data.reviews){
      if(item.model_held){
        predRow(effects,[item.forecast.broker,'검토 보류','—','—','—']);
        continue;
      }
      const b=item.model_profit_bridge,e=b.effects;
      predRow(effects,[item.forecast.broker,...[e.sales,e.cost_rate,e.sga,b.total].map(fmt)]);
    }
    add(detail,'p','모형의 매출총이익률로 매출 변화를 먼저 계산하고, 실제 매출에 원가율 차이를 적용한 뒤 판관비 차이를 더했습니다. 실제 제품별 가격과 출하량의 기여도는 확인되지 않았습니다.','muted');
  }catch{
    body.textContent='실적 근거나 계산을 검증할 수 없어 오차 표시를 보류했습니다.';
  }
}

;
let rollingActive='product';
let interimBasis='collected';
function rollingMenu(host){
  const bar=add(host,'div','','rollingMenu');
  for(const [title,key] of [['제품별 · 2024년 3분기','product'],['연결 손익 · 1~4분기','rolling'],['2026년 실제 실적','interim']]){
    const tab=button(bar,title,()=>{if(rollingActive!==key){rollingActive=key;setupModel();}});
    tab.classList.toggle('active',key===rollingActive);
    tab.setAttribute('aria-pressed',String(key===rollingActive));
  }
  if(rollingActive==='interim')interimPanel(host);
  if(rollingActive==='rolling')rollingPanel(host);
  return rollingActive!=='product';
}
function interimBridge(row,prior){
  function amounts(item){
    const values={};
    for(const key of ['sales','cost','sga','profit']){
      const c=item.cells[key];
      if(c.span!=='3개월'||!Number.isSafeInteger(c.value)||!c.link.includes('rcpNo='+item.receipt+'&'))throw Error();
      if(c.raw!==c.value.toLocaleString('ko-KR')||!c.link.endsWith('#:~:text='+encodeURIComponent(c.raw)))throw Error();
      values[key]=c.value;
    }
    if(values.sales<=0||values.sales-values.cost-values.sga!==values.profit)throw Error();
    return values;
  }
  const now=amounts(row);
  const rates={cost:100*now.cost/now.sales,profit:100*now.profit/now.sales};
  if(!prior){
    if(row.q!=='2026Q1')throw Error();
    return {rates};
  }
  if(prior.q!=='2026Q'+(Number(row.q.slice(-1))-1)||prior.published>=row.published)throw Error();
  const before=amounts(prior);
  const change={sales:now.sales-before.sales,cost:before.cost-now.cost,
    sga:before.sga-now.sga,profit:now.profit-before.profit};
  if(change.sales+change.cost+change.sga!==change.profit)throw Error();
  return {rates,change};
}
function interimAnalysis(card,row,prior){
  const {rates,change}=interimBridge(row,prior);
  const box=add(card,'details','','interimAnalysis');
  const title='원가율 '+rates.cost.toFixed(2)+'% · 영업이익률 '+rates.profit.toFixed(2)+'%';
  add(box,'summary',title);
  add(box,'p','당분기 매출원가와 영업이익을 각각 매출로 나눈 비율입니다.');
  const labels={sales:'매출',cost:'매출원가',sga:'판관비',profit:'영업이익'};
  const signed=n=>n.toLocaleString('ko-KR',{signDisplay:'exceptZero'});
  if(change){
    add(box,'strong',prior.q+' 대비 영업이익 '+signed(change.profit)+'백만원');
    add(box,'p','매출 증가분을 더하고 원가와 판관비 증가분을 뺍니다. 아래 부호는 영업이익에 미친 방향입니다.');
  }else add(box,'p','이 표의 첫 분기여서 전분기 비교를 생략합니다.','muted');
  for(const [key,label] of Object.entries(labels)){
    const line=add(box,'div','','interimDetail');
    add(line,'strong',label+(change?'　'+signed(change[key]):''));
    for(const item of prior?[prior,row]:[row]){
      const cell=item.cells[key];
      const a=link(line,item.q+'　'+cell.raw,cell.link);
      a.setAttribute('aria-label',item.q+' '+label+' '+cell.raw+' 원문');
    }
  }
  add(box,'p','연결 손익만으로 가격·출하량·제품 구성별 효과를 구분할 수 없습니다.','muted');
}
function interimPanel(host){
  const panel=add(host,'section','','rollingPanel interimPanel');
  const day=$('day').value;
  add(panel,'h2','SK하이닉스 · 2026년 분기 실적');
  const controls=add(panel,'div','','line');
  const select=add(controls,'select','');
  select.setAttribute('aria-label','분기 조회 기준');
  select.add(new Option('원문 확보일 기준','collected'));
  select.add(new Option('공시일 기준 · 사후 재구성','published'));
  select.value=interimBasis;
  select.onchange=()=>{interimBasis=select.value;setupModel();};
  if(day!=='2026-12-31')button(controls,'2026-12-31 기준으로 보기',()=>asOf('2026-12-31'));
  add(panel,'p',day+' 한국 시각 일 마감 · '+(interimBasis==='published'?
    '공시일로 복원한 자료입니다. 당시 시스템 보유 여부와 장중 공개 시각은 확인되지 않았습니다.':
    '계산에 필요한 원문을 모두 확보한 분기만 표시합니다.'),'muted');
  const out=add(panel,'div','공시 확인 중…','interimResults');
  out.setAttribute('aria-live','polite');
  const basis=interimBasis;
  fetchData('/interim?day='+day+'&basis='+basis).then(data=>{
    if(!out.isConnected)return;
    if(data.day!==day||data.basis!==basis||data.scope!=='연결'||data.unit!=='백만원')throw Error();
    out.replaceChildren();
    if(!data.rows.length){
      add(out,'aside','선택한 기준일까지 조회할 수 있는 2026년 분기 실적이 없습니다.');
      return;
    }
    add(out,'p','연결 · 백만원 · 금액을 누르면 DART 원문 위치가 열립니다. 유형자산 취득 지급액은 회사 전체 기준입니다.');
    const grid=add(out,'div','','rollingGrid');
    for(const [index,row] of data.rows.entries()){
      const card=add(grid,'div','','rollingCard interimCard');
      add(card,'strong',row.q+' · 실제');
      add(card,'div','공시 '+row.published,'muted');
      const field=(parent,label,c,period=row.q)=>{
        const line=add(parent,'div','','interimLine');
        add(line,'span',label);
        const a=link(line,c.raw,c.link);
        a.title=period+' '+c.span+' · 표 '+c.table+' · '+c.row+'행 '+c.col+'열';
        a.setAttribute('aria-label',period+' '+label+' '+c.raw+' 원문');
      };
      const metrics={sales:'매출',cost:'매출원가',sga:'판관비',profit:'영업이익'};
      for(const [key,label] of Object.entries(metrics))field(card,label,row.cells[key]);
      field(card,'기말 재고',row.cells.inventory);
      const paid=add(card,'details','','interimPaid');
      add(paid,'summary','유형자산 지급액 '+row.paid.toLocaleString('ko-KR'));
      add(paid,'p','괄호는 현금 유출입니다. '+(row.paid_sources.length===1?'1분기 누적 유출의 절댓값입니다.':'당기 누적 유출 규모에서 직전 누적 유출 규모를 뺍니다.'));
      for(const q of row.paid_sources){
        const source=data.rows.find(r=>r.q===q);
        field(paid,q+' 누적',source.cells.outflow,q);
      }
      const proof=add(card,'details','','interimProof');
      add(proof,'summary','누적 손익과 공시 판본');
      for(const [key,label] of Object.entries(metrics))field(proof,label+' 누적',row.cells[key+'_ytd']);
      add(proof,'p','접수 '+row.receipt+' · 원문 확보 완료 '+collectionStamp(row.collected));
      for(const s of row.sections)add(proof,'p',s.section+' · '+collectionStamp(s.collected)+' · SHA-256 '+s.sha256,'muted');
      interimAnalysis(card,row,data.rows[index-1]);
    }
  }).catch(()=>{out.textContent='분기 자료를 검증하지 못했습니다. 기준일을 다시 선택해 주세요.';});
}
function filingAmountLink(td,ref,key){
  const cell=ref.cells[key],url=new URL(cell.link);
  if(url.origin!=='https://dart.fss.or.kr'||url.pathname!=='/report/viewer.do'||
     url.searchParams.get('rcpNo')!==ref.receipt||!Number.isSafeInteger(cell.value)||
     cell.raw!==cell.value.toLocaleString('en-US')||url.hash!=='#:~:text='+encodeURIComponent(cell.raw))throw Error();
  td.replaceChildren();
  link(td,cell.raw,cell.link);
}

function knownNotice(parent,row,day){
  const ref=row.known_preliminary;
  if(!ref)return;
  if(ref.backtest!==false||ref.published>day||!/^2026Q[123]$/.test(row.q)||
     ref.receipt.slice(0,8)!==ref.published.replaceAll('-',''))throw Error();
  const box=add(parent,'aside',row.q+' · '+ref.published+' 잠정치 공개 후 모의 · 예측력 평가 제외','knownNotice');
  for(const [k,label] of [['sales','매출'],['profit','영업이익']]){
    box.append(' · '+label+' ');
    filingAmountLink(add(box,'span',''),ref,k);
  }
  box.append(' 백만원');
}

async function preliminaryNotice(parent,day,projection){
  const quarters=projection.filter(s=>/^2026Q[123]$/.test(s.q)&&s.timing.state==='ended').map(s=>s.q);
  if(!quarters.length)return;
  const host=add(parent,'section','잠정 공시 확인 중…','preliminaryNotice');
  try{
    const data=await fetchData('/preliminary?day='+day+'&basis=published');
    if(!host.isConnected)return;
    if(data.day!==day||data.basis!=='published'||data.unit!=='백만원'||data.scope!=='연결'||
       data.issuer!=='SK하이닉스'||new Set(data.rows.map(r=>r.q)).size!==data.rows.length)throw Error();
    host.replaceChildren();
    for(const q of quarters){
      const r=data.rows.find(item=>item.q===q);
      if(!r){
        add(host,'aside',q+' · 분기 종료 후 모의입니다. 기준일 현재 검수한 잠정 공시가 없습니다.');
        continue;
      }
      const f=r.filed;
      if(r.published>day||(f&&(f.published>day||f.published<=r.published)))throw Error();
      add(host,'aside',q+' · '+r.published+' 잠정실적 공개 후 모의입니다. 예측력 평가에서 제외하세요.');
      const box=add(host,'details','');
      add(box,'summary',q+' 잠정실적과 정기보고서 대조 · 연결 백만원');
      add(box,'p','한국 시각 기준일 말 공개 자료로 재구성했습니다. 모의 가정에는 반영하지 않습니다. 금액을 누르면 해당 공시 셀이 열립니다.','muted');
      const table=predTable(box,['항목','잠정 '+r.published,f?'정기 '+f.published:'정기 미확인','정기 − 잠정']);
      for(const [k,label] of [['sales','매출'],['profit','영업이익']]){
        if(f&&f.difference[k]!==f.cells[k].value-r.cells[k].value)throw Error();
        const tr=predRow(table,[label,'—','—',f?f.difference[k].toLocaleString('ko-KR'):'—']);
        filingAmountLink(tr.cells[1],r,k);
        if(f)filingAmountLink(tr.cells[2],f,k);
      }
      add(box,'small','실제 수집 (KST) · 잠정 '+r.ready.slice(0,19).replace('T',' ')+(f?' · 정기 '+f.collected.slice(0,19).replace('T',' '):''));
    }
  }catch{
    host.textContent='잠정 공시 확인 실패 · 이 모의를 예측력 평가에 사용하지 마세요.';
  }
}

function releaseWarning(parent,step,day){
  const e=step.timing?.evidence;
  if(step.timing?.state!=='announced')return;
  if(step.q!=='2024Q3'||e?.published!=='2024-10-24'||day<e.published||
     e.url!=='https://news.skhynix.co.kr/3q-2024-business-results/'||
     e.excerpt_sha256!=='dc858792dd21c3ec6b0818127c4aba8d9e1d08cbd5db29f3dcfdd1fdd4db0d5a'){
    add(parent,'aside','실적 발표 판본 재확인 필요 · 원문 연결 보류');
    return;
  }
  const warning=add(parent,'aside',step.q+' · 모의 기준일까지 회사 실적이 발표됐습니다. 이 계산은 발표값을 사용하지 않은 사후 모의입니다. ');
  link(warning,'회사 발표 '+e.published+' · 첫 문단',dartPosition(e.url,'SK하이닉스가 24일 실적발표회를 열고')).className='releaseNotice';
}
function rollingAssumptions(parent,path){
  const box=add(parent,'details','','rollingAssumptions');
  add(box,'summary','직전 분기 대비 입력과 누적 적용값');
  add(box,'p',path.anchor_q+'의 모의 가격·물량 지수를 각각 100으로 둡니다. 직전 지수에 (1 + 변화율)을 곱합니다. 원가율과 판관비는 직전 값에 증감을 더합니다. 증분 투자는 제외합니다.');
  const fmt=value=>Number(value).toLocaleString('ko-KR',{maximumFractionDigits:4});
  const signed=value=>(Number(value)>0?'+':'')+fmt(value);
  const body=predTable(box,['분기','가격 지수','물량 지수','원가율','판관비 (백만원)']);
  const {sales,cost,sga}=path.base;
  predRow(body,[path.anchor_q+' 기준','100','100',fmt(100*Number(cost)/Number(sales))+'%',fmt(sga)]);
  for(const step of path.projection){
    const a=step.assumptions;
    predRow(body,[step.q+' 모의',fmt(step.price_index),fmt(step.volume_index),
      fmt(step.cost_rate_pct)+'%',fmt(step.values.sga)]).className='total';
    predRow(body,['전기 대비',signed(a.price_pct)+'%',signed(a.volume_pct)+'%',
      signed(a.cost_pp)+'%p',signed(a.sga_delta)]);
  }
  add(box,'p','적용값은 소수 넷째 자리까지 표시합니다. 기준 원가율 = 매출원가 ÷ 매출. 가격과 물량은 사용자 가정입니다.','muted');
  const annual=path.anchor_sources.length===2;
  if(annual)add(box,'p','기준 4분기 금액 = 연간 누적 − 3분기 누적');
  for(const source of [...path.anchor_sources].reverse()){
    const line=add(box,'div','','cashLine');
    add(line,'strong',source.q+(annual?' 누적':' 3개월'));
    for(const [key,label] of [['sales','매출'],['cost','매출원가'],['sga','판관비']]){
      const cell=source.cells[key+(annual?'_ytd':'')];
      link(line,label,quarterCellUrl(source.q,source.sections[cell.section],cell));
    }
  }
}
function rollingPanel(host){
  const panel=add(host,'section','','rollingPanel');
  const title=add(panel,'div','','line');
  add(title,'h2','SK하이닉스 · 연결 손익 모의 분석');
  const horizon=add(title,'select','');
  horizon.setAttribute('aria-label','모의 기간');
  for(let n=1;n<=4;n++)horizon.add(new Option(n+'개 분기',n));
  horizon.value='4';
  const dateLine=add(panel,'div','','line');
  const asOf=add(add(dateLine,'label','연결 손익 전용 기준일 (KST) '),'input','');
  asOf.type='date';asOf.id='rollingAsOf';asOf.value=$('day').value;
  asOf.style.width='155px';asOf.required=true;
  button(dateLine,'전체 기준일로 복귀',()=>{asOf.value=$('day').value;resetPath();});
  add(panel,'p','이 날짜는 연결 손익과 증분 투자에만 적용됩니다. 날짜를 바꾸면 입력값이 초기화됩니다.','muted');
  add(panel,'p','모의 기준은 2021~2025년 표본에서 기준일까지 공개된 마지막 정기보고서입니다. 2026년 실제 실적은 별도 탭에서 확인하세요. 잠정실적은 반영하지 않습니다. 전사 가격·물량 지수는 모의 가정이며 실제 제품별 단가·출하량과 구분합니다.','muted');
  add(panel,'p','직전 분기 대비 변화를 입력하세요. 가격과 물량은 곱하고 원가율과 판관비 증감은 더해 누적합니다. 기준일 변경 시 초기화됩니다.');
  const names={price_pct:'가격 (%)',volume_pct:'물량 (%)',cost_pp:'원가율 (%p)',sga_delta:'판관비 (백만원)'};
  const grid=add(panel,'div','','rollingGrid');
  const editors=Array.from({length:4},(_,i)=>{
    const card=add(grid,'div','','rollingCard');
    const label=add(card,'strong','T+'+(i+1));
    const fields={};
    for(const [key,name] of Object.entries(names)){
      const line=add(card,'label',name,'line');
      const input=add(line,'input','');
      input.type='number';input.step='any';input.value='0';input.required=true;
      input.id='roll-'+i+'-'+key;
      input.setAttribute('aria-label','T+'+(i+1)+' '+name);
      input.oninput=calculatePath;fields[key]=input;
    }
    return {label,fields,card};
  });
  button(panel,'모의 가정 초기화',resetPath);
  const result=add(panel,'div','');
  result.id='rollingResult';
  const draft={},cashCache={};
  let ticket=0;
  async function calculatePath(){
    const id=++ticket,day=asOf.value;
    result.replaceChildren();
    editors.forEach((e,i)=>{e.card.hidden=i>=Number(horizon.value);});
    if(!day)return;
    const steps=[];
    for(const {fields} of editors.slice(0,Number(horizon.value))){
      const step={};
      for(const [k,f] of Object.entries(fields)){
        if(!f.value||!f.validity.valid){add(result,'aside','빈칸 없이 숫자를 입력하세요.');return;}
        step[k]=f.value;
      }
      steps.push(step);
    }
    try{
      const res=await deskFetch('/quarters/scenario',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({day,steps})});
      const data=await res.json();
      if(id!==ticket||!panel.isConnected)return;
      if(!res.ok){add(result,'aside',typeof data.detail==='string'?data.detail:'입력 범위 또는 자릿수를 확인하세요.');return;}
      if(!data.available){add(result,'p','이 기준일에는 공개된 정기보고서가 없습니다.');return;}
      preliminaryNotice(result,day,data.projection);
      for(const s of data.projection){
        const t=s.timing;
        releaseWarning(result,s,day);
        if(t.state==='ended'&&!/^2026Q[123]$/.test(s.q)){
          add(result,'aside',s.q+' · 분기 종료 후 모의입니다. 정기보고서 외 실적 발표 여부는 미확인입니다.');
        }
      }
      add(result,'h3',data.anchor_q+' 실제 손익 유지 대비 · 백만원');
      const table=predTable(result,['분기','매출','매출원가','판관비','영업이익','영업이익 증감']);
      const values=v=>[v.sales,v.cost,v.sga,v.profit].map(amount);
      predRow(table,[data.anchor_q+' 실제',...values(data.base),'—']).className='total';
      data.projection.forEach((s,i)=>{
        editors[i].label.textContent=s.q+' 모의';
        predRow(table,[s.q+' 모의',...values(s.values),amount(s.delta.profit)]);
      });
      const effects=add(result,'details','');
      add(effects,'summary','영업이익 증감 분해 · 백만원');
      const bridge=predTable(effects,['분기','가격','물량','가격 × 물량','원가율','판관비','합계']);
      for(const s of data.projection){
        const b=s.profit_bridge;
        predRow(bridge,[s.q,...[b.price,b.volume,b.interaction,b.cost_rate,b.sga,s.delta.profit].map(amount)]);
      }
      add(effects,'p','기준 매출총이익에 가격·물량의 누적 변동률과 두 변동률의 곱을 각각 적용합니다. 원가율 효과는 변경 매출 × 누적 원가율 변화의 음수입니다. 반올림 전 합계를 검증합니다.');
      add(result,'p','매출 = 기준 매출 × 가격 배수 × 물량 배수. 영업이익 = 매출 − 매출원가 − 판관비. CAPEX는 포함하지 않습니다.','muted');
      rollingSources(result,data.anchor_sources);
      rollingAssumptions(result,data);
      rollingCash(result,day,data.anchor_q,cashCache);
      rollingInvestment(result,day,steps,data.projection[0].q,draft);
      rollingReview(result,day,steps,data);
    }catch{if(id===ticket)add(result,'aside','계산 실패 · 엔진과 자료를 확인하세요.');}
  }
  function resetPath(){
    for(const e of editors)for(const f of Object.values(e.fields))f.value='0';
    for(const k of Object.keys(draft))delete draft[k];
    calculatePath();
  }
  asOf.oninput=resetPath;
  horizon.onchange=calculatePath;
  calculatePath();
}
async function rollingCash(parent,day,anchor_q,cache){
  const box=add(parent,'section','실제 지급액 확인 중…','cashAnchor');
  box.setAttribute('aria-label','기준 분기 유형자산 취득 지급액');
  const key=day+'-'+anchor_q;
  try{
    const data=await (cache[key]??=fetchData('/quarters/cash',{day,anchor_q}));
    if(!box.isConnected)return;
    if(!data.available||data.anchor_q!==anchor_q||data.day!==day||data.actual.q!==anchor_q){
      box.textContent='기준 분기 지급액을 확인할 수 없습니다.';
      return;
    }
    const r=data.actual;
    box.replaceChildren();
    add(box,'strong',anchor_q+' 유형자산 취득 · 실제 지급액 '+r.paid.toLocaleString('ko-KR')+'백만원');
    cashLinks(box,r);
    add(box,'p','공시일 기준으로 재구성한 연결 실적입니다. 모의 손익과 신규 투자 지급 일정에는 반영하지 않습니다.','muted');
  }catch{
    delete cache[key];
    box.textContent='지급액 원문을 확인하지 못했습니다. 손익 모의 계산은 유지됩니다.';
  }
}
function cashLinks(box,r){
  add(box,'p',r.sources.length===1?'1분기 연결 현금흐름표의 지급액입니다.':'당기 누적에서 직전 분기 누적을 뺀 지급액입니다. 괄호는 현금 유출입니다.');
  for(const [i,ref] of r.sources.entries()){
    const c=ref.cell,line=add(box,'div','','cashLine');
    link(line,(i?'차감 · ':'')+ref.q+' 누적 '+c.raw+' 원문',ref.link);
    add(line,'small',ref.published+' 공시 · 표 '+c.table+' / '+c.row+'행 '+c.col+'열');
  }
  add(box,'small','금액으로 이동하지 않으면 열린 DART 절에서 괄호 안 숫자를 검색하세요.','muted');
}
async function showReviewedCash(area,result,include_interim){
  const host=add(area,'section','','cashReview');
  add(host,'h3','유형자산 취득 · 실제 지급액');
  add(host,'p','연결 현금흐름표 기준입니다. 개별 투자안과 범위가 달라 예측 오차를 계산하지 않습니다.','muted');
  const body=add(host,'div','지급 근거 확인 중…');
  const {day,anchor_q,review_day}=result;
  const horizon=result.rows.length;
  try{
    const data=await fetchData('/quarters/cash-review',{day,anchor_q,review_day,horizon,include_interim});
    if(!host.isConnected)return;
    if(!data.available||data.day!==day||data.anchor_q!==anchor_q||data.review_day!==review_day||
       data.rows.length!==horizon||data.rows.some((r,i)=>r.q!==result.rows[i].q||r.status!==result.rows[i].status||
       (r.actual&&(!result.rows[i].actual||r.actual.q!==r.q||r.actual.published>review_day||
          (/^2026Q[123]$/.test(r.q)&&r.actual.sources[0].receipt!==result.rows[i].sources[0].receipt))))){
      throw Error('지급 근거 기준 불일치');
    }
    body.replaceChildren();
    for(const {q,actual,status} of data.rows){
      if(status==='already_reported'){
        add(body,'p',q+' · 모의 기준일에 이미 공시되어 비교 제외','muted');
        continue;
      }
      if(!actual){
        add(body,'p',q+' · 확인일 기준 지급액 미확인','muted');
        continue;
      }
      const card=add(body,'details','','reviewPayment');
      add(card,'summary',q+' · '+actual.paid.toLocaleString('ko-KR')+'백만원 · 원문 보기');
      cashLinks(card,actual);
    }
  }catch{
    body.textContent='지급액 근거를 확인하지 못했습니다. 손익 비교 결과는 유지됩니다.';
  }
}
function rollingSources(parent,sources,caption="기준 공시 및 원문 셀"){
  const box=add(parent,'details','');
  add(box,'summary',caption+' · '+sources.length+'건');
  if(sources.length===2)add(box,'p','4분기 금액은 연간 누적에서 3분기 누적을 차감했습니다.');
  for(const row of sources){
    add(box,'h3',row.q+' · '+row.published+' 공개');
    link(box,'접수번호 '+row.receipt,row.main);
    for(const key of ['sales','cost','sga','profit']){
      const c=row.cells[key+(sources.length===2?'_ytd':'')];
      const section=row.sections[c.section];
      const line=add(box,'p','');
      link(line,section.section+' · 표 '+c.table+' 행 '+c.row+' 셀 '+c.col,quarterCellUrl(row.q,section,c));
      add(line,'span','　'+c.label+' · '+c.span+' · '+c.raw+'백만원');
      if(sources.length===1&&row[key+'_gap']){
        const check=row.gap_checks?.[key];
        if(!check){
          add(line,'small','　누적 차감과 '+row[key+'_gap']+'백만원 차이 · 저장 당시 대조 원문 미포함');
          continue;
        }
        const detail=add(box,'details','','rollingGap');
        add(detail,'summary',c.label+' · 3개월 공시액과 누적 차감값의 차이 '+check.gap+'백만원');
        const [total,prior]=check.sources;
        add(detail,'p','누적 차감값 = ('+total.cell.raw+') − ('+prior.cell.raw+') = '+check.value.toLocaleString('ko-KR')+'백만원');
        add(detail,'p','3개월 공시액 '+c.raw+'백만원을 사용합니다. 차이 원인은 확인되지 않았습니다.');
        for(const r of check.sources){
          const cell=r.cell;
          const part=add(detail,'div','','quarterRef');
          link(part,r.q+' 누적 · '+r.published+' 공개 · 표 '+cell.table+' 행 '+cell.row+' 열 '+cell.col,quarterCellUrl(r.q,r.section,cell));
          link(part,'접수 '+r.receipt,r.main);
          add(part,'small','본문 SHA-256 '+r.section.sha256);
        }
      }
    }
    add(box,'p','본문 SHA-256 '+row.sections[row.cells.sales_ytd.section].sha256,'muted');
  }
}


function matchesReview(row,step,include){
  const fields=['sales','cost','sga','profit'];
  if(row.q!==step.q||fields.some(k=>row.simulation[k]!==step.values[k]))return false;
  if(!row.actual)return ['unavailable','already_reported'].includes(row.status)&&!row.bridge&&!row.difference;
  if(row.status!=='reported'||(!include&&/^2026Q[123]$/.test(row.q)))return false;
  // Display guard only. The engine uses Decimal for all monetary calculations.
  const near=(x,y)=>x!=null&&Number.isFinite(+x)&&Number.isFinite(y)&&
    Math.abs(+x-y)<=Math.max(1e-6,Math.abs(y)*1e-13);
  const a=row.actual,s=row.simulation,b=row.bridge;
  if(fields.some(k=>!near(row.difference[k],a[k]-s[k])))return false;
  if(+s.sales<=0)return b.available===false;
  const rate=s.cost/s.sales;
  return b.available===true&&b.formula==='sales-first-v1'&&
    near(b.total,+row.difference.profit)&&near(b.effects.sales,(a.sales-s.sales)*(1-rate))&&
    near(b.effects.cost_rate,a.sales*rate-a.cost)&&near(b.effects.sga,s.sga-a.sga)&&
    near(b.simulated_rate_pct,100*rate)&&near(b.actual_rate_pct,100*a.cost/a.sales);
}

function interimChoice(box,steps,id){
  let include=null;
  if(steps.some(s=>/^2026Q[123]$/.test(s.q))){
    const choice=add(box,'label','','line');
    include=add(choice,'input','');
    include.type='checkbox';
    include.id=id;
    include.style.width='auto';
    choice.append('2026년 1~3분기 공시도 결과에 포함');
    add(box,'p','모의 기준은 기존 20분기 표본을 유지합니다. 추가 공시 중 모의 기준일에 이미 공개된 분기는 비교에서 제외합니다. 잠정 공시 여부는 위 모의 기준일 안내를 확인하세요.','muted');
  }
  return include;
}

function linkReviewCell(td,row,field,value,day,review_day){
  function source(ref,key,span){
    const cell=ref.cells[key],section=ref.sections[cell.section];
    if(cell.span!==span||ref.published>review_day||
       !section.url.startsWith("https://dart.fss.or.kr/report/viewer.do?rcpNo="+ref.receipt+"&"))throw Error();
    const url=quarterCellUrl(ref.q,section,cell);
    if((ref.q.startsWith('2026')||cell.link)&&cell.link!==url)throw Error();
    return {url,value:cell.value};
  }
  const ref=row.sources.at(-1);
  if(ref.q!==row.q||ref.published<=day)throw Error();
  td.replaceChildren();
  if(row.q.endsWith('Q4')){
    const prior=row.sources[0];
    if(row.sources.length!==2||prior.q!==row.q.slice(0,4)+'Q3'||prior.receipt!==ref.prior_receipt)throw Error();
    const annual=source(ref,field+'_ytd','누적'),nine=source(prior,field+'_ytd','누적');
    if(annual.value-nine.value!==value)throw Error();
    td.append(amount(value));
    const calc=add(td,'div','','reviewFormula');
    link(calc,'연간',annual.url);
    calc.append(' − ');
    link(calc,'3분기 누적',nine.url);
  }else{
    const cell=source(ref,field,'3개월');
    if(row.sources.length!==1||cell.value!==value)throw Error();
    link(td,amount(value),cell.url).className='reviewActual';
  }
}

function rollingReview(parent,day,steps,path){
  const box=add(parent,'details','');
  box.id='rollingReview';
  add(box,'summary','실제 결과와 사후 비교 · 증분 투자 제외');
  add(box,'p','모의 기준일 '+day+'을 유지합니다. 확인일까지 공개된 정기보고서의 실제값에서 모의값을 뺍니다. 당시 저장된 전망의 예측력 평가는 아닙니다.');
  const line=add(box,'div','','line');
  const label=add(line,'label','결과 확인일 (KST) ');
  const input=add(label,'input','');
  input.type='date';input.min=day;input.value=day;input.style.width='155px';
  input.id='reviewDay';
  const include=interimChoice(box,path.projection,'includeInterim');
  let version=0;
  const area=add(box,'div','');
  area.id='reviewResults';
  input.oninput=()=>{version++;area.replaceChildren();};
  if(include)include.onchange=input.oninput;
  button(line,'사후 비교 실행',async()=>{
    const call=++version,review_day=input.value;
    area.replaceChildren();
    if(!review_day||!input.validity.valid){add(area,'aside','모의 기준일보다 이른 날짜는 사용할 수 없습니다.');return;}
    try{
      const include_interim=include?.checked===true;
      const result=await fetchData('/quarters/compare',{day,steps,review_day,include_interim});
      if(call!==version||!box.isConnected)return;
      if(!result.available){add(area,'p','기준 실적을 확인할 수 없습니다.');return;}
      if(result.day!==day||result.review_day!==review_day||result.anchor_q!==path.anchor_q||
         result.rows.length!==path.projection.length||result.rows.some((r,i)=>!matchesReview(r,path.projection[i],include_interim)))throw Error();
      add(area,'h3','결과 확인일 '+review_day+' · 백만원');
      if(include_interim)add(area,'p','2026년 공시일 기준 사후 재구성 · 실제 금액을 누르면 DART 해당 셀이 열립니다.','muted');
      for(const row of result.rows){releaseWarning(area,row,day);knownNotice(area,row,day);}
      const body=predTable(area,['분기','항목','모의','실제','실제 − 모의']);
      for(const row of result.rows){
        if(!row.actual){
          const reason=row.status==='already_reported'?row.published+' 기공개 · 비교 제외':
            !include_interim&&/^2026Q[123]$/.test(row.q)?'추가 공시 미선택':'정기보고서 미확인';
          predRow(body,[row.q,reason,'—','—','—']);
          continue;
        }
        for(const [field,name] of Object.entries({sales:'매출',cost:'매출원가',sga:'판관비',profit:'영업이익'})){
          const tr=predRow(body,[row.q,name,amount(row.simulation[field]),amount(row.actual[field]),amount(row.difference[field])]);
          linkReviewCell(tr.cells[3],row,field,row.actual[field],day,review_day);
          if(field==='profit')tr.className='total';
        }
        const detail=add(area,'details','','actualBridge');
        add(detail,'summary',row.q+' 영업이익 차이 분해 · 백만원');
        const bridge=row.bridge;
        if(bridge.available){
          const factors=predTable(detail,['매출 효과','원가율 효과','판관비 효과','실제 − 모의']);
          const e=bridge.effects;
          predRow(factors,[e.sales,e.cost_rate,e.sga,bridge.total].map(amount));
          add(detail,'p','모의 원가율 '+amount(bridge.simulated_rate_pct)+'% → 실제 원가율 '+amount(bridge.actual_rate_pct)+'%');
          add(detail,'p','매출 효과 = 매출 차이 × (1 − 모의 원가율). 원가율 효과 = 실제 매출 × (모의 원가율 − 실제 원가율). 판관비 효과 = 모의 판관비 − 실제 판관비.','muted');
          add(detail,'p','매출과 원가율이 함께 변한 효과는 원가율에 포함했습니다. 실제 단가·출하량별 기여도는 미확인입니다.','muted');
        }else add(detail,'p',bridge.reason);
        rollingSources(area,row.sources,row.q+' 실제 공시 및 원문 셀');
      }
      showReviewedCash(area,result,include_interim);
    }catch{if(call===version){area.replaceChildren();add(area,'aside','결과 비교 실패 · 기준일과 자료를 확인하세요.');}}
  });
}

function rollingInvestment(parent,day,steps,first,draft){
  const box=add(parent,'details','');
  box.id='rollingInvestment';
  add(box,'summary','증분 투자 연결 · 모의 CAPEX');
  add(box,'p','여기서 T+0은 첫 모의 분기 '+first+'입니다. 집행 → 사용 가능 → 양산 순으로 분기 수를 입력하세요. 공시 계약금액이나 기존 승인안을 가져오지 않습니다.');
  add(box,'p','상각은 사용 가능 시점부터, 매출과 현금영업비용은 양산부터 발생합니다. 비용에 투자액·상각비·세금을 넣지 마세요. 결과는 아래 표에만 반영됩니다.','muted');
  const grid=add(box,'div','','investFields'),fields={};
  let ticket=0;
  for(const [k,name] of Object.entries(investLabels)){
    const input=add(add(grid,'label',name),'input','');
    input.type='number';input.min=k==='life'?'1':'0';
    input.step=['paid','ready','production','life','quantity'].includes(k)?'1':'any';
    input.required=true;input.id='increment-'+k;
    input.value=draft[k]??'';
    fields[k]=input;
    input.oninput=()=>{draft[k]=input.value;confirm.checked=false;clear();};
  }
  const label=add(box,'label','');
  const confirm=add(label,'input','');
  confirm.type='checkbox';confirm.id='confirmIncrement';confirm.style.width='auto';
  add(label,'span',' 위 가격·물량·원가율·판관비에 포함되지 않은 추가 투자입니다.');
  const actions=add(box,'div','','line');
  const execute=button(actions,'증분 투자 계산',run);
  const area=add(box,'div','');
  area.id='incrementResult';area.setAttribute('aria-live','polite');
  function clear(){ticket++;area.replaceChildren();execute.disabled=!confirm.checked;}
  confirm.onchange=clear;
  clear();
  async function run(){
    if(!confirm.checked)return;
    const id=++ticket,project={day};
    area.replaceChildren();
    for(const [key,input] of Object.entries(fields)){
      if(!input.reportValidity())return;
      project[key]=input.value;
    }
    execute.disabled=true;
    try{
      const body={day,steps,first_quarter:first,incremental_only:true,case:project};
      const res=await deskFetch('/quarters/investment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const data=await res.json();
      if(id!==ticket||!box.isConnected)return;
      if(!res.ok||!data.available){
        add(area,'aside',typeof data.detail==='string'?data.detail:'투자액·분기 순서·입력 범위를 확인하세요.');return;
      }
      add(area,'h3','투자 전후 연결 손익 · 모의 · 백만원');
      const table=predTable(area,['분기','기존 매출','증분 매출','합산 매출','기존 영업이익','증분 영업이익','합산 영업이익']);
      const bridge=add(area,'details','');
      bridge.id='projectBridge';
      add(bridge,'summary','가격·물량부터 투자까지 · 영업이익 증감과 현금흐름');
      const report=data.bridge;
      add(bridge,'p',report.anchor_q+' 공시 영업이익 '+amount(report.anchor_profit)+'백만원 대비 각 모의 분기의 변화입니다. 기존 사업과 추가 투자를 분리했습니다.');
      const totals=predTable(bridge,['분기','기존 사업 증감','투자 손익','전체 증감','합산 영업이익','투자 누적 FCFF']);
      const drivers=predTable(bridge,['분기','가격','물량','가격 × 물량','원가율','판관비','투자 매출','현금영업비용','감가상각']);
      for(const row of report.rows){
        const a=row.operating,p=row.project;
        predRow(totals,[row.q,...[row.operating_total,row.project_total,row.delta,row.combined,row.cumulative_fcff].map(amount)]);
        predRow(drivers,[row.q,...[a.price,a.volume,a.interaction,a.cost_rate,a.sga,p.sales,p.cash_cost,p.depreciation].map(amount)]);
      }
      add(bridge,'p','비용 증가는 음수로 표시합니다. 투자금 집행은 현금에서 차감하고 영업이익에는 사용 가능 시점부터 감가상각만 반영합니다. 누적 FCFF는 표시 기간의 투자 현금흐름 합계이며 할인 전입니다.','muted');
      rollingSources(bridge,data.path.anchor_sources,'기준 영업이익과 구성 항목 원문');
      add(area,'h3','투자 건의 현금흐름 · 백만원');
      const cash=predTable(area,['분기','집행','장부가','상각','현금영업비용','세금','운전자본 투입','회수','증분 FCFF']);
      for(const row of data.rows){
        const x=row.increment,b=row.before;
        predRow(table,[row.q,...[b.sales,x.sales,row.combined_sales,b.profit,x.ebit,row.combined_profit].map(amount)]);
        predRow(cash,[row.q,...[x.spend,x.book,x.dep,row.cash_cost,x.tax,x.invested,x.recovery,x.flow].map(amount)]);
      }
      if(data.remaining_quarters)add(area,'aside','표시 기간 이후 '+data.remaining_quarters+'개 분기가 남습니다. 종료 시점까지의 회수액을 앞당기지 않았습니다.');
      add(area,'p','증분 영업이익 = 증분 매출 − 현금영업비용 − 상각. 증분 FCFF = 증분 영업이익 − 세금 + 상각 − 집행 − 운전자본 투입 + 회수. 할인율은 현재가치에만 적용합니다.','muted');
      const raw=add(area,'details','');
      add(raw,'summary','모의 입력·산식 버전·반올림 전 내역');
      add(raw,'pre',JSON.stringify({case:data.case,start:first,formula:data.investment_formula,rows:data.rows,bridge:data.bridge},null,2));
      investmentReview(area,body,data);
    }catch{if(id===ticket)add(area,'aside','증분 투자 계산 실패 · 입력과 계산 엔진을 확인하세요.');}
    finally{if(id===ticket)execute.disabled=!confirm.checked;}
  }
}

function investmentReview(parent,body,original){
  const box=add(parent,'details','');
  box.id='investmentReview';
  add(box,'summary','투자 전후 모의 손익과 실제 공시 비교');
  add(box,'p','기준일 '+body.day+'의 가정을 고정합니다. 실제값에서 두 모의값을 각각 뺍니다. 오차가 줄어도 실제 투자 기여도는 확인할 수 없습니다.');
  const line=add(box,'div','','line');
  const input=add(add(line,'label','결과 확인일 (KST) '),'input','');
  input.id='investmentReviewDay';input.type='date';input.value=input.min=body.day;
  input.style.width='155px';
  const include=interimChoice(box,original.rows,'investmentInterim');
  const area=add(box,'div','');
  area.id='investmentGaps';
  let ticket=0;
  input.oninput=()=>{ticket++;area.replaceChildren();};
  if(include)include.onchange=input.oninput;
  button(line,'투자 전후 대조',async()=>{
    const id=++ticket,review_day=input.value;
    area.replaceChildren();
    if(!review_day||!input.validity.valid){add(area,'aside','모의 기준일 이후의 날짜를 선택하세요.');return;}
    try{
      const include_interim=include?.checked===true;
      const response=await fetchData('/quarters/investment',{...body,review_day,include_interim});
      if(ticket!==id||!box.isConnected)return;
      if(JSON.stringify(response.rows)!==JSON.stringify(original.rows)||
         JSON.stringify(response.path.anchor_sources)!==JSON.stringify(original.path.anchor_sources)){
        add(area,'aside','모의 경로나 기준 자료가 바뀌었습니다. 다시 계산하세요.');return;
      }
      add(area,'h3',review_day+' 공개 기준 · 백만원');
      for(const row of response.review.rows)knownNotice(area,row,body.day);
      const table=predTable(area,['분기','항목','실제','실제 − 투자 전','실제 − 투자 후']);
      const review=response.review;
      if(review.review_day!==review_day||review.realized_project_effect!==null||
         review.rows.length!==original.rows.length)throw Error();
      for(const [i,row] of review.rows.entries()){
        const scenario=original.rows[i],interim=/^2026Q[123]$/.test(row.q);
        if(row.q!==scenario.q||!!row.gaps!==(row.status==='reported')||
           (interim&&!include_interim&&row.status!=='unavailable'))throw Error();
        if(!row.gaps){
          const reason=row.status==='already_reported'?row.published+' 기공개 · 비교 제외':
            interim&&!include_interim?'추가 공시 미선택':'정기보고서 미확인';
          predRow(table,[row.q,reason,'—','—','—']);
          continue;
        }
        for(const [key,name] of [['sales','매출'],['profit','영업이익']]){
          const v=row.gaps[key];
          const tr=predRow(table,[row.q,name,amount(v.actual),amount(v.before_gap),amount(v.after_gap)]);
          linkReviewCell(tr.cells[2],row,key,+v.actual,body.day,review_day);
        }
        rollingSources(area,row.sources,row.q+' 실제 근거');
      }
    }catch{if(ticket===id){area.replaceChildren();add(area,'aside','투자 대조 실패 · 조회일과 자료를 확인하세요.');}}
  });
}

;
const simulation=$('simulation');
let modelRequest=0;
let modelSelection=['ds','DRAM ASP'];
const fields={dram_p:'DRAM 가격',dram_q:'DRAM 출하량',nand_p:'NAND 가격',nand_q:'NAND 출하량',cost_pp:'매출원가율',sga_delta:'판관비'};
const amount=x=>Number(x).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2});
$('model').onclick=()=>navigate('model');
$('day').addEventListener('input',()=>{if(!simulation.hidden)setupModel();});
const inputAnchors={
  ds:{"DRAM ASP":"dram-asp","DRAM 출하":"dram-volume","NAND ASP":"nand-asp",
      "NAND 출하":"nand-volume","매출":"sales","영업이익":"profit",
      "DRAM 전기매출":"dram-base","NAND 전기매출":"nand-base","기타 매출":"other"},
  dart:{"매출":"sales","매출원가":"cost","판관비":"sga"}
};
function inputTarget(kind,slug){
  return './inputs.html#'+kind+'-'+slug;
}
function inputHref(kind,label){
  return inputTarget(kind,inputAnchors[kind==='kyobo'?'ds':kind][label]);
}
function changedAssumptions(parent,data){
  const {base,changed,previous,ds}=data;
  const rows=data.bridge.filter(row=>row.shift!==undefined&&Number(row.shift)!==0);
  if(!rows.length)return;
  const box=add(parent,'div','','changedAssumptions');
  add(box,'h3','변경한 가정 · 모의 입력');
  add(box,'p','원문은 기준값의 근거입니다. 조정 폭은 사용자가 입력한 가정입니다.','muted');
  const fmt=value=>Number(value).toLocaleString('ko-KR',{maximumFractionDigits:4});
  for(const {key,shift} of rows){
    const row=add(box,'div','','shiftRow');
    row.dataset.field=key;
    const [product,axis]=key.split('_');
    const isCost=key==='cost_pp',isSga=key==='sga_delta';
    const unit=isSga?' 십억원':'%';
    const value=model=>isCost?model.rate:isSga?model.values['판관비']:model.factors[product.toUpperCase()][axis];
    const delta=(Number(shift)>0?'+':'')+fmt(shift)+(isSga?unit:'%p');
    add(row,'strong',fields[key]+'　'+fmt(value(base))+unit+' → '+fmt(value(changed))+unit+' ('+delta+')');
    const source=add(row,'div','','muted');
    if(isCost||isSga){
      add(source,'span','2분기 연결 실적 유지 · ');
      const cell=label=>link(source,label,dartPosition(previous[label].url,previous[label].raw));
      if(isCost){
        cell('매출원가');
        add(source,'span',' ÷ ');
        cell('매출');
      }else cell('판관비');
    }else{
      const label=product.toUpperCase()+(axis==='p'?' ASP':' 출하');
      link(source,ds.broker+' · 3분기 전기 대비 '+label,inputHref('ds',label));
    }
  }
}
function salesAudit(parent,data,req){
  const box=add(parent,'details','','salesAudit');
  add(box,'summary','제품별로 DS 매출 전망과 대조');
  const check=data.sales_check;
  const refs={'DRAM 매출':'dram-sales','NAND 매출':'nand-sales','기타 매출':'other','매출':'sales'};
  const source=(parent,label)=>link(parent,'DS '+label,inputTarget('ds',refs[label]));
  if(check?.state==='held'&&Array.isArray(check.held)&&check.held.length&&
     check.held.every(k=>['DRAM 매출','NAND 매출','매출'].includes(k))){
    add(box,'aside','발표 추정치 검토 보류 · 제품별 비교를 표시하지 않습니다.');
    for(const label of check.held)source(add(box,'div',''),label);
    return;
  }
  const fragment=document.createDocumentFragment();
  try{
    const ds=data.ds;
    if(check?.state!=='verified'||check.formula!=='ds-product-gap-v1'||check.rows.length!==3||
       ds.sha256!=='8c344978b1c6662f31120003f2e5d62b20d5c97c4a6a02afc24d8e9025004016'||
       ds.published!=='2024-09-24'||ds.published>req.day||ds.id!=='ds'||ds.issuer!=='SK하이닉스')throw Error();
    const equal=(v,n)=>{
      if(!['string','number'].includes(typeof v)||!String(v).trim()||!Number.isFinite(n)||
         !Number.isFinite(Number(v))||Math.abs(Number(v)-n)>1e-7)throw Error();
    };
    const original=(label,n)=>{
      const cell=ds.values[label];
      if(cell.period!==(label.endsWith('전기매출')?'2Q24':'3Q24E')||
         cell.unit!==(label.includes('매출')?'십억원':'% QoQ')||cell.page!==3)throw Error();
      equal(cell.value,n);equal(cell.raw.replaceAll(',',''),n);
    };
    const fmt=x=>Number(x).toLocaleString('ko-KR',{maximumFractionDigits:4});
    const signed=x=>(Number(x)>0?'+':'')+fmt(x);
    add(fragment,'p','2024년 3분기 · 십억원 · 최대 소수 넷째 자리 표시. 발표 추정치는 비교에만 사용하며 모형 매출에 더하지 않습니다.','muted');
    const sums={published:0,base:0,changed:0,model_gap:0,shock:0,total_gap:0};
    for(const [i,[name,n,prior,p,q]] of [['DRAM',12027,10839,10,2],['NAND',5220,5091,8,-4],['기타',532]].entries()){
      const row=check.rows[i],label=name+' 매출';
      if(row.product!==name||row.label!==label)throw Error();
      original(label,n);
      let base=n,changed=n;
      if(prior){
        original(name+' 전기매출',prior);original(name+' ASP',p);original(name+' 출하',q);
        const key=name.toLowerCase();
        base=prior*(100+p)*(100+q)/10000;
        changed=prior*(100+p+Number(req[key+'_p']))*(100+q+Number(req[key+'_q']))/10000;
      }
      equal(data.base.values[name],base);equal(data.changed.values[name],changed);
      const fields={published:n,base,changed,model_gap:base-n,shock:changed-base,total_gap:changed-n};
      for(const [k,v] of Object.entries(fields)){equal(row[k],v);sums[k]+=v;}
    }
    original('매출',17779);
    for(const [k,v] of Object.entries(sums))equal(check.totals[k],v);
    equal(data.gaps['매출'],sums.model_gap);
    equal(data.delta['매출'],sums.shock);
    equal(data.changed.values['매출'],sums.changed);
    const t=check.totals;
    add(fragment,'strong','변경 후 − DS '+signed(t.total_gap)+' = 기준 차이 '+signed(t.model_gap)+' ＋ 모의 조정 ('+signed(t.shock)+')');
    for(const row of [...check.rows,{...t,product:'전체',label:'매출'}]){
      const item=add(fragment,'div','','salesLine');
      add(item,'h4',row.product+' · 변경 후 − DS '+signed(row.total_gap));
      source(item,row.label);
      add(item,'span',' '+fmt(row.published)+' → 기준 '+fmt(row.base)+' → 변경 후 '+fmt(row.changed));
      add(item,'div','기준 − DS '+signed(row.model_gap)+' · 모의 조정 '+signed(row.shock));
      if(['DRAM','NAND'].includes(row.product)){
        const line=add(item,'div','','line');
        for(const key of ['전기매출','ASP','출하'])link(line,key,inputHref('ds',row.product+' '+key));
      }
    }
    add(fragment,'p','DS 표의 증감률을 전기 매출에 적용한 결과입니다. 기준 차이를 환율·제품 구성·HBM 효과로 단정할 수 없습니다.','muted');
    box.append(fragment);
  }catch{
    add(box,'aside','제품별 금액·원문 대조 실패 · 비교 표시 보류');
  }
}
function setupModel(){
  simulation.replaceChildren();
  modelSelection=['ds','DRAM ASP'];
  modelRequest++;
  if(rollingMenu(simulation))return;
  const params=add(simulation,'section','');
  add(params,'h2','가정 변경');
  add(params,'p','모의 조정 · 기준 대비 증감 입력','muted');
  for(const [key,title] of Object.entries(fields)){
    const row=add(params,'label',title+(key==='sga_delta'?' (십억원)':' (%p)'),'line');
    const field=add(row,'input','');
    field.type='number';field.step='0.1';field.value=0;field.id=key;
    field.oninput=runScenario;
  }
  button(params,'기준으로 초기화',setupModel);
  add(params,'h3','기준 가정의 출처');
  add(params,'div','').id='baseSources';
  add(simulation,'section','').id='profit';
  add(simulation,'section','').id='proof';
  runScenario();
}
async function runScenario(){
  const id=++modelRequest;
  const result=$('profit'), proof=$('proof'), refs=$('baseSources');
  result.replaceChildren();
  function clearSources(){
    proof.replaceChildren();
    refs.replaceChildren();
    delete proof.sourceKey;
  }
  add(result,'h2','2024년 3분기 · 내부 모의 추정');
  const req={day:$('day').value};
  if(!req.day){clearSources();return;}
  for(const key of Object.keys(fields)){
    if(!$(key).value){clearSources();add(result,'p','조정 값을 입력해 주세요.');return;}
    req[key]=$(key).value;
  }
  try{
    const response=await deskFetch('/scenario',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req)});
    const data=await response.json();
    if(id!==modelRequest)return;
    if(!response.ok){
      clearSources();
      add(result,'p',typeof data.detail==='string'?data.detail:'입력 범위와 소수 자릿수를 확인하세요.');return;
    }
    if(data.held){
      const notice=add(result,'p','DS 원문 검토 보류 · '+data.held.join(', ')+
        (data.available?' · 해당 전망 차이와 저장을 보류합니다.':' · 새 계산과 저장을 보류합니다.'),'scenarioHold');
      for(const label of data.held)link(notice,' · '+label+' 원문',inputHref('ds',label));
      if(!data.available){
        clearSources();
            return;
      }
    }
    if(!data.available){clearSources();add(result,'p','해당 기준일에는 필요한 보고서와 공시를 모두 확인할 수 없습니다.');return;}
    const {base,changed,delta,ds,previous}=data;
    add(result,'p','단위 십억원 · 계산 후 소수 둘째 자리까지 표시','muted');
    const table=add(result,'table','');
    const head=add(table,'tr','');
    for(const h of ['구분','기준','변경 후','증감'])add(head,'th',h);
    for(const [name,v] of Object.entries(base.values)){
      const tr=add(table,'tr','');
      if(['매출','영업이익'].includes(name))tr.className='total';
      add(tr,'td',name);
      for(const x of [v,changed.values[name],delta[name]])add(tr,'td',amount(x));
    }
    changedAssumptions(result,data);
    const effects=add(result,'details','','effects');
    add(effects,'summary','매출·영업이익 변동 요인');
    add(effects,'p','한 번에 한 가정만 변경한 효과와 동시 변경에 따른 추가 효과를 분리합니다. 기준 모형 대비 차이입니다.');
    const names={...fields,dram_pq:'DRAM 가격 × 출하',nand_pq:'NAND 가격 × 출하',sales_cost:'매출 변화 × 원가율 변화'};
    const body=predTable(effects,['가정','조정','매출 증감','영업이익 증감']);
    for(const effect of data.bridge){
      const unit=effect.key==='sga_delta'?' 십억원':'%p';
      predRow(body,[names[effect.key],effect.shift===undefined?'교차 효과':Number(effect.shift)+unit,amount(effect.sales),amount(effect.profit)]);
    }
    predRow(body,['합계','',amount(delta['매출']),amount(delta['영업이익'])]);
    add(effects,'p','제품별 교차 매출 = 전기 매출 × 단가 조정률 × 출하 조정률. 이 금액에 기준 매출총이익률을 곱하면 교차 영업이익입니다. 원가율 교차 효과는 전체 매출 증감 × 원가율 조정률을 차감합니다.','muted');
    add(effects,'p','입력 근거에서 해당 원문 셀을 열 수 있습니다. 합계는 반올림 전 금액으로 계산합니다.','muted');
    add(result,'h3','변경 후 계산 근거');
    for(const [name,f] of Object.entries(changed.factors)){
      add(result,'div',name+'　'+amount(f.prior)+' × (1 + '+Number(f.p)+'%) × (1 + '+Number(f.q)+'%)');
    }
    add(result,'p','제품별 전기 매출에 단가와 비트 출하량 변화를 곱하고 기타 매출을 더합니다. 환율은 고정하고 제품 구성은 별도로 가산하지 않습니다.');
    add(result,'p','영업이익 = 매출 × (1 − 원가율 '+amount(changed.rate)+'%) − 판관비 '+amount(changed.values['판관비']));
    const gap=label=>data.gaps[label]===null?'검토 보류':amount(data.gaps[label]);
    add(result,'aside','기준 모형 − DS 전망　매출 '+gap('매출')+' · 영업이익 '+gap('영업이익')+' 십억원. 전기 원가율과 판관비를 유지한 내부 계산입니다. 차이를 특정 원인에 귀속하지 않습니다.');
    salesAudit(result,data,req);
    // Keep the selected document alive when only scenario assumptions change.
    const key=JSON.stringify([req.day,ds,previous,base.rate]);
    if(proof.sourceKey!==key){
      clearSources();
      renderModelSources(proof,refs,ds,previous,base);
      proof.sourceKey=key;
    }
    scenarioReview(result,req,data);
  }catch{
    if(id===modelRequest){
      clearSources();
      add(result,'p','모형 조회에 실패했습니다.');
    }
  }
}
function showSalesOutcome(view,review,model,saved){
  const audit=review.sales_outcome;
  if(saved){
    if(!review.saved||audit!==undefined)throw Error();
    return;
  }
  if(review.saved!==undefined)throw Error();
  if(audit?.state==='held'||model.gaps?.['매출']===null){
    add(view,'aside','DS 매출 검토 보류 · 발표 전망과의 비교 제외');
    return;
  }
  const m=review.metrics.sales;
  const same=(x,y)=>typeof x==='string'&&x.trim()!==''&&Number.isFinite(Number(x))&&Math.abs(Number(x)-y)<1e-7;
  if(audit?.formula!=='sales-outcome-v1'||audit.state!==review.state||audit.product_actuals!==false||
     !same(audit.published,17779)||!same(audit.model_gap,Number(m.base)-17779)||
     !same(audit.shock,Number(m.changed)-Number(m.base))||!same(audit.residual,Number(m.actual)-Number(m.changed))||
     !same(audit.actual_minus_published,Number(m.actual)-17779))throw Error();
  const box=add(view,'section','','salesOutcome');
  const fmt=x=>Number(x).toLocaleString('ko-KR',{maximumFractionDigits:4});
  const sign=x=>(Number(x)>0?'+':'')+fmt(x);
  add(box,'h3','실제 매출 − DS 전망 '+sign(audit.actual_minus_published)+' 십억원');
  link(box,'DS 매출 추정 '+fmt(audit.published)+' 십억원',inputHref('ds','매출'));
  add(box,'p','기준 모형 − DS '+sign(audit.model_gap)+' · 모의 조정 '+sign(audit.shock)+' · 실제 − 변경 모형 '+sign(audit.residual));
  add(box,'small','세 차이의 합은 실제 매출과 DS 추정의 차이입니다. 제품별 실제 가격·물량은 확인되지 않았습니다. 반올림 전 금액으로 대조했습니다.');
}
function scenarioReview(parent,req,model,loadReview=null){
  const saved=loadReview!==null;
  if(!saved)loadReview=cutoff=>fetchData('/scenario/review',{...req,review_day:cutoff});
  const box=add(parent,'details','','scenarioReview');
  add(box,'summary','가정 변경 전후 · 실제 실적과 비교');
  add(box,'p','가정 기준일 '+req.day+' · 사후 모의 비교입니다. 당시 예측력을 평가하지 않습니다.');
  if(req.day>='2024-10-24')add(box,'aside','가정 기준일에 이미 회사 실적 발표가 공개됐습니다.');
  const label=add(box,'label','실적 확인일 (KST) ','line');
  const day=add(label,'input','');
  day.type='date';day.min=req.day;day.value=req.day;
  const run=button(box,'오차 비교',compare);
  const view=add(box,'div','','scenarioGaps');
  let ticket=0;
  day.oninput=()=>{ticket++;view.replaceChildren();run.disabled=false;};
  async function compare(){
    const id=++ticket,cutoff=day.value;
    if(!cutoff||!day.validity.valid){
      view.textContent='가정 기준일 이후의 실적 확인일을 선택하세요.';
      return;
    }
    run.disabled=true;
    view.textContent='실적 근거 확인 중…';
    try{
      const d=await loadReview(cutoff);
      if(id!==ticket||!box.isConnected)return;
      const state=cutoff<'2024-10-24'?'pending':cutoff<'2024-11-14'?'announced':'filed';
      if(!d.available||d.day!==req.day||d.review_day!==cutoff||d.state!==state||
         d.mode!=='retrospective_simulation'||d.q!=='2024Q3'||d.unit!=='십억원'||d.scope!=='연결')throw Error();
      if(state==='pending'){
        view.textContent='확인일까지 공개된 회사 실적이 없습니다.';
        return;
      }
      view.replaceChildren();
      await verifyQ3Sources(d,cutoff);
      if(id!==ticket||!box.isConnected)return;
      renderQ3Sources(view,d);
      add(view,'p','십억원 · 오차 = 실제 − 모의. 절대오차 감소액이 양수이면 실제에 가까워졌습니다.');
      const fmt=v=>{
        if(v==null||!Number.isFinite(Number(v)))throw Error();
        return Number(v).toLocaleString('ko-KR',{minimumFractionDigits:3,maximumFractionDigits:3});
      };
      const gaps=predTable(view,['항목','실제','기준 오차','변경 오차','절대오차 감소액']);
      for(const [key,title] of Object.entries({sales:'매출',profit:'영업이익',cost:'매출원가',sga:'판관비'})){
        if(state==='announced'&&['cost','sga'].includes(key))continue;
        const m=d.metrics[key];
        if(m.base!==model.base.values[title]||m.changed!==model.changed.values[title]||m.actual!==d.actual[key])throw Error();
        const before=Number(m.actual)-Number(m.base),after=Number(m.actual)-Number(m.changed);
        checkedAmount(m.base_gap,before);
        checkedAmount(m.changed_gap,after);
        checkedAmount(m.absolute_error_reduction,Math.abs(before)-Math.abs(after));
        predRow(gaps,[title,...[m.actual,m.base_gap,m.changed_gap,m.absolute_error_reduction].map(fmt)]);
      }
      showSalesOutcome(view,d,model,saved);
      if(state!=='filed')return;
      add(view,'h3','영업이익 오차 분해 · 십억원');
      const table=predTable(view,['모의안','매출 효과','원가율 효과','판관비 효과','합계']);
      for(const [side,name] of [['base','기준'],['changed','변경']]){
        const b=d.bridges[side],e=b.effects;
        checkProfitEffects(b,d.actual,model[side].values);
        if(!b.available){add(view,'p',name+' · '+b.reason);continue;}
        predRow(table,[name,...[e.sales,e.cost_rate,e.sga,b.total].map(fmt)]);
      }
      add(view,'p','각 모의안의 매출총이익률로 매출 차이를 먼저 반영하고 실제 매출에 원가율 차이를 적용했습니다. 실제 제품별 가격·물량 효과는 확인되지 않았습니다.','muted');
    }catch{
      if(id===ticket)view.textContent='가정과 실적 근거를 대조할 수 없어 오차 표시를 보류했습니다.';
    }finally{if(id===ticket)run.disabled=false;}
  }
}
function renderModelSources(proof,refs,ds,previous,base){
    add(proof,'h2','입력 근거');
    const source=add(proof,'div','');source.id='modelSource';
    const choices=new Map();
    function preview(kind,label,focus){
      modelSelection=[kind,label];
      const href=inputHref(kind,label);
      source.replaceChildren();
      for(const [url,anchor] of choices) {
        if(url===href)anchor.setAttribute('aria-current','true');
        else anchor.removeAttribute('aria-current');
      }
      const bar=add(source,'div','','inputTools');
      const report=kind==='ds';
      const f=report?ds.values[label]:previous[label];
      if(report){
        const table=f.bbox[1]<220?3:4;
        add(bar,'strong',ds.broker+' · '+f.page+'쪽 표 '+table+' · '+label);
        const frame=add(source,'iframe','');
        frame.title=label+' 원문 위치';
        frame.referrerPolicy='no-referrer';
        frame.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');
        frame.src=href;
      }else{
        const paper=add(source,'div','','paper');
        paper.innerHTML=f.html;
        if(f.metric!==label||f.period!=='3개월'||f.end!=='2024-06-30'||f.scope!=='연결'||!checkedCell(paper,f)){
          source.replaceChildren();
          add(source,'p','공시 셀을 검증하지 못해 표시를 보류합니다.');
          return;
        }
        add(bar,'strong',f.kind+' · 연결 3개월 · '+label);
        const hit=paper.querySelector('#hit');
        requestAnimationFrame(()=>{
          paper.scrollTop=hit.getBoundingClientRect().top-paper.getBoundingClientRect().top-paper.clientHeight/2;
          paper.scrollLeft=hit.getBoundingClientRect().left-paper.getBoundingClientRect().left-paper.clientWidth/2;
        });
        link(source,'DART 해당 절',f.url+'#:~:text='+encodeURIComponent(f.raw));
      }
      link(bar,'이 셀 새 탭에서 열기',href);
      if(focus&&window.innerWidth<=1100)proof.scrollIntoView({block:'start'});
    }
    for(const [kind,heading] of [['ds',ds.broker+' 추정 · '+ds.published],['dart','연결 반기보고서 · 2분기 3개월']]){
      add(refs,'div',heading,'muted');
      for(const label of Object.keys(inputAnchors[kind])){
        const a=add(refs,'a',label);
        a.href=inputHref(kind,label);
        a.onclick=e=>{
          if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
          e.preventDefault();preview(kind,label,true);
        };
        choices.set(a.getAttribute('href'),a);
      }
    }
    add(proof,'p','전기 연결 매출원가 ÷ 매출 = 기준 원가율 '+amount(base.rate)+'%. 판관비는 전기 금액을 사용했습니다.');
    if(ds.warning)add(proof,'aside',ds.warning);
    preview(...modelSelection,false);
}

;
const graph=$('graph');
let relationVersion=0;
$('coverage').onclick=()=>navigate('coverage');
$('day').addEventListener('input',()=>{if(!graph.hidden)loadRelations();});
function watchButton(){}
function citation(parent,item){
  const heading=item.issuer+' · '+item.published+' · '+item.kind;
  const excerpt=item.excerpt.join(' / ');
  if(!contractLinks(parent,item,excerpt,heading)&&!companyTitle(parent,item,excerpt,heading)){
    link(parent,heading,item.url);
  }
  const details=add(parent,'details','');
  add(details,'summary',item.locator);
  add(details,'p',item.sha256?'수집 원문 SHA-256 '+item.sha256:'기사 제목 직접 대조 · 원본 파일 미보관','muted');
  if(item.receipt)add(details,'p','접수번호 '+item.receipt+' · 본문 '+item.version);
}
function companyTitle(parent,item,title,heading){
  const key=item.id||item.key;
  const urls={
    nvidia:'https://news.skhynix.co.kr/mass-production-of-hbm3-dram/',
    samsung:'https://news.samsung.com/global/samsung-develops-industry-first-36gb-hbm3e-12h-dram'
  };
  if(!Object.hasOwn(urls,key)||item.url!==urls[key]||!title||!item.locator.endsWith('기사 제목'))return false;
  const anchor=link(parent,heading+' · 발표 제목 확인',dartPosition(item.url,title));
  anchor.className='companyTitle';
  return true;
}
function contractLinks(parent,item,excerpt,heading){
  const url='https://dart.fss.or.kr/report/viewer.do?rcpNo=20240607800056&dcmNo=9979402&eleId=0&offset=0&length=0&dtd=HTML';
  if(item.url!==url)return false;
  const cells=[
    ['계약명 · DUAL TC BONDER GRIFFIN',"DUAL TC BONDER GRIFFIN' 장비 수주",2],
    ['계약상대 · SK하이닉스','SK하이닉스(SK Hynix Inc.)',7],
    ['시작일 · 2024-06-07','2024-06-07',10],
    ['종료일 · 2024-12-02','2024-12-02',11]
  ];
  if(!cells.every(([,text])=>excerpt.includes(text))){
    add(parent,'aside','계약 표 검수 필요 · 위치 연결 보류');
    return true;
  }
  const group=add(parent,'div','','contractLinks');
  add(group,'div',heading+' · DART 표 1','muted');
  for(const [label,text,row] of cells){
    link(add(group,'div',''),label+' · '+row+'행',dartPosition(url,text));
  }
  return true;
}
async function loadRelations(){
  const v=++relationVersion,day=$('day').value;
  graph.replaceChildren();
  if(!day)return;
  try{
    const res=await deskFetch('/relations?day='+day);
    if(!res.ok)throw Error();
    const data=await res.json();
    if(v!==relationVersion)return;
    const line=add(graph,'div','','line');
    add(line,'h2','SK하이닉스 · HBM 관련 기업');
    watchButton(line,{company:data.issuer,id:'000660',selected:data.selected},day);
    add(graph,'p','공개 자료 기준. 기준일은 공개 근거에만 적용합니다. 등록해도 실적 가정은 바뀌지 않습니다.','muted');
    if(!data.items.length)add(graph,'p','이 기준일에 확인된 관계가 없습니다.');
    const list=add(graph,'div','','companies');
    for(const item of data.items){
      const card=add(list,'section','');
      const top=add(card,'div','','line');
      add(top,'strong',item.role+' · '+item.product);
      watchButton(top,item,day);
      add(card,'h2',item.company);
      add(card,'span',item.level);
      add(card,'p',item.reason);
      add(card,'p',item.status,'muted');
      citation(card,item);
      if(item.related) citation(card,data.items.find(e=>e.id===item.related));
    }
  }catch{if(v===relationVersion) add(graph,'p','관계 조회 실패 · 원본과 서버 상태를 확인하세요.');}
}

;
async function fetchData(url, body){
  const options=body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{};
  const res=await deskFetch(url,options);
  if(!res.ok)throw Error('저장 또는 조회 실패');
  return await res.json();
}

;
const watchView=$('watchView');
let watchTicket=0;
let watchReturnDay='';
const watchTime=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function collectionStamp(value){
  if(!/(Z|[+-]\d\d:\d\d)$/.test(value)||!Number.isFinite(Date.parse(value)))return '시각 미확인';
  return watchTime.format(new Date(value))+' KST';
}
$('watch').onclick=()=>navigate('monitor');
$('replay').onclick=()=>navigate('replay');
$('day').addEventListener('input',()=>{if(!watchView.hidden)loadWatch(watchView.dataset.mode);});
function asOf(day){
  $('day').value=day;
  $('day').dispatchEvent(new Event('input'));
}
function supplyLink(parent,item){
  const version='8c344978b1c6662f31120003f2e5d62b20d5c97c4a6a02afc24d8e9025004016';
  if(item.digest!==version||item.source!=='DS투자증권'||!item.url.endsWith('#page=1')){
    add(parent,'aside','공급 전망 판본 미확인 · 원문 연결 보류');
    return;
  }
  link(parent,item.source+' · '+item.published+' · 1쪽 공급 전망 위치',inputTarget('ds','supply'));
}
function link(parent,text,url){
  const node=add(parent,'a',text+' ↗');
  node.href=url;node.target='_blank';node.rel='noreferrer';return node;
}
function productQuestion(box){
  add(box,'p','보도자료 1건 · 미디어 2건. 미디어 페이지에는 별도 기사 본문이 없습니다.','newsReview');
  add(box,'p','IR 질문 · 8단 양산과 12단 샘플 공급 이후 고객 검증, 출하, 매출 인식 일정은 각각 어떻게 다릅니까?');
  add(box,'small','일정과 물량은 확인 필요 · 실적 가정 미반영');
  add(box,'p','같은 조회일에 발언란에 “HBM4E 12단 양산”, “HBM4E 출하량” 또는 “HBM4E 판매단가”를 입력하면 주제별 질문을 볼 수 있습니다.','muted');
}
function productPositions(entry,original,published){
  const {targets,checked_at,modified}=original;
  const names={production:'보도자료 · 8단 양산 문단',sample:'보도자료 · 12단 48GB 샘플 문단',media:'미디어 자료 제목 · 페이지 열기'};
  for(const [k,target] of Object.entries(targets))link(add(entry,'div',''),names[k],target.href);
  add(entry,'div','공개 '+collectionStamp(published)+' · 수정 '+collectionStamp(modified),'muted');
  add(entry,'div','원문 대조 '+collectionStamp(checked_at),'muted');
}
const reviewedNewsPositions={"2027-01-01":{"169d634a49bc03e06a78dfc73c47a53d9d7f289539f3633baa15db934432a4ec":{"checked_at":"2027-01-01T20:44:40.314061+09:00","modified":"2026-12-31T12:01:41+09:00","targets":{"production":{"href":"https://news.skhynix.co.kr/mass-production-hbm4e/#:~:text=%EC%9D%B4%EB%B2%88%EC%97%90%20%EC%96%91%EC%82%B0%ED%95%98%EB%8A%94%20%EC%A0%9C%ED%92%88%EC%9D%80%20HBM4E%208%EB%8B%A8%EC%9D%B4%EB%8B%A4"},"sample":{"href":"https://news.skhynix.co.kr/mass-production-hbm4e/#:~:text=HBM4E%2012%EB%8B%A8%2048GB%20%EC%A0%9C%ED%92%88%EC%9D%98%20%EC%83%98%ED%94%8C%EC%9D%84"}}},"2bce63b447d037417abd99a0a43ca0a016cf887d33d96e3f2ff1a84dbda28bfe":{"checked_at":"2027-01-01T20:44:41.575899+09:00","modified":"2026-12-28T09:38:25+09:00","targets":{"media":{"href":"https://news.skhynix.co.kr/mass-production-hbm4e-1/#:~:text=SK%ED%95%98%EC%9D%B4%EB%8B%89%EC%8A%A4%2C%20%E2%80%98HBM4E%E2%80%99%20%EA%B0%9C%EB%B0%9C%20%EC%99%84%EB%A3%8C%ED%95%98%EA%B3%A0%20%EC%96%91%EC%82%B0%20%EA%B0%9C%EC%8B%9C"}}},"85e90bcec3f204e1db7202a5a6c826d32c493895cbc5bd2a2767b01289d59793":{"checked_at":"2027-01-01T20:44:42.815587+09:00","modified":"2026-12-28T09:40:25+09:00","targets":{"media":{"href":"https://news.skhynix.co.kr/mass-production-hbm4e-2/#:~:text=SK%ED%95%98%EC%9D%B4%EB%8B%89%EC%8A%A4%2C%20%E2%80%98HBM4E%E2%80%99%20%EA%B0%9C%EB%B0%9C%20%EC%99%84%EB%A3%8C%ED%95%98%EA%B3%A0%20%EC%96%91%EC%82%B0%20%EA%B0%9C%EC%8B%9C"}}}}};
function productMemoTopic(text,scope){
  if(scope!=='연결'||text.length>100)return null;
  const compact=text.normalize('NFKC').toUpperCase().replace(/\s+/g,'').replace(/[?.？]$/,'');
  const match=compact.match(/^(?:SK하이닉스(?:의|가|는)?)?HBM4E(?:의|는)?(8단|12단(?:48GB)?)?(양산(?:개시|일정|시점)?|샘플(?:공급|제공|일정)?|고객(?:검증|인증)|매출(?:인식|반영)?(?:일정|시점)?|출하(?:량|일정|시점)?|판매단가|가격|ASP)?(?:은|는|했나요|인가요|[은는]언제인가요)?$/);
  if(!match)return null;
  const tier=match[1]||'',topic=match[2]||'';
  if(!tier&&!topic)return null;
  const kind=tier==='8단'?'production':tier?'sample':'both';
  if(topic.startsWith('양산')&&kind==='sample')return 'qualification';
  if(topic.startsWith('샘플')&&kind==='production')return 'sampleCheck';
  if(['판매단가','가격','ASP'].includes(topic))return 'price';
  if(topic.startsWith('출하'))return 'volume';
  if(topic.startsWith('매출'))return 'recognition';
  return kind;
}
async function showProductMemo(day,id,topic){
  const panel=$('panel');
  const hold=()=>{
    $('state').textContent='원문 확인 필요';
    add(panel,'p','이 조회일에 대조된 HBM4E 문단을 확인할 수 없어 질문 추천을 보류했습니다.');
    button(panel,'근거 다시 확인',refresh);
  };
  try{
    const news=await fetchData('/newsroom?day='+day);
    if(id!==revision)return;
    let positions=reviewedNewsPositions[day];
    let source='공개 보관본 · 검수 시점 기준';
    const check=document.createDocumentFragment();
    const groups=news.groups?.filter(g=>positions&&g.posts.length===3&&g.posts.every(p=>Object.hasOwn(positions,p.digest)));
    if(groups?.length!==1){hold();return;}
    const press=groups[0].posts.find(p=>positions[p.digest].targets.production);
    const proof=positions[press.digest];
    const questions={
      production:['8단 양산','8단 양산 개시 후 고객 검증과 첫 상업 출하가 각각 어느 단계에 있습니까?'],
      sample:['12단 샘플','12단 48GB 샘플 공급 후 양산 전환을 판단할 고객 검증 기준은 무엇입니까?'],
      qualification:['12단 양산 여부 확인','12단 48GB는 샘플 공급 이후 양산 승인을 받았습니까? 확인 가능한 공개 일정이 있습니까?'],
      sampleCheck:['8단 샘플 여부 확인','8단 고객 평가 일정은 양산 개시 시점과 어떻게 구분됩니까?'],
      volume:['출하량 Q','8단과 12단 각각 평가용 물량을 제외한 유상 출하량을 언제부터 확인할 수 있습니까?'],
      price:['판매단가 P','동일 용량 기준 계약 단가 변동과 8단·12단 제품 구성 변화의 영향을 어떻게 구분할 수 있습니까?'],
      recognition:['매출 인식','8단 양산과 12단 샘플 공급 이후 각각 어떤 인도·검수 조건을 충족해야 매출로 인식합니까?'],
      both:['고객 검증','8단 양산품과 12단 샘플의 고객 검증 단계와 상업 출하 조건은 어떻게 다릅니까?'],
    };
    const [label,question]=questions[topic];
    $('state').textContent='실제 보도자료 · '+source;
    $('intent').textContent='SK하이닉스 HBM4E · '+label;
    add($('facts'),'p','SK하이닉스 뉴스룸 · 보도자료 1건 · 연결 실적 미반영');
    productPositions($('viewer'),proof,press.published);
    $('viewer').append(check);
    const card=add(panel,'section','','productMemo');
    add(card,'h3',label+' 확인 질문');
    add(card,'p',question);
    add(card,'small','8단 양산과 12단 샘플 공급을 구분했습니다. 출하량·단가·매출 인식은 이 두 문단으로 확정할 수 없습니다.');
    button(card,'근거 다시 확인',refresh);
    answerNote();
  }catch{
    if(id===revision)hold();
  }
}
async function loadWatch(mode){
  const ticket=++watchTicket,day=$('day').value;
  watchView.dataset.mode=mode;
  watchView.replaceChildren();
  if(!day)return;
  try{
    const simulated=mode==='replay';
    const [data,extra,news,corrections]=await Promise.all([
      fetchData('/'+mode+'?day='+day),
      simulated?null:fetchData('/impact?day='+day),
      simulated?null:fetchData('/newsroom?day='+day),
      simulated?null:fetchData('/corrections?day='+day).catch(()=>({review:true,items:[]}))
    ]);
    if(ticket!==watchTicket)return;
    const bar=add(watchView,'div','','line');
    const grid=add(watchView,'div','','watchGrid');
    const left=add(grid,'section',''), right=add(grid,'section','');
    if(simulated)displaySimulation(data,day,bar,left,right);
    else {
      displayPublic(data,extra.item,day,bar,left,right);
      const reviewed=await reviewedCorrections(corrections,day);
      if(ticket!==watchTicket)return;
      showCorrections(reviewed,grid);
      const newsPanel=add(right,'div','','newsroom');
      add(newsPanel,'h3','실제 회사 뉴스룸 · 제목 기준 '+news.groups.length+'개 묶음');
      link(newsPanel,'SK하이닉스 RSS',news.source);
      add(newsPanel,'p','같은 날짜와 제목을 묶었습니다. 별도 표시가 없으면 본문과 정정 여부는 미확인입니다.','muted');
      if(news.status?.error)add(newsPanel,'aside',news.status.error);
      if(news.status?.success){
        const elapsed=Date.now()-Date.parse(news.status.success);
        const stale=!data.isSnapshot&&elapsed>2000*data.interval?' · 수집 지연':'';
        add(newsPanel,'p',(data.isSnapshot?'보관본 수집 ':'최근 수집 ')+collectionStamp(news.status.success)+stale,'muted');
      }else if(!news.status)add(newsPanel,'p','회사 뉴스룸 미수집','muted');
      for(const g of news.groups){
        const d=add(newsPanel,'details','');
        add(d,'summary',g.title+' · '+g.posts.length+'건');
        const positions=reviewedNewsPositions[day];
        const reviewed=positions&&g.posts.length===3&&g.posts.every(p=>Object.hasOwn(positions,p.digest));
        if(reviewed)productQuestion(d);
        for(const post of g.posts){
          const entry=add(d,'div','','filing');
          const proof=post.paragraph;
          if(proof?.automatic_use===false&&proof.url?.startsWith(post.link+'#:~:text=')){
            link(entry,'확인한 문단으로 이동',proof.url);
            add(entry,'div','문단 확인 '+collectionStamp(proof.checked_at)+' · 실적 가정 미반영','muted');
          }
          if(reviewed)productPositions(entry,positions[post.digest],post.published);
          else link(entry,collectionStamp(post.published),post.link);
          add(entry,'div',post.guid+' · 수집 '+collectionStamp(post.collected),'muted');
        }
      }
    }
  }catch{if(ticket===watchTicket)add(watchView,'p','저장 자료 조회 실패 · 자료 버전 및 서버 확인 필요');}
}
function dartPosition(url,text){
  return url+'#:~:text='+encodeURIComponent(text).replaceAll('-','%2D');
}
function filingSection(parent,item,receipt){
  const hint=item.section_hint;
  if(hint?.automatic_use!==false||!hint.label||!/^\d{14}$/.test(receipt)||
      !item.url?.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+receipt+'&')||
      !hint.url?.startsWith(item.url+'#:~:text='))return false;
  link(parent,'DART 원문 · '+hint.label,hint.url).className='filingSection';
  add(parent,'div','항목 위치 안내 · 수치와 정정 여부는 원문에서 확인하세요.','muted');
  return true;
}
function acquisitionNote(entry,item){
  const info=item.capex;
  if(!info)return;
  if(!info.verified){
    const hold=add(entry,'aside',(info.reason||'취득 공시 원문 재검수 필요')+' · 금액 분석과 질문 보류');
    for(const [i,url] of (info.links||[]).entries()){
      link(add(hold,'div',''),'관련 후보 '+(i+1)+' · 동일 건 여부 미확인',url);
    }
    return;
  }
  const panel=add(entry,'div','','acquisition');
  add(panel,'h3','설비투자 검토 · 실적 가정 미반영');
  link(panel,'총 예상 취득가액 '+info.won+'원 · 원문',dartPosition(item.url,info.won));
  add(panel,'p','IR 확인 질문 · '+info.question);
  add(panel,'p',info.reason);
  const detail=add(panel,'details','');
  add(detail,'summary','공시 원문 위치 및 환산식');
  acquisitionSources(detail,info,item.url);
}
function acquisitionSources(detail,info,url){
  add(detail,'p','원문 강조를 지원하지 않는 브라우저에서는 표 1의 행과 열을 확인하세요.','muted');
  for(const f of info.fields){
    link(add(detail,'p',''),f.label+'　'+f.value+' · '+f.row+'행 '+f.col+'열',dartPosition(url,f.value));
  }
  for(const [label,target] of [['계약금액','계약금액 €'+info.eur_million+'백만을'],['환율',info.rate+'원/EUR'],
    ['분할 지급','분할하여 대금을 지급할 예정입니다'],['인도 일정','최종 기계장치를 인도받을 것으로 예상되는 일자']]){
    link(add(detail,'div',''),label+' 원문',dartPosition(url,target));
  }
  add(detail,'p','계약금액 '+info.eur_million+'백만 EUR × 1,000,000 × '+info.rate+'원/EUR = '+info.won+'원');
  add(detail,'p','환율·분할 지급·인도 일정 근거 · 표 1 '+info.note_row+'행 '+info.note_col+'열. 실제 취득가액과 일정은 변동될 수 있습니다.','muted');
}
function noticeDrafts(panel,info){
  const prep=info.preparation;
  if(!prep)return;
  const day=$('day').value, agenda=info.fields.agenda;
  const valid=q=>{
    const c=q?.citation;
    return c&&q.issuer===info.issuer&&q.as_of===day&&q.answer===null&&q.automatic_use===false
      &&c.receipt===info.receipt&&c.digest===info.digest&&c.url===info.url
      &&c.available===info.observation.available&&c.available<=day&&c.field==='agenda'
      &&c.table===agenda.table&&c.row===agenda.row&&c.col===agenda.col
      &&Number.isInteger(c.start)&&Number.isInteger(c.end)&&c.start>=0&&c.start<c.end
      &&c.end<=Array.from(agenda.raw).length&&Array.from(agenda.raw).slice(c.start,c.end).join('')===c.quote;
  };
  if(prep.state!=='ready'||!Array.isArray(prep.questions)||!prep.questions.length||!prep.questions.every(valid)){
    add(panel,'aside',prep.state==='collection_hold'?'수집 상태 확인 전까지 질문 보류':'기준일과 공시 근거 재검토 전까지 질문 보류','draftHold');
    return;
  }
  const box=add(panel,'details','','irDrafts');
  add(box,'summary','IR 준비 질문 '+prep.questions.length+'개 · 근거와 확인 이유');
  add(box,'p',day+' 기준 · 검수 의제 기반 고정 질문 · 회사 답변 미확인 · 실적 자동 반영 없음','muted');
  for(const q of prep.questions){
    const row=add(box,'div','','filing irDraft'), c=q.citation;
    add(row,'strong',q.question);
    add(row,'p',q.reason);
    link(row,'의제 원문 · DART 표 '+c.table+' · '+c.row+'행 '+c.col+'번째 셀',dartPosition(info.url,c.quote));
  }
}
function noticeNote(entry,info){
  if(!info)return;
  if(!info.verified){
    const hold=add(entry,'aside',(info.reason||'안내 공시 검수 필요')+' · 일정과 의제 표시 보류','noticeHold');
    for(const [i,url] of (info.links||[]).entries()){
      link(add(hold,'div',''),'후속 공시 후보 '+(i+1)+' · 동일 건 여부 미확인',url);
    }
    return;
  }
  const panel=add(entry,'section','','irNotice');
  const obs=info.observation;
  const stamp=s=>s.slice(0,19).replace('T',' ');
  add(panel,'h3',info.issuer+' · IR 개최 예정');
  for(const {city,start,end} of info.schedule){
    const label=city+'　'+start+(start===end?'':' ~ '+end);
    const slot=info.fields.schedule.raw.split(' - ').find(part=>part.startsWith(city+' : '));
    const line=add(panel,'div','');
    if(slot)link(line,label,dartPosition(info.url,slot.split(' 2. ')[0]));
    else line.textContent=label;
  }
  add(panel,'p','표 1의 1·11행 기준 · 일정 변경 가능 · 시각과 시간대 미기재','muted');
  add(panel,'p','개최 여부와 실제 발언은 미확인입니다. 안내된 의제로 수주나 특정 고객을 확정할 수 없습니다.');
  noticeDrafts(panel,info);
  const detail=add(panel,'details','','noticeProof');
  add(detail,'summary','참가 대상과 예정 의제 · 공시 근거');
  const fields=info.fields;
  for(const key of ['start','location','audience','purpose','format','sponsor','agenda','decision','posting','webpage','schedule','related']){
    const f=fields[key];
    const target=key==='purpose'?'Nomura@CES 2027':key==='agenda'?'TC본더 공급 확대':
      key==='schedule'?'주요 일정':f.raw==='-'?f.label:f.raw;
    const label=key==='agenda'&&f.raw.includes('HBM4/4e')?'의제 · HBM4/4e 및 장비 공급 계획':key==='schedule'?'도시별 일정':f.label;
    const cell=f.raw==='-'?f.col-1:f.col;
    if(!f.raw.includes(target)&&target!==f.label)continue;
    link(add(detail,'div',''),label+' · '+f.row+'행 '+cell+'번째 셀',dartPosition(info.url,target));
  }
  add(detail,'p','안내문에 IR 자료 게재일과 링크가 없습니다. 자료 공개 여부는 별도 확인이 필요합니다.');
  add(detail,'p','DART '+info.receipt+' · '+info.coordinate_basis,'muted');
  add(detail,'div','한국 시각 · 공개 '+stamp(obs.published)+' · 목록 확보 '+stamp(obs.listing_collected)+' · 본문 확보 '+stamp(obs.collected),'muted');
  add(detail,'div','본문 SHA-256 '+info.digest,'muted');
}
function archivedPrompts(data,day){
  const rows=new Map();
  for(const item of data.items){
    const ir=item.ir_notice,cap=item.capex;
    if(!ir&&!cap)continue;
    const stamp=collectionStamp(item.collected);
    if(!stamp.endsWith(' KST')||stamp.slice(0,10)>day||item.published.slice(0,10)>day||
       !item.url.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+item.receipt+'&'))throw Error();
    function save(id,issuer,question,reason,target){
      const key=item.receipt+'-'+id;
      if(rows.has(key)||!target||!question||!reason)throw Error();
      rows.set(key,{issuer,question,reason,stamp,digest:item.digest,url:dartPosition(item.url,target)});
    }
    if(cap?.verified===true&&item.receipt==='20261230801171'){
      save('payment','SK하이닉스 · CAPEX',cap.question,cap.reason,'분할하여 대금을 지급할 예정입니다');
    }else if(ir?.verified===true&&ir.preparation.state==='ready'&&ir.observation.available<=day){
      for(const q of ir.preparation.questions){
        const c=q.citation;
        if(q.as_of!==day||q.answer!==null||q.automatic_use!==false||c.receipt!==item.receipt||
           c.digest!==item.digest||c.url!==item.url||c.available!==ir.observation.available||
           !ir.fields.agenda.raw.includes(c.quote))throw Error();
        save(q.id,q.issuer+' · 출하량',q.question,q.reason,c.quote);
      }
    }else throw Error();
  }
  return rows;
}
function archivedReview(left,data,day){
  const previous={'2026-12-30':'2026-12-29','2026-12-31':'2026-12-30','2027-01-01':'2026-12-31'}[day];
  if(!data.isSnapshot||!previous)return;
  const box=add(left,'details','','archivedReview');
  add(box,'summary','IR 질문 변화 · '+previous.slice(5)+' → '+day.slice(5));
  add(box,'p','두 고정본의 검수 질문을 비교합니다. 공개일과 본문 확보일은 다를 수 있습니다. 실제 질문 발송이나 실적 변경 이력은 아닙니다.','muted');
  const result=add(box,'div','');
  result.setAttribute('aria-live','polite');
  let busy=false;
  box.ontoggle=async()=>{
    if(!box.open||busy)return;
    busy=true;
    result.textContent='직전 고정본 확인 중';
    try{
      const prior=await fetchData('/monitor?day='+previous);
      if(!box.isConnected||$('day').value!==day)return;
      const old=archivedPrompts(prior,previous),now=archivedPrompts(data,day);
      if(!prior.isSnapshot||old.size!==(previous==='2026-12-29'?0:4)||now.size!==4)throw Error();
      const content=document.createDocumentFragment();
      let added=0,retained=0;
      for(const [key,row] of now){
        const earlier=old.get(key);
        if(!earlier)added++;
        else if(JSON.stringify(earlier)===JSON.stringify(row))retained++;
        else throw Error();
        const card=add(content,'section','');
        add(card,'strong',(earlier?'유지':'신규')+' · '+row.issuer);
        add(card,'p',row.question);
        link(card,'DART 원문 위치 열기',row.url);
        add(card,'p','본문 확보 '+row.stamp,'muted');
      }
      if(retained!==old.size)throw Error();
      result.replaceChildren();
      add(result,'p','신규 '+added+'건 · 유지 '+retained+'건');
      result.append(content);
    }catch{
      result.textContent='고정본 대조 실패 · 접었다 다시 열어 주세요.';
      busy=false;
    }
  };
}
function displayPublic(data,impact,day,bar,left,right){
  add(bar,'strong','실제 공시 · 보관 판본과 DART 수집본');
  const dates=add(bar,'div','','line');
  add(dates,'strong','조회일 '+day+' KST');
  if(day!==data.today){
    watchReturnDay='';
    button(dates,'마지막 수집 기준',()=>{watchReturnDay=day;asOf(data.today);});
  }else if(watchReturnDay){
    const previous=watchReturnDay;
    button(dates,previous+'로 복귀',()=>asOf(previous));
  }
  const statusText=data.isSnapshot?
    '공개 보관본 · 실시간 수집 아님. 출처별 수집 시각은 조회일 당시의 수집 상태가 아닙니다.':
    '수집 상태는 빌드 시점 기준입니다. 출처별 수집 시각과 조회일을 구분합니다.';
  add(left,'p',statusText,'watchClock');
  add(left,'h2','수집한 공시 · '+data.items.length+'건');
  add(left,'p','조회일 종료까지 공개된 RSS와 과거 검색 결과를 접수번호로 합칩니다. 최근 100건만 표시하며 검색 범위 밖의 자료는 누락될 수 있습니다.','muted');
  archivedReview(left,data,day);
  for(const feed of data.feeds){
    const row=add(left,'div','','feedStatus');
    link(row,feed.name,feed.source);
    if(feed.archive){
      const a=feed.archive;
      const checked=collectionStamp(a.checked);
      if(checked.endsWith(' KST')&&a.end<checked.slice(0,10)&&checked.slice(0,10)<=day){
        const listing=add(row,'div','공시 목록 '+a.start+' ~ '+a.end+' · '+a.total+'건','muted archiveCheck');
        add(listing,'div','목록 대조 · '+checked);
      }
    }
    if(feed.pending)add(row,'div','본문 대기 '+feed.pending+'건');
    const status=feed.error?'수집 오류 · 재시도 필요':feed.late?'최근 성공 후 '+(data.interval*2/60)+'분 초과':'마지막 수집 성공';
    add(row,'div',feed.last_success?status+' · '+collectionStamp(feed.last_success):feed.error?'첫 수집 실패':'미수집','muted');
  }
  if(!data.items.length)add(left,'p','이 기준일에 해당하는 수집 자료가 없습니다. 조회일을 확인하세요.');
  for(const item of data.items){
    const entry=add(left,'div','','filing');
    link(entry,item.title,item.main);
    const clock=item.published.length===10?' · DART 검색 · 시각 미확인':' KST · RSS';
    add(entry,'div',item.published.slice(0,16).replace('T',' ')+clock+' · '+item.receipt,'muted');
    acquisitionNote(entry,item);
    noticeNote(entry,item.ir_notice);
    if(item.version){
      const targeted=item.capex?.verified||item.ir_notice?.verified;
      if(!targeted&&!filingSection(entry,item,item.receipt)){
        add(entry,'div','이 기준일에 확인된 원문 항목이 없습니다.','muted');
      }
      const d=add(entry,'details','');
      add(d,'summary','수집 판본 '+item.version);
      add(d,'div','수집 '+collectionStamp(item.collected)+' · SHA-256 '+item.digest,'muted');
    }else add(entry,'p','본문 미수집 · 다음 실행 재시도');
  }
  add(right,'h2','장비 공시와 전망 연결');
  add(right,'p','RSS 목록과 별도로 검수해 둔 계약 및 증권사 보고서입니다.','muted');
  if(!impact){add(right,'p','조회 가능한 관련 문장이 없습니다.');return;}
  const heading=impact.contract.issuer+' · '+impact.contract.published+' 원공시';
  if(!contractLinks(right,impact.contract,impact.contract.excerpt.join(' / '),heading)){
    link(right,heading,impact.contract.url);
  }
  add(right,'p',impact.kind);
  supplyLink(right,impact);
  add(right,'p',impact.period+'에 계약기간과 공급 전망 시점이 겹칩니다. HBM 제품군까지 일치하지만 특정 장비가 해당 제품에 사용된다는 근거는 없습니다.');
  for(const [key,reason] of impact.drivers)add(right,'div',key+' · '+reason,'muted');
  add(right,'aside','재검토 후보입니다. 회사 일정과 추정치는 그대로 유지합니다.');
}
function displaySimulation(data,day,bar,left,right){
  add(bar,'strong','모의 재생 전용 · '+data.title+' · 실제 기업과 무관');
  const times=add(bar,'div','');
  for(const d of ['2024-09-25','2024-10-02','2024-10-05','2024-10-07','2024-10-15']){
    button(times,d.slice(5),()=>asOf(d)).title=d;
  }
  add(left,'h2','장비 계약 판본 · '+data.filings.length+'건');
  if(!data.filings.length)add(left,'p','공개된 모의 계약이 없습니다.');
  for(const msg of data.warnings)add(left,'aside',msg);
  for(const f of data.filings){
    const row=add(left,'div','','filing');row.id=f.id;
    add(row,'strong',f.published+' · '+f.title+' · '+f.id);
    add(row,'blockquote',f.text);
    if(f.change){
      const c=f.change;
      add(row,'div',c.before+' → '+c.after+' ('+(c.days>0?'+':'')+c.days+'일)');
      add(row,'div','직전 '+c.previous+' 대비 금액 차이 '+c.won_delta.toLocaleString('ko-KR')+'원','muted');
    }
  }
  add(left,'aside','모든 날짜와 금액은 모의 원문에서 계산합니다. 장비 계약 종료일이 바뀌어도 실제 양산·출하·매출 가정은 바뀌지 않습니다.');
  add(right,'h2','모의 일정 검토');
  add(right,'p','현재 모의 계약 종료일 · '+(data.calendar||'미확인'));
  const p=data.proposal;
  if(p){
    add(right,'strong',p.event+' · '+p.state+' · 제안일 '+p.proposed);
    add(right,'p','최초 계약 대비 '+p.cumulative+'일 변동 · 대상은 모의 일정에 한정됩니다.','muted');
  }
  for(const row of data.decisions)add(right,'p',row.as_of+' · '+row.event+' · '+row.state+' · '+row.reason,'muted');
  add(right,'h3','모의 알림 · '+data.alerts.length+'건');
  add(right,'div',data.alerts.join(' / '),'muted');
  for(const group of data.news){
    add(right,'h3','모의 뉴스 · '+group.status);
    add(right,'div','원출처 '+group.origin+' · 전재는 알림에서 제외','muted');
    for(const story of group.events){
      const d=add(right,'details','');
      add(d,'summary',story.published+' · '+story.type+' · '+story.id);
      add(d,'p',story.text);
    }
  }
}

// Each digest covers exactly the reviewed chain visible on that publication date.
const correctionPins={
  "미래산업": [
    [
      "2026-07-29",
      "a8debcf20b31506639d60f4ed122afc62e6b888c263a6ff30ab3d9b32499a15f"
    ],
    [
      "2026-10-16",
      "098892afbab27848fbd7c8160603ed4b5a571e7462340f71c1ff7ea202a2d5b6"
    ],
    [
      "2026-12-15",
      "fce5443bc53560ffa0bf9bbb043681e253799fecb3797bf49a2ffdde38fa8518"
    ],
    [
      "2026-12-29",
      "123a2d81dc2b43fd206d6c5df87af19b19e893919d47bf1d986647c908d7b36a"
    ]
  ],
  "디아이": [
    [
      "2023-08-11",
      "906e9cdb0473f682b0e6a9d6217cb3545dd8ba1bb737d106b77e78d731ddbf10"
    ],
    [
      "2023-12-15",
      "59f7d931758d579c43250af9b8c739c22eebd69e457f367f1e1616835d10a9df"
    ]
  ],
  "한미반도체": [
    [
      "2026-09-29",
      "6f390ed594f7d7a0bb2f3b468674ad4aaae4e54e7e114f3004448d7011b4aa0c"
    ],
    [
      "2026-12-30",
      "91dfa66036399db83860cabe4c5d2a0abcc1de42fb9914630025cb93f77f9a2e"
    ]
  ]
};
function contractTimeline(rows,day){
  // Whole days on the civil calendar. Do not include individual delivery changes.
  function ordinal(value){
    if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))throw Error();
    const stamp=new Date(value+'T00:00:00Z');
    if(stamp.toISOString().slice(0,10)!==value)throw Error();
    return stamp.getTime()/86400000;
  }
  if(!Array.isArray(rows)||!rows.length)throw Error();
  const first=rows[0],base=ordinal(first.end),cutoff=ordinal(day);
  const receipts=new Set();
  let total=0;
  return rows.map((row,i)=>{
    const end=ordinal(row.end),issued=ordinal(row.published);
    if(issued>cutoff||!/^\d{14}$/.test(row.receipt)||row.receipt.slice(0,8)!==row.published.replaceAll('-','')||
       receipts.has(row.receipt))throw Error();
    receipts.add(row.receipt);
    if(!i){
      if('previous' in row||'days' in row||'original' in row)throw Error();
      return {step:null,total:null};
    }
    const prior=rows[i-1],step=end-ordinal(prior.end);
    if(issued<=ordinal(prior.published)||row.previous!==prior.receipt||row.original!==first.published||
       row.buyer!==first.buyer||row.title!==first.title||row.amount!==first.amount||
       row.terms!==first.terms||row.days!==step)throw Error();
    total+=step;
    if(total!==end-base)throw Error();
    return {step,total};
  });
}

function deadlineShift(days){
  if(days===null)return '—';
  return days===0?'변동 없음':Math.abs(days)+'일 '+(days>0?'연장':'단축');
}

function showContractTimeline(box,item){
  const {rows,timeline}=item;
  if(rows.length<2)return;
  const last=timeline.at(-1);
  const panel=add(box,'section','','deadlineReview');
  add(panel,'strong','계약 종료일 변화');
  const summary=add(panel,'div','최초 대비 '+deadlineShift(last.total));
  if(rows.length>2)summary.append(' · 직전 대비 '+deadlineShift(last.step));
  const table=add(panel,'table','');
  table.setAttribute('aria-label',item.name+' 공시별 계약 종료일 변화');
  const head=add(add(table,'thead',''),'tr','');
  for(const label of ['공시일','종료일 원문','직전 대비','최초 대비'])add(head,'th',label).scope='col';
  const body=add(table,'tbody','');
  for(const [i,row] of rows.entries()){
    const line=add(body,'tr','');
    add(line,'th',row.published).scope='row';
    const target=link(add(line,'td',''),row.end,dartPosition(row.url,row.end));
    target.title=(i?'정정':'원공시')+' · 접수번호 '+row.receipt;
    add(line,'td',deadlineShift(timeline[i].step));
    add(line,'td',deadlineShift(timeline[i].total));
  }
  if(rows.length>2){
    const terms=timeline.slice(1).map(({step},i)=>i===0?String(step):(step<0?' − ':' + ')+Math.abs(step));
    add(panel,'p','누적 변화　'+terms.join('')+' = '+last.total+'일');
  }
  add(panel,'small','종료일 간 달력 일수를 비교합니다. 개별 장비 납기 변경은 합산하지 않습니다.');
}

async function reviewedCorrections(data,day){
  if(data?.review!==false||!Array.isArray(data.items))return {review:true,items:[]};
  const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
    Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
  const items=[];
  for(const [name,versions] of Object.entries(correctionPins)){
    const expected=versions.filter(([published])=>published<=day).at(-1);
    if(!expected)continue;
    const matches=data.items.filter(item=>item?.name===name);
    try{
      if(matches.length!==1)throw Error();
      const raw=new TextEncoder().encode(JSON.stringify(canonical(matches[0])));
      const bytes=await crypto.subtle.digest('SHA-256',raw);
      const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
      if(hash!==expected[1])throw Error();
      items.push({...matches[0],timeline:contractTimeline(matches[0].rows,day)});
    }catch{
      items.push({name,review:true,rows:[]});
    }
  }
  return {review:false,items};
}

function deliveryLinks(entry,row){
  for(const d of row.deliveries){
    const [,before,after]=row.changes.find(([label])=>label.startsWith('9.'));
    const line=add(entry,'div','표 2 · '+d.label,'line');
    for(const [column,date,label] of [[before,d.old,'정정 전'],[after,d.new,'정정 후']]){
      const start=column.indexOf(d.label+' 계약기간 : ');
      const end=column.indexOf(' ~ '+date,start);
      const target=column.slice(start,end+' ~ '.length+date.length);
      if(start<0||end<0||!/^.+ 계약기간 : [0-9]{4}-[0-9]{2}-[0-9]{2} ~ [0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(target)){
        add(line,'small',label+' 원문 위치 확인 필요');
        continue;
      }
      link(line,label+' '+date,dartPosition(row.url,target));
    }
    add(line,'strong',deadlineShift(d.days));
  }
}

function paymentReview(card,prior,row){
  const label='대금지급 조건 등';
  const [,,field,terms]=row.terms.split(' · ');
  const target=field===label?(terms==='-'?label:terms):'6. 주요 계약조건';
  const evidence=add(card,'div','','paymentReview');
  const known=field===label&&terms&&terms!=='-';
  add(evidence,'strong',known?'지급 조건 유지 · '+terms:'대금 지급 시점 미기재');
  const refs=add(evidence,'div','','line');
  for(const [source,version] of [[prior,'직전'],[row,'정정본']]){
    link(refs,version+' · '+(field===label?'대금 지급 조건':'주요 계약조건'),dartPosition(source.url,target));
  }
  if(known){
    if(row.regrouped){
      add(evidence,'p','주문별 일정이 장비별로 묶였습니다. 주문별 대금이 어느 장비에 해당하는지 먼저 확인해야 합니다.');
    }else{
      deliveryLinks(evidence,row);
    }
    add(evidence,'p','장비별 계약금액과 실제 선적·승인일은 확인되지 않았습니다. 납기 변동만으로 수금액을 배분하거나 매출 인식 분기를 바꾸지 않습니다.');
  }else{
    add(evidence,'p','두 판본 모두 해당 항목이 ‘-’로 표시됩니다. 지급 일정과 검수 완료일을 확인하기 전까지 수금 시점과 매출 인식 분기를 추정하지 않습니다.');
  }
}

function amendmentQuestion(box,item){
  const row=item.rows.at(-1),prior=item.rows.at(-2);
  if(!prior||row.previous!==prior.receipt)return;
  let question,reason;
  if(row.receipt==='20261230800811'){
    question='납기일 변경으로 MSVP 장비의 출하, 고객 검수, 매출 인식 일정 중 실제로 달라진 단계는 무엇인가요?';
    reason='계약 종료일만으로 고객 검수나 매출 인식이 같은 기간만큼 늦어졌는지 알 수 없습니다.';
  }else if(row.receipt==='20231215801782'){
    question='고객사가 요청한 계약 종료일 연장이 장비별 납품 수량이나 검수 조건에도 영향을 주었나요?';
    reason='고객사 요청은 공시에 명시됐지만 주문 규모나 검수 조건의 변화는 별도 확인이 필요합니다.';
  }else if(row.receipt==='20261215800861'&&row.regrouped){
    question='장비별 납품 일정의 표기가 달라졌습니다. 이전 계약 항목과 새 일정을 어떻게 대응시켜야 하나요?';
    reason='기존 항목과 일대일로 연결하기 어려워 개별 납기가 얼마나 앞당겨졌는지는 계산하지 않습니다.';
  }else if(row.receipt==='20261016800871'&&row.days===0){
    question='전체 계약 종료일은 그대로인데 개별 납기가 바뀌었습니다. 장비별 선적과 최종 승인 일정은 각각 어떻게 달라졌나요?';
    reason='전체 계약 기간만 보면 개별 납품과 대금 회수 시점의 변화를 놓칠 수 있습니다.';
  }else if(row.receipt==='20261229800406'){
    question='마지막 납기가 변경된 장비의 선적과 최종 승인 일정은 각각 어떻게 달라졌나요?';
    reason='대금 지급 조건에 선적과 최종 승인이 구분되어 있어 현금 유입 시점을 따로 확인해야 합니다.';
  }else return;
  box.querySelector('summary').append(' · IR 질문 1건');
  const card=add(box,'section','','amendmentQuestion');
  add(card,'strong',item.name+' IR 확인 질문 · '+row.published+' 정정 기준');
  add(card,'p',question);
  const dates=add(card,'div','','line');
  link(dates,'직전 종료일 '+prior.end,dartPosition(prior.url,prior.end));
  link(dates,'정정본 종료일 '+row.end,dartPosition(row.url,row.end));
  add(dates,'b',row.days===0?'종료일 변동 없음':Math.abs(row.days)+'일 '+(row.days>0?'연장':'단축'));
  const refs=add(card,'div','','line');
  link(refs,'계약상대 · '+row.buyer,dartPosition(row.url,row.buyer));
  link(refs,'정정 사유 · '+row.reason,dartPosition(row.url,row.reason));
  link(refs,'장비명 · 본문 표 '+row.table+'의 2행',dartPosition(row.url,row.title));
  const note=row.changes.find(([label])=>label.startsWith('9.'));
  if(note)link(refs,'개별 납기 정정표',dartPosition(row.url,note[0]));
  add(card,'p',reason,'muted');
  paymentReview(card,prior,row);
  add(card,'small','보관 공시 기반 검토용 질문 · 회사 답변 및 후속 이행 미확인 · 추정치 미반영');
}

function showCorrections(data,grid){
  const panel=document.createElement('section');
  panel.className='contracts';
  watchView.insertBefore(panel,grid);
  const head=add(panel,'div','','line');
  add(head,'h3','장비사 계약 · 실제 공시 판본 대조');
  button(head,'정정 이력 조회',()=>asOf('2026-12-29'));
  button(head,'한미반도체 정정 확인',()=>asOf('2026-12-30'));
  add(panel,'p','검수한 DART 보관본입니다. RSS 수집 건수와 구분합니다. SK하이닉스의 발주로 확인되지 않아 손익과 일정에 반영하지 않습니다.','muted');
  if(data.review)add(panel,'p','검수 색인 확인 필요 · 수동 검토');
  else if(!data.items.length)add(panel,'p','조회 기준일에 공개된 보관본이 없습니다.');
  for(const item of data.items){
    if(item.review){add(panel,'p',item.name+' · 판본 대조 실패 · 수동 검토 필요');continue;}
    const last=item.rows.at(-1);
    const box=add(panel,'details','','chain');
    add(box,'summary',item.name+' · '+last.buyer+' · 보관 판본 '+item.rows.length+'건 · 계약 종료 '+last.end);
    add(box,'p',last.title+' · 원문 표의 계약금액 '+last.amount+'원 · 주요 조건 '+last.terms);
    add(box,'p','정정표의 전후 값을 직전 본문 및 해당 정정 본문과 대조합니다. 개별 납품일과 전체 계약 종료일을 구분합니다.','muted');
    showContractTimeline(box,item);
    amendmentQuestion(box,item);
    for(const [i,row] of item.rows.entries()){
      const entry=add(box,'div','','filing');
      add(entry,'strong',row.published+' · '+(i?'정정':'원공시')+' · '+row.receipt);
      const sources=add(entry,'div','','line');
      link(sources,'계약금액 '+row.amount+'원',dartPosition(row.url,row.amount));
      if(i){
        const prev=item.rows[i-1];
        const shift=deadlineShift(row.days);
        const dates=add(entry,'p','계약 종료일 ');
        link(dates,prev.end,dartPosition(prev.url,prev.end));
        dates.append(' → ');
        link(dates,row.end,dartPosition(row.url,row.end));
        dates.append(' · '+shift);
        link(sources,'정정 사유 · '+row.reason,dartPosition(row.url,row.reason));
        if(row.regrouped)add(entry,'aside','개별 납기 항목 구성이 달라 대응 관계는 수동 검토가 필요합니다.');
        deliveryLinks(entry,row);
        for(const [label] of row.changes){
          const change=add(entry,'div','','line');
          if(label.startsWith('9.')){
            link(change,'표 2 · 개별 납기 정정 전후 원문',dartPosition(row.url,label));
          }else{
            link(change,'표 2 · 종료일 정정 전',dartPosition(row.url,prev.end));
            link(change,'종료일 정정 후',dartPosition(row.url,row.end));
          }
        }
      }else link(sources,'계약 종료일 '+row.end,dartPosition(row.url,row.end));
      add(entry,'p','본문 표 '+row.table+' · 항목 1, 2, 3, 5, 6, 9 · 문서 '+row.version,'muted');
    }
  }
}

;
const verification=$('verification');
let evaluationTicket=0;
$('verify').onclick=()=>navigate('verify');
$('day').addEventListener('input',()=>{if(!verification.hidden)showVerification();});
const verificationPins={
  "kyobo-매출": [
    "00ac18f2e5be215353b81ddbd0d98083f9f0fa12eb88eb2c939f690c26292aaf",
    "03624f88a5aa65fa5df7c5dcd7ac4bcce7430234a4c8d77ee0cb080f1a5eeeda",
    "0f476667f9955473332ccb671031cf99184cd7e6e8be6c4f0fb32fe33dc39dad"
  ],
  "kyobo-영업이익": [
    "09decbe55e7c695e18724f5a8844d24a6fc8f4fd135e75e2c41053cf99515e60",
    "7fe7fe0fea9449de4f013b1f0daa75ab46fd0a143244c21f3cc98677cc9520c1",
    "7d56e74196d8284bc9bfeda97ee6776243b0cdb234014a05548746f60e6e75ed"
  ],
  "ds-매출": [
    "81f8bc37c3806479fe5933e3dcefc0fef24587167f6f40c8774b12e5a20baf2f",
    "7156d743a2f396d25adb9b40d932361c56b999e7435459cea1b09061e1896ca0",
    "27aa1575fb93f3adac7c73fd3c1410a26b3c9f026d66388509ff132fb1b0c71d"
  ],
  "ds-영업이익": [
    "abc09fbb59d3e5a4758890811d0f46f80adf72ce163a6bc11acf9b40b668c81b",
    "bb695ec9c8e3ac2f01308f6ba3afd445bd31b8c67b46d04e264fbd6059c3a02a",
    "5141d0a080beb0346eb273245b2e16331ff6c1723345359abbc1333ef53e5f6e"
  ],
  "kyobo-DRAM 출하": [
    "73135344df93865ab36cf4568575d673fbc391618eb7f66c69b0dc898ff65494",
    "11abef7002702af2a76c547d790e506e3246cda2103701029b8ecf889013464b"
  ],
  "kyobo-DRAM ASP": [
    "fa5b43defb01ecfe313d6059766a8156a3284fb405ed2be29136eba24e258dce",
    "6699133e347f937f1b5e1dcc4e97a3a4b3f4ebc24fdcfe6239410c614c190946"
  ],
  "kyobo-NAND 출하": [
    "ac3eea58ae107389bef1b5c8de77a37dc3123dc15dbb970f1c604a3deda50630",
    "9ace8e0117eda9874395c7409bdf9fc17069f8089b73f4d98c770acb1c38aace"
  ],
  "kyobo-NAND ASP": [
    "d264158750b2da26f65e53e4d7b273e91b5bf9a0f2bbf477d3d432899f780bed",
    "89723a10fa36c3e909a734af0d9f8ab3fee1003067c08b4a29d110bf565cc93c"
  ],
  "ds-DRAM 출하": [
    "2616c852157656287ebdc8e51660bb2ba79e57776c250545228e2bd8e5935094",
    "3c6fe135d4f6a03675ea58a36ddde8b07408ad7a1cf34f57ce118819f4376bf8"
  ],
  "ds-DRAM ASP": [
    "978440b7d0c9d891752a3b12228a6c4ed6bf7ed22d2d474924320449c32d1b40",
    "6126360973007e7385faf3c59f36744439685053dedc5445cd90779dca9dcf65"
  ],
  "ds-NAND 출하": [
    "ebffc623891b2152ddda4a97655beac58312cf3238ea18d10d685cf41a89a91e",
    "017d806123e2c0430f2eae30e02c79d299fde4c6ead19e81faaf8d95917eb5e6"
  ],
  "ds-NAND ASP": [
    "428d79506c86e83034086cd103a47c480af49dfaae0ecd2b6b53b486150b82ff",
    "1ba8ae655908971ff2ff21c8bcc7fda2b76d16c01d2a2f60d17425c6767fa5ba"
  ]
};
async function checkedVerification(data,day){
  // Only reviewed public inputs enter this digest. No names, notes or approval history.
  const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
    Object.fromEntries(Object.keys(x).sort().map(key=>[key,canonical(x[key])])):x;
  const fields=['group','key','metric','source','expected','actual','diff','rate','verdict'];
  const expected=new Set(Object.keys(verificationPins).filter(k=>day>=(k.startsWith('kyobo-')?'2024-07-26':'2024-09-24')));
  if(data.as_of!==day||!Array.isArray(data.rows)||expected.size!==data.rows.length)return false;
  const results=await Promise.all(data.rows.map(async row=>{
    if(!expected.delete(row.key))return false;
    const actual=row.actual!==null;
    if((actual&&day<'2024-10-24')||((!actual||row.source_blocked)&&(row.summary||row.approved)))return false;
    const version=actual?(row.group==='손익'&&day>='2024-11-14'?2:1):0;
    const content=JSON.stringify(fields.map(k=>canonical(row[k])));
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));
    const digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    return digest===verificationPins[row.key][version];
  }));
  return !expected.size&&results.every(Boolean);
}
function verificationTime(parent,ref){
  const t=ref.timing;
  if(!t||t.basis!=='published'||t.timezone!=='Asia/Seoul'){
    add(parent,'p','공개 시각과 원문 확보 시각 미확인','muted verificationTime');
    return;
  }
  const published=t.precision==='second'?collectionStamp(t.published_at):ref.published+' (시각 미확인)';
  add(parent,'p','공개 '+published+' · 원문 확보 '+collectionStamp(t.collected),'muted verificationTime');
}
function verificationLink(row){
  const a=row.actual;
  let text=a.conversion;
  if(a.source==='DART 연결 분기보고서')text=text.split('백만원')[0];
  if(a.source==='디일렉 · 실적 콜 보도'){
    // Complete the reviewed Korean words for text-fragment word boundaries.
    const endings={'DRAM ASP':'을','NAND 출하':'하였습니다','NAND ASP':'하며'};
    text+=endings[row.metric]||'';
  }
  return a.url+'#:~:text='+encodeURIComponent(text).replaceAll('-','%2D');
}
function splitProfit(s,p,salesFirst){
  // Common denominator for changes in sales, rate and their interaction.
  if(s.expected<=0n||s.observed<=0n||![true,false,'equal'].includes(salesFirst))throw Error();
  const total=p.observed-p.expected;
  const d=s.expected*s.observed;
  const delta=s.observed-s.expected;
  const rate=p.observed*s.expected-p.expected*s.observed;
  const salesBase=delta*p.expected*s.observed;
  const marginBase=rate*s.expected;
  const interaction=delta*rate;
  if(salesBase+marginBase+interaction!==total*d)throw Error();
  function round(n,denominator){
    return (n<0n?-1n:1n)*((2n*(n<0n?-n:n)+denominator)/(2n*denominator));
  }
  // Allocate before rounding. Preserve the published profit difference.
  const equal=salesFirst==='equal';
  const scale=equal?round(2n*salesBase+interaction,2n*d):
    salesFirst?round(salesBase,d):total-round(marginBase,d);
  const amount=n=>{
    if(!Number.isSafeInteger(Number(n)))throw Error();
    return Number(n);
  };
  const result={scale:amount(scale),margin:amount(total-scale),total:amount(total)};
  if(equal)result.interaction=amount(round(interaction,d));
  return result;
}
function operatingMargins(data,day){
  // Fixed-point input in millions of KRW. Round only the final ratio or spread.
  function million(text){
    if(typeof text!=='string'||!/^-?\d{1,10}(?:\.\d{1,2})?$/.test(text))throw Error();
    const [whole,fraction='']=text.replace('-','').split('.');
    return (text.startsWith('-')?-1n:1n)*BigInt(whole+fraction.padEnd(2,'0'));
  }
  function pct(n,d,signed=false){
    if(d<=0n)throw Error();
    const abs=n<0n?-n:n;
    const scale=signed?100n:10000n;
    const rounded=(abs*200n*scale+d)/(2n*d);
    const sign=rounded===0n?'':n<0n?'-':signed?'+':'';
    return sign+String(rounded/scale)+'.'+String(rounded%scale).padStart(signed?2:4,'0');
  }
  if(data.as_of!==day||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error();
  const rows=data.rows.filter(r=>r.group==='손익');
  const brokers=[['kyobo','교보증권','2024-07-26',2],['ds','DS투자증권','2024-09-24',3]].filter(b=>b[2]<=day);
  if(!brokers.length||rows.length!==2*brokers.length)throw Error();
  const filed=day>='2024-11-14',announced=day>='2024-10-24';
  const results=[];
  let actual=null;
  for(const [id,name,date,page] of brokers){
    const inputs=['매출','영업이익'].map(metric=>{
      const row=rows.find(r=>r.key===id+'-'+metric);
      const f=row.source,a=row.actual;
      const expected=million(row.expected);
      if(row.source_blocked||row.metric!==metric||f.broker!==name||f.published!==date||f.page!==page||f.unit!=='십억원'||
         !/^[0-9a-f]{64}$/.test(f.sha256)||million(f.raw.replaceAll(',',''))*10n!==expected||
         million(f.value)*10n!==expected||!!a!==announced)throw Error();
      if(!announced)return {row,expected};
      const observed=million(a.value);
      if(!/^[0-9a-f]{64}$/.test(a.sha256)||observed-expected!==million(row.diff))throw Error();
      let raw;
      if(filed){
        raw=observed.toLocaleString('ko-KR')+' (백만원)';
        if(a.source!=='DART 연결 분기보고서'||a.published!=='2024-11-14'||
           !a.location.startsWith('20241114001712 · 2-2. 연결 포괄손익계산서 · '+metric)||
           !a.location.endsWith('3분기 · 3개월')||
           !a.url.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo=20241114001712&dcmNo=10183643&eleId=21&')||
           a.conversion!==observed.toLocaleString('ko-KR')+'백만원 ÷ 100')throw Error();
      }else{
        const token=a.conversion.match(new RegExp(metric+' ([0-9]+)조 ([0-9,]+)억 원'));
        if(a.source!=='회사 발표 · 억 원 반올림'||a.published!=='2024-10-24'||
           a.url!=='https://news.skhynix.co.kr/3q-2024-business-results/'||!token||
           (BigInt(token[1])*10000n+BigInt(token[2].replaceAll(',','')))*100n!==observed)throw Error();
        raw=token[1]+'조 '+token[2]+'억 원';
      }
      const value=(filed?observed:observed/100n).toLocaleString('ko-KR');
      return {row,expected,observed,operand:{raw,value}};
    });
    const [s,p]=inputs;
    if(s.row.source.sha256!==p.row.source.sha256)throw Error();
    const entry={id,name,margin:pct(p.expected,s.expected),gap:null,published:date,unit:'십억원',
      operands:inputs.map(({row})=>({raw:row.source.raw+' (십억원)',value:row.source.raw}))};
    if(announced){
      const a=s.row.actual,b=p.row.actual;
      if(a.sha256!==b.sha256||a.url!==b.url||(!filed&&a.conversion!==b.conversion))throw Error();
      const refs=inputs.map(i=>verificationLink(i.row));
      if(actual&&(actual.digest!==a.sha256||refs.some((href,j)=>href!==actual.refs[j])))throw Error();
      actual={margin:pct(p.observed,s.observed),refs,digest:a.sha256,source:a.source,
        published:a.published,unit:filed?'백만원':'억 원',operands:inputs.map(i=>i.operand)};
      entry.salesFirst=splitProfit(s,p,true);
      entry.marginFirst=splitProfit(s,p,false);
      entry.equal=splitProfit(s,p,'equal');
      entry.gap=pct(p.observed*s.expected-p.expected*s.observed,s.observed*s.expected,true);
    }
    results.push(entry);
  }
  return {actual,results};
}
// This comparison needs both financial lines. Never substitute the single
// operating-profit amount for a ratio or accept an unspecified quarter.
function marginComparison(text,scope){
  if(scope!=='연결')return false;
  const compact=text.normalize('NFKC').replace(/\s+/gu,'');
  return /^(?:SK하이닉스)?(?:2024년3분기|2024Q3)(?:연결)?(?:영업이익률|영업이익율|OPM)(?:전망|예상|추정)(?:치)?대비(?:실제|실적)(?:차이|차이는|차이는얼마인가요)?[?]?$/iu.test(compact);
}

async function showMarginMemo(day,id){
  const current=()=>revision===id&&$('day').value===day;
  const state=$('state');
  $('intent').textContent='SK하이닉스 · 2024년 3분기 연결 영업이익률 · 3개월';
  state.textContent='매출과 영업이익 판본 확인 중';
  try{
    const data=await fetchData('/verification?day='+day);
    if(!await checkedVerification(data,day))throw Error();
    if(!current())return;
    if(!data.rows.some(r=>r.group==='손익')){
      state.textContent='기준일까지 공개된 전망이 없습니다.';
      return;
    }
    const verified=operatingMargins(data,day);
    const {actual,results}=verified;
    const timeline=$('timeline');
    const panel=$('panel');
    showMargins(timeline,data,day,verified);
    if(!timeline.querySelector('.marginReview a'))throw Error();
    state.textContent=actual?'공개 금액에서 계산 · '+actual.source:'실적 발표 전 · 사전 전망만 표시';
    add(panel,'h3','영업이익률 대조');
    if(!actual){
      add(panel,'p','발표 전이므로 실제 이익률과 전망의 차이는 계산하지 않습니다.');
    }else{
      for(const row of results)add(panel,'p',row.name+' 대비 '+row.gap+'%p');
      add(panel,'small','실제 이익률에서 각 전망 이익률을 뺀 값입니다. 매출과 영업이익 원문은 대조표에서 확인할 수 있습니다.');
    }
    const card=add(panel,'article','');
    add(card,'small','추천 질문 · '+(actual?'실적 확인 후':'실적 발표 전'));
    add(card,'div',actual?
      '제품별 판매단가와 출하 구성, 제조원가율 가운데 영업이익률이 전망과 달라진 요인은 무엇이며, 각각 몇 %p 기여했나요?':
      '이번 분기 영업이익률 전망을 점검하려면 제품별 판매단가와 제조원가율 중 어느 가정을 먼저 확인해야 하나요?');
    add(panel,'p','이익률 계산만으로 개별 요인의 기여도를 알 수 없습니다. 회사 답변은 확인되지 않았습니다.','questionBasis');
    answerNote();
  }catch{
    if(!current())return;
    for(const key of ['timeline','panel','answers'])$(key).replaceChildren();
    state.textContent='전망 또는 실적 원문 재확인 필요 · 이익률 대조와 질문을 보류합니다.';
  }
}

function showMargins(parent,data,day,verified=null){
  const box=add(parent,'div','',verified?'marginReview memoRatio':'marginReview');
  add(box,'h3','연결 영업이익률 · 3개월');
  add(box,'small','영업이익 ÷ 매출 × 100 · 공개 금액에서 계산');
  try{
    const {actual,results}=verified||operatingMargins(data,day);
    const formulas=[];
    const toggle=button(box,'원문 금액과 계산식 보기',()=>{
      const open=toggle.getAttribute('aria-expanded')!=='true';
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent=open?'원문 금액과 계산식 접기':'원문 금액과 계산식 보기';
      toggle.setAttribute('aria-label',toggle.textContent);
      for(const paint of formulas)paint(open);
    });
    toggle.className='marginToggle';
    toggle.setAttribute('aria-expanded','false');
    function line(label,row,refs){
      const node=add(box,'p','');
      const gap=row.gap==null?'':' · 차이 '+row.gap+'%p';
      add(node,'strong',label+' '+row.margin+'%'+gap);
      add(node,'br','');
      const profit=link(node,'영업이익',refs[1]);
      const operator=document.createTextNode(' ÷ ');
      node.append(operator);
      const sales=link(node,'매출',refs[0]);
      const math=add(node,'small','','marginMath');
      const [s,p]=row.operands;
      math.textContent=row.published+' · 단위 '+row.unit+'\n'+p.value+' ÷ '+s.value+' × 100 ≈ '+row.margin+'%';
      math.hidden=true;
      formulas.push(open=>{
        math.hidden=!open;
        node.classList.toggle('marginExpanded',open);
        profit.textContent='영업이익'+(open?' '+p.raw:'')+' ↗';
        operator.textContent=open?'':' ÷ ';
        sales.textContent='매출'+(open?' '+s.raw:'')+' ↗';
      });
    }
    if(actual)line(actual.source,actual,actual.refs);
    for(const row of results){
      line(row.name+' 추정',row,['매출','영업이익'].map(metric=>inputHref(row.id,metric)));
    }
    add(box,'small',actual?'차이는 실제 이익률에서 추정 이익률을 뺀 값입니다. 반올림 전 비율로 계산하고 이익률은 소수 넷째 자리, 차이는 둘째 자리까지 표시합니다.':
        '실적 발표 전입니다. 공개된 전망의 영업이익과 매출로 계산한 비율입니다.');
    if(actual){
      const detail=add(box,'details','','profitSplit');
      add(detail,'summary','영업이익 차이 분해 · 매출 규모와 이익률');
      add(detail,'p','위 매출과 영업이익 원문을 사용합니다. 계산 순서를 정하면 교차 효과는 나중 항목에 포함됩니다. 균등 배분은 두 순서의 결과를 반올림 전에 평균합니다. 실제 변동 원인은 별도로 확인해야 합니다.','muted');
      const label=add(detail,'label','배분 방식 ');
      const order=add(label,'select','');
      add(order,'option','매출 먼저').value='salesFirst';
      add(order,'option','이익률 먼저').value='marginFirst';
      add(order,'option','교차 효과 균등 배분').value='equal';
      const output=add(detail,'div','');
      output.setAttribute('role','status');
      const signed=x=>(x>0?'+':'')+formatValue(x/100);
      function paint(){
        output.replaceChildren();
        const first=order.value==='salesFirst';
        const equal=order.value==='equal';
        const formulas=equal?['매출 차이 × 평균 이익률','평균 매출 × 이익률 차이']:
          first?['매출 차이 × 추정 이익률','실제 매출 × 이익률 차이']:
            ['추정 매출 × 이익률 차이','매출 차이 × 실제 이익률'];
        const labels=first||equal?['매출 규모','이익률']:['이익률','매출 규모'];
        const formula=add(output,'div','','splitFormula');
        formulas.forEach((term,i)=>add(formula,'div',labels[i]+' = '+term));
        for(const row of results){
          const v=row[order.value];
          const scale='매출 규모 '+signed(v.scale),margin='이익률 '+signed(v.margin);
          const item=add(output,'div','','splitResult');
          add(item,'strong',row.name+' 대비 '+signed(v.total)+'억 원');
          add(item,'div',(first||equal?scale+' · '+margin:margin+' · '+scale)+' (억 원)');
          add(item,'small','교차 효과 '+signed(row.equal.interaction)+'억 원 · '+
            (equal?'양쪽에 절반씩 포함':first?'이익률에 포함':'매출 규모에 포함'));
        }
        add(output,'small','교차 효과 = 매출 차이 × 이익률 차이. 이미 합계에 포함된 금액입니다.');
        add(output,'small','차이 = 실제 − 추정. 첫 항목을 백만원 단위로 반올림하고 나머지를 두 번째 항목에 배분합니다.');
      }
      order.onchange=paint;
      paint();
    }
  }catch{
    box.replaceChildren();
    add(box,'p','매출과 영업이익의 근거를 함께 확인할 수 없어 이익률 대조를 보류합니다.');
  }
}
function verdictState(r){
  if(r.approved)return '승인';
  if(!r.summary)return r.note?'판단 보류':'미확인';
  if(!r.log.length)return '검토 전';
  const last=r.log[0];
  if(last.revision!==r.revision||last.state==='승인')return '재검토';
  return last.state;
}
function compareTable(parent,title,rows,inspect){
  add(parent,'h3',title);
  const table=add(parent,'table','');
  const amount=rows[0].group==='손익';
  const head=add(table,'tr','');
  const titles=amount?['출처','지표','전망','실제','차이','차이율','상태']:['출처','지표','가정','발언 방향','대조','상태'];
  for(const item of titles)add(head,'th',item);
  for(const r of rows){
    const tr=add(table,'tr','');
    const select=button(add(tr,'td',''),r.source.broker,()=>{inspect(r,tr);if(window.innerWidth<=1050)verification.querySelector('iframe')?.scrollIntoView({block:'center'});});
    select.setAttribute('aria-label',r.source.broker+' '+r.metric+' 대조');
    add(tr,'td',r.metric);
    add(tr,'td',amount?formatValue(r.expected):r.expected+'%');
    add(tr,'td',r.actual?(amount?formatValue(r.actual.value):r.actual.value):'—');
    if(amount){
      add(tr,'td',r.source_blocked||r.diff===null?'—':formatValue(r.diff));
      add(tr,'td',r.source_blocked||r.rate===null?'—':r.rate+'%');
    }else add(tr,'td',r.hypothesis?.state??r.verdict);
    add(tr,'td',verdictState(r));
  }
}
function formatValue(number){
  return Number(number).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2});
}
async function showVerification(focus,profitDay=null){
  const day=$('day').value, ticket=++evaluationTicket;
  verification.replaceChildren();
  if(!day)return;
  try{
    const data=await fetchData('/verification?day='+day);
    if(ticket!==evaluationTicket)return;
    const checked=await checkedVerification(data,day);
    if(ticket!==evaluationTicket)return;
    if(!checked){
      add(verification,'p','검수한 전망·실적의 판본과 일치하지 않아 수치와 원문 링크를 보류합니다.');
      return;
    }
    const bar=add(verification,'div','','line');
    add(bar,'strong','SK하이닉스 · 2024년 3분기 전망 검증');
    const count=data.rows.filter(r=>r.approved).length;
    if(count)link(bar,'승인 '+count+'건 · 기업 업데이트 초안 열기','/verification/draft?day='+day);
    else add(bar,'small','공개 데모에서는 검토 문장만 미리 볼 수 있습니다.');
    const grid=add(verification,'div','','evaluationGrid');
    const left=add(grid,'section','');
    const right=add(grid,'section','');
    add(left,'h2','사전 전망과 발표 결과');
    const times=add(left,'div','','times');
    for(const [d,name] of [['2024-09-25','발표 전'],['2024-10-24','회사 발표'],['2024-11-14','분기보고서']]){
      button(times,name,()=>asOf(d));
    }
    if(!data.rows.length){
      add(left,'p','기준일까지 공개된 사전 전망 자료가 없습니다.');
      add(right,'p','공개 전에는 실적과 검토 결과를 표시하지 않습니다.');return;
    }
    add(left,'p','한국 시각으로 기준일 종료 시점까지 공개된 자료를 사후 대조합니다. 장중에 확인할 수 있었던 정보와 다를 수 있습니다.','muted');
    const firstResult=data.rows.find(r=>r.group==='손익'&&r.actual);
    add(left,'p',firstResult?'실적 기준 · '+firstResult.actual.source+' · '+firstResult.actual.published:'발표 실적 미확인 · 사전 전망만 표시합니다.','muted');
    function inspect(row,tr){
      left.querySelectorAll('tr').forEach(node=>node.classList.toggle('chosen',node===tr));
      right.replaceChildren();
      add(right,'h2',row.source.broker+' · '+row.metric);
      const f=row.source;
      const href=inputHref(row.key.split('-')[0],row.metric);
      link(right,'사전 전망 원문 위치 · '+f.published+' · '+f.page+'쪽',href);
      verificationTime(right,f);
      add(right,'p',f.value+' '+f.unit+(row.group==='손익'?' × 10 = '+formatValue(row.expected)+'억 원':''));
      const frame=add(right,'iframe','');
      frame.title=f.broker+' '+row.metric+' 전망 원문';
      frame.referrerPolicy='no-referrer';
      frame.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');
      frame.src=href;
      if(row.actual){
        const a=row.actual;
        const amount=row.group==='손익';
        const target=a.source==='DART 연결 분기보고서'?'공시 셀':'원문 문단';
        link(right,a.source+' · '+a.published+' · '+row.metric+' '+target,verificationLink(row));
        verificationTime(right,a);
        const value=amount?formatValue(a.value)+'억 원':'전분기 대비 '+a.value+' · 변화 폭 미검증';
        const formula=a.source==='DART 연결 분기보고서'?a.conversion+' = ':'';
        add(right,'p',formula+value,'actualResult');
        if(amount)add(right,'div',a.location,'muted');
        if(a.source==='DART 연결 분기보고서'){
          const original=add(right,'details','');
          add(original,'summary','연결 3개월 원문 셀 보기');
          original.ontoggle=async()=>{
            if(!original.open||original.querySelector('.paper'))return;
            const area=add(original,'div','','paper');
            try{
              const evidence=await fetchData('/query',{text:'2024년 3분기 '+row.metric,scope:'연결',day});
              const match=evidence.facts.find(f=>f.period==='3개월'&&f.sha256===a.sha256&&
                f.metric===row.metric&&f.eok.replaceAll(',','')===a.value);
              if(!match)throw Error();
              area.innerHTML=match.html;
              const hit=area.querySelector('#hit');
              if(!hit||hit.textContent.trim()!==match.raw)throw Error();
              hit.removeAttribute('id');
              hit.classList.add('verifiedCell');
            }catch{area.textContent='같은 판본의 원문 위치를 확인할 수 없습니다.';}
          };
        }
      }
      if(row.note)add(right,'aside',row.note);
      const h=row.hypothesis;
      if(h){
        const box=add(right,'div','','hypothesisTrace');
        add(box,'h3',h.state+' · '+h.claim);
        add(box,'p','상충 신호 · '+h.opposite);
        add(box,'p',h.reason);
        add(box,'strong',h.prompt_type+' · 규칙 기반');
        add(box,'blockquote',h.question);
        const detail=add(box,'details','');
        add(detail,'summary','판정 근거 '+h.refs.length+'건 및 한계');
        for(const key of h.refs){
          const ref=row[key];
          link(detail,(key==='source'?ref.broker+' '+ref.page+'쪽':ref.source)+' · '+ref.published,key==='source'?href:verificationLink(row));
          add(detail,'p',key==='source'?'원문 좌표 '+ref.bbox.join(', ')+' pt':ref.location);
        }
        add(detail,'p',h.evidence_limit,'muted');
      }
      if(!row.summary){
        add(right,'p','근거가 부족하거나 서로 달라 초안 승인을 보류합니다.');return;
      }
      const form=add(right,'div','','decision');
      add(form,'h3','출력 문장 검토 · '+verdictState(row));
      const style=add(form,'select','');
      style.setAttribute('aria-label','문장 형식');
      for(const opt of Object.keys(row.options))add(style,'option',opt);
      if(row.log[0]?.summary===row.options['요약'])style.value='요약';
      const sentence=add(form,'p',row.options[style.value]);
      style.onchange=()=>sentence.textContent=row.options[style.value];
    }
    compareTable(left,'손익 오차 · 억 원',data.rows.filter(r=>r.group==='손익'),inspect);
    add(left,'p','차이 = 실제 − 전망. 차이율은 차이를 전망의 절댓값으로 나눠 계산합니다. 연간·누적·별도 수치와 내부 시나리오는 제외합니다.','muted');
    showMargins(left,data,day);
    compareTable(left,'가격·출하량 가정 · 전분기 대비',data.rows.filter(r=>r.group==='가정'),inspect);
    add(left,'p','지지와 상충은 실적 콜 보도에 나온 방향만 대조한 결과입니다. 변화 폭과 손익 전망의 정확성은 별도로 검토합니다.','muted');
    const index=Math.max(0,data.rows.findIndex(r=>r.key===focus));
    inspect(data.rows[index],left.querySelectorAll('table button')[index].closest('tr'));
    if(profitDay===day&&!verification.hidden&&day===$('day').value){
      const split=left.querySelector('.profitSplit');
      if(split){
        split.open=true;
        split.querySelector('summary').focus();
        split.scrollIntoView({block:'center'});
      }
    }
  }catch{if(ticket===evaluationTicket)add(verification,'p','검증 자료 조회 실패 · 서버 상태를 확인하세요.');}
}

;
const industryView=$('industryView');
let industryTicket=0;
$('industry').onclick=()=>navigate('industry');
$('day').addEventListener('input',()=>{if(!industryView.hidden)loadIndustry();});
function industryLinks(parent,item){
  const korea=item.url==='https://www.korea.kr/news/policyNewsView.do?newsId=148934599';
  const micron=item.url==='https://investors.micron.com/news/press-release/2024/Micron-Technology-Inc--Reports-Results-for-the-Fourth-Quarter-and-Full-Year-of-Fiscal-2024-09-25-2024/default.aspx';
  if(!korea&&!micron)return false;
  const quotes=(item.quote||item.excerpt||'').split(' / ');
  const positions=korea?new Map([
    ['반도체 수출은 136억 달러','9월 반도체 수출'],
    ['반도체 수출은 분기 기준 역대 최대 실적인 367억 달러','3분기 반도체 수출']
  ]):new Map([['Revenue of $7.75 billion','Micron FY2024 4분기 매출']]);
  if(!quotes.every(q=>positions.has(q)))return false;
  for(const quote of quotes){
    // Finish the Korean word at the particle, as required by text fragments.
    const target=dartPosition(item.url,quote+(korea?'를':''));
    const label=positions.get(quote)+' · '+item.published+' 발표 원문';
    link(add(parent,'div',''),label,target).className='industrySource';
  }
  if(micron)add(parent,'div','사이트 접속 확인 후 강조가 보이지 않으면 분기 실적 요약의 첫 매출 항목을 확인하세요.','muted');
  return true;
}
async function loadIndustry(){
  const id=++industryTicket,day=$('day').value;
  industryView.replaceChildren();
  if(!day)return;
  try{
    const result=await fetchData('/industry?day='+day);
    if(id!==industryTicket)return;
    const head=add(industryView,'div','','line');
    add(head,'h2','해외 기업과 한국 반도체 수출');
    const times=add(head,'div','');
    for(const d of ['2024-09-25','2024-09-26','2024-10-02'])button(times,d,()=>asOf(d));
    add(industryView,'p','조회일 종료 시점에 사용할 수 있는 원문만 표시합니다. 산업 합계와 개별 기업의 회계분기 매출은 범위가 달라 합산하거나 나누지 않습니다.');
    const grid=add(industryView,'div','','signals');
    if(!result.items.length)add(grid,'section','이 기준일에 조회 가능한 검수 지표가 없습니다.');
    for(const item of result.items){
      const card=add(grid,'section','');
      add(card,'span',item.kind);
      add(card,'h2',item.metric);
      add(card,'p',item.source);
      add(card,'strong',item.period);
      add(card,'b',Number(item.million_usd).toLocaleString('ko-KR')+' 백만 달러');
      add(card,'div',item.raw+' '+item.unit+' × '+item.factor.toLocaleString('ko-KR'),'muted');
      if(!industryLinks(card,item))link(card,'발표 원문 · '+item.published,item.url);
      add(card,'p','한국 기준 사용일 · '+item.available,'muted');
      if(item.kind==='해외 기업 발표'){
        add(card,'div','미국 현지 발표 시각은 자료에서 확인하지 못해 다음 한국 날짜 종료부터 반영합니다.');
      }else{
        add(card,'div','산업 통계의 대상 기간과 정책브리핑 게시일을 구분했습니다. 9월은 3분기 합계에 포함됩니다.');
      }
      const details=add(card,'details','');
      add(details,'summary','원문 위치와 수집 정보');
      add(details,'p','수치 '+item.locator,'muted');
      add(details,'p','발표일 '+item.date_locator,'muted');
      if(item.period_locator)add(details,'p','회계기간 '+item.period_locator,'muted');
      add(details,'p','수집 '+item.collected+' · SHA-256 '+item.sha256,'muted');
    }
    if(result.items.length){
      const note=add(industryView,'aside','');
      add(note,'strong','검토 질문 · 내부 규칙');
      add(note,'div','같은 제품군과 판매 지역에 한정해 가격과 출하량 변화를 따로 확인할 수 있나요?');
      add(note,'p','기업별 제품 구성과 환율, 수출 통계의 집계 범위가 확인되지 않아 SK하이닉스 손익 추정에는 반영하지 않습니다.','muted');
    }
  }catch{if(id===industryTicket)add(industryView,'p','자료를 불러오지 못했습니다.');}
}

;
let briefTicket=0;
$('brief').onclick=()=>navigate('brief');
$('day').addEventListener('input',()=>{if(!$('briefView').hidden)loadBrief();});
async function loadBrief(){
  const ticket=++briefTicket,day=$('day').value,box=$('briefView');
  box.replaceChildren();
  if(!day)return;
  try{
    const {items,today}=await fetchData('/brief?day='+day);
    if(ticket!==briefTicket)return;
    const head=add(box,'div','','line');
    add(head,'h2','모닝 브리프 · 미검토 '+items.length+'건');
    const times=add(head,'div','');
    for(const d of ['2024-09-25','2024-10-24',today])button(times,d,()=>asOf(d));
    add(box,'p','기준일까지 공개된 선별 자료 중 읽지 않은 판본입니다. 공시로 확인한 일정도 실제 이행 여부는 미확인입니다. 질문과 영향 가정은 내부 검토용입니다.');
    if(!items.length)add(box,'section','새로 검토할 항목이 없습니다.');
    for(const kind of ['공시 일정','예상 일정','공개 자료']){
      const rows=items.filter(i=>i.kind===kind);
      if(!rows.length)continue;
      add(box,'h3',kind+(kind==='공개 자료'?' · 국내 사용일 기준':''));
      for(const i of rows){
        const card=add(box,'section','');
        const top=add(card,'div','','line');
        add(top,'strong',i.when+'　'+i.title);
        const seen=button(top,'읽음 처리',async()=>{
          seen.disabled=true;
          try{
            await fetchData('/brief/read',{day,version:i.version});
            if(ticket===briefTicket)loadBrief();
          }catch{seen.disabled=false;seen.textContent='판본 확인 후 다시 시도';}
        });
        add(card,'p',i.driver+'　·　'+i.question);
        if(i.kind==='예상 일정'&&i.locator==='1쪽 · HBM3e 12단'){
          supplyLink(card,i);
          continue;
        }
        if(contractLinks(card,i,i.quote,i.source+' · '+i.published))continue;
        if(industryLinks(card,i))continue;
        if(i.locator==='표 1 · 항목 1, 6'&&i.title==='한미반도체 · 기업설명회'&&
            i.quote.includes(i.when)&&i.quote.includes('TC본더 공급 확대')){
          add(card,'div',i.source+' · '+i.published,'muted');
          const links=add(card,'div','','line meetingLinks');
          link(links,'개최 예정일 · 표 1 첫 행',dartPosition(i.url,i.when));
          link(links,'TC본더 공급 계획 · 표 1 7행',dartPosition(i.url,'TC본더 공급 확대'));
          continue;
        }
        if(i.url==='https://news.skhynix.co.kr/3q-2024-business-results/'&&i.quote){
          link(card,i.source+' · '+i.published+' · 매출·영업이익 발표 문단',dartPosition(i.url,i.quote));
        }else{
          link(card,i.source+' · '+i.published,i.url);
          add(card,'div',i.locator,'muted');
        }
      }
    }
    add(box,'p','읽음 표시는 이 기기의 모든 조회일에 적용됩니다. 질문의 해결 여부, 일정 승인, 손익 추정에는 영향을 주지 않습니다.','muted');
  }catch{if(ticket===briefTicket)add(box,'p','브리프를 불러오지 못했습니다.');}
}

;
const predictionBox=$('predictionView');
let predictionTicket=0;
$('prediction').onclick=()=>navigate('prediction');
$('day').addEventListener('input',()=>{if(!predictionBox.hidden)loadPrediction();});
function predNumber(x){
  return x.toLocaleString('ko-KR',{maximumFractionDigits:1});
}
function predTable(parent,headers){
  const table=add(add(parent,'div','','predScroll'),'table','');
  const row=add(add(table,'thead',''),'tr','');
  for(const label of headers)add(row,'th',label);
  return add(table,'tbody','');
}
function predRow(body,values){
  const row=add(body,'tr','');
  for(const value of values)add(row,'td',typeof value==='number'?predNumber(value):value);
  return row;
}
function inventoryInputs(history,q,asof,delta){
  const i=history.findIndex(r=>r.q===q);
  const current=history[i],prior=history[i-1];
  const previous=q.endsWith('Q1')?(Number(q.slice(0,4))-1)+'Q4':q.slice(0,5)+(Number(q.at(-1))-1);
  if(!prior||prior.q!==previous||prior.published>=asof||current.published!==asof)throw Error();
  const inputs=[current,prior].map(ref=>{
    const cell=ref.cells.inventory,section=ref.sections[cell.section];
    if(!/^\d{14}$/.test(ref.receipt)||ref.receipt.slice(0,8)!==ref.published.replaceAll('-','')||
       !section.url.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+ref.receipt+'&')||
       !cell.label.startsWith('재고자산')||cell.span!=='기말'||!Number.isSafeInteger(cell.value)||
       cell.raw!==predNumber(cell.value))throw Error();
    return {q:ref.q,cell,url:quarterCellUrl(ref.q,section,cell)};
  });
  if(inputs[0].cell.value-inputs[1].cell.value!==delta)throw Error();
  return inputs;
}
function incomeInputs(history,index,key,day){
  const result=history[index],q4=result.q.endsWith('Q4');
  const field=q4?key+'_ytd':key,span=q4?'누적':'3개월';
  const metric={sales:/^(매출액|영업수익)/,profit:/^영업이익/}[key];
  const refs=q4?[result,history[index-1]]:[result];
  const inputs=refs.map((ref,i)=>{
    const cell=ref.cells[field],section=ref.sections[cell.section];
    if((i&&ref.q!==result.q.slice(0,4)+'Q3')||!/^\d{14}$/.test(ref.receipt)||
       ref.published>day||ref.receipt.slice(0,8)!==ref.published.replaceAll('-','')||
       !section.url.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+ref.receipt+'&')||
       !metric.test(cell.label)||cell.span!==span||!Number.isSafeInteger(cell.value)||
       cell.raw!==(cell.value<0?'('+predNumber(-cell.value)+')':predNumber(cell.value)))throw Error();
    return {q:ref.q,cell,url:quarterCellUrl(ref.q,section,cell)};
  });
  if(inputs[0].cell.value-(inputs[1]?.cell.value??0)!==result[key])throw Error();
  return inputs;
}
function predictionLinks(td,inputs,actual){
  td.replaceChildren();
  if(inputs.length===1){
    link(td,predNumber(actual),inputs[0].url);
    return;
  }
  td.append(predNumber(actual));
  const calc=add(td,'div','','reviewFormula');
  for(const [i,{q,cell,url}] of inputs.entries()){
    if(i)calc.append(' − ');
    const title=cell.span==='기말'?q:i?'3분기 누적':'연간';
    link(calc,title,url).title=q+' '+cell.label+' '+cell.span+' '+cell.raw+'백만 원';
  }
}
function predictionProof(td,history,test,key,day){
  const target=history.findIndex(r=>r.q===test.q);
  try{
    const origin=history[target-1],result=history[target];
    if(target<2||origin.q!==test.origin||origin.published!==test.asof||history[target-2].published>=test.asof||
       result.published!==test.published||test.asof>=test.published||test.published>day)throw Error();
    if(key==='inventory'){
      predictionLinks(td,inventoryInputs(history,test.origin,test.asof,test.delta),test.delta);
    }else{
      if(result[key]!==test[key].actual)throw Error();
      predictionLinks(td,incomeInputs(history,target,key,day),test[key].actual);
    }
    return true;
  }catch{td.textContent='재검수 필요';return false;}
}
function predictionEffect(row,test,key,label,history,day){
  const v=test[key],i=history.findIndex(r=>r.q===test.q);
  const prior=history.slice(0,i);
  if(i<8||test.n!==i-2||prior.some(r=>r.published>test.asof))return false;
  const x=[],y=[],stock=[],income=[];
  try{
    for(let j=1;j<i;j++){
      const r=prior[j],delta=r.inventory-prior[j-1].inventory;
      if(r.inventory!==r.cells.inventory.value||prior[j-1].inventory!==prior[j-1].cells.inventory.value)throw Error();
      stock[j]=inventoryInputs(prior,r.q,r.published,delta);
      income[j]=incomeInputs(prior,j,key,test.asof);
      if(j<i-1){
        x.push(delta);
        y.push(prior[j+1][key]-r[key]);
      }
    }
  }catch{return false;}
  const sum=values=>values.reduce((a,b)=>a+b,0);
  const center=sum(x)/x.length,change=sum(y)/y.length;
  const variance=sum(x.map(a=>(a-center)**2));
  const slope=variance?sum(x.map((a,k)=>(a-center)*(y[k]-change)))/variance:0;
  const base=prior.at(-1)[key]+change,impact=slope*(test.delta-center);
  const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1e-10,Math.abs(b)*1e-12);
  if(!near(v.base,base)||!near(v.center,center)||!near(v.slope,slope)||!near(v.extra,base+impact))return false;
  const before=Math.abs(v.base-v.actual),after=Math.abs(v.extra-v.actual),gain=before-after;
  const verdict=gain>0?'개선':gain<0?'악화':'동일';
  const cell=row.cells[6];
  cell.replaceChildren();
  const action=button(cell,predNumber(v.extra)+' · '+verdict,()=>{
    const box=$('detailBody');
    box.replaceChildren();
    $('detailHeading').textContent=test.q+' '+label+' · 재고 반영 효과';
    add(box,'strong','절대오차 '+predNumber(Math.abs(gain))+'백만 원 '+verdict);
    add(box,'p',test.asof+' 기준 · 학습 '+test.n+'개 분기 · '+test.published+' 실제 결과 공시');
    add(box,'p','재고 제외 추정 = 직전 실적 '+predNumber(prior.at(-1)[key])+' + 학습 평균 증감 ('+predNumber(change)+') = '+predNumber(v.base));
    add(box,'p','재고 반영분 = '+v.slope.toFixed(8)+' × ('+predNumber(test.delta)+' − ('+predNumber(center)+')) ≈ '+predNumber(v.extra-v.base));
    add(box,'p','재고 포함 추정 = '+predNumber(v.extra)+' · 실제 '+predNumber(v.actual));
    add(box,'p','절대오차 감소분 = 제외 오차 '+predNumber(before)+' − 포함 오차 '+predNumber(after)+' ≈ '+predNumber(gain));
    const refs=predTable(box,['재고 증감','실제 '+label,'직전 '+test.origin+' '+label]);
    const cells=predRow(refs,['','','']).cells;
    predictionLinks(cells[2],income[i-1],prior.at(-1)[key]);
    predictionProof(cells[0],history,test,'inventory',day);
    predictionProof(cells[1],history,test,key,day);
    const training=add(box,'details','','predictionTraining');
    add(training,'summary','학습에 쓴 '+test.n+'개 분기와 원문');
    add(training,'p','기준 분기의 재고 증감과 다음 분기의 '+label+' 증감을 짝지었습니다. 결과 공시일은 예측 기준일을 넘지 않습니다.');
    const table=predTable(training,['기준 분기','재고 증감','기준 '+label,'다음 분기','다음 '+label,'손익 증감','결과 공시일']);
    for(let j=1;j<i-1;j++){
      const current=prior[j],next=prior[j+1];
      const cells=predRow(table,[current.q,'','',next.q,'',y[j-1],next.published]).cells;
      predictionLinks(cells[1],stock[j],x[j-1]);
      predictionLinks(cells[2],income[j],current[key]);
      predictionLinks(cells[4],income[j+1],next[key]);
    }
    add(box,'p','단위 백만 원 · 표시값만 반올림했습니다. 한 분기의 모형 오차 비교이며 재고가 실적에 미친 인과효과를 뜻하지 않습니다.','muted');
    $('sourceDialog').showModal();
  });
  action.className='priceAction predictionEffect';
  action.setAttribute('aria-label',test.q+' '+label+' 재고 포함 '+predNumber(v.extra)+' · 절대오차 '+verdict+' 산식');
  return true;
}
function predSources(rows){
  const box=add(predictionBox,'section','');
  add(box,'h3','분기별 입력과 원문 · 연결 기준');
  add(box,'p','4분기 손익은 연간 누적에서 3분기 누적을 뺐습니다. 다른 분기는 공시 3개월 값을 사용합니다. 원문 위치는 해당 절의 표·행·셀을 1부터 센 순서입니다.');
  for(const r of rows){
    const item=add(box,'details','');
    add(item,'summary',r.q+'　'+r.published+'　재고 '+predNumber(r.inventory)+'　매출 '+predNumber(r.sales)+'　영업이익 '+predNumber(r.profit));
    link(item,'DART 접수 '+r.receipt,r.main);
    for(const c of Object.values(r.cells)){
      const section=r.sections[c.section];
      const line=add(item,'p','');
      link(line,section.section+' · 표 '+c.table+' 행 '+c.row+' 셀 '+c.col,quarterCellUrl(r.q,section,c));
      add(line,'small','　'+c.period+' · '+c.label+' '+c.span+' '+c.raw);
    }
    for(const [key,name] of [['sales','매출'],['profit','영업이익']]){
      if(r[key+'_gap'])add(item,'p',name+' 3개월 공시값과 누적 차감값의 차이 '+r[key+'_gap']+'백만 원 · 원인 미확인');
    }
    for(const s of r.sections)add(item,'p',s.collected+' · SHA-256 '+s.sha256,'muted');
  }
}
function checkedScores(samples,scores){
  if(!samples.length||!scores)return false;
  for(const metric of ['mae','rmse']){
    const values=['base','extra'].map(model=>{
      const total=samples.reduce((acc,s)=>{
        const error=s[model]-s.actual;
        return acc+(metric==='mae'?Math.abs(error):error**2);
      },0);
      return metric==='mae'?total/samples.length:Math.sqrt(total/samples.length);
    });
    values.push(values[0]-values[1]);
    for(const [i,key] of ['base','extra','gain'].entries()){
      const stored=scores[key]?.[metric],computed=values[i];
      if(!Number.isFinite(stored)||!Number.isFinite(computed)||Math.sign(stored)!==Math.sign(computed)||
         Math.abs(stored-computed)>Math.max(1e-9,Math.abs(computed)*1e-12))return false;
    }
  }
  return true;
}
function predictionScoreProof(tests,key,label,metric,scores,table){
  const box=$('detailBody'),rmse=metric==='rmse';
  box.replaceChildren();
  $('detailHeading').textContent=label+' · '+metric.toUpperCase()+' 검산';
  add(box,'p',tests[0].q+' – '+tests.at(-1).q+' · '+tests.length+'개 분기 · 단위 백만 원');
  add(box,'p',rmse?'각 열의 절대오차를 제곱한 뒤 평균의 제곱근을 구합니다.':'각 열의 절대오차 합계를 분기 수로 나눕니다.');
  add(box,'strong','제외 '+predNumber(scores.base[metric])+' − 포함 '+predNumber(scores.extra[metric])+' ≈ '+predNumber(scores.gain[metric]));
  add(box,'p','표시값만 반올림했습니다. 분기를 누르면 해당 추정의 입력과 실제 공시를 확인할 수 있습니다.','muted');
  const body=predTable(box,['대상','제외 절대오차','포함 절대오차','실제 공시일']);
  for(const [i,test] of tests.entries()){
    const v=test[key];
    const row=predRow(body,['',Math.abs(v.base-v.actual),Math.abs(v.extra-v.actual),test.published]);
    const target=table.rows[i*2+Number(key==='profit')].querySelector('.predictionEffect');
    const action=button(row.cells[0],test.q,()=>{
      $('sourceDialog').close();
      target.click();
    });
    action.className='priceAction scoreQuarter';
  }
  $('sourceDialog').showModal();
}
async function loadPrediction(start='',end=''){
  const ticket=++predictionTicket,day=$('day').value,box=predictionBox;
  box.replaceChildren();
  if(!day)return;
  try{
    const data=await fetchData('/prediction?'+new URLSearchParams({day,start,end}));
    if(ticket!==predictionTicket)return;
    const head=add(box,'div','','line');
    add(head,'h2','재고 변동이 다음 분기 손익 예측에 도움이 됐나요?');
    button(head,'2025년 4분기까지 조회',()=>asOf('2026-03-17'));
    add(box,'p','SK하이닉스 · DART 최초 정기보고서 기준 · 단위 백만 원 · 내부 모형의 과거 시점 재현');
    const {tests,metrics,history}=data;
    const eligible=history.slice(8).filter(r=>(!start||r.q>=start)&&(!end||r.q<=end));
    if(history.some((r,i)=>r.published>day||r.q!==String(2021+Math.floor(i/4))+'Q'+(i%4+1))||
       eligible.length!==tests.length||eligible.some((r,i)=>tests[i].q!==r.q)){
      add(box,'aside','분기 표본 또는 공개 시점이 일치하지 않아 전체 평가를 보류합니다.');
      return;
    }
    if(!tests.length){
      add(box,'section','공개된 학습·평가 표본이 부족합니다.');
      predSources(history);
      return;
    }
    const filters=add(box,'div','','predFilters');
    const selections=['시작 분기','종료 분기'].map((label,i)=>{
      const wrap=add(filters,'label',label+' ');
      const select=add(wrap,'select','');
      for(const row of history.slice(8))add(select,'option',row.q).value=row.q;
      select.value=tests[i?tests.length-1:0].q;
      return select;
    });
    const msg=add(filters,'div','');
    button(filters,'기간 적용',()=>{
      const [a,b]=selections.map(x=>x.value);
      if(a>b){msg.textContent='시작 분기를 확인하세요.';return;}
      loadPrediction(a,b);
    });
    add(filters,'strong',tests[0].q+' – '+tests.at(-1).q+' · 동일 표본 '+tests.length+'개 분기');
    if(data.small)add(box,'aside','표본 부족 · 내부 주의 기준 '+data.minimum+'개 분기 미만입니다. 이 기간의 개선을 일반화할 수 없습니다.');
    const card=add(box,'section','');
    const scores=predTable(card,['다음 분기','오차','재고 제외','재고 포함','차이 (제외 − 포함)','판정']);
    const pairs=[['sales','매출'],['profit','영업이익']];
    for(const [key,label] of pairs){
      const s=metrics?.[key];
      if(!checkedScores(tests.map(t=>t[key]),s)){
        card.textContent='분기별 오차와 요약 수치가 일치하지 않아 전체 평가를 보류합니다.';
        break;
      }
      for(const metric of ['mae','rmse']){
        const gain=s.gain[metric];
        const row=predRow(scores,[label,metric.toUpperCase(),s.base[metric],s.extra[metric],gain,gain>0?'개선':gain<0?'악화':'동일']);
        const cell=row.cells[4];
        cell.replaceChildren();
        const check=button(cell,predNumber(gain),()=>predictionScoreProof(tests,key,label,metric,s,table));
        check.className='priceAction scoreProof';
        check.setAttribute('aria-label',label+' '+metric.toUpperCase()+' 차이 '+predNumber(gain)+' 검산');
        row.lastChild.className=gain>0?'better':gain<0?'worse':'';
      }
    }
    add(card,'p','차이를 누르면 분기별 오차를 볼 수 있습니다. MAE는 절대오차 평균, RMSE는 제곱오차 평균의 제곱근입니다. 표시값만 반올림했습니다.','muted');
    const method=add(card,'details','');
    add(method,'summary','학습 시점과 계산식');
    add(method,'p','전 분기 보고서 접수일 종료 시점에 다음 분기를 추정합니다. 대상 분기가 이미 진행 중일 수 있습니다. 잠정 발표, 사후 정정과 당시의 증권사 전망은 입력하지 않습니다.');
    add(method,'p','기준값 = 직전 실적 + 학습 구간의 평균 실적 증감액. 재고 포함값 = 기준값 + 기울기 × (직전 분기 재고 증감액 − 학습 평균 재고 증감액). 기울기는 재고 증감액과 다음 분기 실적 증감액 사이의 단순 선형회귀로 구합니다.');
    add(method,'p','2021Q2 재고 증감과 2021Q3 손익 증감부터 시작해 당시 결과까지 공개된 쌍을 최소 6개 사용합니다. 매번 과거 전체로 다시 학습합니다. 기간 선택은 채점 대상만 바꿉니다.');
    const detail=add(box,'section','');
    add(detail,'h3','분기별 예측과 실제 결과');
    add(detail,'p','재고 포함 추정값을 누르면 해당 분기의 절대오차 변화를 볼 수 있습니다. 재고 증감은 예측 기준 분기말과 직전 분기말의 차이입니다. 실제 손익은 금액을, 차감한 수치는 각 입력을 누르면 공시 원문이 열립니다.','muted');
    const table=predTable(detail,['대상','예측 기준일','학습 수','재고 증감','항목','재고 제외','재고 포함','실제','결과 공시','기울기','학습 재고 증감 평균']);
    for(const test of tests)for(const [key,label] of pairs){
      const v=test[key];
      const row=predRow(table,[test.q,test.asof,test.n,test.delta,label,v.base,v.extra,v.actual,test.published,v.slope.toFixed(5),v.center]);
      row.className='predictionResult';
      const input=predictionProof(row.cells[3],history,test,'inventory',day);
      const actual=predictionProof(row.cells[7],history,test,key,day);
      if(!input||!actual||!predictionEffect(row,test,key,label,history,day)){
        row.cells[6].textContent='판정 보류';
        card.textContent='표본의 입력 또는 산식이 일치하지 않아 전체 평가를 보류합니다.';
      }
    }
    predSources(history);
  }catch{if(ticket===predictionTicket)add(box,'section','검수 자료와 평가 기간을 확인하세요.');}
}

;
const pricePositions={"000660":{"digest":"b886e304ad974ae85578ef1aadfac82275c47b5d519e60d8369147430265259a","positions":{"2021-05-14":[222,453],"2021-05-17":[223,455],"2021-05-18":[224,457],"2021-05-24":[227,463],"2021-05-25":[228,465],"2021-06-14":[242,493],"2021-06-15":[243,495],"2021-08-09":[282,573],"2021-08-10":[283,575],"2021-08-17":[287,583],"2021-08-18":[288,585],"2021-08-19":[289,587],"2021-08-24":[292,593],"2021-08-25":[293,595],"2021-09-14":[307,623],"2021-09-15":[308,625],"2021-11-15":[346,701],"2021-11-16":[347,703],"2021-11-17":[348,705],"2021-11-22":[351,711],"2021-11-23":[352,713],"2021-12-13":[366,741],"2021-12-14":[367,743],"2022-02-11":[406,821],"2022-02-14":[407,823],"2022-03-22":[431,871],"2022-03-23":[432,873],"2022-03-24":[433,875],"2022-03-29":[436,881],"2022-03-30":[437,883],"2022-04-19":[451,911],"2022-04-20":[452,913],"2022-05-16":[469,947],"2022-05-17":[470,949],"2022-05-18":[471,951],"2022-05-23":[474,957],"2022-05-24":[475,959],"2022-06-15":[489,987],"2022-06-16":[490,989],"2022-06-17":[491,991],"2022-06-20":[492,993],"2022-08-10":[529,1067],"2022-08-11":[530,1069],"2022-08-16":[532,1073],"2022-08-17":[533,1075],"2022-08-18":[534,1077],"2022-08-23":[537,1083],"2022-08-24":[538,1085],"2022-09-15":[552,1113],"2022-09-16":[553,1115],"2022-11-14":[592,1193],"2022-11-15":[593,1195],"2022-11-16":[594,1197],"2022-11-21":[597,1203],"2022-11-22":[598,1205],"2022-12-12":[612,1233],"2022-12-13":[613,1235],"2023-02-09":[652,1313],"2023-02-10":[653,1315],"2023-03-21":[679,1367],"2023-03-22":[680,1369],"2023-03-23":[681,1371],"2023-03-28":[684,1377],"2023-03-29":[685,1379],"2023-04-18":[699,1407],"2023-04-19":[700,1409],"2023-05-15":[716,1441],"2023-05-16":[717,1443],"2023-05-17":[718,1445],"2023-05-22":[721,1451],"2023-05-23":[722,1453],"2023-06-14":[736,1481],"2023-06-15":[737,1483],"2023-06-19":[739,1487],"2023-06-20":[740,1489],"2023-08-09":[776,1561],"2023-08-10":[777,1563],"2023-08-14":[779,1567],"2023-08-16":[780,1569],"2023-08-17":[781,1571],"2023-08-22":[784,1577],"2023-08-23":[785,1579],"2023-09-12":[799,1607],"2023-09-13":[800,1609],"2023-11-14":[839,1687],"2023-11-15":[840,1689],"2023-11-16":[841,1691],"2023-11-21":[844,1697],"2023-11-22":[845,1699],"2023-12-12":[859,1727],"2023-12-13":[860,1729],"2024-02-13":[899,1807],"2024-02-14":[900,1809],"2024-03-19":[923,1855],"2024-03-20":[924,1857],"2024-03-21":[925,1859],"2024-03-26":[928,1865],"2024-03-27":[929,1867],"2024-04-17":[943,1895],"2024-04-18":[944,1897],"2024-05-16":[961,1931],"2024-05-17":[962,1933],"2024-05-20":[963,1935],"2024-05-23":[966,1941],"2024-05-24":[967,1943],"2024-06-14":[981,1971],"2024-06-17":[982,1973],"2024-06-18":[983,1975],"2024-06-19":[984,1977],"2024-08-09":[1021,2051],"2024-08-12":[1022,2053],"2024-08-13":[1023,2055],"2024-08-14":[1024,2057],"2024-08-16":[1025,2059],"2024-08-21":[1028,2065],"2024-08-22":[1029,2067],"2024-09-11":[1043,2095],"2024-09-12":[1044,2097],"2024-11-13":[1082,2173],"2024-11-14":[1083,2175],"2024-11-15":[1084,2177],"2024-11-20":[1087,2183],"2024-11-21":[1088,2185],"2024-12-11":[1102,2213],"2024-12-12":[1103,2215],"2025-02-14":[1142,2293],"2025-02-17":[1143,2295],"2025-03-19":[1164,2337],"2025-03-20":[1165,2339],"2025-03-21":[1166,2341],"2025-03-26":[1169,2347],"2025-03-27":[1170,2349],"2025-04-16":[1184,2377],"2025-04-17":[1185,2379],"2025-05-15":[1202,2413],"2025-05-16":[1203,2415],"2025-05-19":[1204,2417],"2025-05-22":[1207,2423],"2025-05-23":[1208,2425],"2025-06-16":[1222,2453],"2025-06-17":[1223,2455],"2025-06-18":[1224,2457],"2025-06-19":[1225,2459],"2025-08-11":[1262,2533],"2025-08-12":[1263,2535],"2025-08-14":[1265,2539],"2025-08-18":[1266,2541],"2025-08-19":[1267,2543],"2025-08-22":[1270,2549],"2025-08-25":[1271,2551],"2025-09-12":[1285,2579],"2025-09-15":[1286,2581],"2025-11-14":[1325,2659],"2025-11-17":[1326,2661],"2025-11-18":[1327,2663],"2025-11-21":[1330,2669],"2025-11-24":[1331,2671],"2025-12-12":[1345,2699],"2025-12-15":[1346,2701],"2026-02-11":[1385,2779],"2026-02-12":[1386,2781],"2026-03-17":[1405,2819],"2026-03-18":[1406,2821],"2026-03-19":[1407,2823],"2026-03-24":[1410,2829],"2026-03-25":[1411,2831],"2026-04-14":[1425,2859],"2026-04-15":[1426,2861],"2026-06-15":[1465,2939],"2026-06-16":[1466,2941]}},"KOSPI":{"digest":"6c14fd95b5d0537299efdad7bc740c5d5d3baf33c1f8f5d1ec61e0ab6d19c075","positions":{"2021-05-14":[222,452],"2021-05-17":[223,454],"2021-05-18":[224,456],"2021-05-24":[227,462],"2021-05-25":[228,464],"2021-06-14":[242,492],"2021-06-15":[243,494],"2021-08-09":[282,572],"2021-08-10":[283,574],"2021-08-17":[287,582],"2021-08-18":[288,584],"2021-08-19":[289,586],"2021-08-24":[292,592],"2021-08-25":[293,594],"2021-09-14":[307,622],"2021-09-15":[308,624],"2021-11-15":[346,700],"2021-11-16":[347,702],"2021-11-17":[348,704],"2021-11-22":[351,710],"2021-11-23":[352,712],"2021-12-13":[366,740],"2021-12-14":[367,742],"2022-02-11":[406,820],"2022-02-14":[407,822],"2022-03-22":[431,870],"2022-03-23":[432,872],"2022-03-24":[433,874],"2022-03-29":[436,880],"2022-03-30":[437,882],"2022-04-19":[451,910],"2022-04-20":[452,912],"2022-05-16":[469,946],"2022-05-17":[470,948],"2022-05-18":[471,950],"2022-05-23":[474,956],"2022-05-24":[475,958],"2022-06-15":[489,986],"2022-06-16":[490,988],"2022-06-17":[491,990],"2022-06-20":[492,992],"2022-08-10":[529,1066],"2022-08-11":[530,1068],"2022-08-16":[532,1072],"2022-08-17":[533,1074],"2022-08-18":[534,1076],"2022-08-23":[537,1082],"2022-08-24":[538,1084],"2022-09-15":[552,1112],"2022-09-16":[553,1114],"2022-11-14":[592,1192],"2022-11-15":[593,1194],"2022-11-16":[594,1196],"2022-11-21":[597,1202],"2022-11-22":[598,1204],"2022-12-12":[612,1232],"2022-12-13":[613,1234],"2023-02-09":[652,1312],"2023-02-10":[653,1314],"2023-03-21":[679,1366],"2023-03-22":[680,1368],"2023-03-23":[681,1370],"2023-03-28":[684,1376],"2023-03-29":[685,1378],"2023-04-18":[699,1406],"2023-04-19":[700,1408],"2023-05-15":[716,1440],"2023-05-16":[717,1442],"2023-05-17":[718,1444],"2023-05-22":[721,1450],"2023-05-23":[722,1452],"2023-06-14":[736,1480],"2023-06-15":[737,1482],"2023-06-19":[739,1486],"2023-06-20":[740,1488],"2023-08-09":[776,1560],"2023-08-10":[777,1562],"2023-08-14":[779,1566],"2023-08-16":[780,1568],"2023-08-17":[781,1570],"2023-08-22":[784,1576],"2023-08-23":[785,1578],"2023-09-12":[799,1606],"2023-09-13":[800,1608],"2023-11-14":[839,1686],"2023-11-15":[840,1688],"2023-11-16":[841,1690],"2023-11-21":[844,1696],"2023-11-22":[845,1698],"2023-12-12":[859,1726],"2023-12-13":[860,1728],"2024-02-13":[899,1806],"2024-02-14":[900,1808],"2024-03-19":[923,1854],"2024-03-20":[924,1856],"2024-03-21":[925,1858],"2024-03-26":[928,1864],"2024-03-27":[929,1866],"2024-04-17":[943,1894],"2024-04-18":[944,1896],"2024-05-16":[961,1930],"2024-05-17":[962,1932],"2024-05-20":[963,1934],"2024-05-23":[966,1940],"2024-05-24":[967,1942],"2024-06-14":[981,1970],"2024-06-17":[982,1972],"2024-06-18":[983,1974],"2024-06-19":[984,1976],"2024-08-09":[1021,2050],"2024-08-12":[1022,2052],"2024-08-13":[1023,2054],"2024-08-14":[1024,2056],"2024-08-16":[1025,2058],"2024-08-21":[1028,2064],"2024-08-22":[1029,2066],"2024-09-11":[1043,2094],"2024-09-12":[1044,2096],"2024-11-13":[1082,2172],"2024-11-14":[1083,2174],"2024-11-15":[1084,2176],"2024-11-20":[1087,2182],"2024-11-21":[1088,2184],"2024-12-11":[1102,2212],"2024-12-12":[1103,2214],"2025-02-14":[1142,2292],"2025-02-17":[1143,2294],"2025-03-19":[1164,2336],"2025-03-20":[1165,2338],"2025-03-21":[1166,2340],"2025-03-26":[1169,2346],"2025-03-27":[1170,2348],"2025-04-16":[1184,2376],"2025-04-17":[1185,2378],"2025-05-14":[1201,2410],"2025-05-15":[1202,2412],"2025-05-16":[1203,2414],"2025-05-19":[1204,2416],"2025-05-21":[1206,2420],"2025-05-22":[1207,2422],"2025-05-23":[1208,2424],"2025-06-13":[1221,2450],"2025-06-16":[1222,2452],"2025-06-17":[1223,2454],"2025-06-18":[1224,2456],"2025-06-19":[1225,2458],"2025-08-08":[1261,2530],"2025-08-11":[1262,2532],"2025-08-12":[1263,2534],"2025-08-14":[1265,2538],"2025-08-18":[1266,2540],"2025-08-19":[1267,2542],"2025-08-22":[1270,2548],"2025-08-25":[1271,2550],"2025-09-12":[1285,2578],"2025-09-15":[1286,2580],"2025-11-14":[1325,2658],"2025-11-17":[1326,2660],"2025-11-18":[1327,2662],"2025-11-21":[1330,2668],"2025-11-24":[1331,2670],"2025-12-12":[1345,2698],"2025-12-15":[1346,2700],"2026-02-11":[1385,2778],"2026-02-12":[1386,2780],"2026-03-17":[1405,2818],"2026-03-18":[1406,2820],"2026-03-19":[1407,2822],"2026-03-24":[1410,2828],"2026-03-25":[1411,2830],"2026-04-14":[1425,2858],"2026-04-15":[1426,2860],"2026-06-15":[1465,2938],"2026-06-16":[1466,2940]}},"005380":{"digest":"2aad13cdbdda97d1e3c2fc836003f528f5aec71396832e2b5bf19bb9f2718292","positions":{"2024-05-16":[961,1931],"2024-05-17":[962,1933],"2024-05-23":[966,1941],"2024-06-14":[981,1971],"2024-08-09":[1021,2051],"2024-08-14":[1024,2057],"2024-08-16":[1025,2059],"2024-08-22":[1029,2067],"2024-09-12":[1044,2097],"2024-11-14":[1083,2175],"2024-11-15":[1084,2177],"2024-11-21":[1088,2185],"2024-12-12":[1103,2215],"2025-02-17":[1143,2295],"2025-05-14":[1201,2411],"2025-05-15":[1202,2413],"2025-05-21":[1206,2421],"2025-06-13":[1221,2451],"2025-08-08":[1261,2531],"2025-08-14":[1265,2539],"2025-08-18":[1266,2541],"2025-08-22":[1270,2549],"2025-09-12":[1285,2579],"2025-11-14":[1325,2659],"2025-11-17":[1326,2661],"2025-11-21":[1330,2669],"2025-12-12":[1345,2699],"2026-02-11":[1385,2779]}}};

;
const marketView=$('marketView');
let marketTicket=0;
$('market').onclick=()=>navigate('market');
$('day').addEventListener('input',()=>{if(!marketView.hidden)loadMarket();});
function marketRate(v){return v.toFixed(3);}
function priceCheck(items,r,h){
  const returns=[0,1].map(i=>(Number(r.closing[i])/Number(r.opening[i])-1)*100);
  const rates=[...returns,returns[0]-returns[1]];
  const valid=items.every(([,code,meta],i)=>{
    const src=pricePositions[code];
    return src&&src.digest===meta.sha256&&meta.url==='https://fchart.stock.naver.com/sise.nhn?symbol='+code+'&timeframe=day&count=1600&requestType=0'&&
      src.positions[r.start]&&src.positions[r.finish]&&
      src.positions[r.finish][0]-src.positions[r.start][0]===Number(h)&&
      Number(r.opening[i])>0&&Number(r.closing[i])>0;
  })&&rates.every((v,i)=>Math.abs(v-[r.stock,r.index,r.excess][i])<=1e-10);
  return {valid,returns,rates};
}
function checkedMarket(data,history,h,folds,metrics,day){
  try{
    const rows=data.observations,positions=pricePositions['000660'].positions;
    const dates=new Map(Object.entries(positions).map(([date,[n]])=>[n,date]));
    if(rows.length!==history.length)return false;
    const observed=[];
    let index=0;
    for(const [i,r] of rows.entries()){
      const ref=history[i],p=r.forward[h];
      if(r.q!==ref.q||r.published!==ref.published||r.filing.receipt!==ref.receipt||
         r.published>day||(i===0&&r.delta!==null))return false;
      if(i)inventoryInputs(history,r.q,r.published,r.delta);
      const first=r.after?dates.get(positions[r.published][0]+1):r.published;
      if(!first||r.first!==(first<=day?first:null))return false;
      if(!r.first){
        if(p)return false;
        continue;
      }
      const finish=dates.get(positions[r.first][0]+Number(h));
      if(!finish)return false;
      if(finish>day){
        if(p)return false;
        continue;
      }
      if(!p||p.start!==r.first||p.finish!==finish||
         !priceCheck([['','000660',data.stock],['','KOSPI',data.market]],p,h).valid)return false;
      if(!i)continue;
      const train=observed.filter(t=>t.forward[h].finish<r.first);
      observed.push(r);
      if(train.length<6)continue;
      const f=folds[index++];
      if(!f||f.q!==r.q||f.origin!==r.first||f.finish!==finish||f.actual!==p.excess||
         f.n!==train.length||f.last!==train.at(-1).forward[h].finish||f.last>=f.origin)return false;
      const sum=fn=>train.reduce((total,t)=>total+fn(t),0);
      const center=sum(t=>t.delta)/train.length,base=sum(t=>t.forward[h].excess)/train.length;
      const denom=sum(t=>(t.delta-center)**2);
      const slope=denom?sum(t=>(t.delta-center)*(t.forward[h].excess-base))/denom:0;
      const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1e-13,Math.abs(b)*1e-11);
      if(!near(f.center,center)||!near(f.base,base)||!near(f.slope,slope)||
         !near(f.extra,base+slope*(r.delta-center)))return false;
    }
    return index===folds.length&&(index?checkedScores(folds,metrics):metrics===null);
  }catch{return false;}
}
function priceProof(issuer,stock,index,r,h,context){
  const dialog=$('sourceDialog'),box=$('detailBody');
  box.replaceChildren();
  $('detailHeading').textContent=issuer+' · '+h+'거래일 종가 대조';
  const symbol=({'SK하이닉스':'000660','현대자동차':'005380'})[issuer];
  const items=[[issuer,symbol,stock],['KOSPI','KOSPI',index]];
  const {valid,returns,rates}=priceCheck(items,r,h);
  if(!valid){
    add(box,'aside','일봉 판본·관측일·산식 재검수 필요');
    dialog.showModal();return;
  }
  if(context)add(box,'strong',context);
  add(box,'p','종가를 누르면 네이버에서 해당 날짜의 일봉 한 건만 열립니다. data의 다섯 번째 값이 종가입니다. 항목과 행은 수집 당시 기준으로 1부터 세며 현재 제공 값은 다를 수 있습니다.','muted');
  for(const [i,[name,code,meta]] of items.entries()){
    const card=add(box,'section','');
    add(card,'h3',name+' · '+code);
    const body=predTable(card,['날짜','항목','XML 행','종가 '+(i?'(pt)':'(원)')]);
    for(const [day,value] of [[r.start,r.opening[i]],[r.finish,r.closing[i]]]){
      const [item,line]=pricePositions[code].positions[day];
      const cell=predRow(body,[day,String(item),String(line),'']).cells[3];
      const stamp=day.replaceAll('-','');
      const a=add(cell,'a',value);
      a.href='https://fchart.stock.naver.com/sise.nhn?symbol='+code+'&timeframe=day&startTime='+stamp+'&endTime='+stamp+'&requestType=1';
      a.target='_blank';a.rel='noreferrer';
      a.setAttribute('aria-label',name+' '+day+' 종가 '+value+' · 일봉 원문 새 창');
    }
    add(card,'p','('+r.closing[i]+' ÷ '+r.opening[i]+' − 1) × 100 = '+returns[i].toFixed(6)+'%');
    const proof=add(card,'details','');
    add(proof,'summary','수집 판본 정보');
    add(proof,'p',meta.fetched+' · SHA-256 '+meta.sha256,'muted');
  }
  add(box,'strong','초과수익률 '+rates[2].toFixed(6)+'%p');
  add(box,'p','종목 수익률에서 KOSPI 수익률을 반올림 전에 차감했습니다. 배당은 제외하며 조정 계수와 당시 제공 판본은 미확인입니다.','muted');
  dialog.showModal();
}
function priceAction(cell,label,issuer,stock,index,r,h,context=''){
  cell.replaceChildren();
  const open=button(cell,label,()=>priceProof(issuer,stock,index,r,h,context));
  open.className='priceAction';
  open.setAttribute('aria-label',(context?context+' ':'')+issuer+' '+h+'거래일 '+label+' 종가와 수익률 산식');
}
function marketTable(box,entries,issuer,stock,index,context='공시 직전 종가 기준'){
  const body=predTable(box,['거래일','시작 종가일','종료 종가일',issuer+' (원)','KOSPI (pt)','종목 %','시장 %','초과 %p']);
  for(const [h,r] of Object.entries(entries)){
    if(!r){predRow(body,[h,'관측 기간 미도래']);continue;}
    const row=predRow(body,[h,r.start,r.finish,...[0,1].map(i=>r.opening[i]+' → '+r.closing[i]),marketRate(r.stock),marketRate(r.index),marketRate(r.excess)]);
    for(const cell of Array.from(row.cells).slice(3)){
      priceAction(cell,cell.textContent,issuer,stock,index,r,h,context);
    }
  }
}
function filingClockLinks(parent,event){
  const line=add(parent,'div','','eventLink');
  const stamp=event.receipt.slice(0,8).replace(/(\d{4})(\d{2})(\d{2})/,'$1.$2.$3');
  if(!/^\d{14}$/.test(event.receipt)||!event.url.startsWith('https://dart.fss.or.kr/dsac001/mainY.do?selectDate='+stamp+'&')){
    add(line,'span','목록 날짜·접수번호 재검토 필요');
    return;
  }
  const clock=link(line,event.clock+' KST · DART 목록 '+event.row+'행',event.url+'#r_'+event.receipt);
  clock.className='filingClock';
  link(line,event.title+' · '+event.receipt,'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+event.receipt);
}
function marketInventory(card,r,inventory){
  const line=add(card,'p','','marketInventory');
  if(r.delta===null){line.textContent='전 분기 대비 재고 증감 미확인';return;}
  line.textContent='재고 증감 원문 확인 중…';
  inventory.then(history=>{
    if(!line.isConnected)return;
    if(r.published>$('day').value||history.find(x=>x.q===r.q)?.receipt!==r.filing.receipt)throw Error();
    const inputs=inventoryInputs(history,r.q,r.published,r.delta);
    line.textContent='전 분기 대비 재고 증감　';
    for(const [i,{q,cell,url}] of inputs.entries()){
      if(i)line.append(' − ');
      link(line,q+' '+cell.raw,url);
    }
    line.append(' = '+predNumber(r.delta)+'백만 원');
  }).catch(()=>{line.textContent='재고 증감 원문 재검수 필요';});
}
function marketEvent(box,r,data,inventory){
  box.replaceChildren();
  const card=add(box,'section','');
  add(card,'h3',r.q+' · '+r.published+' '+r.filing.clock+' KST　'+(r.after?'정규장 마감 이후':'정규장 마감 전'));
  add(card,'p','정규장 종료 '+r.close+' · 첫 반응 거래일 '+(r.first||'아직 도래하지 않음'));
  marketInventory(card,r,inventory);
  for(const e of [r.filing,...r.peers]){
    filingClockLinks(card,e);
  }
  if(r.peers.length)add(card,'aside','동일 발행사 당일 다른 공시 '+r.peers.length+'건 · 개별 사건의 효과를 분리할 수 없습니다.');
  else add(card,'p','같은 날 DART 유가증권 목록의 다른 자사 공시는 확인되지 않았습니다. 뉴스와 거시 사건은 조사 범위 밖입니다.','muted');
  add(card,'h3','관측한 주가 반응');
  marketTable(card,r.reaction,'SK하이닉스',data.stock,data.market);
  add(card,'p','공개 직전 정규장 종가부터 측정합니다. 장중 공시는 당일 공개 전 움직임도 포함합니다.','muted');
  const next=add(card,'details','');
  add(next,'summary','예측 검증에 쓰인 별도 수익률 · 첫 반응 거래일 종가 이후');
  marketTable(next,r.forward,'SK하이닉스',data.stock,data.market,r.q+' · 첫 반응 거래일 종가 기준');
}
async function loadMarket(){
  const box=marketView,day=$('day').value,ticket=++marketTicket;
  box.replaceChildren();
  if(!day)return;
  try{
    const data=await fetchData('/market?day='+day);
    if(ticket!==marketTicket)return;
    const top=add(box,'div','','line');
    add(top,'h2','정기보고서 공개와 주가 반응');
    const times=add(top,'div','');
    button(times,'같은 날 공시 사례',()=>asOf('2022-07-01'));
    button(times,'전체 평가',()=>asOf('2026-07-01'));
    add(box,'p','SK하이닉스 · KRX 정규장 · 종목 가격수익률에서 KOSPI 수익률을 뺀 값입니다. 배당 포함 총수익률과 인과효과는 추정하지 않습니다.');
    if(!data.observations.length){add(box,'section','해당 기준일까지 조사 범위의 공시가 없습니다.');return;}
    const nav=add(box,'label','정기보고서 선택　');
    const select=add(nav,'select','');
    const rows=data.observations.slice().reverse();
    for(const [i,r] of rows.entries())add(select,'option',r.q+' · '+r.published+' '+r.filing.clock+(r.peers.length?' · 다른 공시 있음':'')).value=i;
    if(day==='2022-07-01')select.value=rows.findIndex(r=>r.q==='2021Q4');
    const panel=add(box,'div','');
    const inventory=fetchData('/market/inventory?day='+day).catch(()=>[]);
    select.onchange=()=>marketEvent(panel,rows[select.value],data,inventory);
    select.onchange();
    const study=add(box,'section','');
    add(study,'h3','재고 증감으로 이후 초과수익률을 예측할 수 있었나요?');
    add(study,'p','선택한 공시와 별개로 조회일까지 결과가 나온 전체 표본을 평가합니다. 첫 반응 거래일 종가부터 다음 1·5·20·60거래일을 측정합니다.');
    add(study,'aside','표본 부족 · 기간별 오차 단위는 %p입니다. 양수 차이는 개선, 음수 차이는 악화입니다.');
    const scores=predTable(study,['거래일','평가 수','평가 대상','MAE 제외','MAE 포함','차이','RMSE 제외','RMSE 포함','차이']);
    const history=await inventory;
    if(ticket!==marketTicket)return;
    for(const h of ['1','5','20','60']){
      const {folds,metrics}=data.models[h]||{};
      if(!checkedMarket(data,history,h,folds,metrics,day)){
        predRow(scores,[h,'—','표본·산식 재검수 필요']).className='marketBlocked';
        continue;
      }
      if(!metrics){predRow(scores,[h,0,'평가 보류']);continue;}
      predRow(scores,[h,folds.length,folds[0].q+' – '+folds.at(-1).q,...['mae','rmse'].flatMap(k=>['base','extra','gain'].map(m=>marketRate(metrics[m][k])))]);
      const verdict=v=>v<0?'악화':v>0?'개선':'동일';
      add(study,'p',h+'거래일 · MAE '+verdict(metrics.gain.mae)+' / RMSE '+verdict(metrics.gain.rmse));
      const det=add(study,'details','');
      add(det,'summary',h+'거래일 · 순차 검증 기록');
      const detail=predTable(det,['공시','예측 기준','마지막 학습 결과','학습 수','제외','포함','실제','결과일']);
      det.className='marketFolds';
      for(const f of folds){
        const obs=rows.find(o=>o.q===f.q),period=obs?.forward[h];
        const row=predRow(detail,[f.q,f.origin,f.last,f.n,marketRate(f.base),marketRate(f.extra),'재검수 필요',f.finish]);
        if(period&&period.start===obs.first&&period.start===f.origin&&period.finish===f.finish&&
           period.finish<=day&&period.excess===f.actual){
          priceAction(row.cells[6],marketRate(f.actual),'SK하이닉스',data.stock,data.market,period,h,
            f.q+' · 첫 반응 거래일 종가 기준');
        }
      }
    }
    add(study,'p','첫 반응 거래일 이전에 결과가 나온 과거 공시 최소 6건으로 기간별 재학습합니다. 과거 평균과 재고 증감액을 추가한 선형회귀를 동일 표본에서 비교합니다. 위 정기보고서 선택에서 해당 분기의 재고 증감과 두 기말 원문을 확인할 수 있습니다.');
    const src=add(study,'details','');
    add(src,'summary','시세와 장 마감 기준');
    add(src,'p','수익률 표의 숫자를 누른 뒤 시작·종료 종가를 선택하면 해당 거래일의 네이버 원문을 볼 수 있습니다. pykrx의 수정주가 경로와 같은 차트 계열을 사용합니다. 조정 계수와 당시 제공 판본은 별도로 확인하지 못했습니다.');
    for(const [label,meta] of [['종목',data.stock],['지수',data.market]]){
      add(src,'p',label+' 시세 · '+meta.fetched+' · SHA-256 '+meta.sha256,'muted');
    }
    link(src,'pykrx 시세 처리 코드','https://github.com/sharebook-kr/pykrx/blob/master/pykrx/stock/stock_api.py');
    add(src,'br','');
    link(src,'KRX 정규장 및 2024-11-14 수능일 종료 시각',data.notice);
  }catch{if(ticket===marketTicket)add(box,'section','공시 시각과 시세 판본 확인이 필요합니다.');}
}

;
const investBox=$('investmentView');
let investTicket=0;
$('investment').onclick=()=>navigate('investment');
$('day').addEventListener('input',()=>{if(!investBox.hidden)loadInvestment();});
const investLabels={
  capex:'순투자액 (백만 원)',paid:'투자 집행 (T+분기)',ready:'사용 가능·상각 개시 (T+분기)',
  production:'양산·판매 개시 (T+분기)',life:'내용연수 (분기)',price:'판매단가 (원/개)',
  quantity:'분기 판매량 (개)',costs:'분기 현금영업비용 (백만 원)',working:'매출 대비 운전자본 (%)',
  tax:'가정 세율 (%)',discount:'연 할인율 (%)'
};
function drawCashflows(box,details){
  const {result,prior,before,delta}=details;
  add(box,'h3','모의 투자로 인한 기업가치 증감 · 백만 원');
  const summary=predTable(box,['비교 기준','기준 현재가치','검토안 현재가치','차이']);
  predRow(summary,[prior?'승인안 #'+prior:'투자 없음',amount(before),amount(result.npv),amount(delta)]);
  const grid=predTable(box,['분기','집행','순장부가','매출','상각','영업이익','현금세금','운전자본 투입','회수','FCFF','현재가치']);
  for(const r of result.rows)predRow(grid,['T+'+r.t,...['spend','book','sales','dep','ebit','tax','invested','recovery','flow','pv'].map(k=>amount(r[k]))]);
  const detail=add(box,'details','');
  add(detail,'summary','반올림 전 수치와 입력값');
  add(detail,'pre',JSON.stringify({case:details.case,result},null,2));
  add(box,'p','산식 '+result.formula+' · 원 단위 단가 × 수량 ÷ 1,000,000으로 매출을 계산합니다. 반올림 전 금액으로 합산합니다.','muted');
}
function investmentSources(parent,source){
  const url='https://dart.fss.or.kr/report/viewer.do?rcpNo=20240607800056&dcmNo=9979402&eleId=0&offset=0&length=0&dtd=HTML';
  const digest='554355a1e203be259fb4f8fd08a6b578ce9c808787ada576b4be6965908818e8';
  if(source?.url!==url||source.digest!==digest||source.published!=='2024-06-07'||
     source.gross!=='149,919,000,000'||source.vat!=='VAT포함 금액'){
    add(parent,'p','계약 원문 판본 재확인 필요 · 금액과 근거 연결 보류');
    return false;
  }
  const group=add(parent,'div','','investmentSources');
  add(group,'strong','한미반도체 공급계약 · '+source.published+' 원공시 · 표 1');
  for(const [label,text,row] of [
    ['계약금액 '+source.gross+'원',source.gross,3],
    ['계약상대 SK하이닉스','SK하이닉스(SK Hynix Inc.)',7],
    ['부가세 포함 근거',source.vat+'입니다',17],
    ['납기 변경 가능 조건','고객사와의 협의에 따라 변경될 수 있습니다',17]
  ]){
    link(add(group,'div',''),label+' · '+row+'행',dartPosition(url,text));
  }
  return true;
}
async function loadInvestment(){
  const ticket=++investTicket,box=investBox,day=$('day').value;
  box.replaceChildren();
  if(!day)return;
  try{
    const {source,history}=await fetchData('/investment?day='+day);
    if(ticket!==investTicket)return;
    const header=add(box,'div','','line');
    add(header,'h2','장비 투자와 현금흐름');
    add(header,'strong','내부 모의 가정 · 손익 시나리오와 별도');
    if(!source){add(box,'section','기준일에 확인 가능한 장비 계약 원문이 없습니다.');return;}
    const evidence=add(box,'aside','');
    if(!investmentSources(evidence,source))return;
    add(evidence,'p','공시 계약금액은 부가세 포함입니다. SK하이닉스의 순투자액, 실제 지급일과 양산일은 미확인입니다. 아래 금액에 자동 반영하지 않습니다.');
    const card=add(box,'section','');
    add(card,'h3','증분 가정 · T+0은 조회 시점, 이후 분기 단위');
    add(card,'p','투자 없음과 비교합니다. 투자 집행 → 사용 가능 → 양산 순으로 입력하세요. 현금영업비용에 투자액·상각비·세금은 제외합니다.');
    const grid=add(card,'div','','investFields');
    const fields={},previous=history[0]?.details.case;
    let revision=0;
    for(const [key,label] of Object.entries(investLabels)){
      const field=add(add(grid,'label',label),'input','');
      fields[key]=field;
      field.type='number';field.min=key==='life'?1:0;
      field.step=['paid','ready','production','life','quantity'].includes(key)?1:0.0001;
      field.required=true;
      field.value=previous?.[key]??'';
      field.oninput=()=>{revision++;result.replaceChildren();};
    }
    const method=add(card,'details','');
    add(method,'summary','모형 가정과 계산식');
    add(method,'p','일시 집행 후 사용 가능 분기부터 정액 상각합니다. 양산 전 매출과 현금영업비용은 0으로 둡니다. 양산 후에는 단가·수량·현금영업비용을 고정합니다. 내용연수 마지막 분기에 영업을 마치고 운전자본 전액을 회수합니다. 잔존가치와 이후 영업가치는 0으로 가정합니다.');
    add(method,'p','영업이익 = 매출 − 현금영업비용 − 상각비. 현금세금 = 양수 영업이익 × 가정 세율. 결손금 이월과 세액공제는 제외합니다. 필요 운전자본 = 매출 × 입력 비율.');
    add(method,'p','FCFF = 영업이익 − 현금세금 + 상각비 − 투자액 − 운전자본 증가 + 종료 시 회수액. 현재가치는 각 분기 FCFF를 (1 + 연 할인율)^(경과 분기 ÷ 4)로 나눈 합계입니다. 기업 전체 가치와 목표주가는 계산하지 않습니다.');
    button(card,'현금흐름 계산',async()=>{
      const run=++revision,params={day};
      result.replaceChildren();
      for(const [key,f] of Object.entries(fields)){
        if(!f.reportValidity())return;
        params[key]=f.value;
      }
      try{
        const {details,preview}=await fetchData('/investment/preview',params);
        if(run!==revision||ticket!==investTicket)return;
        if(details.prior!==(history[0]?.id??null)){add(result,'p','직전 승인안이 변경됐습니다. 탭을 다시 여세요.');return;}
        if(previous){
          const list=add(result,'div','');
          add(list,'h3','직전 승인안과 달라진 입력');
          const changed=Object.keys(fields).filter(k=>Number(previous[k])!==Number(params[k]));
          if(!changed.length)add(list,'p','변경 없음');
          for(const k of changed)add(list,'p',investLabels[k]+'　'+previous[k]+' → '+params[k]);
        }
        drawCashflows(result,details);
      }catch{if(run===revision)add(result,'p','순투자액은 양수, 집행·사용 가능·양산은 0~40분기, 내용연수는 1~80분기입니다. 양산은 상각 종료 이전에 시작해야 합니다. 비율과 일정을 확인하세요.');}
    });
    const result=add(card,'div','','investmentResult');
  }catch{if(ticket===investTicket)add(box,'section','계약 원문과 승인 이력을 확인하세요.');}
}

;
const sectorsView=$('sectorsView');
let sectorTicket=0;
$('sectors').onclick=()=>navigate('sectors');
$('day').addEventListener('input',()=>{if(!sectorsView.hidden)loadSectors();});
function sectorAmount(parent,doc,key,value){
  const cell=doc.cells[key],section=doc.sections[cell.section];
  if(cell.value!==value||Number(cell.raw.replaceAll(',',''))!==value){
    add(parent,'span','금액 재검수 필요');
    return;
  }
  const a=add(parent,'a',predNumber(value),'sectorAmount');
  a.href=quarterCellUrl(doc.q,section,cell);
  a.target='_blank';a.rel='noreferrer';
  a.title=doc.q+' '+cell.label+' · 표 '+cell.table+' 행 '+cell.row+' 셀 '+cell.col;
}
function sectorProof(card,firm){
  const details=add(card,'details','');
  add(details,'summary','공시 원문과 시세 근거');
  for(const doc of [firm.prior,firm.current]){
    add(details,'h4',doc.q+' · '+doc.published);
    for(const key of ['sales','profit','inventory']){
      const c=doc.cells[key],section=doc.sections[c.section];
      const line=add(details,'p','');
      link(line,section.section+' · 표 '+c.table+' 행 '+c.row+' 셀 '+c.col,quarterCellUrl(doc.q,section,c));
      add(line,'small','　'+c.label+' · '+c.span+' '+c.raw+'백만 원');
    }
  }
  for(const event of firm.events)filingClockLinks(details,event);
  add(details,'h4','종가 대조 · 네이버 일봉의 날짜별 다섯 번째 필드');
  add(details,'p','아래 표는 수집 당시의 시작·종료 종가입니다. 표의 숫자를 누른 뒤 종가를 선택하면 해당 거래일의 원문을 볼 수 있습니다.','muted');
  marketTable(details,firm.reactions,firm.name,firm.stock,firm.index);
  for(const [name,meta] of [[firm.name,firm.stock],['KOSPI',firm.index]]){
    add(details,'p',name+' 수집 '+meta.fetched+' · SHA-256 '+meta.sha256,'muted');
  }
}
function sectorQuestion(card,firm){
  const box=add(card,'div','','sectorQuestion');
  let index=0;
  function show(){
    box.replaceChildren();
    const rule=firm.rules[index];
    if(rule){
      add(box,'b',rule.variable+' · 검토 질문');
      add(box,'p',rule.question);
      add(box,'p',rule.why,'muted');
      add(box,'p','다음 확인 자료 · '+rule.next);
      button(box,'답변 확인 · 다음 질문',()=>{index++;show();});
    }else add(box,'p','이 업종의 준비된 질문을 모두 확인했습니다.');
    if(index)button(box,'처음부터 보기',()=>{index=0;show();});
  }
  show();
}
function showSectorGroup(box,g){
  box.replaceChildren();
  const score=add(box,'section','');
  add(score,'h3',g.origin+' → '+g.q+'　·　공통 예측 기준일 '+g.asof+'　·　정기공시 '+g.published);
  add(score,'p','직전 분기 3개월 실적을 그대로 유지하는 내부 기준 모형입니다. 당시 증권사 전망과 구분합니다. 오차는 실제 − 추정, 절대오차율은 오차 절댓값 ÷ 실제 절댓값입니다.');
  add(score,'p','추정 기준과 실제 금액을 누르면 해당 분기 DART 원문으로 이동합니다.','muted');
  const table=predTable(score,['기업','연결 · 백만 원','한 분기 전 추정','공시 실제','오차','절대오차율']);
  for(const firm of g.firms){
    for(const [k,label] of [['sales','매출'],['profit','영업이익']]){
      const m=firm.metrics[k];
      const row=predRow(table,[firm.name,label,'','',m.error,m.ape===null?'산출 불가':m.ape.toFixed(2)+'%']);
      sectorAmount(row.cells[2],firm.prior,k,m.previous);
      sectorAmount(row.cells[3],firm.current,k,m.actual);
    }
  }
  const market=add(box,'section','');
  add(market,'h3','공시 반응 · KOSPI 대비 초과수익률 (%p)');
  add(market,'p','공개 직전 종가와 종료 종가의 날짜가 모두 같은 경우만 나란히 표시합니다. 장중 공개는 당일 앞선 움직임도 포함합니다. 개별 시세는 기업별 근거에서 확인할 수 있습니다.');
  const rates=predTable(market,['거래일','측정 구간',...g.firms.map(f=>f.name)]);
  for(const [h,match] of Object.entries(g.aligned)){
    const rows=g.firms.map(f=>f.reactions[h]);
    if(match){
      const tr=predRow(rates,[h,rows[0].start+' ~ '+rows[0].finish,...rows.map(r=>marketRate(r.excess))]);
      g.firms.forEach((f,i)=>priceAction(tr.cells[i+2],marketRate(rows[i].excess),f.name,f.stock,f.index,rows[i],h));
    }
    else predRow(rates,[h,rows.some(r=>!r)?'관측 기간 미도래':'장 마감 전후가 달라 비교 보류','—','—']);
  }
  add(market,'p','시세는 네이버 차트 일봉입니다. 조정 계수와 당시 제공 판본은 미확인입니다. 실적 예측 정확도와 주가 반응은 별도로 해석하세요.','muted');
  const panels=add(box,'div','','sectorPanels');
  for(const firm of g.firms){
    const card=add(panels,'section','');
    add(card,'h3',firm.name+' · '+firm.sector);
    add(card,'p','공개 '+firm.clock+' / 마감 '+firm.close+' KST · 같은 날 다른 자사 공시 '+(firm.events.length-1)+'건');
    const inv=firm.metrics.inventory;
    const inventory=add(card,'p','연결 재고자산 ');
    sectorAmount(inventory,firm.prior,'inventory',inv.previous);
    inventory.append(' → ');
    sectorAmount(inventory,firm.current,'inventory',inv.actual);
    inventory.append('백만 원');
    sectorQuestion(card,firm);
    sectorProof(card,firm);
  }
  add(box,'p','질문은 업종별 내부 규칙 초안입니다. 답변 확인 상태는 분기를 바꾸거나 화면을 떠나면 초기화됩니다.','muted');
}
async function loadSectors(){
  const box=sectorsView,id=++sectorTicket,day=$('day').value;
  box.replaceChildren();
  if(!day)return;
  try{
    const {groups}=await fetchData('/sectors?day='+day);
    if(id!==sectorTicket)return;
    const head=add(box,'div','','line');
    add(head,'h2','반도체와 자동차 · 동일 시점 비교');
    button(head,'전체 사례 조회',()=>asOf('2026-07-01'));
    if(!groups.length){add(box,'section','기준일에 두 기업의 비교 가능한 공시 쌍이 없습니다.');return;}
    const wrap=add(box,'label','공통 평가 분기　');
    const select=add(wrap,'select','');
    for(const g of groups)add(select,'option',g.q).value=g.q;
    select.value=groups.at(-1).q;
    const panel=add(box,'div','');
    select.onchange=()=>showSectorGroup(panel,groups.find(g=>g.q===select.value));
    select.onchange();
  }catch{if(id===sectorTicket)add(box,'p','업종 비교 자료를 확인할 수 없습니다.');}
}

;
// Keep source retrieval independent from the IR answer history.
(()=>{
  const modal=$('lookup'), input=$('lookupText'), issuer=$('lookupIssuer');
  const rows=$('lookupRows'), status=$('lookupState');
  let ticket=0;
  const hybrid=$('hybridSearch');
  if(hybrid)hybrid.onchange=search;
  const examples=document.createElement('div');
  examples.id='lookupExamples';
  examples.className='line';
  examples.setAttribute('role','group');
  examples.setAttribute('aria-label','SK하이닉스 공시 검색 예시');
  $('lookupForm').after(examples);
  function showExamples(){
    examples.replaceChildren();
    if(issuer.value&&issuer.value!=='SK하이닉스')return;
    const day=$('day').value;
    const groups=[
      [['2026-10-28','2026Q3 잠정 매출'],['2026-07-29','2026Q2 잠정 매출'],['2026-04-23','2026Q1 잠정 매출']],
      [['2026-11-16','2026Q3 정기보고서 매출'],['2026-08-14','2026Q2 반기보고서 매출'],
       ['2026-05-15','2026Q1 분기보고서 매출'],['2024-11-14','2024Q3 분기보고서 매출'],
       ['2024-08-14','2024Q2 반기보고서 매출'],['2024-05-16','2024Q1 분기보고서 매출'],
       ['2022-05-16','2022Q1 분기보고서 매출'],['2021-05-17','2021Q1 분기보고서 매출']],
      [['2026-11-16','2026Q3 정기보고서 유형자산 취득 지급액'],['2024-08-14','2024Q2 반기보고서 유형자산 취득 지급액']],
      [['2024-03-19','2023Q4 사업보고서 영업이익'],['2022-03-22','2021Q4 사업보고서 영업이익']]
    ];
    for(const options of groups){
      const choice=options.find(([published])=>published<=day);
      if(!choice)continue;
      const text=choice[1];
      button(examples,text,()=>{input.value=text;search();}).type='button';
    }
  }
  function showHistorical(item,day,chosen){
    const e=item.evidence, refs=quarterRefs(e), gap=e.gap_check;
    const calc=e.method==='annual_less_q3_ytd', fmt=n=>n.toLocaleString('en-US');
    const diff=pair=>pair[0].cell.value-pair[1].cell.value;
    if(!/^202[1-5]Q[1-4]$/.test(e.q)||e.scope!=='연결'||e.issuer!=='SK하이닉스'||
       (chosen&&chosen!==e.issuer)||item.issuer!==e.issuer||item.unit!=='백만원'||e.unit!==item.unit||
       item.title!==[e.q,e.metric,e.period].join(' ')||item.published!==e.published||e.published>day||
       item.basis!=='published'||item.automatic_use!==false||item.available!==item.collected.slice(0,10)||
       !Number.isSafeInteger(e.value)||e.sources[0].published!==e.published||
       calc!==(e.q.endsWith('Q4')&&e.period==='3개월')||
       (calc?(e.sources.length!==2||gap||e.value!==diff(e.sources)||item.url):
         (e.method!=='reported'||e.sources.length!==1||e.value!==e.sources[0].cell.value||item.url!==refs[0].url))||
       (gap&&(gap.sources.length!==2||e.period!=='3개월'||gap.value!==diff(gap.sources)||gap.gap!==e.value-gap.value)))throw Error();
    for(const [i,{ref:r,url}] of refs.entries()){
      const c=r.cell, prev=i>0&&i===refs.length-1;
      if(r.q!==(prev?e.q.slice(0,5)+(Number(e.q[5])-1):e.q)||r.published>e.published||
         !/^\d{14}$/.test(r.receipt)||r.receipt.slice(0,8)!==r.published.replaceAll('-','')||
         !r.section.url.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+r.receipt+'&dcmNo=')||
         !/^[a-f0-9]{64}$/.test(r.section.sha256)||url!==c.link||c.span!==(calc||i?'누적':e.period)||
         !Number.isSafeInteger(c.value)||c.raw!==(c.value<0?'('+fmt(-c.value)+')':fmt(c.value)))throw Error();
    }
    status.textContent='검수 공시 · 아래 금액 링크에서 DART 원문 셀을 확인하세요.';
    const card=add(rows,'div','','lookupItem filingCell');
    add(card,'strong',item.issuer+' · '+item.kind);
    add(card,'div',item.title+(calc?' · 연간 − 3분기 누적':' · 직접 기재'));
    if(calc)add(card,'b',fmt(e.value)+' 백만원 · 계산값');
    for(const [i,{ref:r,role,url}] of refs.entries()){
      if(gap&&i===1)add(card,'aside','누적 차감값 '+fmt(gap.value)+' 백만원 · 공시액과의 차이 '+fmt(gap.gap)+' 백만원 · 원인 미확인, 공시액 유지');
      const c=r.cell, line=add(card,'div','');
      link(line,role+' · '+r.q+' '+c.span+' · '+c.raw+' 백만원',url);
      const proof=add(line,'details','');
      add(proof,'summary',r.published+' 공개 · 표 '+c.table+' · '+c.row+'행 '+c.col+'열');
      add(proof,'p',r.section.section+' · '+c.label+' · 접수 '+r.receipt+' · 원문 SHA-256 '+r.section.sha256,'muted');
    }
    if(calc||gap)add(card,'p',(gap?gap.sources:e.sources).map(r=>'('+fmt(r.cell.value)+')').join(' − ')+' = '+fmt(gap?gap.value:e.value)+' 백만원');
    add(card,'p','공시일 기준 사후 재구성 · 원문 확보 '+collectionStamp(item.collected),'muted');
  }
  function showCashFiling(item,day,chosen){
    const p=item.payment, refs=p.sources, fmt=n=>n.toLocaleString('ko-KR');
    const history=refs.map(r=>({url:r.link,published:r.published}));
    if(p.state!=='verified'||p.basis!=='published'||!paymentMatches(p,history,day)||
       item.issuer!==p.issuer||(chosen&&chosen!==p.issuer)||item.unit!==p.unit||
       item.title!==p.q+' 유형자산 취득 지급액 '+p.period||item.published!==p.published||
       item.basis!==p.basis||item.automatic_use!==false||item.available!==item.collected.slice(0,10)||
       Date.parse(item.collected)!==Math.max(...refs.map(r=>Date.parse(r.section.collected)))||
       refs.some(r=>!/^[a-f0-9]{64}$/.test(r.section.sha256)||
         ![r.cell.table,r.cell.row].every(n=>Number.isSafeInteger(n)&&n>0)))throw Error();
    status.textContent='연결 현금흐름표 · 괄호 금액을 누르면 DART 원문 셀이 열립니다.';
    const card=add(rows,'div','','lookupItem filingCell');
    add(card,'strong',item.issuer+' · '+item.kind);
    add(card,'div',item.title);
    add(card,'b',fmt(p.paid)+' 백만원'+(refs.length===2?' · 누적 차감':' · 누적 유출 규모'));
    if(refs.length===2)add(card,'p',refs.map(r=>fmt(-r.cell.value)).join(' − ')+' = '+fmt(p.paid)+' 백만원');
    add(card,'p','원문 괄호는 현금 유출을 뜻합니다. 지급 규모는 양수로 표시합니다.');
    for(const [i,r] of refs.entries()){
      const line=add(card,'div',''), c=r.cell;
      link(line,(i?'차감 · ':'')+r.q+' 누적 · '+c.raw+' 백만원',r.link);
      const proof=add(line,'details','');
      add(proof,'summary',r.published+' 공개 · 표 '+c.table+' · '+c.row+'행 '+c.col+'열');
      add(proof,'p',r.section.section+' · '+c.label+' · 접수 '+r.receipt+' · 원문 SHA-256 '+r.section.sha256,'muted');
    }
    add(card,'aside',item.warning);
    add(card,'p','공시일 기준 사후 재구성 · 원문 확보 '+collectionStamp(item.collected),'muted');
  }
  function showFiling(result,day,chosen){
    const reasons={
      issuer_mismatch:'선택한 발행처와 공시 회사가 다릅니다.',
      clarify:'한 분기와 지표 하나를 지정하고 잠정 공시와 정기보고서를 구분하세요.',
      unsupported:'검수 범위 밖입니다. 보고서 종류와 분기, 지표 하나를 입력하세요.',
      document_mismatch:'2분기는 반기보고서, 4분기는 사업보고서, 1·3분기는 분기보고서를 선택하세요.',
      not_visible:'기준일까지 공개된 해당 공시 셀이 없습니다. 회사 발표는 ‘실적 발표문’으로 따로 검색하세요.'
    };
    if(result.status!=='verified'){
      if(result.items.length||!Object.hasOwn(reasons,result.status))throw Error();
      status.textContent=reasons[result.status];
      return;
    }
    if(result.items.length!==1)throw Error();
    const item=result.items[0],cell=item.cell,q=item.title.split(' ')[0];
    if(item.payment)return showCashFiling(item,day,chosen);
    if(item.evidence)return showHistorical(item,day,chosen);
    const source=item.url.split('#')[0],published=item.published;
    if(item.issuer!=='SK하이닉스'||(chosen&&chosen!==item.issuer)||!/^2026Q[123]$/.test(q)||
       !/^\d{14}$/.test(item.receipt)||item.receipt.slice(0,8)!==published.replaceAll('-','')||published>day||
       item.basis!=='published'||item.automatic_use!==false||item.unit!=='백만원'||
       !source.startsWith('https://dart.fss.or.kr/report/viewer.do?rcpNo='+item.receipt+'&dcmNo=')||
       !Number.isSafeInteger(cell.value)||cell.raw!==cell.value.toLocaleString('en-US')||
       cell.link!==item.url||quarterCellUrl(q,{url:source},cell)!==item.url||
       item.available!==item.collected.slice(0,10)||!/^[a-f0-9]{64}$/.test(item.digest))throw Error();
    status.textContent='검수 공시 1건 · 금액을 누르면 DART 원문 셀이 열립니다.';
    const card=add(rows,'div','','lookupItem filingCell');
    add(card,'strong',item.issuer+' · '+item.kind);
    add(card,'div',item.title);
    link(card,cell.raw+' 백만원',item.url);
    if(item.warning)add(card,'aside',item.warning);
    add(card,'p',published+' 공시일 기준 사후 재구성 · 원문 확보 '+collectionStamp(item.collected),'muted');
    const proof=add(card,'details','');
    add(proof,'summary','접수 '+item.receipt+' · '+item.locator);
    add(proof,'p','원문 SHA-256 '+item.digest,'muted');
  }
  function clear(){
    ticket++;
    rows.replaceChildren();
    status.textContent='';
  }
  async function search(){
    clear();
    const id=ticket, day=$('day').value, text=input.value.trim();
    if(!day||!text){status.textContent='기준일과 검색어를 확인하세요.';return;}
    status.textContent='공개 근거를 찾고 있습니다.';
    try{
      const mode=hybrid?.checked?'hybrid':'bm25';
      const result=await fetchData('/evidence/search',{day,text,issuer:issuer.value,mode});
      if(id!==ticket||!modal.open)return;
      const chosen=issuer.value;
      issuer.replaceChildren(new Option('전체 발행처',''),...result.issuers.map(v=>new Option(v,v)));
      issuer.value=chosen;
      if(result.mode==='filing_cell'){
        showFiling(result,day,chosen);
        modal.scrollTop=0;
        return;
      }
      status.textContent=result.items.length?'관련 후보 '+result.items.length+'건 · 검색어 일치 순 · 최대 5건':'일치하는 공개 근거가 없습니다.';
      if(result.status==='model_unavailable')status.textContent='로컬 AI 모델을 사용할 수 없어 어휘 검색으로 전환했습니다. '+status.textContent;
      if(result.mode==='hybrid'){
        status.textContent=result.items.length?'검토 후보 '+result.items.length+'건 · 첫 결과는 어휘 순위 유지 · 이후 어휘·의미 순위 결합':'일치하는 공개 근거가 없습니다. 어휘 단서가 없어 AI 검색을 보류했습니다.';
      }
      for(const item of result.items){
        const card=add(rows,'div','','lookupItem');
        add(card,'strong',item.issuer+' · '+item.kind);
        add(card,'div',item.title);
        if(item.cautions?.length)add(card,'aside','판단 보류 · '+item.cautions.join(' / '));
        const contract=contractLinks(card,item,item.excerpt,item.issuer+' · '+item.published);
        const titleLink=companyTitle(card,item,item.excerpt,item.issuer+' · '+item.published);
        const signal=industryLinks(card,item);
        if(item.warning)add(card,'aside',item.warning);
        const report=/^(ds|kyobo)-(.+)$/.exec(item.key);
        if(report){
          const [,broker,label]=report;
          const extra={'환율':'fx','DRAM 매출':'dram-sales','NAND 매출':'nand-sales',supply:'supply'};
          const slug=inputAnchors.ds[label]||(broker==='ds'&&extra[label]);
          if(slug)link(card,'원문 위치 보기 · 경량 HTML',inputTarget(broker,slug));
          else add(card,'aside','검수된 원문 위치 없음');
        }else if(item.key==='earnings'){
          link(card,'회사 발표 문단 열기',item.url+'#:~:text='+encodeURIComponent(item.excerpt));
        }else if(!contract&&!titleLink&&!signal){
          link(card,'원문 열기',item.url);
        }
        add(card,'p',item.locator,'muted');
        const proof=add(card,'details','');
        add(proof,'summary','공개 '+item.published+' · 국내 사용 '+item.available);
        if(item.matches.length)add(proof,'p','일치어 '+item.matches.join(' · '));
        if(item.evidence_status==='candidate_only'){
          add(proof,'p','어휘 순위 '+(item.lexical??'상위 5개 밖')+' · 의미 순위 '+(item.semantic??'상위 5개 밖'));

        }
        add(proof,'p',item.digest_scope+' SHA-256 '+item.digest,'muted');
      }
      modal.scrollTop=0;
    }catch{
      if(id===ticket){rows.replaceChildren();status.textContent='검색 실패 · 자료 또는 계산 엔진 상태를 확인하세요.';}
    }
  }
  $('openLookup').onclick=()=>{
    $('lookupDay').textContent=$('day').value+' KST 기준 · 연도·분기와 지표 하나만 입력하면 SK하이닉스 연결 정기보고서를 먼저 찾습니다. ‘상반기’와 ‘3분기까지’는 손익·지급액을 연초부터 누적합니다. 재고는 기말 기준입니다. 잠정치는 ‘잠정’을 붙이세요. 자동 반영하지 않습니다.';
    input.value=$('memo').value.slice(0,500);
    issuer.replaceChildren(new Option('전체 발행처',''));
    showExamples();
    modal.showModal(); input.focus(); input.select(); search();
  };
  input.oninput=clear;
  issuer.onchange=()=>{showExamples();search();};
  $('lookupForm').onsubmit=e=>{e.preventDefault();search();};
  $('closeLookup').onclick=()=>modal.close();
  $('day').addEventListener('input',()=>modal.close());
  modal.onclose=clear;
})();
