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
  if(!snapshots.has(day))snapshots.set(day,asset(day+'.json'));
  let item=(await snapshots.get(day))[path.slice(1)];
  if(path==='/brief')item={...item,items:item.items.filter(i=>!readItems.has(i.version))};
  return Response.json(item);
}
