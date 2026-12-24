import {request,getMode,setMode} from './weather.js';
const $=id=>document.getElementById(id),set=(id,v)=>{$(id).textContent=v};
let mode=getMode(),locations=[],history=null,model=null,controller=null,serial=0;
const number=(n,d=0)=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const colors=['#4aa8f7','#f7a466','#ab8af5'];
function theme(t){document.documentElement.dataset.theme=t;try{const p=JSON.parse(localStorage.getItem('skycast-preferences')||'{}');p.theme=t;localStorage.setItem('skycast-preferences',JSON.stringify(p))}catch{}$('themeLight').setAttribute('aria-pressed',String(t==='light'));$('themeDark').setAttribute('aria-pressed',String(t==='dark'));drawAll()}
try{theme(JSON.parse(localStorage.getItem('skycast-preferences')||'{}').theme==='light'?'light':'dark')}catch{theme('dark')}
$('themeLight').onclick=()=>theme('light');$('themeDark').onclick=()=>theme('dark');$('mode').value=mode;
function draw(canvas,rows,keys,labelKey,bars=false){
  const bounds=canvas.getBoundingClientRect(),w=Math.max(1,bounds.width),h=Math.max(180,bounds.height),dpr=window.devicePixelRatio||1;
  canvas.width=w*dpr;canvas.height=h*dpr;const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  const cs=getComputedStyle(document.documentElement),fg=cs.getPropertyValue('--muted').trim()||'#bfcce9',line=cs.getPropertyValue('--line').trim()||'#334574';
  ctx.font='11px system-ui';ctx.fillStyle=fg;ctx.textAlign='center';
  const vals=rows.flatMap(r=>keys.map(k=>r[k])).filter(Number.isFinite);
  if(!vals.length){ctx.fillText('No data available',w/2,h/2);return}
  const min=bars?0:Math.floor(Math.min(...vals)-1),max=Math.max(min+1,Math.ceil(Math.max(...vals)+1)),left=49,right=12,top=15,bottom=36,iw=w-left-right,ih=h-top-bottom;
  const x=i=>left+(i+.5)*iw/rows.length,y=v=>top+(max-v)/(max-min)*ih;
  ctx.strokeStyle=line;ctx.lineWidth=1;
  for(let j=0;j<=4;j++){let v=min+(max-min)*j/4;ctx.beginPath();ctx.moveTo(left,y(v));ctx.lineTo(w-right,y(v));ctx.stroke();ctx.textAlign='right';ctx.fillText(number(v,0),left-5,y(v)+4)}
  const step=Math.max(1,Math.ceil(rows.length/Math.max(2,Math.floor(iw/85))));
  ctx.textAlign='center';for(let i=0;i<rows.length;i+=step){ctx.fillText(rows[i][labelKey].slice(bars||labelKey==='period'?0:5),x(i),h-12)}
  keys.forEach((k,j)=>{ctx.strokeStyle=colors[j];ctx.fillStyle=colors[j];ctx.lineWidth=2;
    if(bars){const bw=Math.max(1,Math.min(45,iw/rows.length*.65));rows.forEach((r,i)=>{if(Number.isFinite(r[k]))ctx.fillRect(x(i)-bw/2,y(r[k]),bw,y(0)-y(r[k]))});return}
    ctx.beginPath();let prev=false;rows.forEach((r,i)=>{const v=r[k];if(!Number.isFinite(v)){prev=false;return}if(prev)ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));prev=true});ctx.stroke();
    if(rows.length<=35)rows.forEach((r,i)=>{if(Number.isFinite(r[k])){ctx.beginPath();ctx.arc(x(i),y(r[k]),2.5,0,Math.PI*2);ctx.fill()}});
  });
}
function drawAll(){draw($('rainGraph'),history?.groups||[],['rainfall_total_mm'],'period',true);draw($('mlGraph'),model?.evaluation?.recent_holdout||[],['actual_c','predicted_c','baseline_c'],'date')}
new ResizeObserver(drawAll).observe($('rainGraph'));new ResizeObserver(drawAll).observe($('mlGraph'));
function cells(tbody, rows, fields){tbody.replaceChildren();for(const row of rows){const tr=document.createElement('tr');fields.forEach((f,i)=>{const td=document.createElement('td');td.dataset.label=tbody.closest('table').querySelectorAll('th')[i]?.textContent||f;td.textContent=typeof row[f]==='string'?row[f]:number(row[f],2);tr.append(td)});tbody.append(tr)}if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=fields.length;td.textContent='No data available.';tr.append(td);tbody.append(tr)}}
const hfields=['period','mean_temperature_c','min_temperature_c','max_temperature_c','rainfall_total_mm','mean_humidity_percent','mean_wind_speed_kmh','complete_temperature_days','complete_rainfall_days'];
const mfields=['date','actual_c','predicted_c','baseline_c'];
function clear(){history=model=null;['rows','days','missing','rainDays','prediction','modelError','baselineError','split'].forEach(id=>set(id,'—'));set('span','Selected date range');set('targetDate','Next archive day');set('mlNote','No model result loaded. The target is one day after the latest complete archive date, not necessarily tomorrow.');cells($('historyRows'),[],hfields);cells($('mlRows'),[],mfields);$('download').disabled=true;drawAll()}
function showHistory(d){history=d;set('rows',number(d.hourly_rows));set('days',number(d.complete_temperature_days));set('rainDays',number(d.complete_rainfall_days));set('missing',number(d.missing_hours_in_loaded_span));set('span',d.start+' → '+d.end);cells($('historyRows'),d.groups,hfields);$('download').disabled=false;set('status',(d.mode==='demo'?'DEMO · ':'REAL ARCHIVE · ')+d.source+' · '+number(d.hourly_rows)+' hourly rows analyzed.');drawAll()}
function showModel(d){model=d;let e=d.evaluation,p=d.prediction;set('prediction',p.temperature_mean_c==null?'—':number(p.temperature_mean_c,2)+'°C');set('targetDate','Target: '+p.target_date+(p.is_past_target?' (historical date)':''));set('modelError',number(e.model.mae_c,3)+' / '+number(e.model.rmse_c,3));set('baselineError',number(e.persistence_baseline.mae_c,3)+' / '+number(e.persistence_baseline.rmse_c,3));set('split',number(e.train_days)+' / '+number(e.test_days));set('mlStatus',(d.mode==='demo'?'DEMO · Synthetic model evaluation. ':'REAL ARCHIVE · ERA5 model evaluation. ')+e.strategy+' · test '+e.test_start+' to '+e.test_end+'.');set('mlNote',p.note+(d.mode==='demo'?' Synthetic scores are not evidence of real-world accuracy.':' This is reanalysis-based evaluation, not independent station validation.')+' Model is trained on the entire available archive; date filters apply only to charts.');cells($('mlRows'),e.recent_holdout,mfields);drawAll()}
async function load(){
  let id=++serial;controller?.abort();controller=new AbortController();let signal=controller.signal;clear();
  const p=locations[Number($('place').value)];if(!p){set('status','No dataset available. Select Demo or ingest ERA5 via the Windows guide.');set('mlStatus','No dataset available.');return}
  if($('start').value&&$('end').value&&$('start').value>$('end').value){set('status','Start date must be on or before end date.');return}
  const coords={latitude:p.latitude,longitude:p.longitude,mode};set('status','Analyzing hourly records…');set('mlStatus','Training and testing the model…');$('load').disabled=true;
  await Promise.allSettled([
    request('/api/v1/history/analytics',{...coords,start:$('start').value,end:$('end').value,group_by:$('group').value},signal).then(d=>{if(id===serial)showHistory(d)}).catch(e=>{if(id===serial)set('status','Analysis unavailable: '+e.message)}),
    request('/api/v1/ml/next-day',coords,signal).then(d=>{if(id===serial)showModel(d)}).catch(e=>{if(id===serial)set('mlStatus','Model unavailable: '+e.message)})
  ]);if(id===serial)$('load').disabled=false;
}
async function populate(){
  const id=++serial;controller?.abort();controller=new AbortController();clear();$('load').disabled=true;$('place').replaceChildren();set('status','Loading datasets…');set('mlStatus','Waiting for dataset…');
  $('modeBadge').textContent=mode==='demo'?'DEMO · Synthetic':'REAL · ERA5 archive';$('modeBadge').className='data-badge '+(mode==='demo'?'demo-badge':'real-badge');
  set('dataNote',mode==='demo'?'Synthetic hourly data, 2020–2024. No actual weather or real-world accuracy is represented.':'Real stored ERA5 reanalysis, UTC. These are model-based historical records, not direct weather-station observations. Ingest first using the README.');
  try{const r=await request(mode==='demo'?'/api/v1/presets':'/api/v1/history/datasets',{},controller.signal);if(id!==serial)return;locations=mode==='demo'?r.results:r.datasets;locations.forEach((p,i)=>{let opt=document.createElement('option');opt.value=i;opt.textContent=[p.name||p.latitude+', '+p.longitude,p.country].filter(Boolean).join(', ')+(p.hourly_rows!=null?' · '+number(p.hourly_rows)+' rows':'');$('place').append(opt)});$('load').disabled=!locations.length;await load()}catch(e){if(id===serial){set('status','Backend unavailable: '+e.message);set('mlStatus','No model loaded.');$('load').disabled=false}}
}
$('filters').onsubmit=e=>{e.preventDefault();load()};$('mode').onchange=e=>{mode=e.target.value;setMode(mode);$('start').value='';$('end').value='';populate()};$('place').onchange=()=>load();
$('download').onclick=()=>{if(!history)return;const metadata=['mode','source','latitude','longitude','timezone'];const headers=[...metadata,...hfields];const escape=v=>'"'+String(v??'').replaceAll('"','""')+'"';const csv=[headers.join(','),...history.groups.map(r=>headers.map(k=>escape(k in history?history[k]:r[k])).join(','))].join('\r\n');let url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));let a=document.createElement('a');a.href=url;a.download='skycast-'+history.mode+'-history.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
populate();
