// Keep memo text in this tab. Only static assets are fetched over the network.
const resource = async (file,options) => {
  const response=await window.fetch(file,options);
  if(!response.ok)throw Error(file);
  return response;
};
const snapshotDigests=Object.freeze({"2022-07-01":"abd48e2ce0257597c21908e10e93196a48c29333983fb1879451049acaa5ce3a","2024-07-20":"4b3f43b627312efd6af2b2feee08b4e53c5ea78acbc9a0b2cf417c41d30e9462","2024-07-25":"6abe2631018ef15c2b05677b6e5bdcfdba910c9d401c917b0d27fe2731bc2977","2024-07-26":"1d0ce75dc1731daea71dd54b6e087e94e61cb21e80f7ea522e3889ccdcf81b54","2024-08-14":"09b044cd60794c13ca44eb47d8eb78ee6685f5e3201ebd78f26640b9b27236a1","2024-09-24":"72ed5a5ca9f713bf4331cdba64ba43876cd7d6aab17711c38c9280e02841388a","2024-09-25":"6e37ea0dba4676c177af46ef48a7eec03c9de7e34ea3f51a3e10e5007d3b2c56","2024-09-26":"ec3cc836251c68b853832e9d67c558e928ab48f2b482c7965829b5558051c640","2024-10-02":"5d8045cb586f52f12f8f61827443a34ef34c56790e8d302fb2bccbe7e16b0063","2024-10-05":"fa4d3ab8b950c42bdf5f9a52ae48d9326a85d2fda369a97512557a77b4fbdccc","2024-10-07":"424eced3809cf24506b7f10720ef3a68cf81e7874d986ab32854d6d01c1dd241","2024-10-15":"7c7a6cc71ee4a7d7eb82dc8e778ecd1a4d3cc947bd72715ed4cb8b162bc03091","2024-10-24":"e5499eacbed5957729e984cc81555f21dc7219d73fefb547c49335dfa21ddda3","2024-11-14":"359de7aac605e1bbbecf3aac8a2160b594c1e4bac57dd97ef0c31710e4e8beed","2024-11-15":"7537661e3f86602709f7b21cdde34be0f00693f7cb14e4c57177656af718a6ff","2026-03-17":"549865ecf6f4fddde2a7f8ab7c4a735fdea7dccd11ecf217377b7349a52373d1","2026-07-01":"4a1c3b85a5e3b94a22742cdfe35da2073e065aff81b05c147ab2286debb82f8b","2026-12-29":"d1c3de593c0658a0cae45c1ec367fd42610d1d8c1416eec5ec12ac292675545f","2026-12-30":"def0429ff609aa68e3274c3a06e3f46db23beb80534c4ca10bf53c908d4a5153","2026-12-31":"66b251d936f9bf1a9d407940d02210852022d5d161f5bdd6d7aace6a668a2fa3"});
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
