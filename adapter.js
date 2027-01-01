// Keep memo text in this tab. Only static assets are fetched over the network.
const resource = async (file,options) => {
  const response=await window.fetch(file,options);
  if(!response.ok)throw Error(file);
  return response;
};
const snapshotDigests=Object.freeze({"2022-07-01":"996e7391a7f54aa2720a90a6f7a3c43f5803f64314430e8dd37e9584c77a0f6d","2024-07-20":"6d1886c6a43e0ace3976a23b94ad120e46b07c415f07ec014abac9db6eddee9e","2024-07-25":"09897d5976a9251a8065c0199e44a3a6238ef37f40135faa4af5a0d35418b636","2024-07-26":"416a425a1b343c42f7670449c276c7a4b03aa7f239d139b95e91d60f41ebb444","2024-08-14":"d09ed8fee4648b743877ab30533e18345f07c2423f41c8e58092db300cee73c7","2024-09-24":"1488b27cf3c0aabc0b991d26edf0b688dbde8f315b2f497084a200023e2361db","2024-09-25":"6fc1d330af54b70c362ba57ce5b696f2d39f4077272cd7224fbecee8b31cdd15","2024-09-26":"0c59c8dc409a0a01ac868e0089623266ff65350829c78c5370d85bf5841e2394","2024-10-02":"d702e921e4c08b160e9517fc9dd3db9c883a99bd19cb899082a31d7ac10b0cd9","2024-10-05":"f2f13a9d3e0c92881e4eff0752b2d91c731c89948da8245dea50ff196f942f9e","2024-10-07":"4791dead119876bb9a10b9276e9c98bba47be4a1dd8ca343f13a71720bc9ff45","2024-10-15":"3221d11aaa503d051042fc9dc8deb2c82379f44130857ce277c60c720da2dca5","2024-10-24":"6d783c3866de9be8d8cb966f7b0803e03d734e2ecfeb46fb13b59c0e8ae18787","2024-11-14":"f11c709caaaee7e54146deff16c539bbcc327a7ea1899cabead00da5a47126ef","2024-11-15":"0fbd5eddfc38fd4bfebc15ddec53151b259970415467898bdc008abb88b7a13a","2026-03-17":"cb1b4887042a555ecc54aeb97bbcf7ac5d403343616895f5a0754ca2835389cb","2026-07-01":"6513baab91ae7516d94578aa32276d9adb16a90d324775ea9822c06f99ba693d","2026-12-29":"5f5508d5e0e49fc80111b5d1c25fadf4f978478e0c18294c0a485b2e02b3dd94","2026-12-30":"866d99fb04f6a27c2106bb5c3926bb8c597d33658a01cee57f710a760f000c04","2026-12-31":"b3ebc1c0bdd9de6c285c8a005f267bb61cda6953038447e8ad2786fda0c9d97a","2027-01-01":"bd35385895162b5714fcae40e4594c7bad1b00cc45ea5c335fc70f066bf02e17"});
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
    runtime,verifiedText('desk.py','4c51772a3cadcf29d3c78ca05eb2da9fd9d27cc30e2e09363de63601764ef37b',retry),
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
