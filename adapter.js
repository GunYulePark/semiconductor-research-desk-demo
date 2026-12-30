// Keep memo text in this tab. Only static assets are fetched over the network.
const resource = async file => {
  const response=await window.fetch(file);
  if(!response.ok)throw Error(file);
  return response;
};
const asset=file=>resource(file).then(r=>r.json());
const initial=asset('initial.json');
const snapshots=new Map(), readItems=new Set();
const notice=document.getElementById('sessionInfo');
const readyText=notice.textContent;
const snapshotDays=Array.from(document.getElementById('day').options,o=>o.value).sort();
function tabSnapshot(item){
  const latest=snapshotDays.filter(d=>d<=item.today).pop();
  if(!latest)throw Error('자료 버전 확인 필요');
  if(latest!==snapshotDays.at(-1)||latest!==item.today){
    let warning=document.getElementById('snapshotNotice');
    if(!warning){
      warning=document.createElement('aside');
      warning.id='snapshotNotice';
      warning.setAttribute('role','status');
      notice.after(warning);
    }
    warning.textContent='화면과 자료의 배포일이 다릅니다. 이 탭의 최근 자료 버튼은 '+latest+' 기준입니다. 새로고침해 최신 배포를 확인하세요.';
  }
  return {...item,today:latest};
}
notice.textContent=readyText+' · 계산 엔진 준비 중…';
async function boot(){
  const script=document.createElement('script');
  script.src='https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js';
  const loaded=new Promise((ok,fail)=>{script.onload=ok;script.onerror=fail;});
  document.head.append(script);
  const [py,code,raw]=await Promise.all([
    loaded.then(()=>loadPyodide({indexURL:'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'})),
    resource('desk.py').then(r=>r.text()),resource('evidence.json').then(r=>r.text())
  ]);
  py.globals.set('raw',raw);
  py.runPython(code+'\ndata=json.loads(raw)');
  notice.textContent=readyText;
  return py.globals.get('dispatch');
}
const engine=boot().catch(e=>{
  console.error(e);
  notice.textContent='계산 엔진 로드 실패 · 인터넷 연결을 확인한 뒤 새로고침하세요. 정적 자료는 조회할 수 있습니다.';
  return null;
});
const cancelVoice=()=>{};
async function deskFetch(url,opts={}){
  const u=new URL(url,location.href), path=u.pathname;
  const args=opts.body?JSON.parse(opts.body):Object.fromEntries(u.searchParams);
  const day=args.day;
  if(path==='/query' && day==='2024-11-15' && args.text==='이번 3분기 매출 수준' &&
     args.scope==='연결' && !Object.keys(args.answers||{}).length)return Response.json(await initial);
  if(['/evidence/search','/query','/scenario','/quarters/scenario','/quarters/compare','/quarters/investment','/prediction','/investment/preview'].includes(path)){
    const call=await engine;
    if(!call)throw Error('Python unavailable');
    const result=JSON.parse(call(path,JSON.stringify(args)));
    return Response.json(result,{status:result.detail?422:200});
  }
  if(path==='/brief/read'){readItems.add(args.version);return Response.json({});}
  if(!/^\d{4}-\d\d-\d\d$/.test(day))throw Error('기준일 확인 필요');
  if(!snapshots.has(day)){
    const pending=asset(day+'.json').then(snapshot=>{
      if(snapshot.verification?.as_of!==day)throw Error('조회일과 자료 불일치');
      return snapshot;
    }).catch(error=>{
      snapshots.delete(day);
      throw error;
    });
    snapshots.set(day,pending);
  }
  let item=(await snapshots.get(day))[path.slice(1)];
  if(path==='/monitor'||path==='/brief')item=tabSnapshot(item);
  if(path==='/brief')item={...item,items:item.items.filter(i=>!readItems.has(i.version))};
  return Response.json(item);
}
