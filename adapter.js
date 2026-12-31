// Keep memo text in this tab. Only static assets are fetched over the network.
const resource = async (file,options) => {
  const response=await window.fetch(file,options);
  if(!response.ok)throw Error(file);
  return response;
};
const snapshotDigests=Object.freeze({"2022-07-01":"ead5eb0ffc50841b75760bdc5cf4de3d70d8fd16a4f4cde2d4f518aabc464188","2024-07-20":"bee8e9d5a38d21406f5b59c77156c1fdede0799a2e809799ac5b1c8278ee81dd","2024-07-25":"db726c4f27f1e12fd5446df7d759b9605210959f09d2b456b8cf3e8e5d1042f1","2024-07-26":"bd4ba3ca3054202ae54918ea3aa9dfd452467be4ab291471271860267faf59eb","2024-08-14":"19d07791c64c223d6a734bb026a1ba7e7708da7e3c7ba5d5d37b2acdfdf6daf1","2024-09-24":"9bca585f6a76942c55fa2a52ec255aa916e8758c9fa79834c2e6ea4efae64edd","2024-09-25":"0c72be1ce21ad54a63f134b270ecfb0b9e3a64c9c1f38df58470db5ad8c5d708","2024-09-26":"3010e066b6d5fc4c4cd3bcb8a385603f04eab1f28b6ccb5c7c5032a17d3f83dc","2024-10-02":"c5b37572eb2b84250f416f81a78551b83e7f491d63b625e8665beed4421bbb46","2024-10-05":"445147df43bf8be94c116574eca10b7601beefa31ccb893a44a9c741bd11d889","2024-10-07":"4e498627b61bbb10e5bf89b53e5b8be272c74f360d6a03928458a51bfe80651a","2024-10-15":"ec359bdb13af1e35c02cacfa2c1c987e8807209358581c9fac07d38e27063d5d","2024-10-24":"9bad1f46df281383fad11b2a5bc063fe561100b86706fd926f145eb17dbd9eac","2024-11-14":"070a32f1a6a38442010a1c17f339cc0d980754e8b932e86e07dea2225a3be94a","2024-11-15":"847e5b6070636f71486a633b3e39f4dc09d3740125cd5a4ebec3b95df31ee383","2026-03-17":"885e2cf7b5280fb04ece06710b86561cb186f06554d97810d7b5375c9bda021b","2026-07-01":"4601faf14524025e2c516f50730aa7d8879fc0da4e73574c46c515127a7bd535","2026-12-29":"0f34bb5e0aacf38b2aaa9f4a0ab90225a8714523ee7a909f31800b89c1669a28","2026-12-30":"47db0716f076668242084327834b2b92e622d167eea246ea7b1177dc144d3d69","2026-12-31":"aaf09121cdbbe52fb3cff3ae96d0e55eead4ee92c94490b5b9680129fcdc73e2"});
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
  return {...item,today:latest,isSnapshot:true};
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
    runtime,verifiedText('desk.py','a262cf85a310a7e78da7761935abef58b2bcbb504d82358b3ebbd6523a43a476',retry),
    verifiedText('evidence.json','bb13894a25cd234d09e8781451622b5d3ae64ba716610e58fe67c5a8e4989d84',retry)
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
  if(['/evidence/search','/query','/reports/bridge','/reports/review','/scenario','/quarters/cash','/quarters/cash-review','/quarters/scenario','/quarters/compare','/quarters/investment','/prediction','/investment/preview'].includes(path)){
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
