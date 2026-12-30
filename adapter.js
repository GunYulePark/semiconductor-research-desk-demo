// Keep memo text in this tab. Only static assets are fetched over the network.
const resource = async (file,options) => {
  const response=await window.fetch(file,options);
  if(!response.ok)throw Error(file);
  return response;
};
const snapshotDigests=Object.freeze({"2022-07-01":"34a227426e07fed5dbd944fc5dcb076f031f176bdf3f9a29feff9371e1c3d6e6","2024-07-20":"8ef1b7a33fb0b63d1504e93de215abaa240d014bd849b883bdd65478b32046db","2024-07-25":"f86311d63b1dcc772a763c33e29c5580f518d7f856a3356f55c392ae2a026915","2024-07-26":"41ef0afd3cee7e70f4f14a44987a5687e4a9acde5c0e8a9f008540ebddaebb50","2024-08-14":"472c5a6d32ca12f7a81d17b9c674c4d7f20becce827956b456bf6535da53c5f2","2024-09-24":"c3dd18a4c3f6b21e64c40df7a2421901b45bc02c694db528cf1f660ab35bcfc9","2024-09-25":"3b7c5a2f0292ed10ec0f6fe2698635c8889e702d0a08e22ca11bc3d09e8477cd","2024-09-26":"aaf77f0510f8fb4fb322f3090057e49bd71b280e6ac0fd078ef172549abdc688","2024-10-02":"8b170ec3ffb3aff387fb39a8d03d53432c2c00819770ace8c1dbdc2a2099ea14","2024-10-05":"e02410d4f38678114332f63df1744e8d2ff726caa11c75407827456318dc9887","2024-10-07":"b8dfd2dbae512ff46f9a3ecd6ca2609d6bad9d12fb74a107998e919e14344d06","2024-10-15":"86669c13939c2e0574308792723288f54b44aa8dc219b667d764e08be49d680b","2024-10-24":"567d45eff4673e1f59ba46041a05ccd2a97a2ab1ea865cafbb5ba8dd52e3682c","2024-11-14":"6f6a710f3e3effdf8f620283bf2817015c5cd9da734190b68ad766670187cf71","2024-11-15":"c4677cf845476d0949ca14960a7558b7db2ea3d52a8128728187f5bf30274e50","2026-03-17":"98eb99c665cd55e75b4eb282c723f066350f1075a81bd46bbcb5ed93f351db0a","2026-07-01":"0c67742a116700209933366893755bcc1125b15e2539b8c3fa0f1dec67b997d7","2026-12-29":"5b6e2b1446ecaaa353b8ed83da86c9e931030f2393a2914b445f2da0eaab679f","2026-12-30":"941252a95c81ebe185b33545334255a759b9e24dd5e0b0a92276f3307c33f97c","2026-12-31":"6c505b0f2adac356743e6e53c9a4411e8a01f85ce23cb458aa7c70d8e29ba279"});
const retryDays=new Set();
class BuildMismatch extends Error {}
async function verifiedText(file,expected,retry=false){
  const response=await resource(file,retry?{cache:'reload'}:undefined);
  const bytes=await response.arrayBuffer();
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==expected)throw new BuildMismatch(file);
  return new TextDecoder().decode(bytes);
}
const initial=verifiedText('initial.json','ecc53cee50b3bf85060a8186848a0b974b3eec183b71f3d27008b21dad9d91f5').then(JSON.parse).catch(()=>null);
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
document.getElementById('day').addEventListener('input',()=>document.getElementById('snapshotError')?.remove());
notice.setAttribute('role','status');
let runtime;
async function loadRuntime(){
  if(typeof loadPyodide!=='function'){
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js';
    const loaded=new Promise((ok,fail)=>{script.onload=ok;script.onerror=fail;});
    document.head.append(script);
    try{await loaded;}catch(error){script.remove();throw error;}
  }
  return loadPyodide({indexURL:'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'});
}
async function boot(retry=false){
  notice.textContent=readyText+' · 계산 엔진 준비 중…';
  if(!runtime)runtime=loadRuntime().catch(error=>{runtime=null;throw error;});
  const [py,code,raw]=await Promise.all([
    runtime,verifiedText('desk.py','9ad1aac2c90eacfc57dbbf2d3a7330b56144b642ae3e18310ce6f5e965bfb1cc',retry),
    verifiedText('evidence.json','0b20d977aa1da8927b1bf58a6100c703600e5c377daf6049ab16cd6cbeadd40b',retry)
  ]);
  py.globals.set('raw',raw);
  py.runPython(code+'\ndata=json.loads(raw)');
  const call=py.globals.get('dispatch');
  notice.textContent=readyText;
  return call;
}
function unavailable(error){
  console.error(error);
  const reason=error instanceof BuildMismatch?' 계산 코드와 근거 자료의 배포 버전을 확인해 주세요.':'';
  notice.textContent=readyText+' · 계산 엔진 로드 실패.'+reason+' 전망 비교와 공시 조회는 가능합니다. ';
  const retry=document.createElement('button');
  retry.textContent='계산 엔진 다시 연결';
  retry.onclick=async()=>{
    retry.disabled=true;
    engine=boot(true).catch(unavailable);
    if(!await engine)return;
    if(!document.querySelector('main').hidden)refresh();
    else notice.textContent=readyText+' · 연결 복구 완료. 필요한 계산을 다시 실행하세요.';
  };
  notice.append(retry);
  return null;
}
let engine=boot().catch(unavailable);
const cancelVoice=()=>{};
async function deskFetch(url,opts={}){
  const u=new URL(url,location.href), path=u.pathname;
  const args=opts.body?JSON.parse(opts.body):Object.fromEntries(u.searchParams);
  const day=args.day;
  if(path==='/query' && day==='2024-11-15' && args.text==='이번 3분기 매출 수준' &&
     args.scope==='연결' && !Object.keys(args.answers||{}).length){
    const cached=await Promise.race([initial,engine.then(call=>call?null:initial)]);
    if(cached)return Response.json(cached);
  }
  if(['/evidence/search','/query','/scenario','/quarters/scenario','/quarters/compare','/quarters/investment','/prediction','/investment/preview'].includes(path)){
    const call=await engine;
    if(!call)throw Error('Python unavailable');
    const result=JSON.parse(call(path,JSON.stringify(args)));
    return Response.json(result,{status:result.detail?422:200});
  }
  if(path==='/brief/read'){readItems.add(args.version);return Response.json({});}
  if(!/^\d{4}-\d\d-\d\d$/.test(day))throw Error('기준일 확인 필요');
  if(!snapshots.has(day)){
    const expected=snapshotDigests[day];
    if(!expected)throw Error('미검수 기준일');
    const pending=verifiedText(day+'.json',expected,retryDays.has(day)).then(JSON.parse).then(snapshot=>{
      if(snapshot.verification?.as_of!==day)throw Error('조회일과 자료 불일치');
      retryDays.delete(day);
      const alert=document.getElementById('snapshotError');
      if(alert?.dataset.day===day)alert.remove();
      return snapshot;
    }).catch(error=>{
      retryDays.add(day);
      if(document.getElementById('day').value===day){
        const alert=document.getElementById('snapshotError')||document.createElement('aside');
        alert.id='snapshotError';
        alert.dataset.day=day;
        alert.setAttribute('role','alert');
        alert.textContent=day+' 자료를 검증하지 못했습니다. 다른 날짜를 선택한 뒤 돌아와 다시 조회하세요. 계속 실패하면 페이지를 새로고침하세요.';
        notice.after(alert);
      }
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
