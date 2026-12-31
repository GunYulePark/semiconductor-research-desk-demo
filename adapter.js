// Keep memo text in this tab. Only static assets are fetched over the network.
const resource = async (file,options) => {
  const response=await window.fetch(file,options);
  if(!response.ok)throw Error(file);
  return response;
};
const snapshotDigests=Object.freeze({"2022-07-01":"a1b6f4e5204c6749723c004121a2d729f1207a532ff443be111b449d2a349615","2024-07-20":"906be22de3e956e0124bec0b433ce00350e6319103a2929e4193d602d0b588d4","2024-07-25":"f8a118118d81dd86f027453736ffe97f55dd3696f2db6bda9b9a661b31611fc2","2024-07-26":"424b4d758f45c9c4f5ec2a39259f0138773fc9095ad3d94704257ca6e3fa5974","2024-08-14":"ed240046d8d8a807c673c8450d19a3723835ece251a242769a25ca73a597b82e","2024-09-24":"c194f7a0bd74fc8993cff00cbfc9bbfa852e9559407cac6cc5151ff26bce4582","2024-09-25":"51ba4c01a800baadfccf44f94ebb92b4fcf2cb3180e1b90dafd7108a00e89e59","2024-09-26":"a473378ebea874f7bef52e33f1f86f653c39b893be4dce494b1d96303d1edc77","2024-10-02":"b4b53473f06d7f609db0ea4f7ad72ab1db61cbc1b592fd32bae6bde1db8b4adb","2024-10-05":"3d04bccd5bd8e668a88432aafedc208b2b1daff73cccb3d27ba805efd9eb4633","2024-10-07":"f5f7f023cf95f0ca36e88b6ee11d44c4f2609c9e25b41eb357d06fcae6e7c66f","2024-10-15":"40794d525541b81c16ddfbf8cdf18f6bd30796f4b560d64121143a7d0e0f3ab5","2024-10-24":"791b55e7a65613ea21fc4963fb0535e9d99ac709eca2b1863ada46f591050230","2024-11-14":"41b8ba3e39ffd8f59ab9d32db3707f3c5f6ac6388db15fd0d7ea8f2320ecdd7f","2024-11-15":"2db6627d1a4754bfc7be678b01fd57d1ef1d2521f7dd043b74d39857c76a34f2","2026-03-17":"8484298165e1aee3aa9d9335cc059fbe7ce4f6f1e3123d3ba3e25b501f054135","2026-07-01":"2d39cead5488700f8b44bf3b530a45278f36d09678434a477d4781b99168fe22","2026-12-29":"564f81365eff6fe7e6eeba1923a85ee58cfe5a41cc8e438a2d7797ddaef9eada","2026-12-30":"0faf9a9ec04424110a7edad77cfc6da2b2e47d9a4390fc6c544b0dda144fd037","2026-12-31":"2bcf73359cdfc9bd3b9bd87e38348cb0c1e2c7b0b69075858a713be75dcca906"});
const retryDays=new Set();
class BuildMismatch extends Error {}
let offlineArchive=false;
async function verifiedText(file,expected,retry=false){
  const response=await resource(file,retry?{cache:'reload'}:undefined);
  if(file==='initial.json'&&location.hostname==='127.0.0.1'){
    offlineArchive=response.headers.get('X-Desk-Archive')==='offline';
  }
  const bytes=await response.arrayBuffer();
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==expected)throw new BuildMismatch(file);
  return new TextDecoder().decode(bytes);
}
const initial=verifiedText('initial.json','ad41d0802900cecc02812278917004cec44b57ffe3811e483367f18fbacbe570').then(JSON.parse).catch(()=>null);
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
let runtime,evidenceText;
function verifiedEvidence(retry=false){
  if(!evidenceText||retry)evidenceText=verifiedText('evidence.json','e6baf918d6baaf0b2d9174011e5d1488f817750c67176e9ae457f7e0d0f5745f',retry);
  return evidenceText;
}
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
    runtime,verifiedText('desk.py','cc0255715ea472d00058a492bdeb464d28ef34fd7c46bd3b50e42d076cd6831c',retry),
    verifiedEvidence(retry)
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
async function startEngine(){
  if(location.hostname==='127.0.0.1'){
    const cached=await initial;
    if(offlineArchive){
      notice.textContent=readyText+' · 오프라인 보관본 · 공시와 IR 질문, 전망 비교를 볼 수 있습니다. 새 계산과 검색은 지원하지 않습니다.'+
        (cached?'':' 첫 화면 자료 검증 실패.');
      return null;
    }
  }
  return boot();
}
let engine=startEngine().catch(unavailable);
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
  if(['/preliminary','/interim','/evidence/search','/query','/reports/bridge','/reports/review','/scenario','/scenario/review','/quarters/cash','/quarters/cash-review','/quarters/scenario','/quarters/compare','/quarters/investment','/prediction','/investment/preview'].includes(path)){
    const call=await engine;
    if(!call)throw Error('Python unavailable');
    const result=JSON.parse(call(path,JSON.stringify(args)));
    return Response.json(result,{status:result.detail?422:200});
  }
  if(path==='/brief/read'){readItems.add(args.version);return Response.json({});}
  if(!/^\d{4}-\d\d-\d\d$/.test(day))throw Error('기준일 확인 필요');
  if(path==='/market/inventory'){
    const rows=JSON.parse(await verifiedEvidence()).quarters;
    return Response.json(rows.filter(r=>r.published<=day).map(({q,published,receipt,sections,cells})=>
      ({q,published,receipt,sections,cells:{inventory:cells.inventory}})));
  }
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
