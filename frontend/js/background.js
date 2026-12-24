// Independent scenery layer. Weather data continues to come only from SkyCast's existing API.
const WIKI='https://en.wikipedia.org/w/api.php', COMMONS='https://commons.wikimedia.org/w/api.php', WIKIDATA='https://www.wikidata.org/w/api.php';
const imageHosts=['upload.wikimedia.org','thumb.wikimedia.org'];
const cache=new Map();
const norm=s=>String(s||'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export function weatherTheme(code){
  if(code===0||code===1)return 'sunny';
  if(code===2)return 'partly';
  if(code===3)return 'overcast';
  if([45,48].includes(code))return 'fog';
  if([95,96,97,99].includes(code))return 'storm';
  if([71,73,75,77,85,86].includes(code))return 'snow';
  if([65,67,82].includes(code))return 'heavy-rain';
  if([51,53,55,56,57,61,63,66,80,81].includes(code))return 'rain';
  return 'unknown';
}
function minutes(s){const m=typeof s==='string'&&s.match(/T(\d{2}):(\d{2})/);return m?Number(m[1])*60+Number(m[2]):null}
export function localPhase(data){
  const c=data?.current||{},d=data?.daily||{},now=minutes(c.time),rise=minutes(d.sunrise?.[0]),set=minutes(d.sunset?.[0]);
  if(now!==null&&rise!==null&&Math.abs(now-rise)<=45)return 'sunrise';
  if(now!==null&&set!==null&&Math.abs(now-set)<=45)return 'sunset';
  if(c.is_day===1||c.is_day===true)return 'day';
  if(c.is_day===0||c.is_day===false)return 'night';
  if(now!==null&&rise!==null&&set!==null)return now>=rise&&now<set?'day':'night';
  return 'unknown';
}
export function imageBucket(width,dpr=1){
  const pixels=Math.max(1,width)*Math.min(2,Math.max(1,dpr));
  return [640,1024,1600,2560].find(v=>v>=pixels)||2560;
}
export function publicPlace(p){return typeof p?.name==='string'&&p.name.trim()!==''&&typeof p?.country==='string'&&p.country.trim()!==''&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180&&!['my location','map location'].includes(norm(p.name))}
export function placeKey(p){return [norm(p?.name),norm(p?.country),p?.id??'',Number(p?.latitude).toFixed(3),Number(p?.longitude).toFixed(3)].join('|')}
function distance(p,c){
  const rad=x=>x*Math.PI/180;
  const a=Math.sin(rad(c.lat-p.latitude)/2)**2+Math.cos(rad(p.latitude))*Math.cos(rad(c.lon))*Math.sin(rad(c.lon-p.longitude)/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,a)));
}
function eligibleFile(name){
  return typeof name==='string'&&/\.(jpe?g|png|webp)$/i.test(name)&&!/\b(flag|coat of arms|logo|map|montage|collage|locator|seal|diagram|satellite|emblem|portrait)\b/i.test(name.replaceAll('_',' '));
}
function sameName(name,title){
  const n=norm(name),t=norm(title);
  return t===n||t===n+' city'||t.startsWith(n+',')||t.startsWith(n+' (');
}
function nearby(p,c){return c&&Number.isFinite(c.lat)&&Number.isFinite(c.lon)&&distance(p,c)<40}
function rankedPages(p,pages){
  return (pages||[]).filter(x=>eligibleFile(x.pageimage)&&sameName(p.name,x.title)&&nearby(p,x.coordinates?.[0]))
    .sort((a,b)=>distance(p,a.coordinates[0])-distance(p,b.coordinates[0]));
}
export function selectPage(p,pages){return rankedPages(p,pages)[0]||null}
function plain(html){const s=String(html||'');if(typeof DOMParser!=='undefined')return new DOMParser().parseFromString(s,'text/html').body.textContent.trim().slice(0,250);return s.replace(/<[^>]*>/g,'').trim().slice(0,250)}
function allowedUrl(s,hosts){try{const u=new URL(s);return u.protocol==='https:'&&hosts.includes(u.hostname)?u.href:null}catch{return null}}
export function validateImage(info){
  const meta=info?.extmetadata||{},license=plain(meta.LicenseShortName?.value),author=plain(meta.Attribution?.value)||plain(meta.Artist?.value);
  if(!/^(CC BY(?:-SA)? [1-4]\.\d|CC0(?: 1\.0)?|Public domain)$/i.test(license)||(!author&&!/public domain|cc0/i.test(license)))return null;
  const url=allowedUrl(info.thumburl,imageHosts),source=allowedUrl(info.descriptionurl,['commons.wikimedia.org']);
  const licenseUrl=allowedUrl(String(meta.LicenseUrl?.value||'').replace(/^http:\/\//i,'https://'),['creativecommons.org','www.creativecommons.org']);
  if(!url||!source||!/^image\/(jpeg|png|webp)$/.test(info.mime||'')||!Number.isFinite(info.width)||!Number.isFinite(info.height)||info.width<640||info.width/info.height<1.15)return null;
  if(/^CC BY/i.test(license)&&!licenseUrl)return null;
  return {url,source,license,licenseUrl,author:author||'Public-domain work'};
}
async function request(base,params,signal,fetcher){
  if(signal?.aborted)throw new Error('Image lookup aborted');
  const url=new URL(base);Object.entries({action:'query',format:'json',formatversion:2,origin:'*',...params}).forEach(([k,v])=>url.searchParams.set(k,v));
  const attempt=new AbortController(),abort=()=>attempt.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timeout=setTimeout(abort,4500);
  try{
    const response=await fetcher(url,{signal:attempt.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw new Error('Image provider unavailable');
    const data=await response.json();if(data.error)throw new Error('Image lookup failed');return data;
  }finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
}
const pages=async(...args)=>(await request(...args)).query?.pages||[];
const wikiProps={prop:'coordinates|pageimages',piprop:'name',pilicense:'free'};
const fileProps=size=>({prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:size,iiextmetadatafilter:'Artist|Attribution|LicenseShortName|LicenseUrl'});
async function inspectFiles(names,size,signal,fetcher){
  const unique=[...new Set(names.filter(eligibleFile))].slice(0,8);
  if(!unique.length)return null;
  const files=await pages(COMMONS,{titles:unique.map(n=>'File:'+n).join('|'),...fileProps(size)},signal,fetcher);
  const sorted=unique.map(name=>files.find(f=>norm(f.title?.replace(/^File:/i,'').replaceAll('_',' '))===norm(name.replaceAll('_',' ')))).filter(Boolean);
  for(const f of [...sorted,...files]){const meta=validateImage(f.imageinfo?.[0]);if(meta)return meta}
  return null;
}
function values(entity,prop){
  return (entity?.claims?.[prop]||[]).filter(x=>x.rank!=='deprecated'&&x.mainsnak?.snaktype==='value').map(x=>x.mainsnak.datavalue?.value);
}
export async function findLocationImage(p,size,signal,fetcher=fetch){
  if(!publicPlace(p))return null;
  // Public place names only. All geographic comparisons happen locally, not at a provider.
  const safe=async fn=>{try{return await fn()}catch(error){if(signal?.aborted)throw error;return null}};
  // 1. Search encyclopaedia pages (same name and nearby coordinate).
  const search=await safe(()=>pages(WIKI,{generator:'search',gsrsearch:p.name+' '+p.country,gsrlimit:10,gsrnamespace:0,...wikiProps},signal,fetcher));
  let meta=await safe(()=>inspectFiles(rankedPages(p,search).map(x=>x.pageimage),size,signal,fetcher));
  if(meta)return meta;
  // 2. Direct title lookup, including redirects and qualified names.
  const direct=await safe(()=>pages(WIKI,{titles:[p.name,p.name+' City',p.name+', '+p.country,p.name+' ('+p.country+')'].join('|'),redirects:1,...wikiProps},signal,fetcher));
  meta=await safe(()=>inspectFiles(rankedPages(p,direct).map(x=>x.pageimage),size,signal,fetcher));
  if(meta)return meta;
  // 3. Wikidata aliases and settlement coordinates; photos need a Commons license check.
  const result=await safe(()=>request(WIKIDATA,{action:'wbsearchentities',search:p.name,language:'en',type:'item',limit:12},signal,fetcher));
  const ids=(result?.search||[]).map(x=>x.id).filter(id=>/^Q\d+$/.test(id));
  if(ids.length){
    const data=await safe(()=>request(WIKIDATA,{action:'wbgetentities',ids:ids.join('|'),props:'labels|aliases|claims',languages:'en'},signal,fetcher));
    const candidates=Object.values(data?.entities||{}).filter(e=>{
      const names=[e.labels?.en?.value,...(e.aliases?.en||[]).map(a=>a.value)];
      return names.some(n=>sameName(p.name,n))&&values(e,'P625').some(c=>nearby(p,{lat:c?.latitude,lon:c?.longitude}));
    }).flatMap(e=>values(e,'P18'));
    meta=await safe(()=>inspectFiles(candidates,size,signal,fetcher));
    if(meta)return meta;
  }
  // 4. Geotagged Commons photos found by text; never send selected coordinates.
  const commons=await safe(()=>pages(COMMONS,{generator:'search',gsrsearch:'"'+p.name.replaceAll('"','')+'" '+p.country+' (skyline OR panorama OR cityscape)',gsrnamespace:6,gsrlimit:12,...fileProps(size),prop:'coordinates|imageinfo'},signal,fetcher));
  const local=(commons||[]).filter(f=>eligibleFile(f.title?.replace(/^File:/i,''))&&nearby(p,f.coordinates?.[0]));
  for(const file of local){meta=validateImage(file.imageinfo?.[0]);if(meta)return meta}
  return null;
}
function preload(url,signal,ImageCtor=Image){
  return new Promise((resolve,reject)=>{
    const img=new ImageCtor();let settled=false;
    const done=(error)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);img.onload=img.onerror=null;if(error){img.src='';reject(error)}else resolve()};
    const abort=()=>done(new Error('Image aborted'));
    const timer=setTimeout(()=>done(new Error('Image timed out')),8000);
    img.onload=()=>done();img.onerror=()=>done(new Error('Image unavailable'));
    if(signal?.aborted){abort();return}signal?.addEventListener('abort',abort,{once:true});img.referrerPolicy='no-referrer';img.src=url;
  });
}
const CACHE_KEY='skycast.scenes.v1', POSITIVE_TTL=7*86400000, NEGATIVE_TTL=120000;
function validCachedMeta(m){
  return m&&allowedUrl(m.url,imageHosts)&&allowedUrl(m.source,['commons.wikimedia.org'])&&
    /^(CC BY(?:-SA)? [1-4]\.\d|CC0(?: 1\.0)?|Public domain)$/i.test(m.license)&&
    typeof m.author==='string'&&m.author.length<=250&&(!/^CC BY/i.test(m.license)||allowedUrl(m.licenseUrl,['creativecommons.org','www.creativecommons.org']))&&
    (!m.licenseUrl||allowedUrl(m.licenseUrl,['creativecommons.org','www.creativecommons.org']));
}
function cacheRead(key,storage){
  let hit=cache.get(key);
  if(!hit&&storage)try{hit=JSON.parse(storage.getItem(CACHE_KEY)||'{}')[key]}catch{}
  if(!hit||!Number.isFinite(hit.time)||hit.time>Date.now()||Date.now()-hit.time>=(hit.meta?POSITIVE_TTL:NEGATIVE_TTL)|| (hit.meta&&!validCachedMeta(hit.meta)))return null;
  return hit;
}
function cacheWrite(key,meta,storage){
  const hit={meta,time:Date.now()};cache.set(key,hit);if(cache.size>50)cache.delete(cache.keys().next().value);
  if(!meta||!storage)return; // network failures only cached in memory
  try{
    const entries=Object.entries(JSON.parse(storage.getItem(CACHE_KEY)||'{}')).filter(([,v])=>v&&validCachedMeta(v.meta)&&Date.now()-v.time<POSITIVE_TTL);
    const result=Object.fromEntries(entries.filter(([k])=>k!==key).sort((a,b)=>b[1].time-a[1].time).slice(0,49));
    result[key]=hit;storage.setItem(CACHE_KEY,JSON.stringify(result));
  }catch{} // private browsing / quota / disabled storage must not affect weather
}
function browserStorage(){try{return typeof window!=='undefined'?window.localStorage:null}catch{return null}}
export function createBackgroundController(doc,{fetcher=fetch,ImageCtor=Image,viewport=()=>({width:window.innerWidth,dpr:window.devicePixelRatio||1}),storage=browserStorage()}={}){
  const body=doc.body,layers=[...doc.querySelectorAll('.scene-image')],credit=doc.getElementById('sceneCredit');
  let selected=null,identity='',size=0,serial=0,controller=null,resizeTimer=null,activeRemote=null,lookupPending=false;
  function show(url,meta=null){
    for(const layer of layers){layer.style.backgroundImage=url?'url('+JSON.stringify(url)+')':'none';if(url?.startsWith('assets/himalaya-')){layer.style.backgroundImage='url("assets/himalaya.png")';layer.style.backgroundImage='image-set(url('+JSON.stringify(url)+') type("image/webp"), url("assets/himalaya.png") type("image/png"))'}layer.classList.toggle('ready',Boolean(url))}
    credit.replaceChildren();
    if(meta){
      credit.append(doc.createTextNode('Illustrative photo · '+meta.author+' · '));
      const source=doc.createElement('a');source.href=meta.source;source.target='_blank';source.rel='noopener noreferrer';source.textContent=meta.license;credit.append(source);
      if(meta.licenseUrl){credit.append(doc.createTextNode(' · '));const license=doc.createElement('a');license.href=meta.licenseUrl;license.target='_blank';license.rel='noopener noreferrer';license.textContent='License';credit.append(license)}
      credit.append(doc.createTextNode(' · cropped/tinted for display, not live imagery'));
    }else credit.textContent=url?'Himalayan regional illustration · not a photo of the selected city':'Weather-themed background · illustrative, location photo unavailable';
  }
  function fallback(p,bucket){
    const regional=norm(p?.country)==='nepal'&&(/kathmandu|pokhara|everest|lukla|namche|lalitpur/.test(norm(p?.name)));
    return regional?(bucket<=1024?'assets/himalaya-small.webp':'assets/himalaya-wide.webp'):null;
  }
  async function fetchScene(p,bucket,changed){
    controller?.abort();controller=new AbortController();lookupPending=false;const signal=controller.signal,id=++serial;
    if(changed){activeRemote=null;show(fallback(p,bucket))}
    if(!publicPlace(p))return;
    const ck=placeKey(p)+'|'+bucket;const hit=cacheRead(ck,storage);
    if(hit){
      if(!hit.meta)return;
      try{await preload(hit.meta.url,signal,ImageCtor);if(id===serial&&!signal.aborted){show(hit.meta.url,hit.meta);activeRemote=hit.meta}return}catch{if(signal.aborted)return;cache.delete(ck)}
    }
    lookupPending=true;const timer=setTimeout(()=>controller?.signal===signal&&controller.abort(),20000);
    try{
      const meta=await findLocationImage(p,bucket,signal,fetcher);
      if(id!==serial||signal.aborted)return;
      if(meta){await preload(meta.url,signal,ImageCtor);if(id!==serial||signal.aborted)return;show(meta.url,meta);activeRemote=meta}
      cacheWrite(ck,meta,storage);
    }catch{if(id===serial&&!signal.aborted)cacheWrite(ck,null,storage)}
    finally{clearTimeout(timer);if(id===serial)lookupPending=false}
  }
  function select(p){
    const k=placeKey(p),v=viewport(),bucket=imageBucket(v.width,v.dpr);
    if(k===identity){selected={...p};return}
    identity=k;selected={...p};size=bucket;body.dataset.weather='unknown';body.dataset.time='unknown';
    void fetchScene(selected,size,true);
  }
  function weather(data){body.dataset.weather=weatherTheme(data?.current?.weather_code);body.dataset.time=localPhase(data)}
  function resize(){clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!selected)return;const v=viewport(),bucket=imageBucket(v.width,v.dpr);if(bucket===size)return;size=bucket;if(!activeRemote)show(fallback(selected,bucket));void fetchScene(selected,bucket,false)},350)}
  if(typeof window!=='undefined')window.addEventListener('resize',resize,{passive:true});
  return {select,weather,resize,dispose(){controller?.abort();clearTimeout(resizeTimer);if(typeof window!=='undefined')window.removeEventListener('resize',resize)}};
}
